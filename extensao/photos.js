import { loadPhotoBitmap } from "./image-loader.js";

const outputSize = 1000;
const frameSize = 840;
export const minimumPhotoSize = 400;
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

export function replaceBlackBackdrop({ data, width, height }, { smoothEdges = false } = {}) {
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
  function whiten(region) {
    for (let i = 0; i < count; i++) {
      const pixel = queue[i];
      const offset = pixel * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = 255;
      if (region) regions[pixel] = region;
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
        visible >= frontier * .35 && near <= frontier * .9) whiten(3);
  }
  if (smoothEdges) {
    softenBackdropEdge(data, regions, width, height, background);
    removeBackdropSpecks(data, queue, width, height);
  }
  return true;
}

function softenBackdropEdge(data, regions, width, height, background) {
  const source = data.slice();
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const cleared = (pixel) => regions[pixel] === 1 || regions[pixel] === 3;
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const pixel = y * width + x;
      if (cleared(pixel)) continue;
      const offset = pixel * 4;
      const r = source[offset] - background[0];
      const g = source[offset + 1] - background[1];
      const b = source[offset + 2] - background[2];
      const peak = Math.max(r, g, b);
      let bestError = Infinity;
      let coverage = 1;
      let edgeColor;
      for (const [dx, dy] of directions) {
        const step = dy * width + dx;
        const alongAxis = !dx || !dy;
        const weakMatte = peak <= 22;
        if (!cleared(pixel - step) && !(cleared(pixel - 2 * step) && peak <= 55)) continue;
        // Fit this pixel as a mix of the original backdrop and a stable
        // nearby foreground color on the product side of the contour.
        const sampleLimit = (alongAxis && peak <= 30) || weakMatte ? 8 : 4;
        for (let sample = 2; sample <= sampleLimit; sample++) {
          const sx = x + dx * (sample + 1);
          const sy = y + dy * (sample + 1);
          if (sx < 0 || sx >= width || sy < 0 || sy >= height) break;
          if (cleared(pixel + sample * step) || cleared(pixel + (sample + 1) * step)) break;
          const at = (pixel + sample * step) * 4;
          const next = at + step * 4;
          if (Math.max(Math.abs(source[at] - source[next]), Math.abs(source[at + 1] - source[next + 1]),
              Math.abs(source[at + 2] - source[next + 2])) > 24) continue;
          const fr = source[at] - background[0];
          const fg = source[at + 1] - background[1];
          const fb = source[at + 2] - background[2];
          const foregroundPeak = Math.max(fr, fg, fb);
          if (foregroundPeak < 30) continue;
          const foregroundChroma = foregroundPeak - Math.min(fr, fg, fb);
          let alpha = (r * fr + g * fg + b * fb) / (fr * fr + fg * fg + fb * fb);
          let error = Math.max(Math.abs(r - alpha * fr), Math.abs(g - alpha * fg), Math.abs(b - alpha * fb));
          let color;
          // JPEG ringing can leave a neutral dark offset over a colored edge.
          // Estimate coverage from channel differences, then drop that offset.
          if ((alongAxis || weakMatte) && foregroundChroma >= 55 && peak <= 75 && !cleared(pixel + step)) {
            const channels = [r, g, b];
            const foreground = [fr, fg, fb];
            const strongest = foreground.indexOf(foregroundPeak);
            const weakest = foreground.indexOf(foregroundPeak - foregroundChroma);
            const chromaAlpha = Math.max(0, (channels[strongest] - channels[weakest]) / foregroundChroma);
            const residual = channels.map((value, i) => value - chromaAlpha * foreground[i]);
            const spread = Math.max(...residual) - Math.min(...residual);
            const offsetError = Math.max(...residual);
            if (chromaAlpha <= .55 && spread <= 17 && offsetError <= 60 && Math.min(...residual) >= -16 &&
                (sample > 4 || error > 13 || offsetError >= 10)) {
              alpha = chromaAlpha;
              error = spread * .5 + 3;
              color = foreground;
            }
          }
          if (sample > 4 && !color) continue;
          if (alpha < 0 || alpha > 1.05) continue;
          if (error <= 13 && error + sample < bestError) {
            bestError = error + sample;
            coverage = Math.min(1, alpha);
            edgeColor = color;
          }
        }
      }
      if (coverage >= .96) continue;
      for (let channel = 0; channel < 3; channel++) {
        data[offset + channel] = edgeColor
          ? coverage * (edgeColor[channel] + background[channel]) + (1 - coverage) * 255
          : source[offset + channel] + (1 - coverage) * (255 - background[channel]);
      }
    }
  }
}

