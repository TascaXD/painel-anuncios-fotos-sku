import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { applyCatalog, assignTitle, buildCatalog, mergeCatalogs } from "./extensao/catalogo.js";
import { loadPhotoBitmap } from "./extensao/image-loader.js";
import { capacityAssessment, productReference } from "./extensao/matching.js";
import { readLimitedBytes } from "./extensao/response-limits.js";
import { documentedPhotoOriginal, identify, imageIdentity, loadGallery, validateGallery } from "./extensao/sources.js";
import { replaceBlackBackdrop } from "./extensao/photos.js";
import { galleryQualityReview, photoBackdropStatus, photoResolution, photoSimilarity } from "./extensao/gallery-quality.js";
import { auditedSourceConflict, isAuditedWrongPhoto, packageContentWarning } from "./extensao/photo-audit.js";
import { lookupPublicSku as lookupExactPublicSku } from "./extensao/syma-catalog.js";
import { checkForUpdate, compareVersions, extensionsPageUrl } from "./extensao/update-check.js";

test("a ficha pública pelo endereço antigo é usada só após conferir o SKU exato", async (t) => {
  const response = sku => Response.json({ title: "Mouse 910-007502", handle: "titulo-antigo",
    variants: [{ id: 1, sku }] });
  let sku = "57877";
  t.mock.method(globalThis, "fetch", async (url) => new URL(url).pathname.endsWith("/titulo-antigo.js")
    ? response(sku) : new Response(null, { status: 403 }));
  assert.equal((await lookupExactPublicSku("57877", undefined, "titulo-antigo")).title, "Mouse 910-007502");
  sku = "578770";
  await assert.rejects(lookupExactPublicSku("57877", undefined, "titulo-antigo"), /HTTP 403/);
});

test("limites de resolução exigem conferência e galerias grandes ficam liberadas", () => {
  assert.match(photoResolution(399, 320), /resolução mínima/);
  assert.match(photoResolution(400, 320), /upscale alto/);
  assert.match(photoResolution(400, 599), /upscale alto/);
  assert.equal(photoResolution(400, 600), "");
  assert.match(galleryQualityReview(["x"], [{ url: "x", width: 490, height: 380 }]), /única foto/);
  assert.match(galleryQualityReview(["x", "y"], [{ url: "x", width: 520, height: 480 }]), /upscale alto/);
  assert.equal(galleryQualityReview(["x"], [{ url: "x", width: 600, height: 599 }]), "");
  assert.equal(galleryQualityReview(Array.from({ length: 8 }, (_, i) => i), []), "");
  assert.equal(galleryQualityReview(Array.from({ length: 9 }, (_, i) => i), []), "");
});

test("fundo escuro não convertido fica fora do padrão para qualquer SKU", () => {
  for (const auditSku of ["58390", "12345"]) {
    assert.equal(photoBackdropStatus({ auditSku, whiteBackdrop: false, convertible: false }), "Fundo fora do padrão");
    assert.equal(photoBackdropStatus({ auditSku, whiteBackdrop: false, convertible: true }), "");
  }
});

test("assinaturas detectam reflexão e rotação e distinguem o outro ângulo", () => {
  const make = (position) => {
    const pixels = new Uint8ClampedArray(80 * 80 * 4).fill(255);
    for (let y = 8; y < 64; y++) for (let x = 8; x < 72; x++) {
      if (x > 28 && y < 33) continue;
      const [targetX, targetY] = position(x, y);
      pixels.set(y > 50 ? [120, 10, 20, 255] : [20, 35, 130, 255], (targetX + targetY * 80) * 4);
    }
    return { pixels, ratio: 1.15, hasContrast: true };
  };
  const original = make((x, y) => [x, y]);
  assert.match(photoSimilarity(original, make((x, y) => [79 - x, y])), /espelhada/);
  assert.match(photoSimilarity(original, make((x, y) => [79 - x, 79 - y])), /180°/);
  assert.equal(photoSimilarity(original, make((x, y) => [x, 79 - y])), "");
});

test("a auditoria distingue edição, chassi e divergência explícita no conteúdo da caixa", () => {
  const mouse = { sku: "57877", title: "Logitech MX Master 3S Bluetooth Grafite 910-007502" };
  assert.equal(auditedSourceConflict(mouse, { title: mouse.title, descriptions: ["Não inclui cabo USB."] }), "");
  assert.match(auditedSourceConflict(mouse, { title: mouse.title, descriptions: ["Conteúdo da caixa: mouse e cabo USB-C."] }), /Logi Bolt/);
  assert.match(auditedSourceConflict(mouse, { title: mouse.title, explicitCodes: ["910-006561"] }), /910-007502/);
  const caseItem = { sku: "58484", title: "Round5 Stinger Preto R5-STINGER-B-2302" };
  assert.equal(auditedSourceConflict(caseItem, { title: caseItem.title, descriptions: ["4 slots PCI"] }), "");
  assert.match(auditedSourceConflict(caseItem, { title: caseItem.title, descriptions: ["7 slots PCI"] }), /Micro-ATX/);
  const cdn = "https://cdn.shopify.com/s/files/1/0719/1845/2902/files/";
  assert.equal(isAuditedWrongPhoto("58484", cdn + "58484_06.jpg"), false);
  assert.equal(isAuditedWrongPhoto("58484", cdn + "58484_13.jpg?v=1"), true);
  assert.equal(packageContentWarning("Não inclui cabo USB-C.", "Compatível com cabo USB-C."), "");
  assert.match(packageContentWarning("Não inclui cabo USB-C.", "Conteúdo da caixa: mouse e cabo USB-C."), /cabo USB/);
});

