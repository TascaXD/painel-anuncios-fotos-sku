import { documentedPhotoOriginal, imageIdentity } from "./sources.js";
import { minimumPhotoSize, productBounds, replaceBlackBackdrop, whitePhotoSample } from "./photos.js";
import { loadPhotoBitmap } from "./image-loader.js";
import { auditedPhotoDuplicate, keepAuditedSimilarViews } from "./photo-audit.js";

export { minimumPhotoSize };
export const photoDeduplicationVersion = 7;
const extensiveGalleryWarning = "Galeria extensa (> 8 fotos): confira se não há mistura de modelos/variantes.";

export function photoResolution(width, height) {
  const side = Math.max(width, height);
  if (side < minimumPhotoSize) return "Abaixo da resolução mínima";
  if (side < 600) return "Baixa resolução (upscale alto). Confira a nitidez.";
  return "";
}

export function galleryQualityReview(photos, diagnostics) {
  if (photos.length > 8) return extensiveGalleryWarning;
  const visible = new Set(photos);
  const low = diagnostics.filter(photo => visible.has(photo.url) && photo.width && photo.height &&
    Math.max(photo.width, photo.height) < 600);
  if (photos.length === 1 && low.length && Math.max(low[0].width, low[0].height) < 500) {
    return "Galeria com uma única foto de baixa resolução. Confira a nitidez.";
  }
  return low.length ? "Fotos com baixa resolução (upscale alto). Confira a nitidez antes de baixar." : "";
}

export function photoBackdropStatus(photo) {
  return photo.whiteBackdrop || photo.convertible ? "" : "Fundo fora do padrão";
}

export function galleryConfidence(gallery, { hasCatalogPhotos = false, barcode = "" } = {}) {
  if (gallery?.fromShopifyCatalog || (!gallery?.photos?.length && hasCatalogPhotos)) {
    return { score: null, evidence: ["Fotos já cadastradas no Shopify"] };
  }
  const evidence = [];
  if (!gallery?.photos?.length) return { score: null, evidence };
  if (gallery.identityConflict) return { score: 3, evidence };

  const exactBarcode = gallery.exactBarcode && !gallery.unreliableBarcode;
  const documentedReference = gallery.partNumberEvidence && gallery.corroboratingSources?.length;
  const reference = gallery.referenceConfirmed || documentedReference;
  const strongReference = reference && (gallery.directReference || documentedReference);
  if (exactBarcode) evidence.push(barcode ? `Mesmo EAN (${barcode})` : "Mesmo EAN");
  if (reference) evidence.push(gallery.referenceEvidence || (documentedReference ? "Referência equivalente documentada" : gallery.reason));
  if (gallery.brandConfirmed) evidence.push("Marca confirmada");
  if (gallery.titleCompatible) evidence.push("Título compatível");
  const shopifyMatches = gallery.shopifyMatchSources || [];
  if (shopifyMatches.length) evidence.push(`Foto do Shopify semelhante à de ${shopifyMatches.join(" e ")}`);
  const peerOnly = (gallery.corroboratingSources || []).filter((source) => !shopifyMatches.includes(source));
  if (peerOnly.length) evidence.push(`Fotos semelhantes às de ${peerOnly.join(" e ")}`);

  let score = gallery.titleCompatible ? 5 : 4;
  if (reference || exactBarcode) score = 6;
  if ((strongReference || exactBarcode) && (gallery.brandConfirmed || gallery.titleCompatible)) score = 7;
  if (strongReference && gallery.brandConfirmed) score = exactBarcode ? 9 : 8;
  if (gallery.confirmedVariant) score = 9;
  if (gallery.variantUnconfirmed || gallery.reviewMatch) score = Math.min(score, 7);
  if (score >= 8 && gallery.officialGallerySource) {
    score = 10;
    evidence.push(gallery.officialGallerySource === gallery.source
      ? `Galeria oficial da variante · ${gallery.source}`
      : `Todas as fotos conferidas com a galeria oficial de ${gallery.officialGallerySource}`);
  }
  return { score, evidence: evidence.filter(Boolean) };
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function alignedProduct(bitmap, convertible = false) {
  const size = 300;
  const sample = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true });
  sample.fillStyle = "white";
  sample.fillRect(0, 0, size, size);
  sample.imageSmoothingQuality = "high";
  sample.drawImage(bitmap, 0, 0, size, size);
  const { data } = sample.getImageData(0, 0, size, size);
  // Compare convertible and already-white copies using the same backdrop.
  const converted = convertible && replaceBlackBackdrop({ data, width: size, height: size });
  if (converted) sample.putImageData(new ImageData(data, size, size), 0, 0);
  let left = size, top = size, right = -1, bottom = -1;
  let darkPixels = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) >= 165) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
      darkPixels++;
    }
  }
  const width = right - left + 1, height = bottom - top + 1;
  const hasContrast = width >= 12 && height >= 12 && darkPixels >= width * height * .04;
  const bounds = hasContrast ? { x: left, y: top, width, height } : productBounds(converted ? sample.canvas : bitmap);
  const useSample = hasContrast || converted;
  const productWidth = useSample ? bounds.width * bitmap.width / size : bounds.width;
  const productHeight = useSample ? bounds.height * bitmap.height / size : bounds.height;
  const aligned = new OffscreenCanvas(80, 80).getContext("2d", { willReadFrequently: true });
  aligned.fillStyle = "white";
  aligned.fillRect(0, 0, 80, 80);
  aligned.imageSmoothingQuality = "high";
  aligned.drawImage(useSample ? sample.canvas : bitmap, bounds.x, bounds.y, bounds.width, bounds.height, 3, 3, 74, 74);
  return { pixels: aligned.getImageData(0, 0, 80, 80).data, ratio: productWidth / productHeight,
    area: productWidth * productHeight, hasContrast };
}

