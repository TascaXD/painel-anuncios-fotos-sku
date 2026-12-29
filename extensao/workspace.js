import { lookupPublicSku } from "./syma-catalog.js";
import { auditedPhotoNotes, auditedPhotoSku, isAuditedWrongPhoto, photoIdentityReview } from "./photo-audit.js";
import { applyCatalog, assignTitle, buildCatalog, mergeCatalogs } from "./catalogo.js";
import { checkPhotoVariant, includesReference, isVinikHub, poweraPartFamily, poweraPartNumber, productReference, sameBarcode, searchBarcode, searchPhrase, variantConflict } from "./matching.js";
import { catalogWarnings, confirmPartNumbers, extractProductGallery, findSources, discoverMoreSources, identify, imageIdentity, loadGallery, taiffGlossOtherColor, validateGallery } from "./sources.js";
import { chooseGallery, deduplicateGallery, galleryConfidence, minimumPhotoSize, photoDeduplicationVersion, photoResolution } from "./gallery-quality.js";
import { downloadPhoto, photoPreview, toJpeg } from "./photos.js";
import { kabumPhotoKey } from "./kabum.js";
import { checkForUpdate, extensionsPageUrl, runNativeUpdate } from "./update-check.js";

const get = (selector) => document.querySelector(selector);
const queue = get("#queue");
const dialog = get("#source-dialog");
const photoDialog = get("#photo-dialog");
const zoomImage = get("#photo-dialog-image");
const zoomStatus = get("#photo-dialog-status");
let zoomRequest;
let zoomImageUrl;
const stateKey = "fotosPorSku";
const catalogKey = "catalogoShopify";
const initialCatalogKey = "catalogoInicialComDescricoes";
const stored = await chrome.storage.local.get([stateKey, catalogKey, initialCatalogKey]);
const state = stored[stateKey] || { queue: [] };
const overwrite = get("#overwrite");
overwrite.checked = state.overwrite === true;
overwrite.addEventListener("change", () => {
  state.overwrite = overwrite.checked;
  save().catch(error => report(error.message));
});
let catalog = stored[catalogKey];
let saving = Promise.resolve();
let notice;
let dialogItem;
let updatingCatalog = false;
let bulkDownloading = false;
const elements = new Map();
const jobs = new Map();
const photoReviews = new Set();
const searchVersion = 43;
const consoleRetests = new Map([["58594", 7], ["58596", 3], ["58697", 2], ["58698", 3], ["58699", 3]]);
const angleRetests = new Set(["58546", "39781", "58384", "58380", "58547", "24615", "58430", "58431", "11983"]);
const incompleteGalleryRetests = new Set(["58430", "58431", "58436"]);
const numericReferenceChecks = new Set(["20899", "57615"]);
const updatedSkuChecks = new Set(["58387", "20440"]);
const revisedSkuChecks = new Set(["39781", "58387", "20440", "58532"]);
const previousSkuChecks = new Set(["58390", "58396", "58520", ...revisedSkuChecks]);
const galleryValidationVersion = 19;
const statusBySku = new Map();
let workers = 0;
const previewCache = new Map();
const previewCallbacks = new WeakMap();
const previewObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    previewObserver.unobserve(entry.target);
    if (entry.target.isConnected) previewCallbacks.get(entry.target)?.();
  }
}, { rootMargin: "150px" });

function cachedPreview(url) {
  let preview = previewCache.get(url);
  if (!preview) {
    preview = photoPreview(url).catch((error) => {
      previewCache.delete(url);
      throw error;
    });
    if (previewCache.size >= 96) previewCache.delete(previewCache.keys().next().value);
    previewCache.set(url, preview);
  }
  return preview;
}

if (/^https:\/\/admin\.shopify\.com\/store\/[\w-]+$/.test(state.home || "")) get("#shopify-link").href = state.home + "/products";

function save(includeCatalog = false) {
  const data = { [stateKey]: structuredClone(state) };
  if (includeCatalog) data[catalogKey] = catalog;
  const write = saving.then(() => chrome.storage.local.set(data));
  saving = write.catch(() => {});
  return write;
}

