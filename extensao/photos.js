import { loadPhotoBitmap } from "./image-loader.js";

const outputSize = 1000;
const frameSize = 840;
const isBackdropBlack = (data, offset) => Math.max(data[offset], data[offset + 1], data[offset + 2]) <= 20;

export function whitePhotoSample(bitmap) {
  const size = 64;
  const context = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true });
  context.fillStyle = "white";
  context.fillRect(0, 0, size, size);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size);
  const white = (x, y) => {
    const offset = (y * size + x) * 4;
    return Math.min(data[offset], data[offset + 1], data[offset + 2]) >= 247;
  };
  const edges = [0, 0, 0, 0];
  let darkEdges = 0;
  for (let i = 0; i < size; i++) {
    edges[0] += Number(white(i, 0));
    edges[1] += Number(white(i, size - 1));
    edges[2] += Number(white(0, i));
    edges[3] += Number(white(size - 1, i));
    for (const pixel of [i, (size - 1) * size + i, i * size, i * size + size - 1]) {
      darkEdges += Number(isBackdropBlack(data, pixel * 4));
    }
  }
  const corners = [[0, 0], [size - 3, 0], [0, size - 3], [size - 3, size - 3]].filter(([left, top]) => {
    let count = 0;
    for (let y = top; y < top + 3; y++) for (let x = left; x < left + 3; x++) count += Number(white(x, y));
    return count >= 8;
  });
  const whiteBackdrop = (corners.length >= 2 && edges.filter((edge) => edge >= size * .75).length >= 3) ||
    (corners.length >= 3 && edges.filter((edge) => edge >= size * .5).length >= 2);
  const blackBackdrop = darkEdges >= size * 4 * .9 && [0, size - 1, size * (size - 1), size * size - 1]
    .every((pixel) => isBackdropBlack(data, pixel * 4));
  return { context, data, size, whiteBackdrop, blackBackdrop };
}

export function replaceBlackBackdrop({ data, width, height }) {
  const queue = new Uint32Array(width * height);
  const regions = new Uint8Array(queue.length);
  const background = data.slice(0, 3);
  const backdropLimit = Math.min(20, Math.max(...background) + 7);
  let count = 0;
  function matchesBackdrop(pixel) {
    const offset = pixel * 4;
    return Math.max(data[offset], data[offset + 1], data[offset + 2]) <= backdropLimit;
  }
  function add(pixel, region) {
    if (regions[pixel] || !matchesBackdrop(pixel)) return;
    regions[pixel] = region;
    queue[count++] = pixel;
  }
  function flood(region) {
    for (let i = 0; i < count; i++) {
      const pixel = queue[i];
      const x = pixel % width;
      if (x > 0) add(pixel - 1, region);
      if (x < width - 1) add(pixel + 1, region);
      if (pixel >= width) add(pixel - width, region);
      if (pixel < queue.length - width) add(pixel + width, region);
    }
  }
  function whiten() {
    for (let i = 0; i < count; i++) {
      const offset = queue[i] * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = 255;
    }
  }
  for (let x = 0; x < width; x++) {
    add(x, 1);
    add((height - 1) * width + x, 1);
  }
  for (let y = 1; y < height - 1; y++) {
    add(y * width, 1);
    add(y * width + width - 1, 1);
  }
  flood(1);
  if (!count || count === queue.length) return false;
  whiten();

  // A cable loop can enclose a piece of the backdrop. A distance map lets us
  // recognize it even when the cable crosses the gap at an angle.
  const smallestGap = Math.max(4, Math.round(queue.length * .001));
  const largestGap = queue.length * .18;
  const maxBarrier = Math.max(2, Math.round(Math.min(width, height) * .15));
  const thinBarrier = Math.max(2, Math.round(Math.min(width, height) * .018));
  const distance = new Uint16Array(queue.length);
  function spread(pixel, depth) {
    if (regions[pixel] || distance[pixel]) return;
    distance[pixel] = depth;
    queue[count++] = pixel;
  }
  for (let i = 0; i < count; i++) {
    const pixel = queue[i];
    const depth = distance[pixel] + 1;
    if (depth > maxBarrier) break;
    const x = pixel % width;
    if (x > 0) spread(pixel - 1, depth);
    if (x < width - 1) spread(pixel + 1, depth);
    if (pixel >= width) spread(pixel - width, depth);
    if (pixel < queue.length - width) spread(pixel + width, depth);
  }
  for (let seed = 0; seed < queue.length; seed++) {
    if (regions[seed] || !matchesBackdrop(seed)) continue;
    count = 0;
    add(seed, 2);
    flood(2);
    if (count < smallestGap || count > largestGap) continue;
    let matches = 0;
    let frontier = 0;
    let near = 0;
    const exposed = [0, 0];
    for (let i = 0; i < count; i++) {
      const pixel = queue[i];
      const offset = pixel * 4;
      if (Math.abs(data[offset] - background[0]) <= 5 && Math.abs(data[offset + 1] - background[1]) <= 5 &&
          Math.abs(data[offset + 2] - background[2]) <= 5) matches++;
      const x = pixel % width;
      const horizontal = Number(x > 0 && regions[pixel - 1] !== 2) + Number(x < width - 1 && regions[pixel + 1] !== 2);
      const vertical = Number(pixel >= width && regions[pixel - width] !== 2) +
        Number(pixel < queue.length - width && regions[pixel + width] !== 2);
      frontier += horizontal + vertical;
      if (distance[pixel]) {
        exposed[0] += horizontal;
        exposed[1] += vertical;
        if (distance[pixel] <= thinBarrier) near += horizontal + vertical;
      }
    }
    const visible = exposed[0] + exposed[1];
    if (matches >= count * .9 && exposed.every((axis) => axis >= frontier * .08) &&
        visible >= frontier * .35 && near <= frontier * .9) whiten();
  }
  return true;
}

