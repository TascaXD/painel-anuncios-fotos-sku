import { readLimitedBytes } from "./response-limits.js";

const storefront = "https://www.syma.com.br";

async function readJson(url, signal) {
  const response = await fetch(url, { credentials: "omit", headers: { Accept: "application/json" }, signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`A consulta pública da Syma respondeu com HTTP ${response.status}.`);
  const contentType = response.headers.get("content-type")?.split(";")[0].trim();
  if (contentType !== "application/json" && !(contentType === "text/javascript" && new URL(url).pathname.endsWith(".js"))) {
    throw new Error("A consulta pública da Syma não retornou dados do catálogo.");
  }
  return JSON.parse(new TextDecoder().decode(await readLimitedBytes(response, 512 * 1024, "O cadastro da Syma", signal)));
}

function shopifyImages(images) {
  return [...new Set(images.filter(value => typeof value === "string" && /^(?:https:)?\/\/cdn\.shopify\.com\//i.test(value))
    .map(value => value.startsWith("//") ? "https:" + value : value))];
}

export async function lookupPublicSku(sku, signal, knownHandle) {
  const deadline = AbortSignal.timeout(6500);
  const request = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const query = new URLSearchParams({
    q: sku,
    "resources[type]": "product",
    "resources[limit]": "4",
    "resources[options][fields]": "variants.sku",
    "resources[options][unavailable_products]": "show"
  });
  const validHandle = handle => typeof handle === "string" && /^[a-z0-9][a-z0-9-]*$/i.test(handle);
  const pages = new Map();
  const load = handle => {
    if (!pages.has(handle)) {
      pages.set(handle, readJson(`${storefront}/products/${handle}.js`, request)
        .then(product => ({ product }), error => ({ error })));
    }
    return pages.get(handle);
  };
  if (validHandle(knownHandle)) load(knownHandle);
  const suggestion = await readJson(`${storefront}/search/suggest.json?${query}`, request)
    .then(results => ({ results }), error => ({ error }));
  const { results } = suggestion;
  const suggestions = results?.resources?.results?.products;
  if (Array.isArray(suggestions)) {
    for (const { handle } of suggestions.slice(0, 4)) if (validHandle(handle)) load(handle);
  }
  const replies = await Promise.all(pages.values());
  signal?.throwIfAborted();
  const matches = replies.map(({ product }) => product)
    .filter(product => product && Array.isArray(product.variants) && typeof product.title === "string")
    .flatMap(product => product.variants.filter(variant => String(variant.sku || "").trim() === sku)
      .map(variant => ({ product, variant })));
  const exact = matches.filter(({ variant }, index) => !variant.id ||
    matches.findIndex(match => match.variant.id === variant.id) === index);
  const error = suggestion.error || replies.find(reply => reply.error)?.error;
  if (!exact.length && error) throw error;
  if (exact.length !== 1) return null;
  const [{ product, variant }] = exact;
  const images = product.variants.length === 1 && Array.isArray(product.images) ? product.images : [variant.featured_image?.src];
  return {
    title: product.title.trim(), vendor: product.vendor || "", description: product.description || "",
    barcode: String(variant.barcode || "").trim(), handle: product.handle || "",
    variant: variant.public_title || "", catalogPhotos: shopifyImages(images)
  };
}