function report(message) {
  const status = get("#status");
  clearTimeout(notice);
  status.textContent = message;
  status.hidden = !message;
  if (message) notice = setTimeout(() => { status.hidden = true; }, 6500);
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(label, onClick, className = "") {
  const element = node("button", label, className);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

function external(label, url, className = "") {
  const link = node("a", label, className);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function catalogMatches(item) {
  return catalog && Object.hasOwn(catalog.products, item.sku) ? catalog.products[item.sku] : [];
}

function renderCatalog() {
  get("#catalog-count").textContent = catalog ? `· ${catalog.count.toLocaleString("pt-BR")}` : "";
  get("#catalog-status").textContent = catalog
    ? `${catalog.count.toLocaleString("pt-BR")} SKUs · Atualizado em ${new Date(catalog.updatedAt).toLocaleString("pt-BR")}`
    : "Importe o catálogo Shopify em CSV para preencher os títulos.";
  get("#update-catalog").textContent = catalog ? "Atualizar catálogo CSV" : "Importar catálogo CSV";
  get("#update-catalog").disabled = updatingCatalog;
  get("#add-catalog").disabled = updatingCatalog;
  renderOverview();
}

function readyItems() {
  return state.queue.filter(item => gallerySelectable(item) && selectablePhotos(item).length && !jobs.has(item.sku));
}

function selectablePhotos(item) {
  return (item.gallery?.photos || []).filter(url => !isAuditedWrongPhoto(item.sku, url));
}

function allPhotosSelected(items) {
  return items.length > 0 && items.every(item => selectablePhotos(item).every(url => item.selected?.includes(url)));
}

function renderOverview() {
  const withoutPhotos = state.queue.filter((item) => !galleryReady(item) || !item.gallery.photos.length);
  const missing = withoutPhotos.filter((item) => !jobs.has(item.sku));
  const searching = withoutPhotos.length - missing.length;
  get("#missing-count").textContent = String(missing.length);
  get("#missing-status").textContent = searching ? `Buscando fotos para ${searching} SKU(s)…` :
    !state.queue.length ? "Adicione SKUs para começar." : missing.length ? "" : "Todos os SKUs da fila têm fotos.";
  const list = get("#missing-skus");
  const key = JSON.stringify(missing.map((item) => item.sku));
  if (list.dataset.skus !== key) {
    list.dataset.skus = key;
    list.replaceChildren(...missing.map(({ sku }) => button(sku, () => {
      const card = elements.get(sku);
      card?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: "start" });
    })));
  }
  const ready = readyItems();
  const selected = ready.reduce((count, item) => count + (item.selected?.length || 0), 0);
  const blocked = bulkDownloading || updatingCatalog;
  const selectAllLabel = allPhotosSelected(ready) ? "Desselecionar todas as fotos" : "Selecionar todas as fotos";
  for (const selector of ["#select-all", "#select-all-tray"]) {
    const control = get(selector);
    if (!control) continue;
    control.disabled = blocked || !ready.length;
    control.textContent = selectAllLabel;
  }
  const products = ready.filter(item => item.selected?.length).length;
  const download = get("#download-marked");
  get("#download-tray").hidden = !products && !bulkDownloading;
  download.disabled = blocked || !selected;
  download.textContent = bulkDownloading ? "Baixando em lote…" :
    selected ? `Baixar ${selected} ${selected === 1 ? "foto" : "fotos"} de ${products} ${products === 1 ? "SKU" : "SKUs"}` : "Baixar fotos selecionadas";
}

function renderQueue() {
  get("#clear-queue").disabled = !state.queue.length;
  get("#count").textContent = String(state.queue.length);
  get("#empty").hidden = Boolean(state.queue.length);
  const keep = new Set(state.queue.map((item) => item.sku));
  for (const [sku, card] of elements) {
    if (keep.has(sku)) continue;
    card.querySelectorAll(".photo img").forEach((image) => previewObserver.unobserve(image));
    card.remove();
    elements.delete(sku);
  }
  for (const item of state.queue) if (!elements.has(item.sku)) renderCard(item);
  renderOverview();
}

function renderCard(item, refocus) {
  if (!state.queue.includes(item)) return;
  const card = node("article", "", "product");
  card.dataset.sku = item.sku;
  card.tabIndex = -1;
  const header = node("header", "", "product-header");
  const description = node("div");
  const job = jobs.get(item.sku);
  const heading = node("div", "", "sku-line");
  heading.append(node("p", `SKU ${item.sku}`, "sku"));
  const gallery = galleryReady(item) ? item.gallery : null;
  const hasCatalogPhotos = shopifyPhotos(item).length > 0;
  const currentEvidence = gallery?.validationVersion >= 13 && !gallery.confidenceUnverified;
  const { score, evidence } = galleryConfidence(currentEvidence || gallery?.fromShopifyCatalog ? gallery : null,
    { hasCatalogPhotos, barcode: searchBarcode(item) });
  if (hasCatalogPhotos && (!gallery || gallery.fromShopifyCatalog)) {
    heading.append(node("span", "Fotos já cadastradas no Shopify", "source-match"));
  } else if (!currentEvidence && job) {
    heading.append(node("span", "Avaliando…", "confidence-pending"));
  } else if (score !== null || item.galleryAssessment === "conflict") {
    const rating = score ?? 3;
    const confidence = node("span", `Confiança ${rating}/10`, "gallery-confidence");
    confidence.dataset.level = rating >= 8 ? "high" : rating >= 4 ? "medium" : "low";
    heading.append(confidence);
  }
  if (item.galleryAssessment === "blocked" && !job) {
    heading.append(node("span", "Fonte bloqueada", "confidence-pending"));
  }
  if (gallery) {
    const toggle = button("", () => {
      if (!gallerySelectable(item) || jobs.has(item.sku) || bulkDownloading || updatingCatalog) return;
      applyPhotoSelection(item, allPhotosSelected([item]));
      renderOverview();
      save().catch(error => report(error.message));
    });
    toggle.dataset.toggleSku = "";
    heading.append(toggle);
  }
  description.append(heading);
  if (item.title) {
    description.append(node("h3", item.title));
    if (item.variant) description.append(node("p", item.variant, "variant"));
  } else {
    description.append(node("h3", catalogMatches(item).length > 1 ? "Escolha o produto do Shopify" : "SKU sem título no catálogo"));
  }
  const remove = button("Excluir da fila", () => removeSku(item), "ghost danger");
  remove.disabled = job?.type === "download" || updatingCatalog;
  header.append(description, remove);
  card.append(header);

  const body = node("div", "", "photo-area");
  if (item.barcodeOptions?.length) {
    body.append(node("p", `EANs divergentes no CSV (${item.barcodeOptions.join(" e ")}). Confira o cadastro. A busca usa a referência e o título.`, "subtle warning"));
  }
  if (!item.title) {
    renderMissing(body, item);
    if (statusBySku.has(item.sku)) body.append(node("p", statusBySku.get(item.sku), "subtle warning"));
  }
  if (gallery) renderGallery(body, item, job, gallery.fromShopifyCatalog ? [] : evidence);
  else if (job) body.append(node("p", job.type === "replace" ? "Carregando galeria…" : job.type === "queued" ? "Aguardando busca…" : !item.title ? "Consultando o catálogo público da Syma…" : "Buscando a melhor fonte…", "loading"));
  else if (item.title) {
    for (const note of catalogWarnings(item)) body.append(node("p", note, "subtle warning"));
    const message = item.candidates?.length ? "As fontes encontradas estão disponíveis para revisão." : "Nenhuma fonte confiável encontrada.";
    if (!hasCatalogPhotos || statusBySku.has(item.sku)) {
      body.append(node("p", missingPhotoReason(item) || statusBySku.get(item.sku) ||
        (item.galleryAssessment === "blocked" ? "A loja bloqueou o carregamento da galeria." : missingFaxPhoto(item) || message), "subtle"));
    }
  }
  card.append(body);
  const footer = node("footer", "", "card-footer");
  const actions = node("div", "", "actions");
  if (item.gallery) actions.append(external("Verificar fonte ↗", item.gallery.url, "button"));
  if (gallerySelectable(item) && !gallery.fromShopifyCatalog && galleryNeedsAngles(gallery)) {
    const more = button(job?.supplement ? "Buscando ângulos…" : "Buscar mais ângulos", () => {
      if (jobs.has(item.sku) || bulkDownloading || updatingCatalog) return;
      scheduleSearches([item], true, true);
    }, "ghost");
    more.disabled = Boolean(job) || bulkDownloading || updatingCatalog;
    actions.append(more);
  }
  const replace = button(item.gallery ? "Substituir fonte" : "Escolher fonte", () => openSourceDialog(item), "ghost");
  replace.dataset.openSource = "";
  replace.disabled = Boolean(job && (job.type === "download" || job.type === "replace"));
  actions.append(replace);
  footer.append(actions);
  if (item.gallery) {
    const download = button("", () => beginDownload(item), "primary");
    download.dataset.download = "";
    footer.append(download);
  }
  card.append(footer);
  const previous = elements.get(item.sku);
  if (previous) {
    previous.querySelectorAll(".photo img").forEach((image) => previewObserver.unobserve(image));
    previous.replaceWith(card);
  } else queue.append(card);
  elements.set(item.sku, card);
  updateDownload(item);
  renderOverview();
  if (refocus) card.querySelector(refocus)?.focus();
}

function renderMissing(body, item) {
  const alternatives = catalogMatches(item);
  if (alternatives.length > 1) {
    const options = node("div", "", "actions");
    for (const product of alternatives) {
      const barcode = product.barcodeOptions?.length ? `EANs divergentes (${product.barcodeOptions.join(" e ")})` : product.barcode;
      const label = [product.title, product.variant, barcode, product.handle].filter(Boolean).join(" · ");
      options.append(button(label, () => setProduct(item, product, "catalog")));
    }
    body.append(options);
    return;
  }
  const form = node("div", "", "fallback-title");
  const input = node("input");
  input.id = "title-" + item.sku;
  input.placeholder = "Informe o título para buscar fotos";
  input.setAttribute("aria-label", "Título do produto");
  const commit = () => {
    const title = input.value.trim();
    if (title && state.queue.includes(item) && !item.title) setProduct(item, { title }, "manual");
  };
  input.addEventListener("change", commit);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    }
  });
  form.append(input);
  body.append(form);
}

function updateDownload(item) {
  const download = elements.get(item.sku)?.querySelector("[data-download]");
  if (!download) return;
  const toggle = elements.get(item.sku)?.querySelector("[data-toggle-sku]");
  if (toggle) {
    toggle.textContent = allPhotosSelected([item]) ? "Desselecionar todas" : `Selecionar todas (${selectablePhotos(item).length})`;
    toggle.disabled = !gallerySelectable(item) || !selectablePhotos(item).length || jobs.has(item.sku) || bulkDownloading || updatingCatalog;
  }
  const job = jobs.get(item.sku);
  const count = item.selected?.length || 0;
  download.textContent = job?.type === "download" ? "Baixando…" : count ? `Baixar fotos (${count})` : "Baixar fotos";
  download.disabled = !count || Boolean(job) || bulkDownloading || updatingCatalog || !gallerySelectable(item);
}

function galleryReady(item) {
  return item.gallery?.validationVersion >= 12;
}

function galleryPending(gallery) {
  if (!gallery || gallery.variantApproved) return false;
  if (gallery.identityReview) return true;
  if (gallery.fromShopifyCatalog) return false;
  return Boolean(gallery.variantPending || gallery.variantUnconfirmed || gallery.identityConflict || gallery.reviewMatch ||
    gallery.pendingPartNumber && !gallery.partNumberEvidence ||
    gallery.notes?.some(note => /modelo e o t[íi]tulo indicam 16 GB|n[aã]o vincula as fotos/i.test(note)));
}

function visibleQualityReview(gallery) {
  const review = gallery?.qualityReview || "";
  return /^Galeria extensa \(> 8 fotos\)/i.test(review) ? "" : review;
}

function gallerySelectable(item) {
  const review = visibleQualityReview(item.gallery);
  return galleryReady(item) && !galleryPending(item.gallery) &&
    (!review || item.gallery.qualityApproved === JSON.stringify(item.gallery.photos));
}