function photoOnWhite(bitmap) {
  const { whiteBackdrop, blackBackdrop } = whitePhotoSample(bitmap);
  if (whiteBackdrop) return bitmap;
  if (blackBackdrop) {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    if (replaceBlackBackdrop(image)) {
      context.putImageData(image, 0, 0);
      return canvas;
    }
  }
  throw new Error("Não foi possível preparar esta foto com fundo branco.");
}

function hasWhiteCorners(data, width, height) {
  if (width < 6 || height < 6) return false;
  const corners = [[0, 0], [width - 3, 0], [0, height - 3], [width - 3, height - 3]];
  return corners.filter(([left, top]) => {
    let white = 0;
    for (let y = top; y < top + 3; y++) {
      for (let x = left; x < left + 3; x++) {
        const offset = (y * width + x) * 4;
        if (Math.min(data[offset], data[offset + 1], data[offset + 2]) >= 246) white++;
      }
    }
    return white >= 8;
  }).length >= 3;
}

export function productBounds(bitmap) {
  const full = { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
  const sampleScale = Math.min(1, 192 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * sampleScale));
  const height = Math.max(1, Math.round(bitmap.height * sampleScale));
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  if (!hasWhiteCorners(data, width, height)) return full;

  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      if (Math.min(data[offset], data[offset + 1], data[offset + 2]) >= 248) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right - left < width * .15 || bottom - top < height * .15) return full;

  const paddingX = Math.max(1, (right - left + 1) * .012);
  const paddingY = Math.max(1, (bottom - top + 1) * .012);
  const x = Math.floor(Math.max(left - paddingX, 0) * bitmap.width / width);
  const y = Math.floor(Math.max(top - paddingY, 0) * bitmap.height / height);
  const endX = Math.ceil(Math.min(right + 1 + paddingX, width) * bitmap.width / width);
  const endY = Math.ceil(Math.min(bottom + 1 + paddingY, height) * bitmap.height / height);
  return { x, y, width: endX - x, height: endY - y };
}

async function framedPhoto(url, size, timeout, signal) {
  const { bitmap } = await loadPhotoBitmap(url, { timeout, signal });
  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;
  try {
    const canvas = new OffscreenCanvas(size, size);
    const context = canvas.getContext("2d", { alpha: false });
    const prepared = photoOnWhite(bitmap);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.imageSmoothingQuality = "high";
    const bounds = productBounds(prepared);
    const scale = Math.min(frameSize / bounds.width, frameSize / bounds.height);
    const width = Math.max(1, Math.round(bounds.width * scale));
    const height = Math.max(1, Math.round(bounds.height * scale));
    const previewScale = size / outputSize;
    context.drawImage(prepared, bounds.x, bounds.y, bounds.width, bounds.height,
      Math.floor((outputSize - width) / 2) * previewScale, Math.floor((outputSize - height) / 2) * previewScale,
      width * previewScale, height * previewScale);
    return { canvas, width: originalWidth, height: originalHeight };
  } finally {
    bitmap.close();
  }
}

export async function photoPreview(url) {
  const { canvas, width, height } = await framedPhoto(url, 280, 8000);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: .86 });
  return { blob, width, height };
}

export async function toJpeg(url, { signal } = {}) {
  const { canvas } = await framedPhoto(url, outputSize, 20000, signal);
  for (let quality = 92; ; quality = Math.max(45, quality - 5)) {
    signal?.throwIfAborted();
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: quality / 100 });
    if (blob.size <= 100 * 1024 || quality === 45) return blob;
  }
}

export async function downloadPhoto(blob, filename) {
  const url = URL.createObjectURL(blob);
  try {
    const id = await chrome.downloads.download({ url, filename, saveAs: false, conflictAction: "uniquify" });
    await new Promise((resolve, reject) => {
      const finish = (state) => {
        if (state !== "complete" && state !== "interrupted") return;
        clearTimeout(timeout);
        chrome.downloads.onChanged.removeListener(onChange);
        if (state === "complete") resolve();
        else reject(new Error("O navegador interrompeu o download."));
      };
      const onChange = (delta) => {
        if (delta.id === id) finish(delta.state?.current);
      };
      const timeout = setTimeout(() => {
        chrome.downloads.onChanged.removeListener(onChange);
        reject(new Error("O navegador demorou para confirmar o download."));
      }, 30000);
      chrome.downloads.onChanged.addListener(onChange);
      chrome.downloads.search({ id }).then(([download]) => finish(download?.state)).catch(() => {});
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
