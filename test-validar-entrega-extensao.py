import importlib.util
import stat
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile, ZipInfo

spec = importlib.util.spec_from_file_location(
    "validador", Path(__file__).with_name("validar-entrega-extensao.py"))
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.folder = self.root / "extensao"
        self.folder.mkdir()
        for name in validator.REQUIRED:
            (self.folder / name).write_bytes(name.encode())

    def package(self, changed=False):
        archive = self.root / "synthetic.zip"
        with ZipFile(archive, "w") as package:
            for name in validator.REQUIRED:
                data = b"wrong" if changed and name == "matching.js" else (self.folder / name).read_bytes()
                package.writestr("extensao/" + name, data)
            if changed:
                package.writestr("extensao/extra.txt", "unexpected")
        return archive

    def test_success(self):
        self.assertEqual(validator.check_files(self.root), [])
        self.assertEqual(validator.check_zip(self.root, self.package()), [])

    def test_missing_and_extra(self):
        (self.folder / "background.js").unlink()
        (self.folder / "extra.txt").write_bytes(b"x")
        errors = validator.check_files(self.root)
        self.assertIn("Pasta: ausente background.js", errors)
        self.assertIn("Pasta: inesperado extra.txt", errors)

    def test_empty(self):
        (self.folder / "catalogo-inicial.csv").write_bytes(b"")
        self.assertIn("Pasta: vazio ou link catalogo-inicial.csv", validator.check_files(self.root))

    def test_zip_symlink_with_identical_content(self):
        archive = self.root / "symlink.zip"
        with ZipFile(archive, "w") as package:
            for name in validator.REQUIRED:
                entry = ZipInfo("extensao/" + name)
                if name == "matching.js":
                    entry.create_system = 3
                    entry.external_attr = (stat.S_IFLNK | 0o777) << 16
                package.writestr(entry, (self.folder / name).read_bytes())
        self.assertEqual(validator.check_zip(self.root, archive),
                         ["ZIP: link simbolico extensao/matching.js"])

    def test_zip_mismatch_and_extra(self):
        errors = validator.check_zip(self.root, self.package(True))
        self.assertIn("ZIP: conteudo divergente extensao/matching.js", errors)
        self.assertIn("ZIP: inesperado extensao/extra.txt", errors)


if __name__ == "__main__":
    unittest.main()