function galleryNeedsAngles(gallery) {
  return gallery.photos.length < 2 || gallery.photoDiagnostics?.some(photo =>
    photo.status === "Exibida" && photo.width && photo.height && Math.min(photo.width, photo.height) < 1000);
}

function shopifyPhotos(item) {
  return ["catalog", "storefront"].includes(item.titleSource)
    ? (item.catalogPhotos || []).filter((url) => /^https:\/\/cdn\.shopify\.com\//i.test(url)) : [];
}

function resetPhotoZoom() {
  zoomRequest?.abort();
  zoomRequest = undefined;
  zoomImage.hidden = true;
  zoomImage.removeAttribute("src");
  if (zoomImageUrl) URL.revokeObjectURL(zoomImageUrl);
  zoomImageUrl = undefined;
}

async function openPhotoZoom(item, url, index, photoCount, title) {
  resetPhotoZoom();
  const request = new AbortController();
  zoomRequest = request;
  get("#photo-dialog-sku").textContent = `SKU ${item.sku}`;
  const file = new URL(url).pathname.split("/").at(-1);
  get("#photo-dialog-title").textContent = `Foto ${index + 1} de ${photoCount} · ${file}`;
  zoomImage.alt = `Foto ${index + 1} de ${title}`;
  zoomStatus.textContent = "Carregando foto ampliada…";
  zoomStatus.hidden = false;
  photoDialog.showModal();
  try {
    const blob = await toJpeg(url, { signal: request.signal });
    if (!photoDialog.open || zoomRequest !== request) return;
    zoomImageUrl = URL.createObjectURL(blob);
    zoomImage.src = zoomImageUrl;
    await zoomImage.decode();
    if (!photoDialog.open || zoomRequest !== request) return;
    zoomImage.hidden = false;
    const preview = await cachedPreview(url);
    const warnings = [photoResolution(preview.width, preview.height), ...auditedPhotoNotes(item.sku, url),
      item.gallery.photoSimilarity?.[url], ...preview.warnings].filter(Boolean);
    if (!photoDialog.open || zoomRequest !== request) return;
    zoomStatus.textContent = ["JPEG final 1000 × 1000", ...warnings].join(" · ");
    zoomStatus.hidden = false;
  } catch {
    if (photoDialog.open && zoomRequest === request) {
      resetPhotoZoom();
      zoomStatus.textContent = "Não foi possível abrir a foto ampliada.";
    }
  }
}

photoDialog.addEventListener("close", () => {
  if (!photoDialog.open) resetPhotoZoom();
});

function renderGallery(body, item, job, evidence) {
  const gallery = item.gallery;
  const marker = node("div", "", "source-line");
  marker.append(node("span", gallery.source || "KaBuM", "source-name"));
  if (evidence.length) marker.append(node("span", evidence.join(", "), "source-match"));
  for (const url of gallery.additionalSources || []) marker.append(external("Fonte complementar ↗", url));
  if (gallery.partNumberEvidence) marker.append(external("Ficha do distribuidor ↗", gallery.partNumberEvidence));
  if (gallery.title && gallery.title !== item.title) marker.append(node("span", gallery.title, "source-title"));
  if (item.exported) marker.append(node("span", `${item.exported} baixada(s)`, "subtle"));
  if (gallery.photoDiagnostics?.length) {
    const details = node("details", "", "photo-diagnostics");
    const counts = gallery.photoDiagnostics;
    details.append(node("summary", "Detalhes das fotos"));
    const list = node("ul");
    for (const [index, photo] of counts.entries()) {
      const file = new URL(photo.url).pathname.split("/").at(-1);
      const notes = [photo.width && photo.height && photoResolution(photo.width, photo.height),
        gallery.photoSimilarity?.[photo.url], ...auditedPhotoNotes(item.sku, photo.url)];
      const row = node("li", [`SKU ${item.sku} · Arquivo ${index + 1} · ${file}`, photo.status,
        photo.width ? `${photo.width} × ${photo.height}` : "", ...notes].filter(Boolean).join(" · ") + " · ");
      row.append(external("Ver arquivo ↗", photo.url));
      list.append(row);
    }
    details.append(list);
    body.append(marker, details);
  } else body.append(marker);
  const qualityReview = visibleQualityReview(gallery);
  if (qualityReview) {
    body.append(node("p", qualityReview, "subtle warning"));
    const signature = JSON.stringify(gallery.photos);
    if (gallery.qualityApproved !== signature) {
      const review = button("Confirmar revisão das fotos", () => {
        if (item.gallery !== gallery || jobs.has(item.sku) || !confirm(qualityReview)) return;
        gallery.qualityApproved = signature;
        renderCard(item);
        renderOverview();
        save().catch(error => report(error.message));
      });
      review.disabled = Boolean(job) || bulkDownloading || updatingCatalog;
      body.append(review);
    }
  }
  if (galleryPending(gallery)) {
    body.append(node("p", "Galeria pendente. Confirme a variante para selecionar e baixar as fotos.", "subtle warning"));
    const approve = button("Confirmar variante", async () => {
      if (item.gallery !== gallery || jobs.has(item.sku) ||
          !confirm([gallery.identityReview, "Você conferiu que estas fotos são da variante correta?"].filter(Boolean).join("\n\n"))) return;
      item.gallery = { ...gallery, variantApproved: true };
      item.selected = [];
      renderCard(item);
      renderOverview();
      await save().catch(error => report(error.message));
    });
    approve.disabled = Boolean(job) || updatingCatalog || bulkDownloading;
    body.append(approve);
  }
  if (gallery.convertedBackdrop) body.append(node("p", "Fundo convertido para branco", "subtle"));
  for (const note of gallery.notes || []) body.append(node("p", note, "subtle warning"));
  if (statusBySku.get(item.sku)) body.append(node("p", statusBySku.get(item.sku), "subtle warning"));
  else if (!job && !galleryReady(item)) body.append(node("p", "Confira a fonte antes de baixar estas fotos.", "subtle warning"));
  const grid = node("div", "", "photos");
  const photos = gallery.photos;
  for (const [index, url] of photos.entries()) {
    const tile = node("div", "", "photo");
    const label = node("label", "", "photo-select");
    const title = gallery.title || item.title;
    const zoom = button("", () => openPhotoZoom(item, url, index, photos.length, title), "photo-zoom");
    zoom.title = "Ampliar foto";
    zoom.setAttribute("aria-label", `Ampliar foto ${index + 1}`);
    zoom.setAttribute("aria-haspopup", "dialog");
    const image = new Image();
    const size = node("span", "Preparando prévia…");
    const wrongPhoto = isAuditedWrongPhoto(item.sku, url);
    const file = new URL(url).pathname.split("/").at(-1);
    const notes = [gallery.photoSimilarity?.[url], ...auditedPhotoNotes(item.sku, url)].filter(Boolean);
    const information = node("p", `SKU ${item.sku} · Foto ${index + 1} · ${file}`, "photo-file subtle");
    const warnings = node("p", notes.join(" "), "photo-file subtle warning");
    const primary = button(item.primaryPhoto === url ? "Principal" : "Definir principal", () => {
      if (item.gallery !== gallery || !gallerySelectable(item) || wrongPhoto) return;
      item.primaryPhoto = url;
      item.selected = [...new Set([...(item.selected || []), url])];
      renderCard(item);
      renderOverview();
      save().catch(error => report(error.message));
    }, "ghost photo-primary");
    primary.disabled = true;
    primary.setAttribute("aria-pressed", String(item.primaryPhoto === url));
    const check = node("input");
    check.type = "checkbox";
    check.checked = !wrongPhoto && gallerySelectable(item) && Boolean(item.selected?.includes(url));
    check.disabled = true;
    check.setAttribute("aria-label", `Selecionar foto ${index + 1}`);
    check.addEventListener("change", () => {
      if (item.gallery !== gallery || !gallerySelectable(item)) return;
      item.selected = photos.filter((photo) => photo === url ? check.checked : item.selected?.includes(photo));
      updateDownload(item);
      renderOverview();
      save().catch((error) => report(error.message));
    });
    image.alt = `Foto ${index + 1} de ${title}`;
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    function describePhoto(width, height) {
      if (Math.max(width, height) < minimumPhotoSize) {
        if (check.checked && item.gallery === gallery) {
          check.checked = false;
          check.dispatchEvent(new Event("change"));
        }
        tile.remove();
        return false;
      }
      size.textContent = `Origem ${width} × ${height} · JPEG final 1000 × 1000`;
      return true;
    }
    previewCallbacks.set(image, async () => {
      try {
        const preview = await cachedPreview(url);
        if (!image.isConnected || !describePhoto(preview.width, preview.height)) return;
        const objectUrl = URL.createObjectURL(preview.blob);
        image.addEventListener("load", () => {
          URL.revokeObjectURL(objectUrl);
          image.dataset.framed = "true";
          check.disabled = wrongPhoto || !gallerySelectable(item) || job?.type === "download" || updatingCatalog;
          primary.disabled = check.disabled;
        }, { once: true });
        image.addEventListener("error", () => URL.revokeObjectURL(objectUrl), { once: true });
        image.src = objectUrl;
        warnings.textContent = [photoResolution(preview.width, preview.height), ...notes, ...preview.warnings].filter(Boolean).join(" ");
      } catch {
        if (!image.isConnected) return;
        size.textContent = "Prévia indisponível";
      }
    });
    image.addEventListener("error", () => {
      size.textContent = "Prévia indisponível";
    });
    label.append(image, check, size);
    tile.append(label, zoom, information, warnings, primary);
    grid.append(tile);
    previewObserver.observe(image);
  }
  body.append(grid);
}

get("#clear-queue").addEventListener("click", () => {
  if (!state.queue.length || !confirm(`Excluir os ${state.queue.length} SKUs da fila?`)) return;
  for (const job of jobs.values()) job.controller?.abort();
  jobs.clear();
  statusBySku.clear();
  state.queue = [];
  renderQueue();
  save().then(() => report("Fila esvaziada.")).catch((error) => report(error.message));
});

function removeSku(item) {
  jobs.get(item.sku)?.controller?.abort();
  jobs.delete(item.sku);
  statusBySku.delete(item.sku);
  state.queue = state.queue.filter((entry) => entry !== item);
  renderQueue();
  save().then(() => report(`SKU ${item.sku} removido da fila.`)).catch((error) => report(error.message));
}

function setProduct(item, product, source) {
  if (assignTitle(item, product, source, source === "catalog")) cancelProductSearch(item);
  renderCard(item);
  scheduleSearches();
  save().catch((error) => report(error.message));
}

function cancelProductSearch(item) {
  const job = jobs.get(item.sku);
  if (job?.type !== "download") {
    job?.controller?.abort();
    jobs.delete(item.sku);
  }
  statusBySku.delete(item.sku);
}

function setGallery(item, gallery) {
  const oldUrl = item.gallery?.url;
  const photoKey = gallery.source === "KaBuM" ? kabumPhotoKey : (url) => imageIdentity(new URL(url));
  const selected = new Set((item.selected || []).map((url) => photoKey(gallery.duplicatePhotos?.[url] || url)));
  item.selected = oldUrl === gallery.url && !galleryPending(gallery) ? gallery.photos.filter(photo =>
    !isAuditedWrongPhoto(item.sku, photo) && selected.has(photoKey(photo))) : [];
  if (item.primaryPhoto) {
    const preferred = gallery.duplicatePhotos?.[item.primaryPhoto] || item.primaryPhoto;
    item.primaryPhoto = gallery.photos.find(photo => photoKey(photo) === photoKey(preferred) && !isAuditedWrongPhoto(item.sku, photo));
  }
  if (oldUrl !== gallery.url || JSON.stringify(item.gallery?.photos) !== JSON.stringify(gallery.photos)) delete item.exported;
  item.gallery = { ...gallery, validationVersion: galleryValidationVersion };
  delete item.galleryAssessment;
}

async function reviewSavedPhotoCopy(item) {
  const gallery = item.gallery;
  if (!state.queue.includes(item) || !galleryReady(item) ||
      gallery.photoDeduplicationVersion === photoDeduplicationVersion || jobs.has(item.sku) || photoReviews.has(item)) return;
  photoReviews.add(item);
  try {
    const updated = await deduplicateGallery({ ...gallery, auditSku: item.sku });
    if (!state.queue.includes(item) || item.gallery !== gallery || jobs.has(item.sku)) return;
    setGallery(item, updated);
    await save();
    renderCard(item);
  } catch (error) {
    report(error.message);
  } finally {
    photoReviews.delete(item);
  }
}

async function reviewSavedPhotoCopies(items) {
  for (let offset = 0; offset < items.length; offset += 3) {
    await Promise.all(items.slice(offset, offset + 3).map(reviewSavedPhotoCopy));
  }
}

function scheduleSearches(items = state.queue, force = false, supplement = false) {
  for (const item of items) {
    if (!state.queue.includes(item) || jobs.has(item.sku) || (!item.title && catalogMatches(item).length)) continue;
    const previousChecks = item.searchVersion === 33 ? updatedSkuChecks :
      item.searchVersion === 32 ? revisedSkuChecks : previousSkuChecks;
    const previousGalleryReady = (item.searchVersion === 35 ? item.sku !== "58532" :
      !numericReferenceChecks.has(item.sku) && !previousChecks.has(item.sku) && [29, 30, 31, 32, 33, 34].includes(item.searchVersion)) &&
      galleryReady(item) && item.gallery.photos.length;
    const refreshAngles = galleryReady(item) && !item.gallery.fromShopifyCatalog &&
      (angleRetests.has(item.sku) || galleryNeedsAngles(item.gallery));
    const keepPrevious = [37, 38, 39, 40, 41, 42].includes(item.searchVersion) || (previousGalleryReady ||
      item.searchVersion === 36 && galleryReady(item)) && !refreshAngles;
    const refreshConsole = consoleRetests.has(item.sku) && !item.gallery?.manual && !item.gallery?.fromShopifyCatalog &&
      !item.selected?.length && !item.exported && (!galleryReady(item) || galleryPending(item.gallery) ||
        item.gallery.photos.length < consoleRetests.get(item.sku));
    const refreshIncomplete = item.searchVersion !== searchVersion && (refreshConsole || item.searchVersion !== 42 &&
      (auditedPhotoSku(item.sku) || incompleteGalleryRetests.has(item.sku) && (!galleryReady(item) || item.gallery.photos.length < 2)));
    if (!force && ((keepPrevious && !refreshIncomplete) || item.searchVersion === searchVersion || (!item.title && statusBySku.has(item.sku)))) continue;
    statusBySku.delete(item.sku);
    delete item.galleryAssessment;
    jobs.set(item.sku, { type: "queued", supplement });
    renderCard(item);
  }
  pump();
}

function pump() {
  while (workers < 3) {
    const item = state.queue.find((entry) => jobs.get(entry.sku)?.type === "queued");
    if (!item) break;
    const job = { type: "search", controller: new AbortController(), supplement: jobs.get(item.sku)?.supplement };
    jobs.set(item.sku, job);
    workers++;
    renderCard(item);
    searchItem(item, job).catch(async (error) => {
      if (jobs.get(item.sku) !== job) return;
      statusBySku.set(item.sku, error.message);
      await save().catch((writeError) => report(writeError.message));
    }).finally(() => {
      workers--;
      if (jobs.get(item.sku) === job) {
        jobs.delete(item.sku);
        renderCard(item);
        if (dialogItem === item) renderAlternatives(item);
        void reviewSavedPhotoCopy(item);
      }
      pump();
    });
  }
}

async function searchItem(item, job) {
  const signal = job.controller.signal;
  item.searchVersion = 0;
  if (!item.title || auditedPhotoSku(item.sku)) {
    const product = await lookupPublicSku(item.sku, signal, item.handle).catch(error => {
      signal.throwIfAborted();
      if (item.title) return null;
      throw new Error(error.name === "TimeoutError" ? "A consulta pública da Syma demorou demais. Tente novamente." : error.message);
    });
    signal.throwIfAborted();
    if (!product?.title && !item.title) {
      statusBySku.set(item.sku, "Nenhum cadastro público confirmou este SKU. Informe o título ou tente novamente.");
      return;
    }
    if (product?.title) {
      assignTitle(item, product, "storefront");
      await save();
      renderCard(item);
    }
  }
  const catalogPhotos = shopifyPhotos(item);
  if (catalogPhotos.length) {
    const identityReview = photoIdentityReview(item.sku);
    const notes = [...catalogWarnings(item), ...(identityReview ? [identityReview] : [])];
    const gallery = await chooseGallery([], signal, catalogPhotos, { shopifyFallback: {
      title: item.title, source: "Shopify", fromShopifyCatalog: true, auditSku: item.sku, identityReview,
      reason: "Fotos já cadastradas no Shopify", notes
    } });
    signal.throwIfAborted();
    item.candidates = [];
    if (gallery) setGallery(item, gallery);
    else {
      delete item.gallery;
      item.selected = [];
      delete item.exported;
      statusBySku.set(item.sku, ["O cadastro já tem fotos no Shopify, mas nenhuma pôde ser exibida aqui.", ...notes].join(" "));
    }
    item.searchVersion = searchVersion;
    await save();
    return;
  }
  const product = withCatalogBarcodeCheck(item);
  const found = await findSources(product, signal).catch(error => {
    signal.throwIfAborted();
    statusBySku.set(item.sku, error.message);
    return [];
  });
  const failures = new Set();
  signal.throwIfAborted();
  const catalogConflicts = new Set();
  const alternatives = new Map((item.candidates || []).map((candidate) => [candidate.url, candidate]));
  const unavailable = new Set();
  const blockedSources = new Set();
  const identityConflicts = new Set();
  const previous = item.gallery;
  const candidates = new Map(found.map((candidate) => [candidate.url, candidate]));
  if (consoleRetests.has(item.sku)) {
    const keys = new Set(found.map(candidate => identify(candidate.url)?.key));
    for (const old of alternatives.values()) {
      const page = identify(old.url);
      if (!page || keys.has(page.key) || old.url === previous?.url) continue;
      candidates.set(page.url, { ...page, title: old.title });
      keys.add(page.key);
    }
  }
  if (previous && !previous.fromShopifyCatalog && !candidates.has(previous.url)) {
    candidates.set(previous.url, { url: previous.url, title: previous.title, source: previous.source });
  }
  const inspect = async (batch) => {
    const galleries = await Promise.all(batch.map(async (candidate) => {
      try {
        return await loadGallery(candidate.url, product, { automatic: true, crossCheck: true, signal });
      } catch (error) {
        signal.throwIfAborted();
        failures.add(error.message);
        if (error.catalogConflict) catalogConflicts.add(error.message);
        if (error.identityConflict) identityConflicts.add(candidate.url);
        if (error.sourceBlocked) blockedSources.add(candidate.url);
        alternatives.set(candidate.url, { url: candidate.url, title: error.reviewCandidate?.title || candidate.title,
          source: error.reviewCandidate?.source || candidate.source, entryReason: candidate.discovery || candidate.reason,
          stage: error.sourceBlocked ? "Bloqueada" : error.message === "Não encontrei fotos de produto nesta página." ? "Sem galeria" : "Rejeitada", review: true,
          reason: error.sourceBlocked ? `${candidate.source || "A loja"} recusou a consulta (HTTP 403). Abra o anúncio para conferir.` : error.message });
        if (error.name !== "ProductMismatchError") {
          unavailable.add(candidate.url);
        }
        return null;
      }
    }));
    const confirmed = await confirmPartNumbers(galleries.filter(Boolean), product, signal);
    signal.throwIfAborted();
    const identity = confirmed.find((gallery) => gallery.exactBarcode && !gallery.unreliableBarcode && !gallery.identityConflict);
    const verified = identity ? confirmed.filter((gallery) => !variantConflict(identity.title, gallery.title)) : confirmed;
    for (const gallery of galleries.filter(Boolean)) {
      const confirmation = verified.find(({ url }) => url === gallery.url);
      const { url, title, source } = gallery;
      const reason = !confirmation ? (gallery.pendingPartNumber ? "A referência alternativa ainda não foi confirmada." :
        "A fonte descreve outra variante comparada à fonte com EAN confirmado.") :
        galleryPending(confirmation) ? (confirmation.notes?.at(-1) || confirmation.reason) : confirmation.reason;
      const key = identify(url)?.key;
      const candidate = batch.find(entry => entry.url === url || (key && identify(entry.url)?.key === key));
      if (candidate && candidate.url !== url) alternatives.delete(candidate.url);
      const pending = !confirmation || galleryPending(confirmation) || confirmation.needsCatalogPhoto;
      alternatives.set(url, { url, title, source, reason, entryReason: candidate?.discovery || candidate?.reason,
        stage: pending ? "Pendente" : "Confirmada", review: pending, plausible: Boolean(confirmation),
        thumbnail: pending && confirmation?.photos[0] });
    }
    const current = (job.supplement || previous?.manual || previous?.variantApproved || item.selected?.length) &&
      verified.find((gallery) => gallery.url === previous?.url);
    const preferred = previous?.manual && current ? { ...current, manual: true, needsCatalogPhoto: false,
      variantApproved: Boolean(previous.variantApproved && !galleryPending(current)) } : current;
    const preferredGallery = preferred && !preferred.partNumberEvidence && !preferred.pendingPartNumber && !preferred.needsCatalogPhoto
      ? preferred : null;
    const options = preferredGallery ? [preferredGallery, ...verified.filter(({ url }) => url !== preferredGallery.url)] : verified;
    let best = await chooseGallery(options, signal, [], { preferredUrl: preferredGallery?.url,
      onUnavailable(url, reason) {
        const candidate = alternatives.get(url);
        if (candidate) alternatives.set(url, { ...candidate, reason, stage: "Rejeitada", review: true, plausible: false });
      }
    });
    // Uma capa com EAN não deve esconder uma galeria já conferida da mesma edição.
    if (consoleRetests.has(item.sku) && !preferredGallery && best?.photos.length === 1 && best.exactBarcode) {
      const richer = await chooseGallery(options.filter(g => g.reviewedModel && g.photos.length > 1 && !galleryPending(g)), signal);
      if (richer?.photos.length > 1) best = richer;
    }
    return { galleries, verified, best };
  };
  const initial = await inspect([...candidates.values()]);
  let { galleries, verified, best } = initial;
  if (!best || galleryPending(best) || galleryNeedsAngles(best) || job.supplement) {
    const extra = await discoverMoreSources(product, [...candidates.keys()], signal);
    if (extra.length) {
      const retry = await inspect(extra);
      galleries = [...galleries, ...retry.galleries];
      verified = [...verified, ...retry.verified];
      if (!best || galleryPending(best) && retry.best && !galleryPending(retry.best)) best = retry.best;
    }
  }
  signal.throwIfAborted();
  if (job.supplement && previous && best?.url !== previous.url && !identityConflicts.has(previous.url)) {
    item.candidates = [...alternatives.values()];
    item.searchVersion = searchVersion;
    statusBySku.set(item.sku, "Não foi possível reconfirmar a fonte atual. Confira as alternativas em Substituir fonte.");
    await save();
    return;
  }
  const anchor = best;
  if (anchor && !galleryPending(anchor) && !photoIdentityReview(item.sku)) {
    // Só combinar fontes com o mesmo EAN confiável ou a mesma referência completa.
    const reference = productReference(product);
    const hasPart = gallery => reference && reference.length >= 5 && /[a-z]/i.test(reference) &&
      /\d/.test(reference) && gallery.brandConfirmed && (gallery.reviewedModel ||
        gallery.referenceConfirmed && includesReference(gallery.title, reference));
    const hasBarcode = gallery => gallery.exactBarcode && !gallery.unreliableBarcode;
    const sameProduct = job.supplement || galleryNeedsAngles(anchor) ? verified.filter(gallery =>
      gallery.url !== anchor.url && !galleryPending(gallery) && !gallery.needsCatalogPhoto &&
      !variantConflict(anchor.title, gallery.title) && !variantConflict(gallery.title, anchor.title) &&
      (hasBarcode(anchor) && hasBarcode(gallery) || hasPart(anchor) && hasPart(gallery))) : [];
    const extras = await Promise.all(sameProduct.map(gallery => chooseGallery([gallery], signal)));
    const usable = extras.filter(Boolean);
    const photos = usable.flatMap(gallery => gallery.photos);
    const combined = !usable.length ? anchor : await deduplicateGallery({ ...anchor,
      photos: [...anchor.photos, ...photos],
      photoDiagnostics: [...new Map([...(anchor.photoDiagnostics || []), ...usable.flatMap(gallery =>
        gallery.photoDiagnostics || [])].map(photo => [photo.url, photo])).values()],
      additionalSources: [...new Set(usable.map(gallery => gallery.url))] }, signal);
    signal.throwIfAborted();
    item.candidates = [...alternatives.values()];
    setGallery(item, combined);
    item.searchVersion = searchVersion;
    const reasons = [];
    if (job.supplement) reasons.unshift(combined.photos.some(url => !previous?.photos.includes(url)) ?
      "Novos ângulos da variante adicionados." : "Nenhum novo ângulo confirmado.");
    statusBySku.set(item.sku, reasons.join(" "));
    await save();
    return;
  }
  if (!best && previous && galleryReady(item) && unavailable.has(previous.url)) {
    const fallback = await chooseGallery([previous], signal, item.catalogPhotos);
    signal.throwIfAborted();
    if (fallback) {
      item.candidates = [...alternatives.values()];
      setGallery(item, { ...fallback, variantApproved: false, variantPending: true, confidenceUnverified: previous.validationVersion !== galleryValidationVersion || previous.confidenceUnverified });
      if (blockedSources.has(previous.url)) item.galleryAssessment = "blocked";
      statusBySku.set(item.sku, "A fonte anterior está indisponível. As fotos com fundo branco foram preservadas.");
      await save();
      return;
    }
  }
  item.candidates = [...alternatives.values()];
  if (best) {
    statusBySku.delete(item.sku);
    setGallery(item, best);
  }
  else {
    delete item.gallery;
    item.selected = [];
    delete item.exported;
    if (catalogConflicts.size || (identityConflicts.size && !unavailable.size && !verified.length)) item.galleryAssessment = "conflict";
    else if (!verified.length && blockedSources.size) item.galleryAssessment = "blocked";
    if (verified.length) {
      statusBySku.set(item.sku, "Não encontrei fotos com fundo branco em uma fonte confirmada.");
    } else if (missingFaxPhoto(item) && !blockedSources.size) {
      statusBySku.set(item.sku, missingFaxPhoto(item));
    } else if (failures.size || galleries.some(Boolean)) {
      statusBySku.set(item.sku, [...(catalogConflicts.size ? catalogConflicts : failures)].slice(0, 2).join(" ") ||
        "A divergência de referência não foi confirmada em outra fonte.");
    }
    if (unavailable.size) {
      await save();
      return;
    }
  }
  item.searchVersion = searchVersion;
  await save();
}

function missingPhotoReason(item) {
  if (item.sku === "3167" && /athlon/i.test(item.title) && !productReference(item))
    return "O Akasa AK-786 é compatível com a descrição, mas o cadastro não traz o modelo. Confira a etiqueta do cooler.";
  if (item.sku === "47132" && /eletrotrafo/i.test(item.title))
    return "Confirme a placa do transformador monofásico 10 kVA, entrada e saída 220 V. Modelos 220/380 V são diferentes.";
  if (item.sku === "56899" && /W1030XZ/i.test(item.title))
    return "O cadastro exige W1030XZ de contrato. A embalagem encontrada mostra W1030XC. Confira o sufixo na caixa branca.";
  if (item.sku === "58113" && /35120196/.test(item.title))
    return "Confirme 35120196 na embalagem do Multilan Cat6 azul de 1,5 m. A foto alternativa mostra 35129070.";
  if (item.sku === "47287" && /DS-2CD63C5G0-IVS\b/i.test(item.title))
    return "A ficha confirma DS-2CD63C5G0-IVS 12 MP, lente 1,29 mm. Falta uma foto confirmada dessa versão, sem os sufixos B ou D.";
  return "";
}

function missingFaxPhoto(item) {
  const model = productReference(item);
  return /\bfax\b/i.test(item.title || "") && /^\d{4}-\d{1,3}$/.test(model || "") &&
    `Nenhuma foto confirmou o filme ${item.vendor || ""} ${model}. O código de compatibilidade do fax pode aparecer em anúncios de outras marcas.`;
}

function withCatalogBarcodeCheck(item) {
  const barcode = searchBarcode(item);
  if (!barcode) return item;
  const reference = (product) => {
    if (isVinikHub(product)) return "HC-10";
    const model = productReference(product);
    return /\bpower[\s-]?a\b/i.test(searchPhrase(product)) ? poweraPartFamily(poweraPartNumber(model)) : model;
  };
  const expected = reference(item);
  if (!expected) return item;
  const conflictingSku = Object.entries(catalog?.products || {}).find(([sku, variants]) =>
    sku !== item.sku && variants.some((variant) => {
      if (!sameBarcode(barcode, searchBarcode({ ...variant, sku }))) return false;
      const other = reference(variant);
      return other && !includesReference(other, expected);
    }))?.[0];
  return conflictingSku ? { ...item, catalogBarcodeConflict: conflictingSku } : item;
}

function renderAlternatives(item) {
  const alternatives = get("#alternatives");
  alternatives.replaceChildren();
  const job = jobs.get(item.sku);
  const current = (item.candidates || []).find(option => option.url === item.gallery?.url);
  if (current) {
    alternatives.append(node("p", "Fonte atual · " + current.source, "subtle"));
  }
  const otherSources = (item.candidates || []).filter(option => option.url !== item.gallery?.url &&
    !taiffGlossOtherColor(item, option.title));
  const candidates = [
    ...otherSources.filter((option) => !option.review),
    ...otherSources.filter((option) => option.review).sort((a, b) => Number(Boolean(b.plausible)) - Number(Boolean(a.plausible)))
  ];
  for (const option of candidates) {
    const row = node("div", "", option.review ? "option option-review" : "option");
    const from = node("div");
    if (option.thumbnail) {
      const thumbnail = node("img", "", "option-thumbnail");
      thumbnail.src = option.thumbnail;
      thumbnail.alt = "";
      thumbnail.loading = "lazy";
      from.append(thumbnail);
    }
    const reason = checkPhotoVariant(item, option).conflict ||
      (option.reason === "A fonte não forneceu fotos utilizáveis com fundo branco."
        ? "Não foi possível deixar o fundo branco automaticamente. Escolha outra foto." : option.reason);
    from.append(external(option.title || option.url, option.url), node("p", [option.source, option.review && reason].filter(Boolean).join(" · "),
      option.review ? "subtle warning" : "subtle"));
    row.append(from);
    if (!["Bloqueada", "Sem galeria"].includes(option.stage) &&
        !/HTTP 403|Não encontrei fotos de produto/i.test(option.reason || "")) {
      const choose = button(option.review ? "Revisar fotos" : "Usar esta fonte", () => replaceSource(item, option.url));
      choose.disabled = job?.type === "replace";
      row.append(choose);
    }
    alternatives.append(row);
  }
  if (!candidates.length) alternatives.append(node("p", job?.type === "search" || job?.type === "queued" ? "Procurando alternativas…" : "Nenhum anúncio encontrado para revisar.", "subtle"));
  get("#retry").disabled = Boolean(job) || (!item.title && Boolean(catalogMatches(item).length));
  get("#url-form button").disabled = job?.type === "replace";
}

function openSourceDialog(item) {
  dialogItem = item;
  get("#dialog-sku").textContent = `SKU ${item.sku}`;
  get("#dialog-title").textContent = item.gallery ? "Substituir fonte" : "Escolher fonte";
  get("#dialog-status").textContent = "";
  get("#manual-url").value = "";
  const reference = productReference(item);
  const barcode = searchBarcode(item);
  const identifier = barcode || reference;
  const product = searchPhrase(item);
  const prompt = ["Identifique o produto exato e cite páginas de lojas brasileiras que publiquem fotos dele.",
    product, barcode ? "EAN " + barcode : "",
    reference ? "Referência " + reference : "",
    "Compare referência, variante, medidas e quantidade. Informe divergências e dê links diretos às fontes."
  ].filter(Boolean).join(" ");
  const ai = get("#google-ai");
  ai.hidden = !product;
  ai.href = "https://www.google.com/search?" + new URLSearchParams({ udm: "50", q: prompt });
  get("#google").href = "https://www.google.com/search?" + new URLSearchParams({ q: identifier ? `"${identifier}"` : item.title || item.sku });
  renderAlternatives(item);
  dialog.showModal();
}

async function replaceSource(item, url, html) {
  try {
    if (!state.queue.includes(item) || dialogItem !== item || updatingCatalog || jobs.get(item.sku)?.type === "download") return;
    jobs.get(item.sku)?.controller?.abort();
    const job = { type: "replace", controller: new AbortController() };
    jobs.set(item.sku, job);
    renderAlternatives(item);
    get("#dialog-status").textContent = "Carregando galeria…";
    try {
      const product = withCatalogBarcodeCheck(item);
      const extracted = html
        ? validateGallery(extractProductGallery(new DOMParser().parseFromString(html, "text/html"), url), product)
        : await loadGallery(url, product, { signal: job.controller.signal });
      let unavailable;
      const gallery = await chooseGallery([{ ...extracted, needsCatalogPhoto: false }], job.controller.signal, item.catalogPhotos || [],
        { onUnavailable: (_, reason) => { unavailable = reason; } });
      job.controller.signal.throwIfAborted();
      if (!gallery) throw new Error(unavailable || "Nenhuma foto utilizável nesta fonte.");
      if (!galleryPending(gallery) && gallery.notes?.length && !confirm([gallery.title, ...gallery.notes, "Usar esta galeria mesmo assim?"].join("\n\n"))) return;
      gallery.manual = true;
      const previous = item.gallery;
      if (previous && !previous.fromShopifyCatalog && previous.url !== gallery.url &&
          !item.candidates?.some((candidate) => candidate.url === previous.url)) {
        item.candidates = [...(item.candidates || []), { url: previous.url, source: previous.source, title: previous.title,
          reason: previous.notes?.[0] || previous.reason, review: Boolean(previous.reviewMatch || previous.identityConflict) }];
      }
      setGallery(item, gallery);
      statusBySku.delete(item.sku);
      await save();
      if (dialogItem === item && dialog.open) dialog.close();
    } finally {
      if (jobs.get(item.sku) === job) jobs.delete(item.sku);
      renderCard(item, dialog.open ? undefined : "[data-open-source]");
      if (dialogItem === item && dialog.open) renderAlternatives(item);
      void reviewSavedPhotoCopy(item);
    }
  } catch (error) {
    if (error.name !== "AbortError" && dialogItem === item && dialog.open) get("#dialog-status").textContent = error.message;
  }
}

async function beginDownload(item, selection, replaceExisting = overwrite.checked) {
  const selected = (selection || item.selected || []).filter(url => !isAuditedWrongPhoto(item.sku, url));
  const primaryIndex = selected.indexOf(item.primaryPhoto);
  if (primaryIndex > 0) selected.unshift(...selected.splice(primaryIndex, 1));
  if (!selected.length || !state.queue.includes(item) || jobs.has(item.sku) || updatingCatalog ||
      (bulkDownloading && !selection) || !gallerySelectable(item)) return;
  const gallery = item.gallery;
  const current = () => state.queue.includes(item) && item.gallery === gallery;
  const job = { type: "download" };
  jobs.set(item.sku, job);
  statusBySku.delete(item.sku);
  renderCard(item);
  const encoded = encodeURIComponent(item.sku).replaceAll("*", "%2A").replace(/\.+$/, (dots) => "%2E".repeat(dots.length));
  const folder = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(encoded) ? "_" + encoded : encoded;
  const errors = [];
  let success = 0;
  try {
    for (const [index, photo] of selected.entries()) {
      if (!current()) break;
      const filename = `${folder}_${String(index + 1).padStart(2, "0")}.jpg`;
      try {
        const blob = await toJpeg(photo);
        if (!current()) break;
        await downloadPhoto(blob, `${folder}/${filename}`, replaceExisting);
        success++;
      } catch (error) {
        errors.push(`${filename} · ${error.message}`);
      }
    }
    if (current()) {
      item.exported = success;
      if (errors.length) statusBySku.set(item.sku, errors.join(" "));
    }
    await save();
    if (!selection) report(`${success}/${selected.length} foto(s) na pasta ${folder}.`);
  } catch (error) {
    report(error.message);
  } finally {
    if (jobs.get(item.sku) === job) jobs.delete(item.sku);
    renderCard(item);
    scheduleSearches([item]);
    void reviewSavedPhotoCopy(item);
  }
  return { success };
}

function applyPhotoSelection(item, clear) {
  item.selected = clear ? [] : selectablePhotos(item);
  elements.get(item.sku)?.querySelectorAll(".photo input").forEach((input, index) => {
    input.checked = item.selected.includes(item.gallery.photos[index]);
  });
  updateDownload(item);
}

function toggleSelectAll() {
  if (bulkDownloading || updatingCatalog) return;
  const items = readyItems();
  const clear = allPhotosSelected(items);
  for (const item of items) applyPhotoSelection(item, clear);
  renderOverview();
  save().catch(error => report(error.message));
}

get("#select-all").addEventListener("click", toggleSelectAll);
get("#select-all-tray")?.addEventListener("click", toggleSelectAll);

get("#download-marked").addEventListener("click", async () => {
  if (bulkDownloading || updatingCatalog) return;
  const batch = readyItems().filter((item) => item.selected?.length)
    .map((item) => ({ item, gallery: item.gallery, selected: [...item.selected] }));
  if (!batch.length) return;
  bulkDownloading = true;
  const replaceExisting = overwrite.checked;
  state.queue.forEach(updateDownload);
  renderOverview();
  let success = 0;
  const total = batch.reduce((count, entry) => count + entry.selected.length, 0);
  try {
    for (const { item, gallery, selected } of batch) {
      if (item.gallery !== gallery) continue;
      const result = await beginDownload(item, selected, replaceExisting);
      success += result?.success || 0;
    }
  } finally {
    bulkDownloading = false;
    state.queue.forEach(updateDownload);
    renderOverview();
  }
  report(`${success}/${total} foto(s) baixadas nas pastas dos SKUs.`);
});

async function updateCatalog(files, partial) {
  if (!files.length || updatingCatalog) return;
  updatingCatalog = true;
  renderCatalog();
  report("Lendo o catálogo do Shopify…");
  try {
    const catalogFiles = [];
    for (const file of files) {
      try {
        catalogFiles.push({ name: file.name, text: await file.text() });
      } catch (error) {
        throw new Error(`${file.name} · ${error.message}`);
      }
    }
    const imported = buildCatalog(catalogFiles);
    const products = mergeCatalogs(partial ? catalog?.products : undefined, [imported]);
    if (!partial && catalog) {
      const removed = Object.keys(catalog.products).filter((sku) => !Object.hasOwn(products, sku)).length;
      if (removed && !confirm(`${removed.toLocaleString("pt-BR")} SKUs do catálogo atual ficaram fora dos arquivos selecionados. Se o Shopify dividiu a exportação, selecione todas as partes juntas. Substituir o catálogo mesmo assim?`)) {
        report("Importação cancelada. Seu catálogo foi preservado.");
        return;
      }
    }
    catalog = { products, count: Object.keys(products).length, updatedAt: Date.now() };
    for (const item of state.queue) {
      if (applyCatalog(item, products)) cancelProductSearch(item);
    }
    await save(true);
    get(".catalog").open = false;
    const conflicts = Object.values(imported).filter((variants) => variants.some((variant) => variant.barcodeOptions?.length)).length;
    report(`Catálogo atualizado com ${catalog.count.toLocaleString("pt-BR")} SKUs.` +
      (conflicts ? ` ${conflicts.toLocaleString("pt-BR")} SKU(s) com EANs divergentes nos arquivos importados.` : ""));
  } catch (error) {
    report(error.message);
  } finally {
    updatingCatalog = false;
    renderCatalog();
    for (const item of state.queue) renderCard(item);
    scheduleSearches();
  }
}

function bindCatalog(buttonId, inputId, partial = false) {
  const input = get(inputId);
  get(buttonId).addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    updateCatalog(files, partial);
  });
}

