export function kabumPhotoKey(url) {
  return new URL(url).pathname.replace(/\/(?:xlarge|large|medium|small|thumb|original)\//i, "/")
    .replace(/_(?:p|m|g|gg)(?=\.(?:jpe?g|webp|png)$)/i, "").toLowerCase();
}

export function extractGallery(document, id) {
  const selected = new Map();
  const sizes = ["thumb", "small", "medium", "large", "xlarge", "original"];
  const add = (value, score = 0, upgradeOnly = false) => {
    try {
      const url = new URL(value);
      if (url.origin !== "https://images.kabum.com.br" || !url.pathname.startsWith("/produtos/fotos/")) return;
      if (!new RegExp("(^|/|_)" + id + "(?=/|_|\\.|-)").test(url.pathname)) return;
      const size = url.pathname.match(/\/(xlarge|large|medium|small|thumb|original)\//i);
      if (size) score += (sizes.indexOf(size[1].toLowerCase()) + 1) * 10000;
    const suffix = url.pathname.match(/_(p|m|g|gg)\.(?:jpe?g|webp|png)$/i);
    if (suffix) score += ["p", "m", "g", "gg"].indexOf(suffix[1].toLowerCase()) * 10000;
    const key = kabumPhotoKey(url.href);
      if (upgradeOnly && !selected.has(key)) return;
      if (!selected.has(key) || selected.get(key).score < score) selected.set(key, { url: url.href, score });
    } catch {
      // Empty or relative values are not CDN images.
    }
  };
  const root = document.querySelector("main") || document;
  for (const tag of root.querySelectorAll("img, source")) {
    add(tag.getAttribute("src"));
    add(tag.getAttribute("data-src"));
    for (const entry of (tag.getAttribute("srcset") || "").split(",")) {
      const [url, size] = entry.trim().split(/\s+/);
      add(url, parseInt(size, 10) || 0);
    }
  }
  for (const url of document.documentElement.innerHTML.match(/https:\/\/images\.kabum\.com\.br\/produtos\/fotos\/[^"'<>\\\s,]+/gi) || []) {
    add(url, 0, true);
  }
  const title = root.querySelector("h1")?.textContent.trim() || "";
  const sectionText = root.cloneNode(true);
  sectionText.querySelectorAll("script, style").forEach((tag) => tag.remove());
  const excerpts = Array.from((sectionText.textContent || "").matchAll(/(?:descriç[aã]o do produto|informaç[õo]es t[eé]cnicas)\s*([^]{0,600})/gi), (entry) => entry[1]);
  const technical = sectionText.querySelector("#technicalInfoSection");
  if (technical) {
    technical.querySelectorAll("br").forEach((line) => line.replaceWith("\n"));
    excerpts.unshift(technical.textContent);
  }
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(script.textContent);
      if (data["@type"] === "Product" && data.description) excerpts.push(String(data.description));
    } catch {
      // Ignore unrelated or invalid structured data.
    }
  }
  const explicitCodes = excerpts.flatMap((excerpt) => Array.from(
    excerpt.matchAll(/\b(?:modelo|refer[eê]ncia|mpn|part number|p\s*\.\s*n\.?)\s*[:#-]\s*([a-z\d]+(?:[./-][a-z\d]+)*)\b/gi),
    (match) => match[1].toUpperCase()
  ));
  return { title, photos: [...selected.values()].map((photo) => photo.url), explicitCodes: [...new Set(explicitCodes)] };
}
