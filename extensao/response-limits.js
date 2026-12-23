export const pageByteLimit = 8 * 1024 * 1024;

export async function readLimitedBytes(response, maximum, label, signal) {
  signal?.throwIfAborted();
  const reader = response.body?.getReader();
  const tooLarge = () => new Error(`${label} ultrapassa o limite de ${maximum / (1024 * 1024)} MB.`);
  if (!reader) return new Uint8Array();
  let finished = false;
  try {
    if (Number(response.headers.get("content-length")) > maximum) throw tooLarge();
    const chunks = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) {
        finished = true;
        break;
      }
      length += value.byteLength;
      if (length > maximum) throw tooLarge();
      chunks.push(value);
    }
    if (chunks.length === 1) return chunks[0];
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  } finally {
    if (!finished) reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