get("#queue-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = get("#input");
  const seen = new Set(state.queue.map((item) => item.sku));
  const items = [];
  for (const value of input.value.split(/\r\n?|\n/)) {
    const sku = value.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\\+\s*$/, "").trim();
    if (seen.has(sku) || (!/^[a-z0-9][a-z0-9._/-]*$/i.test(sku) && !catalogMatches({ sku }).length)) continue;
    seen.add(sku);
    const item = { sku };
    applyCatalog(item, catalog?.products);
    items.push(item);
  }
  if (!items.length) {
    report("Cole novos SKUs, um por linha.");
    return;
  }
  state.queue.push(...items);
  input.value = "";
  renderQueue();
  scheduleSearches(items);
  save().catch((error) => report(error.message));
});

get("#close-dialog").addEventListener("click", () => dialog.close());
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || message.type !== "product-gallery") return;
  if (!dialogItem || !dialog.open) {
    report("Abra Escolher fonte no SKU desejado e importe a página novamente.");
    return;
  }
  if (message.page.error) {
    get("#dialog-status").textContent = message.page.error;
    return;
  }
  replaceSource(dialogItem, message.page.url, message.page.html);
});
dialog.addEventListener("close", () => { dialogItem = null; });
get("#retry").addEventListener("click", () => {
  if (!dialogItem) return;
  const item = dialogItem;
  scheduleSearches([item], true);
  renderAlternatives(item);
});
get("#url-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (dialogItem) replaceSource(dialogItem, get("#manual-url").value.trim());
});
bindCatalog("#update-catalog", "#catalog-file");
bindCatalog("#add-catalog", "#partial-catalog-files", true);
try {
  if (!stored[initialCatalogKey]) {
    const response = await fetch(chrome.runtime.getURL("catalogo-inicial.csv"));
    if (!response.ok) throw new Error("Falha ao abrir o catálogo incluído na extensão.");
    const initial = buildCatalog(await response.text());
    const products = { ...initial, ...catalog?.products };
    for (const [sku, current] of Object.entries(catalog?.products || {})) {
      products[sku] = current.map((entry) => {
        const match = initial[sku]?.find((candidate) =>
          candidate.handle === entry.handle && candidate.variant === (entry.variant || ""));
        return {
          ...entry,
          description: entry.description || match?.description || "",
          vendor: entry.vendor || match?.vendor || "",
          catalogPhotos: entry.catalogPhotos?.length ? entry.catalogPhotos : match?.catalogPhotos || []
        };
      });
    }
    catalog = { products, count: Object.keys(products).length, updatedAt: catalog?.updatedAt || Date.now() };
    for (const item of state.queue) {
      if (!item.title || item.titleSource === "catalog") applyCatalog(item, products);
    }
    await chrome.storage.local.set({ [initialCatalogKey]: true, [catalogKey]: catalog, [stateKey]: state });
  }
} catch (error) {
  report("Falha ao preparar o catálogo: " + error.message);
}
renderCatalog();
let queueChanged = false;
for (const item of state.queue) {
  if (item.titleSource === "catalog" && !item.handle) applyCatalog(item, catalog?.products);
  const reference = productReference(item);
  const gallery = item.gallery;
  const identityReview = photoIdentityReview(item.sku);
  const recheck = !gallery?.fromShopifyCatalog && (
    gallery?.additionalSources?.length && (gallery.validationVersion || 0) < galleryValidationVersion ||
    item.searchVersion < 42 && !gallery?.manual && item.sku === "58754" ||
    item.searchVersion === 40 && !gallery?.manual && (!gallery || galleryPending(gallery) || item.sku === "58136" ||
      variantConflict(searchPhrase(item), gallery.title) || /\b(?:round5|md9|jbl tune)\b/i.test(item.title)));
  if (recheck) {
    if (gallery) {
      gallery.variantApproved = false;
      gallery.variantPending = true;
    }
    item.searchVersion = 0;
    queueChanged = true;
  }
  if (gallery && identityReview && gallery.identityReview !== identityReview) {
    gallery.identityReview = identityReview;
    gallery.variantApproved = false;
    gallery.notes = [...(gallery.notes || []), identityReview];
    queueChanged = true;
  }
  if (item.sku === "58175" && !gallery?.fromShopifyCatalog &&
      (gallery && gallery.validationVersion < 18 || item.searchVersion === 37 && !gallery)) {
    delete item.gallery;
    delete item.exported;
    item.candidates = [];
    item.selected = [];
    item.searchVersion = 0;
    queueChanged = true;
    continue;
  }
  const needsVariantReview = gallery && (gallery.validationVersion < 15 && revisedSkuChecks.has(item.sku) ||
    gallery.validationVersion < 16 && updatedSkuChecks.has(item.sku));
  if (needsVariantReview && !gallery.fromShopifyCatalog) {
    gallery.variantApproved = false;
    gallery.variantPending = true;
    queueChanged = true;
  }
  if (!recheck && galleryPending(gallery) && item.selected?.length) {
    item.selected = [];
    queueChanged = true;
  }
  if (gallery && !gallery.manual && /\bfax\b/i.test(item.title || "") && /^\d{4}-\d{1,3}$/.test(reference || "") &&
      !gallery.exactBarcode && ![gallery.title, gallery.model, gallery.reason].some((text) => includesReference(text, reference))) {
    delete item.gallery;
    delete item.selected;
    delete item.exported;
    item.searchVersion = 0;
    queueChanged = true;
  }
}
if (queueChanged) save().catch((error) => report(error.message));
renderQueue();
scheduleSearches();
void reviewSavedPhotoCopies([...state.queue]);
const versionButton = get("#check-version");
const currentVersion = chrome.runtime.getManifest().version;
versionButton.textContent = "v" + currentVersion;
versionButton.addEventListener("click", () => verifyExtensionUpdate(true));
chrome.runtime.onMessage.addListener(message => {
  if (message.type === "check-extension-update") void verifyExtensionUpdate();
});
void verifyExtensionUpdate();

