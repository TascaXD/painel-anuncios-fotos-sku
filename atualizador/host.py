"""Host Native Messaging para atualizar a extensão Fotos por SKU via GitHub."""
from __future__ import annotations

import io
import json
import os
import re
import shutil
import struct
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

HOST_NAME = "com.syma.fotos_por_sku.updater"
DEFAULT_VERSION_URL = "https://raw.githubusercontent.com/TascaXD/PROJETOS/main/fotos-por-sku/versao.json"
ALLOWED_HOSTS = {
    "github.com",
    "raw.githubusercontent.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "codeload.github.com",
}
PROTECTED_FILES = {"catalogo-inicial.csv"}
MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024  # 50 MB
VERSION_RE = re.compile(r"^\d+(?:\.\d+){1,3}$")


def parse_version(value: str) -> tuple[int, ...]:
    return tuple(int(part) for part in str(value).strip().split("."))


def is_allowed_https_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(str(url).strip())
    except Exception:
        return False
    return (
        parsed.scheme == "https"
        and bool(parsed.hostname)
        and parsed.hostname.lower() in ALLOWED_HOSTS
    )


def validate_relative_path(raw_name: str) -> str:
    normalized = str(raw_name or "").replace("\\", "/").lstrip("/")
    if not normalized or normalized.endswith("/"):
        return ""
    parts = Path(normalized).parts
    if any(part in ("", ".", "..") for part in parts):
        raise ValueError(f"Caminho inseguro no pacote: {raw_name}")
    if ":" in parts[0]:
        raise ValueError(f"Caminho absoluto inválido no pacote: {raw_name}")
    return "/".join(parts)


def download_bytes(url: str, max_bytes: int = MAX_DOWNLOAD_BYTES, timeout: int = 20) -> bytes:
    if not is_allowed_https_url(url):
        raise ValueError("URL de atualização não permitida. Use apenas HTTPS do GitHub.")
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "FotosPorSKU-Updater/1.0",
            "Cache-Control": "no-cache",
        },
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        final_url = response.geturl()
        if final_url and not is_allowed_https_url(final_url):
            raise ValueError("Redirecionamento para domínio não permitido.")
        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = response.read(65536)
            if not chunk:
                break
            total += len(chunk)
            if total > max_bytes:
                raise ValueError("Arquivo de atualização excede o tamanho máximo permitido.")
            chunks.append(chunk)
        return b"".join(chunks)


def extract_zip_entries(zip_bytes: bytes) -> dict[str, bytes]:
    entries: dict[str, bytes] = {}
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as archive:
        infos = [info for info in archive.infolist() if not info.is_dir()]
        if not infos:
            raise ValueError("O pacote ZIP está vazio.")
        normalized_paths: list[tuple[zipfile.ZipInfo, str]] = []
        for info in infos:
            # Ignora links simbólicos no ZIP.
            unix_mode = (info.external_attr >> 16) & 0o170000
            if unix_mode == 0o120000:
                raise ValueError(f"Link simbólico não permitido no pacote: {info.filename}")
            rel = validate_relative_path(info.filename)
            if not rel:
                continue
            normalized_paths.append((info, rel))

        # Aceita arquivos na raiz do ZIP ou dentro de extensao/.
        has_extensao_prefix = all(rel.startswith("extensao/") for _, rel in normalized_paths)
        for info, rel in normalized_paths:
            target = rel[len("extensao/"):] if has_extensao_prefix else rel
            if not target:
                continue
            target_key = target.lower()
            if target_key in PROTECTED_FILES or Path(target).name.lower() in PROTECTED_FILES:
                continue
            entries[target] = archive.read(info)
    return entries


def validate_extension_entries(entries: dict[str, bytes]) -> str:
    manifest_bytes = entries.get("manifest.json")
    if not manifest_bytes:
        raise ValueError("O pacote não contém manifest.json.")
    try:
        manifest = json.loads(manifest_bytes.decode("utf-8"))
    except Exception as exc:
        raise ValueError("manifest.json inválido no pacote.") from exc
    if manifest.get("manifest_version") != 3:
        raise ValueError("Apenas extensões Manifest V3 são suportadas.")
    version = str(manifest.get("version") or "").strip()
    if not VERSION_RE.match(version):
        raise ValueError("Versão inválida no manifest.json do pacote.")
    return version


def apply_update_atomic(extension_dir: Path, entries: dict[str, bytes]) -> int:
    if not extension_dir.is_dir():
        raise ValueError(f"Pasta da extensão não encontrada: {extension_dir}")

    backup_dir = Path(tempfile.mkdtemp(prefix="fotos-sku-backup-"))
    created: list[Path] = []
    backed_up: list[tuple[Path, Path]] = []
    try:
        for rel_path, content in entries.items():
            if Path(rel_path).name.lower() in PROTECTED_FILES:
                continue
            target = (extension_dir / rel_path).resolve()
            if extension_dir.resolve() not in target.parents:
                raise ValueError(f"Destino fora da pasta da extensão: {rel_path}")
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists():
                backup_file = backup_dir / rel_path
                backup_file.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(target, backup_file)
                backed_up.append((target, backup_file))
            else:
                created.append(target)
            target.write_bytes(content)
        return len(entries)
    except Exception:
        for target, backup_file in backed_up:
            try:
                shutil.copy2(backup_file, target)
            except Exception:
                pass
        for created_file in created:
            try:
                created_file.unlink(missing_ok=True)
            except Exception:
                pass
        raise
    finally:
        shutil.rmtree(backup_dir, ignore_errors=True)


