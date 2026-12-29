import { readLimitedBytes } from "./response-limits.js";

const storefront = "https://www.syma.com.br";
const requestTimeoutMs = 12000;
const retryDelayMs = 450;

function isTransientStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason || new DOMException("Aborted", "AbortError"));
    };
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchWithRetry(url, init, signal, callerSignal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, { ...init, signal });
      if (attempt === 0 && isTransientStatus(response.status) && !callerSignal?.aborted) {
        await response.body?.cancel?.().catch(() => {});
        await wait(retryDelayMs, signal);
        continue;
      }
      return response;
    } catch (error) {
      if (attempt === 1 || callerSignal?.aborted || error?.name === "AbortError") throw error;
      await wait(retryDelayMs, signal);
    }
  }
}

async function readJson(url, signal, callerSignal) {
  const response = await fetchWithRetry(url, { credentials: "omit", headers: { Accept: "application/json" } }, signal, callerSignal);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`A consulta pública da Syma respondeu com HTTP ${response.status}.`);
  const contentType = response.headers.get("content-type")?.split(";")[0].trim();
  if (contentType !== "application/json" && !(contentType === "text/javascript" && new URL(url).pathname.endsWith(".js"))) {
    throw new Error("A consulta pública da Syma não retornou dados do catálogo.");
  }
  return JSON.parse(new TextDecoder().decode(await readLimitedBytes(response, 512 * 1024, "O cadastro da Syma", signal)));
}

async function readSearchHandles(sku, signal, callerSignal) {
  const url = `${storefront}/search?q=${encodeURIComponent(sku)}&type=product`;
  const response = await fetchWithRetry(url, { credentials: "omit", headers: { Accept: "text/html" } }, signal, callerSignal);
  if (!response.ok) return [];
  const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "text/html") return [];
  const html = new TextDecoder().decode(await readLimitedBytes(response, 1024 * 1024, "A busca pública da Syma", signal));
  const handles = [];
  for (const match of html.matchAll(/\/products\/([a-z0-9][a-z0-9-]*)/gi)) {
    const handle = match[1];
    if (!handles.includes(handle)) handles.push(handle);
    if (handles.length >= 6) break;
  }
  return handles;
}

function shopifyImages(images) {
  return [...new Set(images.filter(value => typeof value === "string" && /^(?:https:)?\/\/cdn\.shopify\.com\//i.test(value))
    .map(value => value.startsWith("//") ? "https:" + value : value))];
}

function exactVariantMatches(replies, sku) {
  const matches = replies.map(({ product }) => product)
    .filter(product => product && Array.isArray(product.variants) && typeof product.title === "string")
    .flatMap(product => product.variants.filter(variant => String(variant.sku || "").trim() === sku)
      .map(variant => ({ product, variant })));
  return matches.filter(({ variant }, index) => !variant.id ||
    matches.findIndex(match => match.variant.id === variant.id) === index);
}

export async function lookupPublicSku(sku, signal, knownHandle) {
  const deadline = AbortSignal.timeout(requestTimeoutMs);
  const request = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const query = new URLSearchParams({
    q: sku,
    "resources[type]": "product",
    "resources[limit]": "10",
    "resources[options][fields]": "variants.sku",
    "resources[options][unavailable_products]": "show"
  });
  const validHandle = handle => typeof handle === "string" && /^[a-z0-9][a-z0-9-]*$/i.test(handle);
  const pages = new Map();
  const load = handle => {
    if (!pages.has(handle)) {
      pages.set(handle, readJson(`${storefront}/products/${handle}.js`, request, signal)
        .then(product => ({ product }), error => ({ error })));
    }
    return pages.get(handle);
  };
  if (validHandle(knownHandle)) load(knownHandle);
  const suggestion = await readJson(`${storefront}/search/suggest.json?${query}`, request, signal)
    .then(results => ({ results }), error => ({ error }));
  const { results } = suggestion;
  const suggestions = results?.resources?.results?.products;
  if (Array.isArray(suggestions)) {
    for (const { handle } of suggestions.slice(0, 10)) if (validHandle(handle)) load(handle);
  }
  let replies = await Promise.all(pages.values());
  signal?.throwIfAborted();
  let exact = exactVariantMatches(replies, sku);
  if (!exact.length && !suggestion.error) {
    const htmlHandles = await readSearchHandles(sku, request, signal).catch(() => []);
    signal?.throwIfAborted();
    const added = htmlHandles.filter(handle => validHandle(handle) && !pages.has(handle)).slice(0, 6);
    if (added.length) {
      for (const handle of added) load(handle);
      replies = await Promise.all(pages.values());
      signal?.throwIfAborted();
      exact = exactVariantMatches(replies, sku);
    }
  }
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