async function verifyExtensionUpdate(manual = false) {
  if (versionButton.disabled) return;
  versionButton.disabled = true;
  let failed = false;
  const local = await checkForUpdate({ currentVersion, url: chrome.runtime.getURL("manifest.json") });
  const update = local.available ? local : await checkForUpdate({ currentVersion, onFailure: () => { failed = true; } });
  versionButton.disabled = false;
  versionButton.textContent = "v" + currentVersion + (failed ? " · Tentar novamente" : "");
  if (!update.available) {
    if (manual) report(failed ? "Não foi possível consultar a versão publicada." : "Você já usa a versão mais recente disponível.");
    return;
  }
  const banner = get("#update-banner");
  if (!banner) return;
  get("#update-banner-title").textContent =
    local.available ? `Versão ${update.version} pronta na pasta. Clique em Recarregar agora.` :
      `Versão ${update.version} disponível. Clique em Atualizar agora.`;
  const notes = get("#update-banner-notes");
  notes.textContent = update.notes;
  notes.hidden = !update.notes;
  const applyButton = get("#apply-update");
  if (applyButton) {
    applyButton.disabled = false;
    applyButton.textContent = local.available ? "Recarregar agora" : "Atualizar agora";
    applyButton.onclick = async () => {
      if (local.available) {
        chrome.runtime.reload();
        return;
      }
      applyButton.disabled = true;
      applyButton.textContent = "Atualizando...";
      const result = await runNativeUpdate();
      if (result.ok && result.updated) {
        get("#update-banner-title").textContent = `Versão ${result.version} instalada. Recarregando...`;
        setTimeout(() => chrome.runtime.reload(), 600);
        return;
      }
      applyButton.disabled = false;
      applyButton.textContent = "Atualizar agora";
      if (result.ok && !result.updated) {
        get("#update-banner-title").textContent = result.message || "Você já está na versão mais recente.";
        return;
      }
      report(result.error || "Não foi possível atualizar automaticamente.");
      notes.textContent = result.error || "Não foi possível atualizar automaticamente.";
      notes.hidden = false;
    };
  }
  const targetUrl = extensionsPageUrl();
  get("#open-extensions").onclick = async () => {
    try {
      await chrome.tabs.create({ url: targetUrl });
    } catch {
      await navigator.clipboard?.writeText(targetUrl).catch(() => {});
      report(`Abra ${targetUrl} no navegador e clique em Recarregar.`);
    }
  };
  get("#dismiss-update").onclick = () => {
    banner.hidden = true;
  };
  banner.hidden = false;
}