async function photoFingerprint(url, signal) {
  const { bitmap, bytes, format } = await loadPhotoBitmap(url, { signal });
  try {
    const { width, height } = bitmap;
    const { data: backdrop, size, whiteBackdrop, blackBackdrop } = whitePhotoSample(bitmap);
    const convertible = !whiteBackdrop && blackBackdrop && replaceBlackBackdrop({ data: backdrop, width: size, height: size });
    const backdropStatus = photoBackdropStatus({ whiteBackdrop, convertible });
    const aligned = alignedProduct(bitmap, convertible);
    // Keep memory bounded for exceptionally large images.
    if (width * height > 16_000_000) {
      return { width, height, aligned, format, backdropStatus, exact: "file:" + await sha256(bytes) };
    }
    const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    return { width, height, aligned, format, backdropStatus, exact: width + "x" + height + ":" + await sha256(data) };
  } finally {
    bitmap.close();
  }
}

function sameAlignedPhoto(first, second, comparison = "normal") {
  if (!first || !second || Math.max(first.ratio / second.ratio, second.ratio / first.ratio) >
      (comparison === "similar" ? 1.07 : 1.045)) return false;
  if (first.hasContrast !== second.hasContrast) return false;
  const area = 76 * 76;
  const transform = comparison === "mirror" || comparison === "rotation";
  const maximumDifference = (transform ? 4 : comparison === "similar" && first.hasContrast ? 17 :
    first.hasContrast ? 14 : 3) * area * 3;
  const maximumChanged = (transform ? .055 : comparison === "similar" && first.hasContrast ? .23 :
    first.hasContrast ? .18 : .06) * area;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    let difference = 0, changed = 0, signal = 0;
    for (let y = 2; y < 78 && difference <= maximumDifference && changed <= maximumChanged; y++) {
      for (let x = 2; x < 78; x++) {
        const red = (y * 80 + x) * 4;
        const otherX = transform ? 79 - x - dx : x + dx;
        const otherY = comparison === "rotation" ? 79 - y - dy : y + dy;
        const other = (otherY * 80 + otherX) * 4;
        const dr = Math.abs(first.pixels[red] - second.pixels[other]);
        const dg = Math.abs(first.pixels[red + 1] - second.pixels[other + 1]);
        const db = Math.abs(first.pixels[red + 2] - second.pixels[other + 2]);
        difference += dr + dg + db;
        if (!first.hasContrast) {
          signal += 1530 - first.pixels[red] - first.pixels[red + 1] - first.pixels[red + 2] -
            second.pixels[other] - second.pixels[other + 1] - second.pixels[other + 2];
        }
        if (Math.max(dr, dg, db) > 23) changed++;
      }
    }
    if (difference <= maximumDifference && changed <= maximumChanged &&
      (first.hasContrast || difference <= signal * .13)) return true;
  }
  return false;
}

