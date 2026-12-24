import assert from "node:assert/strict";
import test from "node:test";
import { capacityAssessment, checkPhotoVariant, evaluateMatch, productReference, variantConflict } from "./extensao/matching.js";
import { validateGallery } from "./extensao/sources.js";

test("galerias de console exigem edição e página conferidas", () => {
  for (const [barcode, title, id, offered] of [
    ["196388591015", "Controle Xbox Ice Breaker EP2-29571", "1030028", "Controle Microsoft Ice Breaker para Xbox"],
    ["196388590995", "Controle Xbox Storm Breaker EP2-40576", "1030027", "Controle Microsoft Storm Breaker para Xbox"],
    ["711719587910", "Headset Sony PS5 Pulse Elite Midnight Black", "697723", "Headset Sony PS5 Pulse Elite Midnight Black"]
  ]) {
    const item = { title, barcode };
    const g = { title: offered, source: "KaBuM", url: "https://www.kabum.com.br/produto/" + id,
      photos: ["https://images.kabum.com.br/a.jpg"], descriptions: [], explicitCodes: [] };
    assert.equal(validateGallery(g, item, true).reviewedModel, true);
    assert.throws(() => validateGallery({ ...g, url: g.url + "8" }, item, true));
    assert.throws(() => validateGallery({ ...g, barcode: "711719588276" }, item, true));
  }
  assert.match(checkPhotoVariant({title:"Controle Xbox Storm Breaker"}, {title:"Controle Xbox Deep Pink EP2-40576"}).conflict, /edição/);
  assert.match(checkPhotoVariant({title:"Headset Sony Pulse Elite"}, {title:"Headset Pulse 3D"}).conflict, /Elite/);
  assert.match(checkPhotoVariant({title:"Headset Sony Pulse Elite"}, {title:"Almofadas para Pulse Elite"}).conflict, /almofadas/);
  assert.match(checkPhotoVariant({title:"Controle Xbox Forza Horizon EP2-42280"}, {title:"Xbox Forza Horizon 5"}).conflict, /edição/);
});

test("Portal preto mantém só o produto, sem o PS5, e Forza exige a edição 6", () => {
  const portal = {title:"Sony Portal Midnight Black", barcode:"711719588276"};
  const photos = [115,116,117,118,119,120].map(n => "https://images.kabum.com.br/portal_1736940" + n + "_gg.jpg");
  const page = {title:"PlayStation Portal Reprodutor Remoto Midnight Black", source:"KaBuM",
    url:"https://www.kabum.com.br/produto/697721", photos, explicitCodes:[], descriptions:[]};
  assert.deepEqual(validateGallery(page, portal, true).photos, photos.slice(0,3));
  const xbox = {title:"Controle Xbox Forza Horizon Edição Limitada EP2-42280", barcode:"196388601073"};
  const forza = {...page, source:"Amazon", url:"https://www.amazon.com.br/dp/B0H8Q974PL", title:"Controle Xbox Forza Horizon 6"};
  assert.ok(validateGallery(forza, xbox, true).reviewedModel);
  assert.throws(() => validateGallery({...forza,title:"Controle Xbox Forza Horizon 5"}, xbox, true));
});

test("referências truncadas usam apenas o código completo compatível da descrição", () => {
  for (const [part, full] of [["912-V3", "912-V397-1008"], ["PVPCR30508GB128", "PVPCR30508GB128B2F"],
    ["ARGBSF3", "ARGBSF3360BR"], ["R5-WC-EURUS-240B-223", "R5-WC-EURUS-240B-2230"]]) {
    const item = { title: "Produto - " + part, description: "Produto - " + full };
    assert.equal(productReference(item), full);
    assert.notEqual(productReference({ ...item, title: "Outra peça - 912-V9" }), full);
  }
});

test("taxa de transferência não é capacidade e VRAM divergente continua bloqueada", () => {
  assert.deepEqual(capacityAssessment("Cartão de memória 32GB", "Cartão micro SD 32GB 100MB/s"),
    { conflict: false, missing: false });
  assert.deepEqual(capacityAssessment("Placa de vídeo 12GB RTX 3060", "RTX 3060 12GB GDDR6"),
    { conflict: false, missing: false });
  assert.equal(capacityAssessment("Placa de vídeo 12GB RTX 3060", "RTX 3060 8GB GDDR6").conflict, true);
});

