import { pageByteLimit } from "./response-limits.js";

chrome.action.onClicked.addListener(async () => {
  const panelUrl = chrome.runtime.getURL("painel.html");
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
  const existing = contexts.find((context) => context.documentUrl === panelUrl);
  if (existing) {
    await chrome.tabs.update(existing.tabId, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.runtime.sendMessage({ type: "check-extension-update" }).catch(() => {});
  } else {
    await chrome.tabs.create({ url: panelUrl });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "capture-product-gallery",
    title: "Importar esta galeria para Fotos por SKU",
    contexts: ["page", "image"],
    documentUrlPatterns: ["https://*/*"]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "capture-product-gallery" || !tab?.id) return;
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
  const panel = contexts.find((context) => context.documentUrl === chrome.runtime.getURL("painel.html"));
  if (!panel) return;
  let page;
  try {
    const [capture] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [pageByteLimit],
      func: (maximum) => {
        const html = document.documentElement.outerHTML;
        if (html.length > maximum || new TextEncoder().encode(html).byteLength > maximum) {
          return { error: "A página ultrapassa o limite de 8 MB." };
        }
        return { url: location.href, html };
      }
    });
    page = capture?.result;
    if (!page) throw new Error("O navegador não retornou a página.");
  } catch {
    page = { error: "O navegador não conseguiu ler a página aberta." };
  }
  await chrome.tabs.update(panel.tabId, { active: true });
  await chrome.windows.update(panel.windowId, { focused: true });
  await chrome.runtime.sendMessage({ type: "product-gallery", page });
});
