import { readLimitedBytes } from "./response-limits.js";

const imageByteLimit = 16 * 1024 * 1024;
const edgeLimit = 8192;
const pixelLimit = 24_000_000;

function checkDimensions(width, height) {
  if (width < 1 || height < 1 || width > edgeLimit || height > edgeLimit || width * height > pixelLimit) {
    throw new Error("A imagem ultrapassa o limite de 8.192 pixels por lado ou 24 megapixels.");
  }
}

function jpegSize(view) {
  for (let offset = 2; offset + 3 < view.byteLength;) {
    if (view.getUint8(offset++) !== 0xff) break;
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) offset++;
    if (offset + 2 >= view.byteLength) break;
    const marker = view.getUint8(offset++);
    if (marker === 0xd9 || marker === 0xda) break;
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > view.byteLength) break;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
      return [view.getUint16(offset + 5), view.getUint16(offset + 3)];
    }
    offset += length;
  }
  return [];
}

function* imageBoxes(view, start, end) {
  for (let offset = start; offset + 8 <= end;) {
    let size = view.getUint32(offset);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end || view.getUint32(offset + 8)) return;
      size = view.getUint32(offset + 12);
      header = 16;
    } else if (size === 0) size = end - offset;
    if (size < header || offset + size > end) return;
    yield { type: view.getUint32(offset + 4), start: offset + header, end: offset + size };
    offset += size;
  }
}

function checkAvif(view) {
  function child(parent, type, skip = 0) {
    if (!parent) return;
    for (const box of imageBoxes(view, parent.start + skip, parent.end)) {
      if (box.type === type) return box;
    }
  }
  const meta = child({ start: 0, end: view.byteLength }, 0x6d657461); // meta
  const properties = child(meta, 0x69707270, 4); // iprp
  const container = child(properties, 0x6970636f); // ipco
  if (!container) return false;
  let found = false;
  for (const box of imageBoxes(view, container.start, container.end)) {
    if (box.type !== 0x69737065 || box.end - box.start < 12) continue; // ispe
    checkDimensions(view.getUint32(box.start + 4), view.getUint32(box.start + 8));
    found = true;
  }
  return found;
}

function checkedPhotoType(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (start, end) => String.fromCharCode(...bytes.subarray(start, end));
  const checked = (format, width, height) => {
    if (width === undefined) throw new Error("Não foi possível ler as dimensões da imagem.");
    checkDimensions(width, height);
    return `image/${format}`;
  };
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && ascii(12, 16) === "IHDR") {
    return checked("png", view.getUint32(16), view.getUint32(20));
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return checked("jpeg", ...jpegSize(view));
  if (bytes.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    const chunk = ascii(12, 16);
    if (chunk === "VP8X") {
      const dimension = (offset) => 1 + view.getUint16(offset, true) + (bytes[offset + 2] << 16);
      return checked("webp", dimension(24), dimension(27));
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const size = view.getUint32(21, true);
      return checked("webp", 1 + (size & 0x3fff), 1 + ((size >>> 14) & 0x3fff));
    }
    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return checked("webp", view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
    }
  }
  if (bytes.length >= 16 && ascii(4, 8) === "ftyp") {
    const end = Math.min(view.getUint32(0), bytes.length);
    for (let offset = 8; offset + 4 <= end; offset += 4) {
      if (offset === 12 || ascii(offset, offset + 4) !== "avif") continue;
      if (checkAvif(view)) return "image/avif";
      break;
    }
  }
  if (bytes.length >= 10 && /^GIF8[79]a$/.test(ascii(0, 6))) {
    return checked("gif", view.getUint16(6, true), view.getUint16(8, true));
  }
  if (bytes.length >= 26 && ascii(0, 2) === "BM") {
    const header = view.getUint32(14, true);
    if (header === 12) return checked("bmp", view.getUint16(18, true), view.getUint16(20, true));
    if (header >= 40) return checked("bmp", view.getInt32(18, true), Math.abs(view.getInt32(22, true)));
  }
  throw new Error("Formato de imagem não reconhecido.");
}

export async function loadPhotoBitmap(url, { signal, timeout = 4500 } = {}) {
  const deadline = AbortSignal.timeout(timeout);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const response = await fetch(url, { credentials: "omit", signal: requestSignal });
  if (!response.ok) throw new Error(`A imagem respondeu com HTTP ${response.status}.`);
  const bytes = await readLimitedBytes(response, imageByteLimit, "A imagem", requestSignal);
  const format = checkedPhotoType(bytes);
  const bitmap = await createImageBitmap(new Blob([bytes], { type: format }));
  try {
    requestSignal.throwIfAborted();
    checkDimensions(bitmap.width, bitmap.height);
    return { bitmap, bytes, format };
  } catch (error) {
    bitmap.close();
    throw error;
  }
}