export function photoSimilarity(first, second) {
  if (!first || !second) return "";
  if (sameAlignedPhoto(first, second, "mirror")) return "Possível cópia espelhada. Confira a orientação.";
  if (sameAlignedPhoto(first, second, "rotation")) return "Possível cópia girada 180°. Confira a orientação.";
  if (sameAlignedPhoto(first, second, "similar")) return "Vista semelhante a outra foto. Confira se acrescenta algum detalhe.";
  return "";
}

function sameMousepadTopView(first, second) {
  if (!first.hasContrast || !second.hasContrast || Math.min(first.ratio, second.ratio) < 1.15 ||
      Math.max(first.ratio, second.ratio) > 1.45 ||
      Math.max(first.ratio / second.ratio, second.ratio / first.ratio) > 1.09) return false;

  // A top-down shot fills the crop with one dark, neutral surface. Oblique shots
  // and packaging leave much more of the rectangle uncovered.
  const size = 74;
  const darkNeutral = (pixels, offset) => {
    const high = Math.max(pixels[offset], pixels[offset + 1], pixels[offset + 2]);
    const low = Math.min(pixels[offset], pixels[offset + 1], pixels[offset + 2]);
    return high <= 110 && high - low <= 28;
  };
  let firstSurface = 0, secondSurface = 0, sharedSurface = 0;
  for (let y = 3; y < 77; y++) for (let x = 3; x < 77; x++) {
    const offset = (y * 80 + x) * 4;
    const a = darkNeutral(first.pixels, offset);
    const b = darkNeutral(second.pixels, offset);
    firstSurface += Number(a);
    secondSurface += Number(b);
    sharedSurface += Number(a && b);
  }
  return Math.min(firstSurface, secondSurface) >= size ** 2 * .96 && sharedSurface >= size ** 2 * .94;
}

function samePhotoVersion(first, second, allowMousepadTopView) {
  if (!first || !second) return false;
  if (first.exact === second.exact) return true;
  return sameAlignedPhoto(first.aligned, second.aligned) ||
    (allowMousepadTopView && sameMousepadTopView(first.aligned, second.aligned));
}

function finishDeduplication(gallery, photos, duplicates, similarities = new Map()) {
  const selected = new Set(photos);
  const diagnostics = new Map((gallery.photoDiagnostics || []).map(photo => [photo.url, photo]));
  if (diagnostics.size) {
    for (const url of photos) if (!diagnostics.has(url)) diagnostics.set(url, { url });
    for (const [url, photo] of diagnostics) {
      const status = selected.has(url) ? "Exibida" : duplicates.has(url) ? "Duplicada" :
        photo.status === "Exibida" || photo.status === "Melhor cópia do ângulo" ? "Fundo não selecionado" : photo.status;
      diagnostics.set(url, { ...photo, status });
    }
  }
  const photoDiagnostics = [...diagnostics.values()];
  return { ...gallery, photos, photoDiagnostics, photoSimilarity: Object.fromEntries(similarities),
    qualityReview: galleryQualityReview(photos, photoDiagnostics),
    duplicatePhotos: Object.fromEntries(duplicates), photoDeduplicationVersion };
}