test("58533 associa as cópias documentadas ao mesmo ângulo, sem confundir vistas distintas", () => {
  const front = documentedPhotoOriginal("https://www.oderco.com.br/media/catalog/product/cache/74c1057f7991b4edb2bc7bdaa94de933/3/4/340615-17737360561791010.png");
  const center = documentedPhotoOriginal("https://media.pichau.com.br/media/catalog/product/w/c/wcdly240bv1.jpg");
  assert.match(front, /produtos\/340615\//);
  assert.equal(documentedPhotoOriginal("https://media.pichau.com.br/media/catalog/product/w/c/wcdly240bv3.jpg"), front);
  assert.equal(documentedPhotoOriginal("https://images.kabum.com.br/produtos/fotos/sync_mirakl/1069764/xlarge/Water-Cooler-PCyes-Duley_1795822413.jpg"), center);
  assert.notEqual(front, center);
  assert.equal(documentedPhotoOriginal("https://media.pichau.com.br/media/catalog/product/w/c/wcdly360bv3.jpg"), "");
  assert.equal(documentedPhotoOriginal("https://example.com/media/catalog/product/340615-17737360561791010.png"), "");
});

test("58436 aceita a Amazon Rosé documentada e rejeita a Gloss Blue", () => {
  const item = { sku: "58436", title: "Escova Secadora Taiff Gloss Rose Bivolt", vendor: "Taiff",
    barcode: "7898588114942" };
  const source = { url: "https://www.amazon.com.br/dp/B0FHM8YGGR", source: "Amazon",
    title: "Escova Sec Taiff Bivolt Gloss Rose", explicitCodes: [], descriptions: [], photos: ["https://example.com/foto.jpg"] };
  assert.equal(validateGallery(source, item, true).reviewedModel, true);
  assert.throws(() => validateGallery({ ...source, url: "https://www.amazon.com.br/dp/B0FBKHKV17",
    title: "Escova Secadora Taiff Gloss Blue 1200W Bivolt Chaveado" }, item, true), /outra cor/);
});

test("58175 usa a referência da descrição e rejeita G512 X98, versões pretas e família sem variante", () => {
  const item = { sku: "58175", vendor: "LOGITECH", barcode: "097855209078",
    title: "TECLADO GAMER LOGITECH MECANICO/MAGNETICO G512 X 75 DUAL SWAP BRA",
    description: "TECLADO GAMER LOGITECH G G512 X75 BRANCO - 920-013948. Também disponível no tamanho 98." };
  assert.equal(productReference(item), "920-013948");
  const white = { source: "Pichau", url: "https://www.pichau.com.br/teclado-logitech-g512-x75-branco",
    title: "Teclado Logitech G G512 X 75%, Switch Dual Swap, Branco, 920-013948",
    explicitCodes: ["920-013948"], descriptions: [], photos: ["https://example.com/white.jpg"] };
  const gallery = validateGallery(white, item, true);
  assert.equal(gallery.identityConflict, false);
  assert.equal(gallery.directReference, true);
  for (const candidate of [
    { ...white, title: white.title.replace("75%", "98%") },
    { ...white, title: white.title.replace("Branco", "Preto") },
    { ...white, descriptions: ["Cor: Preto"] },
    { ...white, explicitCodes: ["920-013947"] },
    { ...white, title: "Teclado Logitech G512", explicitCodes: [], barcode: item.barcode }
  ]) {
    assert.throws(() => validateGallery(candidate, item, true), /920-013948/);
    assert.equal(validateGallery(candidate, item, false).identityConflict, true);
  }
});

const angleCases = [
  ["58546", "TAQ2000"], ["39781", "MP300G"], ["58384", "86955"], ["58380", "86954"],
  ["58547", "TAT1139BK"], ["24615", "BO193"], ["58430", "HSC408U32C4-8G"],
  ["58431", "HSC408U32F4-8G"], ["11983", "CN046AB"]
];

test("os nove cadastros da revisão fornecem a referência exata para a descoberta", () => {
  const catalog = buildCatalog(readFileSync(new URL("./extensao/catalogo-inicial.csv", import.meta.url), "utf8"));
  for (const [sku, model] of angleCases) {
    assert.equal(productReference(catalog[sku][0]), model, sku);
  }
  assert.equal(identify("https://fortrek.com.br/soundbar-wireless-gamer-fortrek-sonar-bt-preto").source, "Fortrek");
  assert.equal(imageIdentity(new URL("https://static.hayapek.com.br/produtos/86955/50/3.webp")),
    imageIdentity(new URL("https://static.mundomax.com.br/produtos/86955/1000/3.jpg")));
  assert.deepEqual(capacityAssessment("Memória Hiksemi 8GB DDR4", "Memória Hiksemi 8GB (1x8GB), DDR4"),
    { conflict: false, missing: false });
});

test("uma galeria aprovada pela regra específica de modelo pode complementar, com proteção de variante", () => {
  const photo = "https://example.com/foto.jpg";
  const source = { explicitCodes: [], descriptions: [], photos: [photo] };
  const headphones = { sku: "58546", title: "Fone Philips Bluetooth TAQ2000", vendor: "Philips" };
  const amazon = { ...source, title: "Fone Philips TAQ2000BK/00", source: "Amazon", url: "https://www.amazon.com.br/dp/B0FBH7YK3Y" };
  const accepted = validateGallery(amazon, headphones, true);
  assert.equal(accepted.reviewedModel, true);
  assert.equal(accepted.directReference, false);
  const ink = { sku: "11983", title: "Cartucho HP 951XL ciano CN046AB", barcode: "886111609857", vendor: "HP" };
  assert.throws(() => validateGallery({ ...source, source: "KaBuM", title: ink.title, url: "https://www.kabum.com.br/produto/619824",
    explicitCodes: ["CN046AN"], barcode: ink.barcode }, ink, true, true), /CN046AN/);
});

function photoFixture(width = 100, height = 100) {
  const data = new Uint8ClampedArray(width * height * 4);
  const black = [0, 0, 0];
  const fill = (left, top, right, bottom, [r, g, b]) => {
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  };
  fill(0, 0, width, height, black);
  const pixel = (x, y) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)];
  return { width, height, data, fill, pixel };
}

