"""Instalador do atualizador Native Messaging para Fotos por SKU."""
from __future__ import annotations

import argparse
import json
import re
import struct
import subprocess
import sys
import winreg
from pathlib import Path

HOST_NAME = "com.syma.fotos_por_sku.updater"
DEFAULT_VERSION_URL = "https://raw.githubusercontent.com/TascaXD/PROJETOS/main/fotos-por-sku/versao.json"
REGISTRY_PATHS = [
    rf"Software\Google\Chrome\NativeMessagingHosts\{HOST_NAME}",
    rf"Software\Microsoft\Edge\NativeMessagingHosts\{HOST_NAME}",
    rf"Software\Opera Software\Opera Stable\NativeMessagingHosts\{HOST_NAME}",
    rf"Software\Opera Software\Opera GX Stable\NativeMessagingHosts\{HOST_NAME}",
    rf"Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\{HOST_NAME}",
]


def register_native_host(manifest_path: Path) -> list[str]:
    registered: list[str] = []
    manifest_str = str(manifest_path.resolve())
    for reg_path in REGISTRY_PATHS:
        with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, reg_path, 0, winreg.KEY_SET_VALUE | winreg.KEY_QUERY_VALUE) as key:
            winreg.SetValueEx(key, "", 0, winreg.REG_SZ, manifest_str)
            stored, _ = winreg.QueryValueEx(key, "")
            if stored != manifest_str:
                raise RuntimeError(f"Falha ao confirmar registro em HKCU\\{reg_path}")
        registered.append(reg_path)
    return registered


def verify_host_ping(host_cmd: Path) -> dict:
    payload = json.dumps({"action": "ping"}).encode("utf-8")
    frame = struct.pack("<I", len(payload)) + payload
    proc = subprocess.run(
        ["cmd.exe", "/d", "/c", str(host_cmd)],
        input=frame,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=15,
    )
    if proc.returncode != 0 or len(proc.stdout) < 4:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"host.cmd falhou no teste de comunicacao (codigo {proc.returncode}): {err}")
    length = struct.unpack("<I", proc.stdout[:4])[0]
    response = json.loads(proc.stdout[4 : 4 + length].decode("utf-8"))
    if not response.get("ok"):
        raise RuntimeError(f"Atualizador respondeu com erro: {response.get('error')}")
    return response


def main() -> int:
    parser = argparse.ArgumentParser(description="Instala o atualizador local do Fotos por SKU.")
    parser.add_argument("--id", dest="ext_id", help="ID da extensao (32 letras de a-p)")
    parser.add_argument("--ext-dir", dest="ext_dir", help="Caminho da pasta extensao")
    args = parser.parse_args()

    updater_dir = Path(__file__).resolve().parent
    default_ext_dir = (updater_dir.parent / "extensao").resolve()

    if args.ext_dir:
        ext_dir = Path(args.ext_dir).resolve()
    elif (default_ext_dir / "manifest.json").is_file():
        ext_dir = default_ext_dir
        print(f"Pasta da extensao detectada automaticamente:\n  {ext_dir}")
    else:
        raw_dir = input("Cole o caminho da pasta extensao: ").strip().strip('"')
        ext_dir = Path(raw_dir).resolve()

    if not (ext_dir / "manifest.json").is_file():
        print(f"\n[ERRO] Nao encontrei manifest.json em:\n  {ext_dir}")
        return 1

    ext_id = (args.ext_id or "").strip().lower()
    if not ext_id:
        print("\nAbra o gerenciador de extensoes do navegador:")
        print("  Chrome: chrome://extensions")
        print("  Edge:   edge://extensions")
        print("  Opera:  opera://extensions")
        print('Copie o ID da extensao "Fotos por SKU" (32 letras minusculas).\n')
        ext_id = input("Cole o ID da extensao aqui: ").strip().lower()

    if not re.fullmatch(r"[a-p]{32}", ext_id):
        print("\n[ERRO] ID invalido. Ele deve ter exatamente 32 letras minusculas (de a ate p).")
        return 1

    host_cmd = (updater_dir / "host.cmd").resolve()
    if not host_cmd.is_file():
        print(f"\n[ERRO] Arquivo nao encontrado: {host_cmd}")
        return 1

    config_path = updater_dir / "config.json"
    config_path.write_text(
        json.dumps(
            {"extensionDir": str(ext_dir), "manifestUrl": DEFAULT_VERSION_URL},
            indent=2,
            ensure_ascii=False,
        ) + "\n",
        encoding="utf-8",
    )

    nm_manifest_path = updater_dir / f"{HOST_NAME}.json"
    nm_manifest_path.write_text(
        json.dumps(
            {
                "name": HOST_NAME,
                "description": "Atualizador local da extensao Fotos por SKU",
                "path": str(host_cmd),
                "type": "stdio",
                "allowed_origins": [f"chrome-extension://{ext_id}/"],
            },
            indent=2,
            ensure_ascii=False,
        ) + "\n",
        encoding="utf-8",
    )

    register_native_host(nm_manifest_path)
    verify_host_ping(host_cmd)

    print("\n[OK] Atualizador instalado, registrado e testado com sucesso!")
    print("Navegadores configurados: Chrome, Edge, Opera, Opera GX e Brave.")
    print('Nas proximas versoes, basta clicar em "Atualizar agora" dentro da extensao.')
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