export async function deduplicateGallery(gallery, signal) {
  const urls = [...new Set(gallery.photos)];
  const documentedOriginals = new Map(gallery.identityConflict ? [] :
    urls.map(url => [url, documentedPhotoOriginal(url)]).filter(([, original]) => original));
  const fingerprints = new Map();
  const fingerprintFor = (url) => {
    if (!fingerprints.has(url)) fingerprints.set(url, photoFingerprint(url, signal).catch(() => null));
    return fingerprints.get(url);
  };
  const images = [];
  for (let offset = 0; offset < urls.length; offset += 3) {
    signal?.throwIfAborted();
    const batch = urls.slice(offset, offset + 3);
    const resolved = await Promise.all(batch.map(async (input, index) => {
      const original = documentedOriginals.get(input);
      const fingerprint = original && await fingerprintFor(original);
      if (fingerprint && !fingerprint.backdropStatus && Math.max(fingerprint.width, fingerprint.height) >= minimumPhotoSize) {
        return { input, url: original, index: offset + index, fingerprint };
      }
      signal?.throwIfAborted();
      return { input, url: input, index: offset + index, fingerprint: await fingerprintFor(input) };
    }));
    signal?.throwIfAborted();
    images.push(...resolved);
  }
  const area = ({ fingerprint }) => fingerprint?.aligned.area || 0;
  const isPng = ({ fingerprint }) => Number(fingerprint?.format === "image/png");
  const identity = [gallery.title, gallery.model].join(" ");
  const allowMousepadTopView = !gallery.identityConflict && (gallery.referenceConfirmed || gallery.exactBarcode) &&
    /\bfortrek\b/i.test(identity) && /\bmpg10[12]\b/i.test(identity) && /\bpret[oa]\b/i.test(identity);
  const rejection = ({ fingerprint }) => fingerprint && (Math.max(fingerprint.width, fingerprint.height) < minimumPhotoSize
    ? "Abaixo da resolução mínima" : fingerprint.backdropStatus);
  const measured = new Map(images.filter(image => image.fingerprint && !rejection(image)).map(image => [image.input, image]));
  const reviewedCopies = new Map();
  for (const image of images) {
    const preferred = measured.get(auditedPhotoDuplicate(gallery.auditSku, image.input, urls));
    if (!preferred) continue;
    preferred.index = Math.min(preferred.index, image.index);
    reviewedCopies.set(image.input, preferred.input);
  }
  images.sort((a, b) => area(b) - area(a) || isPng(b) - isPng(a) || a.index - b.index);
  const groups = [];
  const duplicates = new Map();
  const similarities = new Map();
  for (const image of images) {
    if (reviewedCopies.has(image.input)) continue;
    if (rejection(image)) continue;
    const original = documentedOriginals.get(image.input);
    const group = groups.find((entry) => entry.url === image.url ||
      (original && entry.fingerprint && documentedOriginals.get(entry.input) === original) ||
      (!keepAuditedSimilarViews(gallery.auditSku, entry.input, image.input) &&
        (samePhotoVersion(entry.fingerprint, image.fingerprint, allowMousepadTopView) ||
          (!image.fingerprint && URL.canParse(entry.url) && URL.canParse(image.url) &&
            imageIdentity(new URL(entry.url)) === imageIdentity(new URL(image.url))))));
    if (group) {
      group.index = Math.min(group.index, image.index);
      if (image.input !== group.url) duplicates.set(image.input, group.url);
    } else {
      for (const entry of groups) {
        const message = photoSimilarity(entry.fingerprint?.aligned, image.fingerprint?.aligned);
        if (message) {
          similarities.set(image.url, message);
          if (!similarities.has(entry.url)) similarities.set(entry.url, message);
        }
      }
      groups.push(image);
      if (image.input !== image.url) duplicates.set(image.input, image.url);
    }
  }
  for (const [copy, preferred] of reviewedCopies) duplicates.set(copy, duplicates.get(preferred) || preferred);
  groups.sort((a, b) => a.index - b.index);
  const originalsShown = images.filter(({ fingerprint }) => fingerprint).map(image => ({
    url: image.url, width: image.fingerprint.width, height: image.fingerprint.height,
    ...(rejection(image) && { status: rejection(image) })
  }));
  const diagnostics = new Map((gallery.photoDiagnostics || []).map(entry => [entry.url, entry]));
  for (const photo of originalsShown) diagnostics.set(photo.url, { ...diagnostics.get(photo.url), ...photo });
  return finishDeduplication({ ...gallery, photoDiagnostics: [...diagnostics.values()] },
    groups.map(({ url }) => url), duplicates, similarities);
}