test("Elgin 20899 reconhece a referência na descrição e exige a variante de 9 V", () => {
  const item = { sku: "20899", title: "BATERIA ALCALINA 9V ELGIN", vendor: "ELGIN",
    barcode: "7897013534249", description: "BATERIA 9V ALCALINA COM 1 HT01 82158 - EQUIPAMENTOS COMPATÍVEIS" };
  const gallery = { url: "https://www.kabum.com.br/produto/549951", source: "KaBuM",
    title: "Bateria Elgin Alcalina 9V Cartela Com 1 - Cód. 82158", descriptions: [], explicitCodes: [], photos: ["photo"] };
  assert.equal(productReference(item), "82158");
  assert.equal(validateGallery(gallery, item, true).referenceConfirmed, true);
  assert.throws(() => validateGallery({ ...gallery, title: gallery.title.replace("9V", "12V") }, item, true), /82158/);
  assert.throws(() => validateGallery({ ...gallery, title: gallery.title.replace("Com 1", "Com 2 unidades") }, item, true), /82158/);
  assert.throws(() => validateGallery({ ...gallery, explicitCodes: ["82159"], barcode: item.barcode }, item, true), /82158/);
});

test("MD9 57615 usa modelo e marca mesmo quando o EAN aparece em outro anúncio", () => {
  const item = { sku: "57615", title: "CABO CONVERSOR USB 3.0 MACHO X HDMI F 15CM MD9 - 9462", vendor: "MD9",
    barcode: "7897054619738", handle: "cabo-conversor-mini-displayport-m-x-vga-f-15cm-md-9" };
  const gallery = { url: "https://hardstore.com.br/shop/products/adaptador-md9-hdmi-2-0-para-usb-3-0", source: "Hardstore",
    title: "Adaptador MD9 HDMI 2.0 para USB 3.0", brand: "MD9", barcode: item.barcode, model: "9462",
    descriptions: [], explicitCodes: ["9462"], photos: ["photo"] };
  assert.equal(productReference(item), "9462");
  assert.equal(identify(gallery.url).source, "Hardstore");
  const confirmed = validateGallery(gallery, item, true);
  assert.equal(confirmed.referenceConfirmed, true);
  assert.equal(confirmed.exactBarcode, false);
  assert.equal(confirmed.unreliableBarcode, true);
  assert.match(confirmed.notes.join(" "), /7897054619738.*outra marca/);
  for (const incorrect of [
    { ...gallery, title: "Adaptador Up Conversor USB 3.0 para HDMI", brand: "Up", model: "JC-AD-UHDMI", explicitCodes: [] },
    { ...gallery, model: "8058", explicitCodes: ["8058"] },
    { ...gallery, title: "Adaptador MD9 Mini DisplayPort para VGA" },
  ]) {
    assert.throws(() => validateGallery(incorrect, item, true), /MD9 9462/);
    assert.equal(validateGallery(incorrect, item, false).identityConflict, true);
  }
});

test("o fundo dentro da volta do cabo clareia e o cabo e os botões ficam intactos", () => {
  const photo = photoFixture();
  const cable = [39, 39, 41];
  const blue = [0, 110, 210];
  const black = [0, 0, 0];
  const white = [255, 255, 255];
  photo.fill(38, 14, 62, 42, cable);
  photo.fill(41, 17, 59, 42, black);
  photo.fill(20, 40, 80, 86, blue);
  photo.fill(44, 54, 56, 65, black);
  assert.equal(replaceBlackBackdrop(photo), true);
  assert.deepEqual(photo.pixel(0, 0), white);
  assert.deepEqual(photo.pixel(50, 26), white);
  assert.deepEqual(photo.pixel(39, 23), cable);
  assert.deepEqual(photo.pixel(50, 54), black);
  assert.deepEqual(photo.pixel(30, 59), blue);
});

test("a conversão preserva um acessório preto que só tem uma borda fina em todo o contorno", () => {
  const photo = photoFixture();
  photo.fill(30, 24, 68, 58, [42, 42, 42]);
  photo.fill(31, 25, 67, 57, [0, 0, 0]);
  assert.equal(replaceBlackBackdrop(photo), true);
  assert.deepEqual(photo.pixel(50, 46), [0, 0, 0]);
  assert.deepEqual(photo.pixel(28, 40), [255, 255, 255]);
});

