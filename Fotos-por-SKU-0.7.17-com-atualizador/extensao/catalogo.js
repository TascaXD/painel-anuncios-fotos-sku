import { barcodeConflict, checkPhotoVariant, includesReference, productReference, sameBarcode, searchPhrase, variantConflict } from "./matching.js";

function* csvRows(text) {
  text = text.replace(/^\uFEFF/, "");
  const fieldPattern = /(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r\n|\r|\n|$)/gy;
  let row = [];
  let position = 0;
  while (position < text.length || row.length) {
    fieldPattern.lastIndex = position;
    const field = fieldPattern.exec(text);
    if (!field) throw new Error("O CSV tem um campo com aspas inválidas. Use o arquivo original exportado pelo Shopify.");
    row.push(field[1] === undefined ? field[2] : field[1].replaceAll('""', '"'));
    position = fieldPattern.lastIndex;
    if (field[3] === ",") continue;
    if (row.some(Boolean)) yield row;
    row = [];
  }
}

function* catalogRows(text) {
  const rows = csvRows(text);
  const header = rows.next().value?.map((name) => name.trim().toLowerCase()) || [];
  const column = (...names) => header.findIndex((name) => names.includes(name));
  const titleColumn = column("title");
  const skuColumn = column("sku", "variant sku");
  const handleColumn = column("handle", "url handle");
  const barcodeColumn = column("barcodes", "barcode", "variant barcode", "variant barcodes");
  const descriptionColumn = column("description", "body (html)");
  const vendorColumn = column("vendor");
  const imageColumn = column("image src");
  const variantImageColumn = column("variant image");
  const options = [1, 2, 3].map((number) => column(`option${number} value`));
  if (titleColumn < 0 || skuColumn < 0 || handleColumn < 0) {
    throw new Error("Selecione um CSV de Produtos do Shopify com as colunas Handle, Title e SKU.");
  }

  for (const row of rows) {
    const value = (index) => row[index]?.trim() || "";
    yield {
      handle: value(handleColumn), title: value(titleColumn), sku: value(skuColumn), vendor: value(vendorColumn),
      description: value(descriptionColumn), descriptionHtml: header[descriptionColumn] === "body (html)",
      photo: value(imageColumn), variantPhoto: value(variantImageColumn),
      variant: options.map(value).filter((option) => option && option.toLowerCase() !== "default title").join(" / "),
      barcode: value(barcodeColumn).match(/(?:^|[:;])\s*(\d{8,14})(?=\s*(?:;|$))/)?.[1] || ""
    };
  }
}

export function buildCatalog(text) {
  const files = typeof text === "string" ? [{ text }] : text;
  const details = new Map();
  const variants = new Map();
  for (const file of files) {
    try {
      for (const row of catalogRows(file.text)) {
        const { handle, title, description, vendor, photo, sku, variant, barcode, variantPhoto } = row;
        const detail = details.get(handle) || { photos: [] };
        if (title) detail.title = title;
        if (description) {
          const separated = description.replace(/<br\s*\/?>|<\/(?:p|div|li|tr|h[1-6])>/gi, "\n");
          detail.description = (row.descriptionHtml ?
            new DOMParser().parseFromString(separated, "text/html").body.textContent : separated).trim().slice(0, 6000);
        }
        if (vendor) detail.vendor = vendor;
        if (/^https:\/\/cdn\.shopify\.com\//i.test(photo) && detail.photos.length < 4 && !detail.photos.includes(photo)) {
          detail.photos.push(photo);
        }
        if (handle) details.set(handle, detail);
        if (!sku) continue;
        const products = variants.get(sku) || [];
        products.push({ handle, title, variant, barcode, variantPhoto });
        variants.set(sku, products);
      }
    } catch (error) {
      throw file.name ? new Error(`${file.name} · ${error.message}`) : error;
    }
  }

  const entries = [];
  for (const [sku, products] of variants) {
    const candidates = new Map();
    for (const product of products) {
      const detail = details.get(product.handle);
      product.title ||= detail?.title || "";
      if (!product.title) continue;
      product.description = detail?.description || "";
      product.vendor = detail?.vendor || "";
      product.catalogPhotos = /^https:\/\/cdn\.shopify\.com\//i.test(product.variantPhoto) ? [product.variantPhoto] :
        product.variant ? [] : detail?.photos || [];
      delete product.variantPhoto;
      const key = productKey(product);
      const previous = candidates.get(key);
      candidates.set(key, previous ? mergeVariantRows(previous, product) : product);
    }
    if (candidates.size) entries.push([sku, [...candidates.values()]]);
  }
  if (!entries.length) throw new Error("O CSV não contém produtos com SKU e título. Exporte todos os produtos da loja.");
  return Object.fromEntries(entries);
}

export function productKey(product) {
  return JSON.stringify([product.handle || product.title, product.variant || ""]);
}

