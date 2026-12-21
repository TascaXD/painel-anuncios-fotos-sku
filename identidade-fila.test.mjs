import assert from "node:assert/strict";
import test from "node:test";
import { capacityAssessment, checkPhotoVariant, evaluateMatch, productReference, variantConflict } from "./extensao/matching.js";
import { validateGallery } from "./extensao/sources.js";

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