async function measurePhoto(url, signal, compareOfficial = false) {
  const { bitmap } = await loadPhotoBitmap(url, { signal });
  try {
    const { width, height } = bitmap;
    if (Math.max(width, height) < minimumPhotoSize) return { url, width, height };
    const { context, data, size, whiteBackdrop, blackBackdrop } = whitePhotoSample(bitmap);
    const image = { data, width: size, height: size };
    const convertible = !whiteBackdrop && blackBackdrop && replaceBlackBackdrop(image);
    if (convertible) context.putImageData(new ImageData(data, size, size), 0, 0);
    let left = size, top = size, right = -1, bottom = -1;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      if (Math.min(data[offset], data[offset + 1], data[offset + 2]) >= 238) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    const cropWidth = right - left + 1;
    const cropHeight = bottom - top + 1;
    if (cropWidth < 8 || cropHeight < 8) return null;
    const sample = new OffscreenCanvas(16, 16).getContext("2d");
    sample.imageSmoothingQuality = "high";
    sample.drawImage(context.canvas, left, top, cropWidth, cropHeight, 0, 0, 16, 16);
    let officialSample;
    if (compareOfficial) {
      const context = new OffscreenCanvas(96, 96).getContext("2d");
      context.fillStyle = "white";
      context.fillRect(0, 0, 96, 96);
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, 96, 96);
      officialSample = context.getImageData(0, 0, 96, 96).data;
    }
    return { url, width, height, pixels: sample.getImageData(0, 0, 16, 16).data, whiteBackdrop, convertible, officialSample };
  } finally {
    bitmap.close();
  }
}

export function samePhoto(first, second, maxDifference = 16) {
  let distance = 0;
  for (let offset = 0; offset < first.pixels.length; offset += 4) {
    for (let channel = 0; channel < 3; channel++) {
      distance += Math.abs(first.pixels[offset + channel] - second.pixels[offset + channel]);
    }
  }
  return distance / (first.pixels.length * 0.75) <= maxDifference;
}

export function rankGalleries(entries) {
  const reliableBarcode = (gallery) => gallery.exactBarcode && !gallery.unreliableBarcode;
  return entries.map((entry) => {
    const peers = entries.filter((peer) => peer !== entry && peer.gallery.source !== entry.gallery.source &&
      !peer.gallery.identityConflict && (peer.gallery.referenceConfirmed || reliableBarcode(peer.gallery)) &&
      (entry.gallery.referenceConfirmed || reliableBarcode(entry.gallery) || entry.gallery.partNumberEvidence));
    const corroboratingSources = new Set();
    let sharedResolution = 0;
    const median = entry.photos.filter((photo) => photo.whiteBackdrop || photo.convertible)
      .map((photo) => photo.width * photo.height).sort((a, b) => a - b);
    for (const photo of entry.photos) {
      for (const peer of peers) {
        if (!peer.photos.some((other) => samePhoto(photo, other))) continue;
        corroboratingSources.add(peer.gallery.source);
        sharedResolution = Math.max(sharedResolution, photo.width * photo.height);
      }
    }
    const barcodeVerified = reliableBarcode(entry.gallery) || (entry.gallery.referenceConfirmed &&
      peers.some((peer) => reliableBarcode(peer.gallery) && corroboratingSources.has(peer.gallery.source)));
    return { ...entry, barcodeVerified, corroboratingSources: [...corroboratingSources], sharedResolution, medianResolution: median[Math.floor(median.length / 2)] || 0 };
  }).filter((entry) => entry.gallery.photos.length && (!entry.gallery.pendingPartNumber || entry.gallery.partNumberEvidence) &&
    (!entry.gallery.partNumberEvidence || entry.corroboratingSources.length))
    .sort((a, b) => Number(Boolean(a.gallery.variantPending || a.gallery.variantUnconfirmed || a.gallery.reviewMatch || a.gallery.identityConflict)) -
      Number(Boolean(b.gallery.variantPending || b.gallery.variantUnconfirmed || b.gallery.reviewMatch || b.gallery.identityConflict)) ||
    Number(Boolean(a.gallery.convertedBackdrop)) - Number(Boolean(b.gallery.convertedBackdrop)) ||
    Number(Boolean(b.barcodeVerified)) - Number(Boolean(a.barcodeVerified)) ||
    Number(Boolean(b.gallery.referenceConfirmed || b.corroboratingSources.length)) -
    Number(Boolean(a.gallery.referenceConfirmed || a.corroboratingSources.length)) ||
    b.gallery.photos.length - a.gallery.photos.length || b.sharedResolution - a.sharedResolution || b.medianResolution - a.medianResolution);
}