function mergeVariantRows(previous, incoming) {
  const barcodes = [...(previous.barcodeOptions || [previous.barcode]), ...(incoming.barcodeOptions || [incoming.barcode])]
    .filter(Boolean).sort((a, b) => a.length - b.length || a.localeCompare(b));
  const unique = [];
  for (const code of barcodes) {
    if (!unique.some((other) => other === code || sameBarcode(other, code))) unique.push(code);
  }
  const merged = { ...previous, barcode: unique.length === 1 ? unique[0] : "",
    catalogPhotos: [...new Set([...(previous.catalogPhotos || []), ...(incoming.catalogPhotos || [])])].slice(0, 4) };
  if (unique.length > 1) merged.barcodeOptions = unique;
  return merged;
}

export function mergeCatalogs(previous, additions) {
  const incomingBySku = new Map();
  for (const addition of additions) {
    for (const [sku, incoming] of Object.entries(addition)) {
      const matches = incomingBySku.get(sku) || new Map();
      for (const product of incoming) {
        const key = productKey(product);
        const existing = matches.get(key);
        matches.set(key, existing ? mergeVariantRows(existing, product) : product);
      }
      incomingBySku.set(sku, matches);
    }
  }
  const products = new Map(Object.entries(previous || {}));
  for (const [sku, incoming] of incomingBySku) {
    const matches = new Map((products.get(sku) || []).map((product) => [productKey(product), product]));
    for (const [key, product] of incoming) matches.set(key, product);
    products.set(sku, [...matches.values()]);
  }
  return Object.fromEntries(products);
}

export function applyCatalog(item, catalog) {
  if (item.titleSource === "manual" || !catalog) return;
  const candidates = Object.hasOwn(catalog, item.sku) ? catalog[item.sku] : [];
  const confirmed = candidates.find((product) => item.catalogChoiceConfirmed && productKey(product) === item.catalogChoice);
  const choice = candidates.length === 1 ? candidates[0] : confirmed;
  if (choice) {
    return assignTitle(item, choice, "catalog", choice === confirmed);
  } else if (item.titleSource === "catalog" || !item.title || candidates.length > 1) {
    return assignTitle(item, { title: "" }, "");
  }
}

function comparable(text) {
  return String(text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function identityChanged(item, product) {
  if (!product.title) return Boolean(item.title || item.gallery || item.selected?.length || item.exported);
  if (!item.title) return Boolean(item.gallery || item.selected?.length || item.exported);
  const previous = searchPhrase(item);
  const next = searchPhrase(product);
  const previousVariant = comparable(item.variant);
  const nextVariant = comparable(product.variant);
  if (previousVariant && nextVariant && previousVariant !== nextVariant) return true;
  if (barcodeConflict(item.barcode, product.barcode) || variantConflict(previous, next) ||
      checkPhotoVariant(item, { title: next }).conflict) return true;
  const previousModel = productReference(item);
  const nextModel = productReference(product);
  const sameModel = previousModel && nextModel && (includesReference(next, previousModel) ||
    includesReference(previous, nextModel) || includesReference(nextModel, previousModel));
  if (previousModel && nextModel && !sameModel) return true;
  if (sameModel || sameBarcode(item.barcode, product.barcode)) {
    // Preserve selections when a variant label merely moves between the title and the options.
    if (previousVariant && !nextVariant && !(` ${comparable(next)} `).includes(` ${previousVariant} `)) return true;
    if (nextVariant && !previousVariant && !(` ${comparable(previous)} `).includes(` ${nextVariant} `)) return true;
    return false;
  }
  return comparable(previous) !== comparable(next) || Boolean(item.handle && product.handle && item.handle !== product.handle);
}

export function assignTitle(item, product, source, confirmed = false) {
  const variant = product.variant || "";
  const barcode = product.barcode || "";
  const choice = source === "catalog" ? productKey(product) : "";
  const needsReview = identityChanged(item, product);
  const changed = needsReview || item.title !== product.title || (item.variant || "") !== variant ||
    (item.catalogChoice || "") !== choice || (item.barcode || "") !== barcode ||
    (item.description || "") !== (product.description || "") || (item.vendor || "") !== (product.vendor || "") ||
    JSON.stringify(item.barcodeOptions || []) !== JSON.stringify(product.barcodeOptions || []) ||
    JSON.stringify(item.catalogPhotos || []) !== JSON.stringify(product.catalogPhotos || []);
  if (changed) {
    delete item.candidates;
    delete item.galleryAssessment;
    item.searchVersion = 0;
  }
  if (needsReview) {
    delete item.gallery;
    delete item.selected;
    delete item.exported;
  }
  item.title = product.title;
  item.variant = variant;
  item.barcode = barcode;
  if (product.barcodeOptions?.length) item.barcodeOptions = product.barcodeOptions;
  else delete item.barcodeOptions;
  item.description = product.description || "";
  item.vendor = product.vendor || "";
  item.handle = source === "catalog" ? product.handle || "" : "";
  item.catalogPhotos = product.catalogPhotos || [];
  item.titleSource = source;
  item.catalogChoice = choice;
  item.catalogChoiceConfirmed = confirmed;
  return changed;
}