test("pilhas Vinik distinguem duas e quatro unidades com motivo explícito", () => {
  const item = { title: "Pilha Vinik AA C/4 VP2AB4A", vendor: "Vinik" };
  const other = { title: "Vinik Pilha Alcalina AA Blister C/2 - VP2AB2A" };
  assert.match(checkPhotoVariant(item, other).conflict, /4 pilhas.*2 pilhas/);
  assert.equal(variantConflict(item.title, other.title), true);
  assert.equal(checkPhotoVariant(item, { title: "Vinik Pilha AA C/4 VP2AB4A" }).conflict, undefined);
});

const cases = [
  ["58756", "Round5", "COOLER FAN ROUND5 JETTA REVERSE BLACK 120MM",
    "FAN ROUND5 NORDWIND PWM ARGB 120MM BOX (Forward Black)",
    "Cooler Para Gabinete Round5 Jetta Reverse Black 120mm PWM ARGB"],
  ["58755", "Round5", "COOLER FAN ROUND5 JETTA FORWARD BLACK 120MM",
    "FAN ROUND5 NORDWIND PWM ARGB 120MM BOX (Forward Black)",
    "Cooler Round5 Jetta Forward 120mm Preto"],
  ["58754", "Round5", "COOLER FAN ROUND5 JETTA FORWARD WHITE 120MM",
    "FAN ROUND5 AURORA PWM ARGB 120MM BOX (Forward White)",
    "Cooler Round5 Jetta Forward 120mm Branco"],
  ["58753", "Round5", "COOLER FAN ROUND5 SIROCO REVERSE BLACK 120MM",
    "FAN ROUND5 NORDWIND PWM ARGB 120MM BOX (Reverse Black)",
    "Fan Round5 Siroco Reverse Preto 120mm"],
  ["58752", "Round5", "COOLER FAN ROUND5 SIROCO FOWARD BLACK 120MM",
    "FAN ROUND5 NORDWIND PWM ARGB 120MM BOX (Forward Black)",
    "Fan Round5 Siroco Forward Black 120mm"],
  ["58751", "Round5", "PASTA TÉRMICA ROUND5 CONDUCTA 16,8 W/MK - 2,0G",
    "Pasta Térmica Round5 Conducta, 4g, 16.8w/m-k, Cinza",
    "Pasta Térmica Round5 Conducta, 2g, 16.8w/m-k"],
  ["58750", "Round5", "PASTA TÉRMICA ROUND5 CONDUCTA 13,8 W/MK - 1,5G",
    "Pasta Térmica Round5 Conducta, 1.5g, 16.8w/m-k, Cinza",
    "Pasta Térmica Round5 Conducta, 1.5g, 13.8w/m-k"],
  ["58587", "MD9", "CABO HDMI M X M 5,0 MTS 2.0 4K MD9 - 7510",
    "Cabo de porta de carregamento DC in Power Jack para Dell VOSTRO 7510 INSPIRON 7510",
    "Cabo HDMI MD9 2.0 4K 5 Metros 7510"],
  ["58019", "JBL", "FONE DE OUVIDO BLUETOOTH JBL TUNE 730BT PRETO",
    "Fone de Ouvido JBL, Headphone Bluetooth, Tune 720BT (Preto)",
    "Fone Bluetooth JBL Tune 730 BT Preto"]
];

for (const [sku, vendor, title, wrong, correct] of cases) {
  test(`SKU ${sku}: fonte incorreta é rejeitada e variante correspondente aceita`, () => {
    const item = { sku, vendor, title };
    const candidate = (title) => ({
      title, brand: vendor, url: "https://www.amazon.com.br/dp/B000000001",
      source: "Amazon", descriptions: [], explicitCodes: [], photos: ["photo"]
    });
    const bad = candidate(wrong);
    const good = candidate(correct);
    assert.ok(productReference(item));
    assert.ok(checkPhotoVariant(item, bad).conflict);
    assert.equal(variantConflict(title, wrong), true);
    assert.equal(evaluateMatch(item, bad), null);
    assert.equal(evaluateMatch(item, bad, { discovery: true }), null);
    assert.throws(() => validateGallery(bad, item, true), { name: "ProductMismatchError" });
    assert.equal(checkPhotoVariant(item, good).conflict, undefined);
    assert.equal(variantConflict(title, correct), false);
    assert.ok(evaluateMatch(item, good));
    assert.equal(validateGallery(good, item, true).identityConflict, false);
  });
}