export async function chooseGallery(galleries, signal, catalogPhotos = [], { preferredUrl, shopifyFallback, onUnavailable } = {}) {
  const compareOfficial = galleries.length > 1 && galleries.some((gallery) => gallery.officialPhotos?.length);
  const catalogSamples = Promise.all(catalogPhotos.map((url) => measurePhoto(url, signal).catch(() => null)))
    .then((photos) => photos.filter((photo) => photo?.pixels));
  const measured = await Promise.all(galleries.map(async (gallery) => {
    const photos = [];
    const diagnostics = [];
    for (let offset = 0; offset < gallery.photos.length; offset += 3) {
      signal?.throwIfAborted();
      const samples = await Promise.all(gallery.photos.slice(offset, offset + 3).map(async url => {
        const urls = [...new Set([url, ...(gallery.photoAlternatives?.[imageIdentity(new URL(url))] || [])])];
        const measured = await Promise.all(urls.map(value => measurePhoto(value, signal, compareOfficial).catch(() => null)));
        const best = measured.filter(sample => sample?.pixels).sort((a, b) =>
          Number(b.whiteBackdrop) - Number(a.whiteBackdrop) || Number(b.convertible) - Number(a.convertible) ||
          b.width * b.height - a.width * a.height)[0];
        for (const [index, value] of urls.entries()) {
          const sample = measured[index];
          diagnostics.push({ url: value, width: sample?.width, height: sample?.height,
            status: !sample ? "Falha ao carregar imagem" : !sample.pixels ? "Abaixo da resolução mínima" :
              photoBackdropStatus(sample) || (sample === best ? "Melhor cópia do ângulo" : "Outra resolução do mesmo ângulo") });
        }
        return best;
      }));
      photos.push(...samples.filter(Boolean));
    }
    const white = photos.filter((photo) => photo.whiteBackdrop);
    const convertible = photos.filter((photo) => photo.convertible);
    const usable = [...white, ...convertible];
    const known = await catalogSamples;
    const matchesCatalog = !gallery.identityConflict && usable.some((photo) => known.some((sample) => samePhoto(photo, sample, 8)));
    const supported = gallery.needsCatalogPhoto && usable.some((photo) => known.some((sample) => samePhoto(photo, sample)));
    const updated = { ...gallery, photoDiagnostics: diagnostics, photos: usable.map((photo) => photo.url), convertedBackdrop: Boolean(convertible.length),
      shopifyMatchSources: matchesCatalog ? [gallery.source] : [], corroboratingSources: [] };
    if (supported) {
      updated.reason = "Título compatível · foto coincide com o Shopify";
    }
    return { gallery: updated, photos, eligible: !gallery.needsCatalogPhoto || supported };
  }));
  signal?.throwIfAborted();
  for (const { gallery, eligible } of measured) {
    if (!gallery.photos.length) {
      const failed = gallery.photoDiagnostics?.some(photo => photo.status === "Falha ao carregar imagem");
      const background = gallery.photoDiagnostics?.some(photo => photo.status === "Fundo fora do padrão");
      onUnavailable?.(gallery.url, failed ? "Não foi possível carregar as fotos. Tente novamente." :
        background ? "Não foi possível deixar o fundo branco automaticamente. Escolha outra foto." :
        "As fotos são pequenas demais. Escolha uma fonte com imagens de pelo menos 400 px.");
    }
    else if (!eligible) onUnavailable?.(gallery.url, "As fotos não confirmam a variante do cadastro.");
  }
  const ranked = rankGalleries(measured.filter(({ eligible }) => eligible));
  const winner = ranked.find(({ gallery }) => gallery.url === preferredUrl) || ranked[0];
  if (!winner) {
    if (!shopifyFallback) return undefined;
    const known = await catalogSamples;
    signal?.throwIfAborted();
    const white = known.filter((photo) => photo.whiteBackdrop);
    const usable = known.filter(photo => !photoBackdropStatus(photo));
    if (!usable.length) return undefined;
    return deduplicateGallery({ ...shopifyFallback, url: usable[0].url, photos: usable.map(({ url }) => url),
      photoDiagnostics: known.map(photo => ({ url: photo.url, width: photo.width, height: photo.height,
        status: photoBackdropStatus(photo) || "Exibida" })),
      convertedBackdrop: usable.length > white.length }, signal);
  }
  const gallery = await deduplicateGallery(winner.gallery, signal);
  const declared = new Set((gallery.officialPhotos || []).map(url => imageIdentity(new URL(url))));
  if (!gallery.identityConflict && gallery.photos.length && gallery.photos.every((url) => declared.has(imageIdentity(new URL(url))))) {
    gallery.officialGallerySource = gallery.source;
  } else if (compareOfficial && !gallery.identityConflict) {
    const samples = winner.photos.filter(({ url }) => gallery.photos.includes(url));
    const official = measured.find((entry) => {
      if (entry.gallery.url === gallery.url || entry.gallery.source === gallery.source || entry.gallery.identityConflict) return false;
      const references = entry.photos.filter(({ url }) => entry.gallery.officialPhotos?.includes(url));
      return references.length && samples.length === gallery.photos.length &&
        samples.every((photo) => references.some((sample) => matchesOfficialPhoto(photo, sample)));
    });
    if (official) gallery.officialGallerySource = official.gallery.source;
  }
  if (gallery.shopifyMatchSources.length) {
    for (const entry of measured) {
      if (!entry.gallery.referenceConfirmed && !entry.gallery.exactBarcode) continue;
      for (const source of entry.gallery.shopifyMatchSources) {
        if (!gallery.shopifyMatchSources.includes(source)) gallery.shopifyMatchSources.push(source);
      }
    }
  }
  if (!winner.corroboratingSources.length) return gallery;
  return { ...gallery, corroboratingSources: winner.corroboratingSources,
    reason: `${gallery.reason} · foto coincide com ${winner.corroboratingSources.join(", ")}` };
}

function matchesOfficialPhoto(first, second) {
  const ratio = first.width * second.height / (first.height * second.width);
  if (!first.officialSample || !second.officialSample || Math.abs(ratio - 1) > 0.015) return false;
  if (first.url === second.url) return true;
  let difference = 0;
  let changed = 0;
  for (let offset = 0; offset < first.officialSample.length; offset += 4) {
    const red = Math.abs(first.officialSample[offset] - second.officialSample[offset]);
    const green = Math.abs(first.officialSample[offset + 1] - second.officialSample[offset + 1]);
    const blue = Math.abs(first.officialSample[offset + 2] - second.officialSample[offset + 2]);
    difference += red + green + blue;
    if (Math.max(red, green, blue) > 16) changed++;
  }
  const pixels = first.officialSample.length / 4;
  return difference <= pixels * 4.5 && changed <= pixels * .01;
}
