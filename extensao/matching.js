const accents = (text) => String(text || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const normalize = (text) => accents(text).replace(/\bribon\b/g, "ribbon").replace(/[^a-z0-9]+/g, " ").trim();
const stopWords = new Set("para com sem por dos das uma um de do da e the with for novo produto original modelo referencia ref series serie polegadas".split(" "));
const accessories = new Set("capa pelicula adesivo bolsa reposicao reparo carcaça carcaca suporte adaptador case shell skin cover bateria cabo".split(" "));
const colorGroups = [
  ["preto", "preta", "black"], ["branco", "branca", "white"], ["azul", "blue"],
  ["vermelho", "vermelha", "red"], ["roxo", "roxa", "purple"], ["verde", "green"],
  ["rosa", "pink"], ["cinza", "gray", "grey"]
];
const codeKey = (text) => normalize(text).replaceAll(" ", "");
const ignoredCodes = /^(?:abnt\d*|cat[5-8][ae]?|rj\d+|lszh|fullhd|\d{3,4}[pi]|ddr[345]|usb\d+|wifi[4567]|gen\d+|hdmi\d*|sata\d*|pcie\d*|bt\d+|ip\d+|rgb\d*|round5|\d+x\d+(?:mm|cm|m)?)$/i;
const brands = {
  HP: /\b(?:hp|hewlett packard)\b/, Lenovo: /\blenovo\b/, Fortrek: /\bfortrek\b/, Redragon: /\bredragon\b/,
  Furukawa: /\b(?:furukawa|soho\s*plus)\b/, Intelbras: /\bintelbras\b/, Fujifilm: /\b(?:fujifilm|instax)\b/,
  Creative: /\bcreative\b/, Samsung: /\bsamsung\b/, LG: /\blg\b/, BenQ: /\bbenq\b/, Gigabyte: /\bgigabyte\b/,
  DeepCool: /\bdeep\s*cool\b/, 'Cooler Master': /\bcooler\s*master\b/, Zebra: /\bzebra\b/,
  Brinox: /\bbrinox\b/, Tramontina: /\btramontina\b/, Mallory: /\bmallory\b/, Fibracem: /\bfibracem\b/,
  MD9: /\bmd9\b/, PowerA: /\bpower\s*a\b/, 'Lian Li': /\blian\s*li\b/, Sandisk: /\bsan\s*disk\b/,
  BringIT: /\bbring\s*it\b/, Vinik: /\bvinik\b/, Maxprint: /\bmax\s*print\b/, Panasonic: /\bpanasonic\b/,
  Gshield: /\bg\s*shield\b/, "3M": /\b3m\b/, Epson: /\bepson\b/, Canon: /\bcanon\b/, Elgin: /\belgin\b/, Logitech: /\blogitech\b/,
  Round5: /\bround\s*5\b/, JBL: /\bjbl\b/, Dell: /\bdell\b/
};

const round5Family = /\b(jetta|siroco|nordwind|aurora|conducta|eurus|zephyro)\b/;
const round5Direction = /\b(reverse|rv|forward|foward|fw)\b/g;

function specificVariantConflict(expected, actual, requireEvidence = false) {
  const wanted = normalize(expected);
  const offered = normalize(actual);
  if (/\bpulse elite\b/.test(wanted) && /\b(?:almofadas?|earpads?)\b/.test(offered) && !/\bcom almofadas?\b/.test(offered))
    return "O anúncio é de almofadas para o headset.";
  if (/\bpulse elite\b/.test(wanted) && /\bpulse (?:3d|explore)\b/.test(offered))
    return "O cadastro pede Pulse Elite. Este anúncio é de outro modelo Pulse.";
  const edition = wanted.match(/\b(?:ice breaker|storm breaker|forza horizon)\b/)?.[0];
  if (edition === "ice breaker" && /\bxbox\b/.test(wanted) && /\b(?:branc[oa]|white|cinza|gr[ae]y)\b/.test(offered) &&
      !/\b(?:azul|blue|turquesa)\b/.test(offered))
    return "O Ice Breaker é azul. A cor anunciada não corresponde à edição.";
  if (edition && /\bxbox\b/.test(wanted) && (/\b(?:ice breaker|storm breaker|deep pink|forza horizon)\b/.test(offered) &&
      !offered.includes(edition) || edition === "forza horizon" && /ep2 42280/.test(wanted) && /forza horizon [1-5]\b/.test(offered)))
    return "A edição do controle Xbox é diferente da cadastrada.";
  const batteryPack = value => value.match(/\bvp2ab([24])a\b/i)?.[1];
  if (batteryPack(wanted) && batteryPack(offered) && batteryPack(wanted) !== batteryPack(offered))
    return `O cadastro pede ${batteryPack(wanted)} pilhas (VP2AB${batteryPack(wanted)}A). Este anúncio é de ${batteryPack(offered)} pilhas (VP2AB${batteryPack(offered)}A).`;
  const match = (value, expression) => [...new Set([...value.matchAll(expression)].map((result) => result[1]))];
  const differs = (first, second) => first.length === 1 &&
    ((second.length > 0 && (second.length !== 1 || second[0] !== first[0])) || (requireEvidence && !second.length));
  const family = wanted.match(round5Family)?.[1];
  if (/\bround\s*5\b/.test(wanted) && family) {
    const actualFamilies = match(offered, new RegExp(round5Family.source, "g"));
    if (differs([family], actualFamilies)) return "A fonte não confirma a linha de produto Round5 do cadastro.";
    const directions = (title) => [...new Set(match(title, round5Direction).map((direction) =>
      /^(reverse|rv)$/.test(direction) ? "reverse" : "forward"))];
    if (differs(directions(wanted), directions(offered))) return "A fonte não confirma o sentido de fluxo de ar Round5 do cadastro.";
    const colors = (title) => colorGroups.filter((group) => group.some((color) =>
      title.split(" ").includes(color))).map((group) => group[0]);
    if (differs(colors(wanted), colors(offered))) return "A fonte não confirma a cor Round5 do cadastro.";
    if (family === "conducta") {
      const grams = (title) => [...new Set(match(accents(title), /\b(\d+(?:[.,]\d+)?)\s*g\b/g).map((amount) => Number(amount.replace(",", "."))))];
      const conductivity = (title) => [...new Set(match(accents(title), /\b(\d+(?:[.,]\d+)?)\s*w\s*[/]\s*m\s*[-· ]?\s*k\b/g).map((amount) => Number(amount.replace(",", "."))))];
      if (differs(grams(expected), grams(actual))) return "A fonte não confirma o peso da pasta térmica Round5 Conducta.";
      if (differs(conductivity(expected), conductivity(actual))) return "A fonte não confirma a condutividade térmica Round5 Conducta.";
    }
  }
  if (/\bjbl\b/.test(wanted)) {
    const tune = (title) => match(title, /\btune\s*(\d{3,4})\s*bt\b/g);
    if (differs(tune(wanted), tune(offered))) return "A referência JBL Tune Bluetooth diverge do cadastro.";
  }
  if (/\bmd9\b/.test(wanted) && /\bcabo\b/.test(wanted) && /\bhdmi\b/.test(wanted) &&
    !/\b(?:conversor|adaptador|extensor)\b/.test(wanted) && !/\bhdmi\b/.test(offered) &&
    (requireEvidence || /\b(?:dc|power jack|carregamento|vostro|inspiron)\b/.test(offered))) {
    return "A fonte não confirma um cabo HDMI MD9.";
  }
  return "";
}

export const vinikHubBarcode = "7908020917779";

export function isVinikHub(item) {
  return /^vinik$/i.test(item.vendor || "") && sameBarcode(item.barcode, vinikHubBarcode) &&
    /^(?:HC-10|CP34224|34224)$/i.test(productReference(item) || "");
}

export function matchingBrand(item, candidate) {
  const vendor = normalize(item.vendor);
  const title = normalize(searchPhrase(item));
  const soldTitle = normalize(candidate.title).split(/\b(?:compativel com|compatible with|para impressora)\b/, 1)[0];
  const reported = normalize(candidate.brand);
  const expected = Object.values(brands).find((pattern) => pattern.test(vendor)) ||
    Object.values(brands).find((pattern) => pattern.test(title));
  if (expected) return expected.test(reported || soldTitle);
  return Boolean(vendor && (reported === vendor || (!reported && ` ${soldTitle} `.includes(` ${vendor} `))));
}

export function checkPhotoVariant(item, candidate) {
  const specificConflict = specificVariantConflict([item.vendor, searchPhrase(item)].filter(Boolean).join(" "), candidate.title, true);
  if (specificConflict) return { conflict: specificConflict };
  const expectedTitle = normalize(searchPhrase(item));
  const actualTitle = normalize(candidate.title);
  const expected = new Set(expectedTitle.split(" "));
  const actual = new Set(actualTitle.split(" "));
  const wantedColors = colorGroups.filter((group) => group.some((word) => expected.has(word)));
  const actualColors = colorGroups.filter((group) => group.some((word) => actual.has(word)));
  const connection = [/\b(?:com fio|wired)\b/, /\b(?:sem fio|wireless)\b/];
  const wantedConnection = connection.filter((pattern) => pattern.test(expectedTitle));
  const actualConnection = connection.filter((pattern) => pattern.test(actualTitle));
  const conflict = (first, second) => first.length && second.length && !first.some((value) => second.includes(value));
  if (conflict(wantedColors, actualColors)) return { conflict: "A cor informada na fonte diverge do cadastro do Shopify." };
  if (conflict(wantedConnection, actualConnection)) return { conflict: "A conexão informada na fonte diverge do cadastro do Shopify." };
  const voltage = (title) => [...title.matchAll(/\b(110|115|120|127|220|230|240)\s*v(?:olts?)?\b/gi)]
    .map((match) => Number(match[1]) < 200 ? "110-127" : "220-240");
  const wantedVoltage = voltage(expectedTitle);
  const actualVoltage = voltage(actualTitle);
  if (conflict(wantedVoltage, actualVoltage) && !/\b(?:bivolt|110 220|127 220)\b/.test(actualTitle)) {
    return { conflict: "A voltagem informada na fonte diverge do cadastro do Shopify." };
  }
  const option = titleTerms(item.variant, []);
  const missing = (wantedColors.length && !actualColors.length) || (wantedConnection.length && !actualConnection.length) ||
    (option.length && !/^(?:default title|t[ií]tulo padr[aã]o)$/i.test(item.variant) && !option.every((term) => actual.has(term)));
  return { missing: Boolean(missing) };
}

export function brandConflict(item, candidate) {
  const vendor = normalize(item.vendor);
  const title = normalize(searchPhrase(item));
  const reported = normalize(candidate.brand);
  const soldTitle = normalize(candidate.title).split(/\b(?:compativel com|compatible with|para impressora)\b/, 1)[0];
  const expected = Object.entries(brands).find(([, pattern]) => pattern.test(vendor)) ||
    Object.entries(brands).find(([, pattern]) => pattern.test(title));
  if (!expected) return false;
  const actual = Object.entries(brands).filter(([, pattern]) => pattern.test(reported));
  const evidence = actual.length ? actual : Object.entries(brands).filter(([, pattern]) => pattern.test(soldTitle));
  return evidence.length > 0 && !evidence.some(([name]) => name === expected[0]);
}

export function references(text) {
  const matches = String(text || "").match(/\b(?:\d{5,}[-/.]\d{2,}[a-z]?(?:-[a-z0-9]+)*|[a-z]{1,8}[a-z0-9-]*\d{2,}[a-z0-9]*(?:-[a-z0-9]{1,12})*|\d{2,}[a-z][a-z0-9]*\d[a-z0-9]*|\d{2,}[a-z]{1,5}-[a-z0-9]{2,}(?:-[a-z0-9]+)*|[a-z]{3,6}\d)\b/gi) || [];
  return [...new Map(matches.filter((match) => !ignoredCodes.test(codeKey(match))).map((match) => [codeKey(match), match])).values()]
    .sort((a, b) => Number(/^\d{5,}[-/.]/.test(b)) - Number(/^\d{5,}[-/.]/.test(a)));
}

export function includesReference(text, reference) {
  const code = codeKey(reference);
  if (!code) return false;
  const pieces = accents(text).split(/[^a-z0-9./-]+/).map(codeKey);
  return pieces.some((part, index) => part === code || [2, 3, 4].some((length) => pieces.slice(index, index + length).join("") === code));
}

function barcodes(value) {
  return (String(value || "").match(/\b(?:\d{8}|\d{12,14})\b/g) || []).map((code) => code.padStart(14, "0"));
}

export function searchBarcode(item) {
  const barcode = String(item.barcode || "").trim();
  const sku = String(item.sku || "");
  return /^(?:\d{8}|\d{12,14})$/.test(barcode) && (!/^\d+$/.test(sku) || Number(sku) !== Number(barcode)) ? barcode : "";
}

export function sameBarcode(first, second) {
  const offered = barcodes(second);
  return barcodes(first).some((code) => offered.includes(code));
}

export function barcodeConflict(expected, actual) {
  const wanted = barcodes(expected);
  const offered = barcodes(actual);
  return Boolean(wanted.length && offered.length && !wanted.some((code) => offered.includes(code)));
}

const capacityAmount = "(\\d+(?:[.,]\\d+)?)\\s*(tb|gb|mb)\\b(?!\\s*\\/\\s*s\\b)";
const capacityLabel = "(mem[oó]ria (?:ram|interna)|armazenamento(?: interno)?|ssd|nvme|hdd?|emmc|ufs|ram|(?:lp)?ddr[2-6]x?|(?:mem[oó]ria de v[ií]deo|vram|gddr[3-7]x?))";
const capacityPattern = new RegExp(`\\b(?:${capacityLabel}\\b\\s*(?:de\\s+|[:=]\\s*)?${capacityAmount}|${capacityAmount}(?:\\s+(?:de\\s+)?${capacityLabel}\\b)?)`, "gi");

function capacities(text) {
  const result = new Map();
  const normalized = String(text || "").replace(/\b1\s*[x×]\s*(?=\d+\s*(?:GB|TB)\b)/gi, "");
  for (const [, prefix, first, firstUnit, second, secondUnit, suffix] of normalized.matchAll(capacityPattern)) {
    const label = normalize(prefix || suffix);
    const group = !label ? "unknown" : /ram|ddr/.test(label) && !/vram|gddr/.test(label) ? "ram" :
      /vram|gddr|video/.test(label) ? "video" : "storage";
    const unit = (firstUnit || secondUnit).toLowerCase();
    const amount = Number((first || second).replace(",", ".")) * { tb: 1000, gb: 1, mb: .001 }[unit];
    if (!result.has(group)) result.set(group, new Set());
    result.get(group).add(amount);
  }
  return result;
}

export function conflictingRamDetails(expected, details) {
  if (!/^\s*mem[oó]ria\b/i.test(expected) && !/\bram\b/i.test(expected)) return false;
  const wanted = capacities(expected);
  const size = wanted.get("ram") || wanted.get("unknown");
  if (size?.size !== 1) return false;
  return details.some(detail => {
    if (!/\b(?:mem[oó]ria|ram|ddr[2-6]|capacidade)\b/i.test(detail)) return false;
    const offered = capacities(detail);
    return [...(offered.get("ram") || offered.get("unknown") || [])].some(value => !size.has(value));
  });
}

function flashDriveCapacity(expected, actual, details) {
  const amount = "(\\d+(?:[.,]\\d+)?)\\s*(TB|GB)\\b(?!\\s*[/⁄])";
  const sizes = matches => new Set([...matches].map(match =>
    Number(match[1].replace(",", ".")) * (/tb/i.test(match[2]) ? 1000 : 1)));
  const titleSizes = title => sizes(String(title || "").matchAll(new RegExp(`\\b${amount}`, "gi")));
  const wanted = titleSizes(expected);
  if (wanted.size !== 1) return null;

  const fields = details.flatMap(text => [...String(text || "").matchAll(new RegExp(
    `\\b(?:capacidade(?:\\s+(?:de\\s+)?armazenamento)?|armazenamento)\\s*[:=]?\\s*${amount}`, "gi"))]);
  const offered = new Set([...titleSizes(actual), ...sizes(fields)]);
  const evidence = [...new Set(fields.map(match => match[0]))].join(" · ");
  return { conflict: [...offered].some(size => !wanted.has(size)), missing: !offered.size,
    ...(evidence && { evidence }) };
}

export function capacityAssessment(expected, actual, technicalDetails = []) {
  const flashDrive = /\bpen\s*drive\b/i.test(expected) && flashDriveCapacity(expected, actual, technicalDetails);
  if (flashDrive) return flashDrive;
  const wanted = capacities(expected);
  const offered = capacities(actual);
  if (!wanted.size) return { conflict: false, missing: false };
  if ([...wanted.keys()].some((group) => group !== "unknown" && !offered.has(group))) {
    const additional = new Map();
    for (const detail of technicalDetails) {
      for (const [group, sizes] of capacities(detail)) {
        if (group === "unknown" || offered.has(group)) continue;
        const combined = additional.get(group) || new Set();
        for (const size of sizes) combined.add(size);
        additional.set(group, combined);
      }
    }
    for (const [group, sizes] of additional) offered.set(group, sizes);
  }
  if (/\bnotebook\b/i.test(expected) && wanted.size === 2 && wanted.has("storage") && wanted.get("unknown")?.size === 1) {
    wanted.set("ram", wanted.get("unknown"));
    wanted.delete("unknown");
  }
  let missing = false;
  for (const [group, sizes] of wanted) {
    const memoryModule = /^\s*mem[oó]ria\b/i.test(expected) && wanted.size === 1 && offered.size === 1 &&
      [group, offered.keys().next().value].every(key => key === "ram" || key === "unknown");
    const singleComponent = wanted.size === 1 && offered.size === 1 &&
      (/^\s*placa de v[ií]deo\b/i.test(expected) && /\b(?:rtx|gtx|radeon)\s*\d/i.test(actual) &&
        [group, offered.keys().next().value].every(key => key === "video" || key === "unknown") ||
      /^\s*cart[aã]o de mem[oó]ria\b/i.test(expected) && /\b(?:sd|microsd|cart[aã]o)\b/i.test(actual) &&
        [group, offered.keys().next().value].every(key => key === "storage" || key === "unknown"));
    const found = offered.get(group) || (memoryModule || singleComponent ? offered.values().next().value : undefined);
    if (group === "unknown" && (wanted.size > 1 || offered.size > 1 || sizes.size > 1 || found?.size > 1)) {
      if (!found || sizes.size !== found.size || [...sizes].some((size) => !found.has(size))) missing = true;
      continue;
    }
    if (!found) missing = true;
    else if (![...sizes].some((size) => found.has(size))) return { conflict: true, missing: false };
    else if (sizes.size !== found.size || [...sizes].some((size) => !found.has(size))) missing = true;
  }
  return { conflict: false, missing };
}

export function variantConflict(expected, actual) {
  if (specificVariantConflict(expected, actual)) return true;
  if (capacityAssessment(expected, actual).conflict) return true;
  const dimensionPairs = (title) => [...String(title).matchAll(/\b(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\s*[x×]\s*(\d+(?:[.,]\d+)?)(?:\s*(mm|cm|m))?\b/gi)]
    .map(([, width, widthUnit, height, heightUnit]) => ({
      width: Number(width.replace(",", ".")), height: Number(height.replace(",", ".")),
      widthUnit: (widthUnit || heightUnit)?.toLowerCase(), heightUnit: (heightUnit || widthUnit)?.toLowerCase()
    }));
  const requestedPairs = dimensionPairs(expected);
  const offeredPairs = dimensionPairs(actual);
  const millimetres = { mm: 1, cm: 10, m: 1000 };
  function sameDimensions(first, second) {
    if (first.widthUnit && second.widthUnit) {
      return Math.abs(first.width * millimetres[first.widthUnit] - second.width * millimetres[second.widthUnit]) < .01 &&
        Math.abs(first.height * millimetres[first.heightUnit] - second.height * millimetres[second.heightUnit]) < .01;
    }
    return [0.1, 1, 10].some((scale) =>
      Math.abs(first.width * scale - second.width) < .01 && Math.abs(first.height * scale - second.height) < .01);
  }
  if (requestedPairs.length && offeredPairs.length && !requestedPairs.some((pair) =>
    offeredPairs.some((other) => sameDimensions(pair, other)))) {
    return true;
  }
  const quantities = (title) => [...String(title).matchAll(/\b(\d+(?:[.,]\d+)?)\s*(mm|cm|mah|hz|w)\b/gi)]
    .map(([, size, unit]) => {
      const measure = unit.toLowerCase();
      const factor = measure === "cm" ? 10 : 1;
      const group = /^(mm|cm)$/.test(measure) ? "length" : measure;
      const value = measure === "mah" && /^\d{1,3}(?:[.,]\d{3})+$/.test(size) ? size.replace(/[.,]/g, "") : size.replace(",", ".");
      return [group, Number(value) * factor];
    });
  const wanted = quantities(expected);
  const offered = quantities(actual);
  return wanted.some(([group]) => offered.some(([unit]) => unit === group) &&
    !wanted.some(([unit, size]) => unit === group && offered.some(([other, value]) => other === group && value === size)));
}

export function searchPhrase(item) {
  return [item.title, item.variant].filter(Boolean).join(" ");
}

export function poweraPartNumber(text) {
  return String(text || "").match(/\b(?:[a-z]{4}\d{4}|\d{7})-\d{2}[a-z]?\b/i)?.[0]?.toUpperCase();
}

export function poweraPartFamily(code) {
  return code?.replace(/(?<=-\d{2})[CMRV]$/i, "").toUpperCase();
}

export function productReference(item) {
  const title = searchPhrase(item);
  const brandTitle = [item.vendor, title].join(" ");
  // O campo de título do ERP corta referências longas. Use só a primeira
  // linha da descrição, com prefixo coincidente e formato do fabricante.
  const opening = String(item.description || "").split(/\r?\n/, 1)[0].slice(0, 180);
  const partial = title.match(/\s[-–—]\s*((?:912-V|PVPCR|ARGBSF|R5-WC-)[\w-]+)$/i)?.[1];
  if (partial) {
    const complete = opening.match(/\b(?:912-V\d{3}-\d{3,4}|PVPCR\d+GB\d+B\dF|ARGBSF\d{4}BR|R5-WC-[A-Z]+-\d{3}[BW]-\d{4})\b/ig);
    if (complete?.length === 1 && complete[0].toUpperCase().startsWith(partial.toUpperCase())) return complete[0].toUpperCase();
  }
  const part = title.match(/\b(?:100-\d{9}BOX|DS-3E\d+P-EI\/M|VP2AB4A|SF\s*1821)\b/i)?.[0];
  if (part) return part.replace(/\s/g, "").toUpperCase();
  if (/\bjbl\b/i.test(brandTitle)) {
    const model = title.match(/\bTune\s*(\d{3,4})\s*BT\b/i)?.[1];
    if (model) return model + "BT";
  }
  if (/\blogitech\b/i.test(brandTitle) && /\bG512\b/i.test(title)) {
    const opening = String(item.description || "").slice(0, 180).split(/\r?\n/, 1)[0];
    const part = [title, opening].map(text => /\b920-\d{6}\b/.exec(text)?.[0]).find(Boolean);
    if (part) return part;
  }
  if (/\bfortrek\b/i.test(brandTitle)) {
    const model = item.title?.match(/(?:[-–—]\s*|\()(\d{5})\)?\s*$/)?.[1];
    if (model && !references(title).length) return model;
  }
  if (/\bhiksemi\b/i.test(brandTitle)) {
    const model = [title, item.description].map(text => /\b(HSC\d{3}[A-Z]\d{2}[A-Z]\d{1,2})[- ]?(\d{1,3}G)\b/i.exec(text || "")).find(Boolean);
    if (model) return model[1].toUpperCase() + "-" + model[2].toUpperCase();
  }
  if (/\bpower[\s-]?a\b/i.test(title)) {
    const listed = poweraPartNumber(title);
    const described = poweraPartNumber(String(item.description || "").slice(0, 115));
    if (listed || described) return listed || described;
  }
  if (/\bfax\b/i.test(title)) {
    const partNumber = title.match(/\s[-–—]\s+(\d{4}-\d{1,3})\s*$/)?.[1];
    if (partNumber) return partNumber;
  }
  if (/\blenovo\b/i.test(title) && /\bH500\s+Pro\b/i.test(title)) return "H500 Pro";
  const numericModel = title.match(/\s(?:[-–—]\s*)?(\d{7,10})$/)?.[1];
  if (numericModel) return numericModel;
  if (/\bmd9\b/i.test([item.vendor, title].join(" ")) && /\b(?:extensor|conversor|adaptador|cabo)\b/i.test(title)) {
    const model = item.title?.match(/(?:[-–—]\s*|\()(\d{4})\)?\s*$/)?.[1] ||
      (/\bextensor\s+hdmi\b/i.test(title) ? item.handle?.match(/-(\d{4})$/)?.[1] : "");
    if (model) return model;
  }
  if (/\belgin\b/i.test([item.vendor, title].join(" ")) && /\bbateria\b/i.test(title)) {
    const model = item.description?.match(/^\s*[^–—\n]{0,80}\bHT\d{2}\s+(\d{5})(?=\s*(?:[-–—;]|$))/i)?.[1];
    if (model) return model;
  }
  const suffix = title.split(/\s[-–—]\s*/).at(-1).trim();
  if (suffix !== title && references(suffix).some((value) => codeKey(value) === codeKey(suffix))) return suffix;
  const fromTitle = references(title)[0];
  if (fromTitle) return fromTitle;
  if (/\bround\s*5\b/i.test(brandTitle)) {
    const family = normalize(title).match(round5Family)?.[1];
    if (family) return family.toUpperCase();
  }
  const labels = String(item.description || "").matchAll(/(?:^|[\n;]|\s)\s*(?:modelo|refer[eê]ncia|mpn|part number)\s*[:#-]\s*([a-z0-9][a-z0-9./-]*)/gi);
  const found = new Map();
  for (const [, value] of labels) {
    const code = references(value)[0] || (/^\d{4,10}$/.test(value) ? value : "");
    if (code) found.set(codeKey(code), code);
  }
  if (found.size === 1) return found.values().next().value;
  // Acer Aspire Go includes the full notebook model in the opening product description.
  if (!found.size && /\bacer\b.*\baspire go\b/i.test(title)) {
    return String(item.description || "").match(/^\s*(?:notebook\s+)?acer\s+aspire go\s+(?:\d{2}\s+)?(AG\d{2}-[A-Z0-9]{3,6}-[A-Z0-9]{3,6})\b/i)?.[1];
  }
  return undefined;
}

function titleTerms(text, models) {
  return [...new Set(normalize(text).split(" ").filter((word) => word.length >= 2 && /[a-z]/.test(word) &&
    !stopWords.has(word) && !models.some((model) => normalize(model).split(" ").includes(word))))];
}

export function evaluateMatch(item, candidate, { discovery = false } = {}) {
  const expectedTitle = searchPhrase(item);
  const models = references(expectedTitle);
  const expected = productReference(item);
  const title = candidate.title || "";
  const shown = [title, candidate.slug, candidate.model, candidate.barcode].filter(Boolean).join(" ");
  const code = Boolean(expected && includesReference(shown, expected));
  const ean = sameBarcode(item.barcode, candidate.barcode);
  const terms = titleTerms(expectedTitle, models);
  const actual = new Set(titleTerms(title, references(title)));
  const overlap = terms.filter((word) => actual.has(word)).length;
  const coverage = overlap / Math.max(terms.length, 1);
  const titleCompatible = coverage >= .6 && overlap >= 2;
  const expectedWords = new Set(normalize(expectedTitle).split(" "));
  const actualWords = new Set(normalize(title).split(" "));
  const soldTitle = normalize(title).split(/\b(?:para|compativel|for|compatible)\b/, 1)[0];
  const wrongAccessory = [...accessories].some((word) => !expectedWords.has(word) &&
    new RegExp("^(?:\\w+ )?" + word + "\\b").test(soldTitle));
  const expectedColors = colorGroups.filter((group) => group.some((word) => expectedWords.has(word)));
  const actualColors = colorGroups.filter((group) => group.some((word) => actualWords.has(word)));
  const wrongColor = expectedColors.length && actualColors.length && !actualColors.some((group) => expectedColors.includes(group));
  const variantMatches = titleTerms(item.variant, []).filter((word) => actualWords.has(word)).length;
  if (brandConflict(item, candidate)) return null;
  if (specificVariantConflict([item.vendor, expectedTitle].filter(Boolean).join(" "), title, !discovery)) return null;
  if (!discovery && (wrongAccessory || wrongColor || barcodeConflict(item.barcode, candidate.barcode) || variantConflict(expectedTitle, title))) return null;
  if (discovery && (ean || code)) {
    return { level: ean ? 3 : 2, score: coverage + variantMatches / 10, reason: "Referência a conferir na página" };
  }
  if (ean && (overlap || !terms.length)) return { level: 3, score: coverage + variantMatches / 10, reason: "EAN exato", titleCompatible };
  if (code && (overlap || !terms.length)) return { level: 2, score: coverage + variantMatches / 10, reason: `Referência ${expected}`, titleCompatible };
  const competing = references(title);
  if (!discovery && expected && (/^\d{5,}[-/.]/.test(expected) || competing.length)) return null;
  if (overlap < Math.min(3, terms.length) || coverage < (expected ? 0.75 : 0.6) || !overlap) return null;
  return { level: 1, score: coverage + variantMatches / 10, reason: "Título semelhante · confira a versão", titleCompatible };
}

export function rankCandidates(item, candidates) {
  return candidates.flatMap((candidate) => {
    const match = evaluateMatch(item, candidate, { discovery: true });
    return match ? [{ ...candidate, ...match }] : [];
  }).sort((a, b) => b.level - a.level ||
    (Math.abs(a.score - b.score) > .2 ? b.score - a.score : (a.priority ?? 99) - (b.priority ?? 99)) ||
    b.score - a.score);
}