test("SKU 58754: aceita a galeria KaBuM 1003495 revisada e rejeita variante divergente", () => {
  const item = {
    sku: "58754",
    vendor: "ROUND5",
    barcode: "7898742251735",
    title: "COOLER FAN ROUND5 JETTA FORWARD WHITE 120MM"
  };
  const kabum = {
    title: "Cooler Para Gabinete Round5 Jetta White, ARGB, 120mm, Pwm, Branco, R5-jetta-fw-w-2239",
    brand: "ROUND5",
    url: "https://www.kabum.com.br/produto/1003495",
    source: "KaBuM",
    explicitCodes: ["R5-JETTA-FW-W-2239"],
    descriptions: ["• Marca: Round5 • Modelo: Jetta FW White (R5-JETTA-FW-W-2239) • Cor do Acabamento: Branco (White)"],
    photos: ["p1", "p2", "p3", "p4"]
  };
  const validated = validateGallery(kabum, item, true);
  assert.equal(validated.identityConflict, false);
  assert.equal(validated.reviewedModel, true);
  assert.equal(validated.photos.length, 4);
  assert.throws(() => validateGallery({
    ...kabum,
    title: "Cooler Para Gabinete Round5 Jetta Reverse Black, ARGB, 120mm, Pwm, Preto, R5-jetta-rv-b-2240",
    explicitCodes: ["R5-JETTA-RV-B-2240"]
  }, item, true), { name: "ProductMismatchError" });
});

test("SKU 49086: aceita as fotos da galeria KaBuM 538367 sem conflito de referência", () => {
  const item = {
    sku: "49086",
    vendor: "HIKVISION",
    barcode: "6931847199579",
    title: "SWITCH HIKVISION 16 PORTAS 10/100 POE DS-3E1318P-EI/M"
  };
  const kabum = {
    title: "Switch Hikvision Metalico Ds-3e1318p-ei/m,  16 Portas, Poe  Fast Ethernet",
    brand: "Hikvision",
    url: "https://www.kabum.com.br/produto/538367",
    source: "KaBuM",
    explicitCodes: [],
    descriptions: ["Switch poe inteligente fast ethernet de 16 portas"],
    photos: ["p1", "p2", "p3", "p4", "p5"]
  };
  const validated = validateGallery(kabum, item, true);
  assert.equal(validated.identityConflict, false);
  assert.equal(validated.referenceConfirmed, true);
  assert.equal(validated.photos.length, 5);
});

test("Round5: fonte sem sentido de fluxo ou genérica de múltiplas variantes exige revisão", () => {
  const item = { title: "COOLER FAN ROUND5 JETTA REVERSE BLACK 120MM", vendor: "Round5" };
  for (const title of [
    "Cooler Round5 Jetta Preto 120mm",
    "Cooler Round5 Jetta Reverse Forward Preto 120mm",
    "Cooler Round5 Reverse Preto 120mm",
    "Cooler Round5 Jetta Reverse White/Black 120mm",
    "Cooler Round5 Jetta Reverse 120mm"
  ]) {
    assert.ok(checkPhotoVariant(item, { title }).conflict);
    assert.equal(evaluateMatch(item, { title }), null);
  }
});
test("Ice Breaker não combina a capa branca do Mercado Livre mesmo com EP2-29571 e EAN", () => {
  const item = {sku:"58699", title:"Controle Xbox Ice Breaker Edição Limitada - EP2-29571",
    vendor:"Microsoft", barcode:"196388591015"};
  const gallery = {title:"Controle joystick sem fio Microsoft Xbox EP2-29571 Xbox Series branco",
    source:"Mercado Livre", url:"https://www.mercadolivre.com.br/p/MLB12345678",
    model:"EP2-29571", explicitCodes:["EP2-29571"], descriptions:[], barcode:item.barcode,
    photos:["https://http2.mlstatic.com/D_NQ_NP_667293-MLA95089199470_102025-OO.png"]};
  assert.throws(() => validateGallery(gallery, item, true, true), /Ice Breaker/);
  assert.equal(validateGallery(gallery, item).identityConflict, true);
  assert.equal(validateGallery({...gallery, title:gallery.title.replace("branco","Ice Breaker azul")}, item, true).identityConflict, false);
});