function removeBackdropSpecks(data, queue, width, height) {
  const visited = new Uint8Array(queue.length);
  const edgeLimit = Math.max(2, Math.round(Math.min(width, height) * .012));
  const areaLimit = Math.ceil(edgeLimit ** 2 * .6);
  const isVisible = (pixel) => Math.min(data[pixel * 4], data[pixel * 4 + 1], data[pixel * 4 + 2]) < 236;
  let count;
  function add(pixel) {
    if (visited[pixel] || !isVisible(pixel)) return;
    visited[pixel] = 1;
    queue[count++] = pixel;
  }
  for (let seed = 0; seed < queue.length; seed++) {
    if (visited[seed] || !isVisible(seed)) continue;
    count = 0;
    add(seed);
    let left = width, right = 0, top = height, bottom = 0;
    let dark = 0;
    for (let i = 0; i < count; i++) {
      const pixel = queue[i];
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      if (count <= areaLimit) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        const offset = pixel * 4;
        const high = Math.max(data[offset], data[offset + 1], data[offset + 2]);
        const low = Math.min(data[offset], data[offset + 1], data[offset + 2]);
        if (high < 190 && high - low <= 34) dark++;
      }
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) add(ny * width + nx);
      }
    }
    // Remove tiny, detached dark marks. Eight-way connectivity keeps even
    // diagonal one-pixel features that are still attached to the product.
    if (count > areaLimit || dark < count * .5 || right - left >= edgeLimit || bottom - top >= edgeLimit) continue;
    for (let i = 0; i < count; i++) {
      const offset = queue[i] * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = 255;
    }
  }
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
    if (replaceBlackBackdrop(image, { smoothEdges: true })) {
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
    if (Math.max(originalWidth, originalHeight) < minimumPhotoSize) {
      throw new Error("Foto abaixo da resolução mínima de 400 px.");
    }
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
    const warnings = [];
    if (bounds.x <= 2 || bounds.y <= 2 || bounds.x + bounds.width >= prepared.width - 2 ||
        bounds.y + bounds.height >= prepared.height - 2) warnings.push("Produto próximo à borda na origem. Confira se há corte.");
    return { canvas, width: originalWidth, height: originalHeight, warnings };
  } finally {
    bitmap.close();
  }
}

export async function photoPreview(url) {
  const { canvas, width, height, warnings } = await framedPhoto(url, 280, 8000);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: .86 });
  return { blob, width, height, warnings };
}

export async function toJpeg(url, { signal } = {}) {
  const { canvas } = await framedPhoto(url, outputSize, 20000, signal);
  for (let quality = 92; ; quality = Math.max(5, quality - 5)) {
    signal?.throwIfAborted();
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: quality / 100 });
    if (blob.size <= 100_000) return blob;
    if (quality === 5) throw new Error("Não foi possível exportar esta foto com até 100 KB.");
  }
}

export async function downloadPhoto(blob, filename, overwrite = false) {
  const url = URL.createObjectURL(blob);
  try {
    const id = await chrome.downloads.download({ url, filename, saveAs: false, conflictAction: overwrite ? "overwrite" : "uniquify" });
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
