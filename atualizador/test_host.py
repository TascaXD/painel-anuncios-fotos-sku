"""Testes unitários do host Native Messaging do Fotos por SKU."""
from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import host  # noqa: E402


def build_zip(files: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    return buffer.getvalue()


class HostUpdaterTests(unittest.TestCase):
    def test_native_message_roundtrip(self):
        stream = io.BytesIO()
        payload = {"ok": True, "version": "0.7.18"}
        host.write_native_message(payload, stream)
        stream.seek(0)
        self.assertEqual(host.read_native_message(stream), payload)

    def test_url_allowlist_blocks_insecure_and_foreign_hosts(self):
        self.assertTrue(host.is_allowed_https_url("https://github.com/TascaXD/PROJETOS/releases/download/v1/a.zip"))
        self.assertTrue(host.is_allowed_https_url("https://raw.githubusercontent.com/TascaXD/PROJETOS/main/versao.json"))
        self.assertTrue(host.is_allowed_https_url("https://release-assets.githubusercontent.com/github-production-release-asset/123"))
        self.assertFalse(host.is_allowed_https_url("http://github.com/TascaXD/PROJETOS/releases/download/v1/a.zip"))
        self.assertFalse(host.is_allowed_https_url("https://evil.example.com/update.zip"))

    def test_extract_zip_blocks_path_traversal(self):
        bad_zip = build_zip({"../fora.js": b"alert(1)"})
        with self.assertRaises(ValueError):
            host.extract_zip_entries(bad_zip)

    def test_perform_update_preserves_csv_and_updates_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ext_dir = root / "extensao"
            ext_dir.mkdir()
            (ext_dir / "manifest.json").write_text(
                json.dumps({"manifest_version": 3, "version": "0.7.17"}),
                encoding="utf-8",
            )
            (ext_dir / "workspace.js").write_text("old", encoding="utf-8")
            (ext_dir / "catalogo-inicial.csv").write_text("SKU,TITULO\n1,LOCAL\n", encoding="utf-8")

            config_path = root / "config.json"
            config_path.write_text(
                json.dumps({
                    "extensionDir": str(ext_dir),
                    "manifestUrl": host.DEFAULT_VERSION_URL,
                }),
                encoding="utf-8",
            )

            download_url = "https://github.com/TascaXD/PROJETOS/releases/download/v0.7.18/ext.zip"
            pkg = build_zip({
                "extensao/manifest.json": json.dumps({"manifest_version": 3, "version": "0.7.18"}).encode("utf-8"),
                "extensao/workspace.js": b"new",
                "extensao/catalogo-inicial.csv": b"SOBRESCREVER",
            })

            def fake_fetch(url: str) -> bytes:
                if url == host.DEFAULT_VERSION_URL:
                    return json.dumps({
                        "version": "0.7.18",
                        "downloadUrl": download_url,
                    }).encode("utf-8")
                if url == download_url:
                    return pkg
                raise AssertionError(f"URL inesperada: {url}")

            result = host.perform_update(config_path=config_path, fetcher=fake_fetch)
            self.assertTrue(result["ok"])
            self.assertTrue(result["updated"])
            self.assertEqual(result["version"], "0.7.18")
            self.assertEqual((ext_dir / "workspace.js").read_text(encoding="utf-8"), "new")
            self.assertEqual(
                (ext_dir / "catalogo-inicial.csv").read_text(encoding="utf-8"),
                "SKU,TITULO\n1,LOCAL\n",
            )

    def test_cmd_wrappers_use_crlf(self):
        updater_dir = Path(__file__).resolve().parent
        for name in ("host.cmd", "instalar-atualizador.cmd"):
            raw = (updater_dir / name).read_bytes()
            self.assertGreater(raw.count(b"\r\n"), 0, f"{name} deve usar CRLF")
            self.assertEqual(raw.count(b"\n"), raw.count(b"\r\n"), f"{name} tem LF sem CR")


if __name__ == "__main__":
    unittest.main()