def load_config(config_path: Path | None = None) -> dict[str, str]:
    path = config_path or (Path(__file__).resolve().parent / "config.json")
    if not path.is_file():
        raise ValueError("Configuração do atualizador não encontrada. Execute instalar-atualizador.cmd.")
    data = json.loads(path.read_text(encoding="utf-8"))
    extension_dir = str(data.get("extensionDir") or "").strip()
    if not extension_dir:
        raise ValueError("Caminho da pasta da extensão não configurado.")
    manifest_url = str(data.get("manifestUrl") or DEFAULT_VERSION_URL).strip()
    if not is_allowed_https_url(manifest_url):
        raise ValueError("manifestUrl inválido na configuração.")
    return {
        "extensionDir": extension_dir,
        "manifestUrl": manifest_url,
    }


def perform_update(config_path: Path | None = None, fetcher=download_bytes) -> dict:
    config = load_config(config_path)
    extension_dir = Path(config["extensionDir"]).resolve()
    local_manifest_path = extension_dir / "manifest.json"
    if not local_manifest_path.is_file():
        raise ValueError(f"manifest.json não encontrado em {extension_dir}")

    local_manifest = json.loads(local_manifest_path.read_text(encoding="utf-8"))
    local_version = str(local_manifest.get("version") or "0.0.0").strip()

    remote_meta = json.loads(fetcher(config["manifestUrl"]).decode("utf-8"))
    remote_version = str(remote_meta.get("version") or "").strip()
    if not VERSION_RE.match(remote_version):
        raise ValueError("Versão remota inválida em versao.json.")

    if parse_version(remote_version) <= parse_version(local_version):
        return {
            "ok": True,
            "updated": False,
            "version": local_version,
            "message": "Você já está na versão mais recente.",
        }

    download_url = str(remote_meta.get("downloadUrl") or "").strip()
    if not download_url:
        raise ValueError(
            "versao.json não informa o campo downloadUrl para baixar o pacote automaticamente."
        )
    if not is_allowed_https_url(download_url):
        raise ValueError("downloadUrl inválido. Use apenas HTTPS do GitHub.")

    zip_bytes = fetcher(download_url)
    entries = extract_zip_entries(zip_bytes)
    package_version = validate_extension_entries(entries)
    if parse_version(package_version) != parse_version(remote_version):
        raise ValueError(
            f"Versão do pacote ({package_version}) diverge de versao.json ({remote_version})."
        )

    updated_count = apply_update_atomic(extension_dir, entries)
    return {
        "ok": True,
        "updated": True,
        "version": package_version,
        "updatedFiles": updated_count,
        "message": f"Versão {package_version} instalada ({updated_count} arquivos atualizados).",
    }


def read_native_message(stream=None) -> dict | None:
    target = stream or sys.stdin.buffer
    raw_length = target.read(4)
    if not raw_length:
        return None
    if len(raw_length) != 4:
        raise ValueError("Cabeçalho de mensagem incompleto.")
    length = struct.unpack("<I", raw_length)[0]
    if length > 1024 * 1024:
        raise ValueError("Mensagem muito grande.")
    payload = target.read(length)
    if len(payload) != length:
        raise ValueError("Corpo de mensagem incompleto.")
    return json.loads(payload.decode("utf-8"))


def write_native_message(message: dict, stream=None) -> None:
    target = stream or sys.stdout.buffer
    encoded = json.dumps(message, ensure_ascii=False).encode("utf-8")
    target.write(struct.pack("<I", len(encoded)))
    target.write(encoded)
    target.flush()


def handle_message(message: dict | None) -> dict:
    if not isinstance(message, dict):
        return {"ok": False, "error": "Comando inválido."}
    action = str(message.get("action") or "").strip().lower()
    if action == "ping":
        try:
            config = load_config()
            return {"ok": True, "installed": True, "extensionDir": config["extensionDir"]}
        except Exception as exc:
            return {"ok": False, "installed": False, "error": str(exc)}
    if action == "update":
        try:
            return perform_update()
        except urllib.error.HTTPError as exc:
            return {"ok": False, "error": f"Falha ao baixar atualização (HTTP {exc.code})."}
        except urllib.error.URLError:
            return {"ok": False, "error": "Sem conexão com o GitHub para baixar a atualização."}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
    return {"ok": False, "error": f"Ação desconhecida: {action}"}


def main() -> int:
    os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
    message = read_native_message()
    if message is None:
        return 0
    response = handle_message(message)
    write_native_message(response)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
