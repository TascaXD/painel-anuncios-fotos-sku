import test from "node:test";
import assert from "node:assert/strict";
import { deduplicateGallery } from "./extensao/gallery-quality.js";

test("fila antiga agrupa cópias da mesma foto da Amazon quando temporariamente indisponíveis", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  const gallery = {
    photos: [
      "https://m.media-amazon.com/images/I/71A6VBVMkeL._SL1500_.jpg",
      "https://m.media-amazon.com/images/I/71A6VBVMkeL._SL500_.jpg",
      "https://m.media-amazon.com/images/I/81Yao54pCiL._SL1500_.jpg"
    ]
  };
  const [first, copy, otherView] = gallery.photos;
  const result = await deduplicateGallery(gallery);
  assert.deepEqual(result.photos, [first, otherView]);
  assert.equal(result.duplicatePhotos[copy], first);
});