test("um contorno quase preto do produto continua visível ao lado de um fundo preto puro", () => {
  const photo = photoFixture();
  const edge = [13, 13, 16];
  photo.fill(22, 30, 76, 75, edge);
  photo.fill(24, 32, 74, 73, [36, 36, 39]);
  assert.equal(replaceBlackBackdrop(photo), true);
  assert.deepEqual(photo.pixel(21, 47), [255, 255, 255]);
  assert.deepEqual(photo.pixel(22, 47), edge);
});

test("a mistura do contorno com o fundo preto é recomposta sobre branco sem alterar detalhes internos", () => {
  const photo = photoFixture();
  photo.fill(22, 28, 76, 75, [20, 120, 240]);
  photo.fill(21, 32, 22, 70, [10, 60, 120]);
  photo.fill(41, 44, 47, 52, [10, 10, 10]);
  assert.equal(replaceBlackBackdrop(photo, { smoothEdges: true }), true);
  assert.deepEqual(photo.pixel(20, 49), [255, 255, 255]);
  assert.deepEqual(photo.pixel(21, 49), [138, 188, 248]);
  assert.deepEqual(photo.pixel(22, 49), [20, 120, 240]);
  assert.deepEqual(photo.pixel(43, 47), [10, 10, 10]);
});

test("pontos escuros separados somem sem remover uma ponta ligada na diagonal", () => {
  const photo = photoFixture();
  photo.fill(22, 28, 76, 75, [20, 120, 240]);
  photo.fill(18, 34, 19, 35, [25, 25, 25]);
  photo.fill(21, 27, 22, 28, [49, 49, 49]);
  assert.equal(replaceBlackBackdrop(photo, { smoothEdges: true }), true);
  assert.deepEqual(photo.pixel(18, 34), [255, 255, 255]);
  assert.deepEqual(photo.pixel(21, 27), [49, 49, 49]);
});

test("a transição irregular acima da carcaça perde o halo escuro e preserva o cabo e o conector", () => {
  const photo = photoFixture();
  const blue = [15, 111, 227];
  const cable = [29, 29, 31];
  photo.fill(20, 34, 80, 72, blue);
  photo.fill(31, 34, 50, 35, [25, 50, 85]);
  photo.fill(31, 35, 50, 36, [75, 120, 175]);
  photo.fill(31, 36, 50, 37, [120, 180, 255]);
  photo.fill(31, 33, 68, 34, [15, 17, 20]);
  photo.fill(35, 32, 50, 33, [10, 11, 15]);
  photo.fill(58, 18, 61, 33, cable);
  photo.fill(56, 29, 63, 39, cable);
  assert.equal(replaceBlackBackdrop(photo, { smoothEdges: true }), true);
  assert.ok(photo.pixel(42, 32).every((channel) => channel >= 235));
  assert.ok(photo.pixel(42, 33).every((channel) => channel >= 235));
  assert.deepEqual(photo.pixel(42, 37), blue);
  assert.deepEqual(photo.pixel(59, 24), cable);
  assert.deepEqual(photo.pixel(59, 37), cable);
});

test("uma linha curta desconectada some sem alterar um cabo comprido", () => {
  const photo = photoFixture(1000, 1000);
  const dark = [25, 25, 25];
  photo.fill(250, 350, 780, 760, [25, 123, 220]);
  photo.fill(410, 340, 421, 342, dark);
  photo.fill(500, 233, 503, 360, dark);
  assert.equal(replaceBlackBackdrop(photo, { smoothEdges: true }), true);
  assert.deepEqual(photo.pixel(415, 341), [255, 255, 255]);
  assert.deepEqual(photo.pixel(501, 260), dark);
  assert.deepEqual(photo.pixel(501, 359), dark);
});

const header = "Handle,Title,Variant SKU,Variant Barcode,Option1 Value\n";
const csv = (...rows) => header + rows.join("\n");

function selectedProduct(product) {
  const item = { sku: "777" };
  assignTitle(item, product, "catalog");
  item.gallery = { manual: true, photos: ["https://example.com/azul.jpg"] };
  item.selected = [...item.gallery.photos];
  item.exported = 1;
  item.searchVersion = 29;
  return item;
}

test("substituir modelo e cor sem EAN invalida a galeria manual, seleção e exportação", () => {
  const previous = buildCatalog(csv("mouse-xz-100,Mouse XZ-100 Azul,777,,Azul"));
  const next = buildCatalog(csv("mouse-xz-200,Mouse XZ-200 Vermelho,777,,Vermelho"));
  const item = selectedProduct(previous[777][0]);
  assert.equal(applyCatalog(item, next), true);
  assert.equal(item.title, "Mouse XZ-200 Vermelho");
  for (const field of ["gallery", "selected", "exported"]) assert.equal(item[field], undefined);
  assert.equal(item.searchVersion, 0);
});

test("alterar somente a referência, sem EAN e sem mudar o handle, invalida a seleção", () => {
  const item = selectedProduct({ title: "Mouse XZ-100", handle: "mouse", description: "" });
  assignTitle(item, { title: "Mouse XZ-200", handle: "mouse" }, "catalog");
  assert.equal(item.gallery, undefined);
  assert.equal(item.selected, undefined);
});

test("reaplicar o mesmo cadastro preserva a galeria, a seleção e a exportação", () => {
  const original = buildCatalog(csv("mouse-xz-100,Mouse XZ-100 Azul,777,,Azul"));
  const item = selectedProduct(original[777][0]);
  const { gallery, selected } = item;
  assert.equal(applyCatalog(item, original), false);
  assert.equal(item.searchVersion, 29);
  assert.equal(item.gallery, gallery);
  assert.equal(item.selected, selected);
  assert.equal(item.exported, 1);
});

