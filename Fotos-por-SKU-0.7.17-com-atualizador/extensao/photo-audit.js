const auditedSkus = new Set(["57877", "58484", "58389", "58390"]);
const symaFiles = "/s/files/1/0719/1845/2902/files/";

export function auditedPhotoSku(sku) {
  return auditedSkus.has(sku);
}

export function photoIdentityReview(sku) {
  if (sku === "57877") return "Confira o MX Master 3S Bluetooth grafite 910-007502. Esta edição não inclui cabo USB-C nem receptor Logi Bolt.";
  if (sku === "58484") return "Confira o Round5 Stinger preto R5-STINGER-B-2302. O chassi Micro-ATX tem quatro slots PCI e inclui três ventoinhas. A auditoria encontrou imagens misturadas com um chassi ATX de sete slots.";
  return "";
}

export function packageContentWarning(catalog, source) {
  const accessories = [
    ["cabo USB", "cabo\\s+usb(?:[- ]?[ac])?"],
    ["receptor USB", "receptor\\s+(?:usb|logi\\s+bolt)"],
    ["carregador", "carregador"],
    ["braço articulado", "bra[çc]o\\s+articulado"],
    ["ventoinhas", "ventoinhas?"]
  ];
  const conflicting = accessories.filter(([, name]) => {
    const excluded = new RegExp(`\\b(?:n[aã]o\\s+(?:inclui|acompanha)|vendid[oa]s?\\s+separadamente)\\b[^.;\\n]{0,100}\\b${name}\\b|\\b${name}\\b\\s+(?:n[aã]o\\s+inclus[oa]|vendid[oa]\\s+separadamente)`, "i");
    const included = new RegExp(`\\b(?:inclui|acompanha|conte[uú]do da (?:caixa|embalagem))\\b[^.;\\n]{0,120}\\b${name}\\b`, "i");
    const inclusion = text => !excluded.test(text) && included.test(text);
    return (excluded.test(catalog) && inclusion(source)) || (excluded.test(source) && inclusion(catalog));
  }).map(([label]) => label);
  return conflicting.length ? `Divergência no conteúdo da caixa entre o Shopify e a fonte. Confira ${conflicting.join(", ")}.` : "";
}

export function auditedSourceConflict(item, gallery) {
  const review = photoIdentityReview(item.sku);
  if (!review) return "";
  const catalog = [item.title, item.variant, item.description].join(" ");
  const identity = [gallery.title, gallery.model, ...(gallery.explicitCodes || []), gallery.selectedVariantColor].join(" ");
  const expected = item.sku === "57877" ? "910-007502" : "R5-STINGER-B-2302";
  const otherReference = item.sku === "57877" ? /\b910-\d{6}\b/g : /\bR5-STINGER-[\w-]+\b/gi;
  if (!catalog.toUpperCase().includes(expected) || !identity.toUpperCase().includes(expected) ||
      [...identity.matchAll(otherReference)].some(([ref]) => ref.toUpperCase() !== expected) ||
      /\b(?:branc[ao]|white|rosa|pink)\b/i.test(identity)) return review;
  if (item.sku === "57877" && [identity, ...(gallery.descriptions || [])].some(text =>
      /\b(?:inclui|acompanha|inclus[oa]s?|conte[uú]do da (?:caixa|embalagem))\s*:?[^.;\n]{0,140}\b(?:cabo\s+usb|receptor\s+(?:usb|logi bolt))/i.test(
        text.replace(/\bn[aã]o\s+(?:inclui|acompanha)\b[^.;\n]*/gi, "")))) return review;
  if (item.sku === "58484" && [identity, ...(gallery.descriptions || [])].some(text =>
      /\b(?:mid[\s-]*tower|7\s+slots\s+(?:de\s+expans[aã]o\s+)?PCI)\b/i.test(text))) return review;
  return "";
}

function knownFile(value) {
  if (typeof value !== "string" || !value.startsWith("https://cdn.shopify.com/")) return "";
  const url = new URL(value);
  if (url.hostname === "cdn.shopify.com" && url.pathname.startsWith(symaFiles)) return url.pathname.slice(symaFiles.length);
  return "";
}

export function auditedPhotoNotes(sku, url) {
  const file = knownFile(url);
  if (sku === "57877" && file === "57877_07_5f1a0ce61b.jpg") return ["Conteúdo da caixa de outra edição. A arte mostra cabo USB-C e receptor Logi Bolt."];
  if (sku === "57877" && file === "57877_04_c835cfe470.jpg") return ["A auditoria detectou artefatos de compressão JPEG."];
  if (sku === "58484" && /^58484_(?:0[7-9]|1[0-3])\.jpg$/.test(file)) {
    return [file === "58484_13.jpg" ? "A arte de dimensões pertence ao chassi ATX maior." :
      "A imagem mostra o chassi ATX maior, com sete slots PCI, incompatível com o Stinger de quatro slots."];
  }
  if (sku === "58389" && ["foto_1796915441638.jpg", "foto_1796915442466.jpg"].includes(file)) {
    return ["Vista muito semelhante à outra foto do suporte. Confira se o ângulo acrescenta algum detalhe."];
  }
  if (sku === "58390" && file === "foto_1796915452441.jpg") {
    return ["Origem 964 × 965 com fundo escuro. O painel I/O também aparece na foto de fundo branco."];
  }
  if (sku === "58390" && ["foto_1796915447915.jpg", "foto_1796915451305.jpg"].includes(file)) {
    return ["O JPEG auditado ultrapassava 100 KB. Confira a compressão no arquivo final."];
  }
  return [];
}

export function isAuditedWrongPhoto(sku, url) {
  const file = knownFile(url);
  return sku === "57877" && file === "57877_07_5f1a0ce61b.jpg" ||
    sku === "58484" && /^58484_(?:0[7-9]|1[0-3])\.jpg$/.test(file);
}

export function auditedPhotoDuplicate(sku, url, candidates) {
  // Mesma vista com outra iluminação RGB ou pequena rotação do rotor.
  const views = {
    "58752": ["957218", "1797346727", "1797346724"],
    "58749": ["1003506", "1797346723", "1797346722"],
    "58756": ["1069015", "1797346725", "1797346724"]
  };
  const view = views[sku];
  if (view && url.startsWith("https://images.kabum.com.br/produtos/fotos/sync_mirakl/" + view[0] + "/") &&
      url.endsWith("_" + view[1] + ".jpg")) {
    const preferred = url.replace("_" + view[1] + ".jpg", "_" + view[2] + ".jpg");
    if (candidates.includes(preferred)) return preferred;
  }
  const file = knownFile(url);
  const preferred = sku === "58389" && file === "foto_1796915443301.jpg" ? "foto_1796915439670.jpg" :
    sku === "58390" && file === "foto_1796915452441.jpg" ? "foto_1796915449171.jpg" :
    sku === "58584" && file === "58584_02_1.jpg" ? "58584_01_1.jpg" : "";
  return preferred ? candidates.find(candidate => knownFile(candidate) === preferred) : undefined;
}

export function keepAuditedSimilarViews(sku, first, second) {
  if (sku !== "58389") return false;
  const views = [knownFile(first), knownFile(second)];
  return views.includes("foto_1796915441638.jpg") && views.includes("foto_1796915442466.jpg");
}
