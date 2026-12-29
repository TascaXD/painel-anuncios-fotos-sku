export const VERSION_CHECK_URL = "https://raw.githubusercontent.com/TascaXD/PROJETOS/main/fotos-por-sku/versao.json";
export const UPDATER_HOST_NAME = "com.syma.fotos_por_sku.updater";

export function compareVersions(a, b) {
  const parse = (value) => String(value || "").trim().split(".").map((part) => Number.parseInt(part, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] || 0) - (right[index] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export async function checkForUpdate({
  currentVersion,
  fetchImpl = globalThis.fetch,
  url = VERSION_CHECK_URL,
  timeoutMs = 5000,
  onFailure,
} = {}) {
  if (!currentVersion || typeof fetchImpl !== "function") return { available: false };
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchImpl(url, { cache: "no-store", signal: controller?.signal });
    if (!response?.ok) throw new Error("Consulta indisponível");
    const data = await response.json();
    const remoteVersion = typeof data?.version === "string" ? data.version.trim() : "";
    if (!/^\d+(?:\.\d+){1,3}$/.test(remoteVersion)) throw new Error("Versão inválida");
    if (compareVersions(remoteVersion, currentVersion) <= 0) {
      return { available: false };
    }
    return {
      available: true,
      version: remoteVersion,
      notes: typeof data?.notes === "string" ? data.notes.trim() : "",
    };
  } catch {
    onFailure?.();
    return { available: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function extensionsPageUrl(userAgent = globalThis.navigator?.userAgent || "") {
  if (/\bOPR\//i.test(userAgent)) return "opera://extensions";
  if (/\bEdg\//i.test(userAgent)) return "edge://extensions";
  return "chrome://extensions";
}

export async function runNativeUpdate({
  runtime = globalThis.chrome?.runtime,
  hostName = UPDATER_HOST_NAME,
} = {}) {
  if (!runtime || typeof runtime.sendNativeMessage !== "function") {
    return { ok: false, error: "Atualizador local indisponível neste navegador." };
  }
  try {
    const response = await runtime.sendNativeMessage(hostName, { action: "update" });
    if (!response || typeof response !== "object") {
      return { ok: false, error: "Resposta inválida do atualizador local." };
    }
    return response;
  } catch (error) {
    const message = String(error?.message || error || "");
    if (/not found|native messaging host/i.test(message)) {
      return {
        ok: false,
        notInstalled: true,
        error: "Atualizador ainda não instalado neste PC. Execute atualizador\\instalar-atualizador.cmd uma única vez.",
      };
    }
    return { ok: false, error: message || "Não foi possível acionar o atualizador local." };
  }
}