test("complementar o título com a mesma referência preserva a seleção", () => {
  const item = selectedProduct({ title: "Mouse Azul - XZ-100", handle: "mouse", variant: "Azul" });
  const { gallery, selected } = item;
  assignTitle(item, { title: "Mouse óptico azul - XZ100", handle: "mouse-xz-100", variant: "azul" }, "catalog");
  assert.equal(item.gallery, gallery);
  assert.equal(item.selected, selected);
  assert.equal(item.exported, 1);
});

test("variantes em partes diferentes do CSV ficam disponíveis para escolha", () => {
  const first = csv("mouse,Mouse XZ-100,777,,Azul");
  const second = csv("mouse,,777,,Vermelho");
  const result = buildCatalog([{ name: "parte-1.csv", text: first }, { name: "parte-2.csv", text: second }]);
  assert.deepEqual(result[777].map((option) => option.variant), ["Azul", "Vermelho"]);
  const item = selectedProduct(result[777][0]);
  applyCatalog(item, result);
  assert.equal(item.title, "");
  assert.equal(item.gallery, undefined);
});

test("uma importação parcial preserva SKUs ausentes e registra os EANs divergentes", () => {
  const previous = buildCatalog(csv("cabo,Cabo,888,,Default Title"));
  const additions = ["7891234567890", "7901234567890"].map((ean) =>
    buildCatalog(csv(`mouse,Mouse XZ-100,777,${ean},Azul`)));
  const merged = mergeCatalogs(previous, additions);
  assert.equal(merged[888][0].title, "Cabo");
  assert.equal(merged[777][0].barcode, "");
  assert.deepEqual(merged[777][0].barcodeOptions, ["7891234567890", "7901234567890"]);
});

test("trocar um EAN conhecido invalida a seleção mesmo com o título e o modelo iguais", () => {
  const product = { title: "Mouse XZ-100", handle: "mouse", barcode: "7891234567890" };
  const item = selectedProduct(product);
  assignTitle(item, { ...product, barcode: "7901234567890" }, "catalog");
  assert.equal(item.gallery, undefined);
  assert.equal(item.selected, undefined);
});

test("capacidades diferentes de RAM e SSD entram em conflito", () => {
  assert.equal(capacityAssessment("Memória RAM DDR4 16 GB", "Memória RAM DDR4 8 GB").conflict, true);
  assert.equal(capacityAssessment("SSD NVMe 1 TB", "SSD NVMe 512 GB").conflict, true);
  assert.equal(capacityAssessment("SSD NVMe 1 TB", "SSD NVMe 1000 GB").conflict, false);
});

function streamedResponse(chunks, headers) {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(Uint8Array.from(chunk));
    },
    cancel() { cancelled = true; }
  });
  return { response: new Response(body, { headers }), cancelled: () => cancelled };
}

test("o leitor cancela respostas acima do limite mesmo sem Content-Length ou com valor incorreto", async () => {
  for (const headers of [{}, { "Content-Length": "1" }, { "Content-Length": "999" }]) {
    const { response, cancelled } = streamedResponse([[1, 2], [3, 4]], headers);
    await assert.rejects(readLimitedBytes(response, 3, "A página"), /ultrapassa o limite/);
    assert.equal(cancelled(), true);
  }
  const valid = await readLimitedBytes(new Response("texto"), 5, "A página");
  assert.equal(new TextDecoder().decode(valid), "texto");
});

test("a galeria rejeita o HTML acima de 8 MB antes de chamar o parser", async (t) => {
  const { response, cancelled } = streamedResponse([[60, 62]], {
    "Content-Type": "text/html", "Content-Length": String(9 * 1024 * 1024)
  });
  t.mock.method(globalThis, "fetch", async () => response);
  await assert.rejects(loadGallery("https://www.kabum.com.br/produto/123/mouse", { title: "Mouse" }), /página ultrapassa o limite de 8 MB/);
  assert.equal(cancelled(), true);
});

function pngHeader(width, height) {
  const data = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 0, 0, 0, 0, 0]);
  const view = new DataView(data.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return data;
}

test("o carregador rejeita imagens acima do limite antes da decodificação e segue com as válidas", async (t) => {
  const jpeg = Uint8Array.from([255, 216, 255, 192, 0, 11, 8, 3, 232, 3, 232, 1, 1, 17, 0, 255, 217]);
  const requests = new Map([
    ["dimensoes", () => new Response(pngHeader(5000, 5000))],
    ["bytes", () => new Response(jpeg, { headers: { "Content-Length": String(17 * 1024 * 1024) } })],
    ["valida", () => new Response(jpeg, { headers: { "Content-Type": "application/octet-stream" } })]
  ]);
  t.mock.method(globalThis, "fetch", async (url) => requests.get(url)());
  let decoded = 0;
  globalThis.createImageBitmap = async (blob) => {
    decoded++;
    assert.equal(blob.type, "image/jpeg");
    return { width: 1000, height: 1000, close() {} };
  };
  t.after(() => { delete globalThis.createImageBitmap; });
  const results = await Promise.allSettled([...requests.keys()].map((url) => loadPhotoBitmap(url)));
  assert.match(results[0].reason.message, /24 megapixels/);
  assert.match(results[1].reason.message, /16 MB/);
  assert.equal(results[2].value.bitmap.width, 1000);
  assert.equal(decoded, 1);
});

test("a referência comercial Fortrek e o código numérico podem coexistir no mesmo produto", () => {
  const item = { title: "Mouse Pad Fortrek Speed MPG102 Preto - 77415", vendor: "Fortrek", barcode: "7898554607379" };
  const gallery = { source: "Fortrek", title: "Mouse Pad Gamer Fortrek Speed MPG102 Preto", model: "",
    url: "https://loja.fortrek.com.br/mouse-pad-gamer-fortrek-speed-mpg102-350x440mm-preto",
    barcode: item.barcode, explicitCodes: ["77415"], descriptions: [], photos: ["https://example.com/photo.jpg"] };
  assert.equal(validateGallery(gallery, item, true, true).exactBarcode, true);
  assert.throws(() => validateGallery({ ...gallery, barcode: "7898554607362" }, item, true), /EAN/);
});

test("as fotos documentadas da memória branca exigem o modelo correspondente no cadastro", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("offline"); });
  const url = "https://www.pichau.com.br/memoria-hiksemi-future-rgb-8gb-1x8gb-ddr4-3200mhz-c18-branca-hsc408u32f4-8g";
  const item = { title: "Memória Hiksemi Future RGB branca 8GB DDR4 3200 HSC408U32F48G",
    description: "", barcode: "6976695098056", vendor: "Hiksemi" };
  const gallery = await loadGallery(url, item, { automatic: true });
  assert.equal(gallery.photos.length, 2);
  assert.ok(gallery.photos.every(photo => photo.includes("hsc408u32f4-8g")));
  await assert.rejects(loadGallery(url, { ...item, title: "Hiksemi HSC408U32C48G" }, { automatic: true }));
  await assert.rejects(loadGallery(url, { ...item, catalogBarcodeConflict: "outro" }, { automatic: true }));
});


test("58520 usa a referência do notebook no início da descrição, mesmo sem EAN", () => {
  const item = { title: "Notebook Acer Aspire Go Core 5 120U 15.3 8GB 256GB SSD",
    description: "NOTEBOOK ACER ASPIRE GO 15 AG15-51P-53VZ, INTEL CORE 5. Acessórios: carregador ADP-65JH." };
  assert.equal(productReference(item), "AG15-51P-53VZ");
  assert.equal(productReference({ ...item, description: "Acessórios inclusos: carregador ADP-65JH." }), undefined);
});

test("58439 fica pendente com 16 GB no título e 8 GB nas especificações da loja", () => {
  const item = { title: "Memória 16GB DDR4 3200 Alltek Notebook", vendor: "Alltek", barcode: "7908598501288" };
  const gallery = { url: "https://www.kabum.com.br/produto/728212", source: "KaBuM",
    title: "Memória Alltek 16GB DDR4 3200 ATK3200DDR4S/16 Notebook", descriptions: ["Conteúdo: memória 8 GB DDR4"],
    explicitCodes: [], photos: ["https://example.com/ram.jpg"] };
  assert.equal(validateGallery(gallery, item, true).variantPending, true);
  assert.equal(validateGallery({ ...gallery, descriptions: ["Capacidade: 16 GB DDR4"] }, item, true).variantPending, false);
});

test("58437 exige vínculo das fotos para página 127/220 V, com controles dedicado e bivolt", () => {
  const item = { title: "Secador Cadence Eleva SEC565 127V", vendor: "Cadence" };
  const gallery = { url: "https://www.cadence.com.br/secador-eleva/p", source: "Cadence",
    title: item.title, model: "SEC565", descriptions: ["Versões: 127 V e 220 V"],
    explicitCodes: ["SEC565-127", "SEC565-220"], photos: ["https://example.com/secador.jpg"] };
  assert.equal(validateGallery(gallery, item, true).variantPending, true);
  assert.equal(validateGallery({ ...gallery, explicitCodes: [], descriptions: ["Voltagem 127 V"] }, item, true).variantPending, false);
  const bivolt = "Secador Cadence Eleva SEC565 Bivolt 127V/220V";
  assert.equal(validateGallery({ ...gallery, title: bivolt, explicitCodes: [] }, { ...item, title: bivolt }, true).variantPending, false);
  assert.throws(() => validateGallery({ ...gallery, title: "Secador Cadence Eleva SEC565 220V" }, item, true), /voltagem/i);
});

test("a identidade de descoberta mantém duas variantes e remove apenas parâmetros de campanha", () => {
  const first = identify("https://loja.fortrek.com.br/mouse-fortrek-exemplo?utm_source=campanha&variant=123");
  const second = identify("https://loja.fortrek.com.br/mouse-fortrek-exemplo?variant=456");
  assert.equal(first.url, "https://loja.fortrek.com.br/mouse-fortrek-exemplo?variant=123");
  assert.notEqual(first.key, second.key);
});

test("a loja pública confirma o SKU exato na ficha e usa os dados da variante, independentemente do endereço", async (t) => {
  const { lookupPublicSku } = await import("./extensao/syma-catalog.js");
  t.mock.method(globalThis, "fetch", async (value) => {
    const url = new URL(value);
    if (url.pathname === "/search/suggest.json") {
      assert.equal(url.searchParams.get("resources[options][fields]"), "variants.sku");
      return Response.json({ resources: { results: { products: [{ handle: "nome-antigo" }, { handle: "sem-match" }] } } });
    }
    const sku = url.pathname.endsWith("/nome-antigo.js") ? "58584" : "585840";
    return new Response(JSON.stringify({ title: "Lexar 64 GB", vendor: "Lexar", description: "LJDV40-64GAB",
      variants: [{ sku, barcode: "843367105229" }], images: [] }), { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
  });
  const result = await lookupPublicSku("58584");
  assert.equal(result.title, "Lexar 64 GB");
  assert.equal(result.barcode, "843367105229");
  assert.deepEqual(result.catalogPhotos, []);
  assert.equal(await lookupPublicSku("5858"), null);
});

test("a consulta pública informa HTTP 403 em vez de tratar o cadastro como ausente", async (t) => {
  const { lookupPublicSku } = await import("./extensao/syma-catalog.js");
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  await assert.rejects(lookupPublicSku("58584"), /HTTP 403/);
});

test("a consulta pública faz retry em HTTP 503 e usa busca HTML como fallback", async (t) => {
  const { lookupPublicSku } = await import("./extensao/syma-catalog.js");
  let suggestCalls = 0;
  t.mock.method(globalThis, "fetch", async (value) => {
    const url = new URL(value);
    if (url.pathname === "/search/suggest.json") {
      suggestCalls++;
      if (suggestCalls === 1) return new Response(null, { status: 503 });
      assert.equal(url.searchParams.get("resources[limit]"), "10");
      return Response.json({ resources: { results: { products: [] } } });
    }
    if (url.pathname === "/search") {
      return new Response('<a href="/products/controle-teste-58700">Ver</a>', { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/products/controle-teste-58700.js") {
      return new Response(JSON.stringify({
        title: "Controle Teste", vendor: "Microsoft", description: "Teste",
        handle: "controle-teste-58700",
        variants: [{ id: 1, sku: "58700", barcode: "196388591008" }], images: []
      }), { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
    }
    return new Response(null, { status: 404 });
  });
  const result = await lookupPublicSku("58700");
  assert.equal(suggestCalls, 2);
  assert.equal(result.title, "Controle Teste");
  assert.equal(result.barcode, "196388591008");
});

test("PD590 distingue capacidade de armazenamento da ficha e velocidade", () => {
  const expected = "PEN DRIVE 64 GB MULTILASER PD590";
  const actual = "Pen Drive Twist PD590";
  const yes = capacityAssessment(expected, actual, ["Capacidade: 64GB"]);
  assert.equal(yes.missing, false);
  assert.equal(yes.evidence, "Capacidade: 64GB");
  assert.equal(capacityAssessment(expected, actual, ["Capacidade: 32GB"]).conflict, true);
  assert.equal(capacityAssessment(expected, actual, ["Velocidade 64 MB/s"]).missing, true);
  assert.deepEqual(capacityAssessment(expected, actual, ["Capacidade de armazenamento: 64 GB"]),
    { conflict: false, missing: false, evidence: "Capacidade de armazenamento: 64 GB" });
  assert.equal(capacityAssessment(expected, actual + " 64 GB", ["Capacidade: 32 GB"]).conflict, true);
  assert.equal(capacityAssessment(expected, actual + " 32 GB", ["Capacidade: 64 GB"]).conflict, true);
  assert.equal(capacityAssessment(expected, actual + " 64 MB/s", ["Capacidade: 64 GB"]).conflict, false);
  assert.equal(capacityAssessment(expected, actual + " 64 MB/s").missing, true);
});

test("PD590 reconhece os rótulos alternativos da ficha sem confundir velocidade", () => {
  const expected = "PEN DRIVE 64 GB MULTILASER PD590";
  const actual = "Pen Drive PD590";
  for (const [label, gap] of [["Capacidade Armazenamento", ""], ["Armazenamento:", " "]]) {
    const confirmation = `${label} 64${gap}GB`;
    assert.deepEqual(capacityAssessment(expected, actual, [confirmation]),
      { conflict: false, missing: false, evidence: confirmation });
    assert.equal(capacityAssessment(expected, actual, [`${label} 32${gap}GB`]).conflict, true);
    assert.equal(capacityAssessment(expected, actual + " 64 GB", [`${label} 32${gap}GB`]).conflict, true);
    assert.deepEqual(capacityAssessment(expected, actual, [`${label} 64 MB/s`]),
      { conflict: false, missing: true });
  }
});

test("Fortrek compara a referência com espaços, hífen colado e parênteses mesmo com EAN igual", () => {
  const barcode = "7898554607362";
  const gallery = { url: "https://loja.fortrek.com.br/mouse-pad-fortrek-qa", source: "Fortrek",
    title: "Mouse Pad Fortrek Speed MPG101 Preto", barcode, explicitCodes: ["77414"],
    descriptions: [], photos: ["https://example.com/a.jpg"] };
  for (const suffix of [" - 77414", " (77414)", "-77414"]) {
    const item = { title: "Mouse Pad Fortrek Speed MPG101 Preto" + suffix, barcode, vendor: "Fortrek" };
    const accepted = validateGallery(gallery, item, true);
    assert.equal(accepted.referenceConfirmed, true, suffix);
    assert.equal(accepted.variantPending, false, suffix);
    assert.throws(() => validateGallery({ ...gallery, explicitCodes: ["77415"] }, item, true), /77414.*77415/, suffix);
  }
});

test("Fortrek aceita MPG101 com código 77414 e rejeita código alheio", () => {
  const item = { title: "Mouse Pad Fortrek Speed MPG101 Preto - 77414", vendor: "Fortrek" };
  const gallery = { url: "https://loja.fortrek.com.br/mouse-pad-fortrek-qa", source: "Fortrek",
    title: "Mouse Pad Fortrek Speed MPG101 Preto", explicitCodes: ["77414"], descriptions: [], photos: ["https://example.com/a.jpg"] };
  assert.equal(validateGallery(gallery, item, true).referenceConfirmed, true);
  assert.throws(() => validateGallery({ ...gallery, explicitCodes: ["77415"], descriptions: ["Acessório compatível com 77414"] }, item, true), /77415/);
  const withBarcode = { ...item, barcode: "7898554607362" };
  assert.equal(validateGallery({ ...gallery, barcode: withBarcode.barcode }, withBarcode, true).referenceConfirmed, true);
  assert.throws(() => validateGallery({ ...gallery, barcode: withBarcode.barcode, explicitCodes: ["77415"] }, withBarcode, true),
    /77414.*77415/);
});

test("PCYes usa PMGZ49C24 para identificar somente a variante preta de 49 polegadas e 240 Hz", () => {
  const item = { title: 'Monitor PCYes 49" Z49C 240Hz preto - PMGZ49C24', vendor: "PCYes",
    description: "PCYes Black Vulcan PMGZ49C240BV" };
  const gallery = { url: "https://www.pcyes.com.br/monitor-gamer-pcyes-z-max-z-49-c-49-curvo-dqhd-240-hz-0-1-ms-hdmi-dp-usb-c-has-speaker-freesync-black-vulcan-pmgz-49-c-240-bv",
    source: "PCYes", title: 'Monitor PCYes 49" Z49C 240Hz Black Vulcan', explicitCodes: [], descriptions: [], photos: ["https://example.com/a.jpg"] };
  assert.equal(validateGallery(gallery, item, true).variantPending, false);
  assert.equal(validateGallery(gallery, { ...item, description: "" }, true).variantPending, false);
  assert.throws(() => validateGallery({ ...gallery, title: gallery.title.replace("240Hz", "120Hz") }, { ...item, description: "" }, true), /240 Hz/);
  assert.throws(() => validateGallery({ ...gallery, title: gallery.title.replace("Black Vulcan", "White Ghost") }, item, true), /preto/);
  assert.throws(() => validateGallery({ ...gallery, title: gallery.title.replace("240Hz", "120Hz") }, item, true), /240 Hz/);
});

test("MP300G em marketplace mantém pendente a escolha de cor ausente no cadastro", () => {
  const item = { title: "Mini Processador Black+Decker MP300G 127V", vendor: "Black+Decker" };
  const gallery = { url: "https://www.amazon.com.br/dp/B000000001", source: "Amazon",
    title: "Mini Processador Black+Decker MP300G 127V Preto", explicitCodes: [], descriptions: [], photos: ["https://example.com/preto.jpg"] };
  assert.equal(validateGallery(gallery, item, true).variantPending, true);
  assert.ok(validateGallery({ ...gallery, title: gallery.title.replace("Preto", "Cinza") }, item, true).variantPending);
  assert.throws(() => validateGallery(gallery, { ...item, title: item.title + " cinza" }, true), /cor/);
});

test("MP300G com duas cores permanece pendente mesmo com EAN igual até vincular as fotos à cor", () => {
  const item = { title: "Mini Processador Black+Decker MP300G 127V preto", barcode: "7896525060345" };
  const page = { url: "https://www.amazon.com.br/dp/B000000001", source: "Amazon",
    barcode: item.barcode, explicitCodes: [], descriptions: [], photos: ["https://example.com/foto.jpg"] };
  for (const colors of ["Preto ou Cinza", "Cinza ou Preto"]) {
    const gallery = { ...page, title: "Mini Processador Black+Decker MP300G 127V " + colors };
    assert.equal(validateGallery(gallery, item, true).variantPending, true);
    assert.equal(validateGallery({ ...gallery, selectedVariantColor: "Preto" }, item, true).variantPending, true);
    assert.equal(validateGallery({ ...gallery, variantPhotosBound: true, selectedVariantColor: "Preto" }, item, true).variantPending, false);
    assert.throws(() => validateGallery({ ...gallery, variantPhotosBound: true, selectedVariantColor: "Cinza" }, item, true), /cor/i);
  }
});

test("verificação de atualização compara versões e falha silenciosamente offline", async () => {
  assert.ok(compareVersions("0.7.16", "0.7.15") > 0);
  assert.equal(compareVersions("0.7.15", "0.7.15"), 0);
  assert.ok(compareVersions("0.7.14", "0.7.15") < 0);
  assert.equal(extensionsPageUrl("Mozilla/5.0 OPR/114.0"), "opera://extensions");
  assert.equal(extensionsPageUrl("Mozilla/5.0 Edg/130.0"), "edge://extensions");
  assert.equal(extensionsPageUrl("Mozilla/5.0 Chrome/130.0"), "chrome://extensions");

  const newer = await checkForUpdate({
    currentVersion: "0.7.15",
    fetchImpl: async () => Response.json({ version: "0.7.16", notes: "Correções." }),
  });
  assert.deepEqual(newer, { available: true, version: "0.7.16", notes: "Correções." });

  const same = await checkForUpdate({
    currentVersion: "0.7.15",
    fetchImpl: async () => Response.json({ version: "0.7.15", notes: "Atual." }),
  });
  assert.deepEqual(same, { available: false });

  const offline = await checkForUpdate({
    currentVersion: "0.7.15",
    fetchImpl: async () => { throw new Error("offline"); },
  });
  assert.deepEqual(offline, { available: false });
});
