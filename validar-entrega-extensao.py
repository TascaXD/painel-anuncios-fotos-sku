"""Valida arquivos da extensão Fotos por SKU e ZIP já existente."""
import argparse
import stat
import subprocess
from pathlib import Path
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parent
REQUIRED = set("""
background.js catalogo-inicial.csv catalogo.js gallery-quality.js image-loader.js
kabum.js manifest.json matching.js painel.html panel-start.js photo-audit.js
photos.js response-limits.js sources.js syma-catalog.js syma-logo.webp update-check.js workspace.css workspace.js
""".split())


def compare(expected, actual, origin):
    return ([f"{origin}: ausente {name}" for name in sorted(expected - actual)]
            + [f"{origin}: inesperado {name}" for name in sorted(actual - expected)])


def check_files(root):
    folder = root / "extensao"
    found = {p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()}
    errors = compare(REQUIRED, found, "Pasta")
    for name in sorted(REQUIRED & found):
        path = folder / name
        if path.is_symlink() or not path.stat().st_size:
            errors.append(f"Pasta: vazio ou link {name}")
    return errors


def check_git(root):
    expected = {"extensao/" + name for name in REQUIRED}
    tracked = subprocess.check_output(
        ["git", "ls-tree", "-r", "--name-only", "HEAD", "--", "extensao"],
        cwd=root, text=True, encoding="utf-8",
    ).splitlines()
    errors = compare(expected, set(tracked), "Git HEAD")
    result = subprocess.run(["git", "diff", "--quiet", "HEAD", "--", "extensao"], cwd=root)
    if result.returncode:
        errors.append("Git: divergencia ou erro de consulta")
    return errors


def check_zip(root, archive):
    expected = {"extensao/" + name for name in REQUIRED}
    errors = []
    try:
        with ZipFile(archive) as package:
            names = [i.filename for i in package.infolist() if not i.is_dir()]
            errors.extend(compare(expected, set(names), "ZIP"))
            if len(names) != len(set(names)):
                errors.append("ZIP: nomes duplicados")
            for item in package.infolist():
                if stat.S_ISLNK(item.external_attr >> 16):
                    errors.append(f"ZIP: link simbolico {item.filename}")
                if item.is_dir() and item.filename != "extensao/":
                    errors.append(f"ZIP: diretorio inesperado {item.filename}")
            for name in sorted(expected & set(names)):
                path = root / name
                if not path.is_file() or package.read(name) != path.read_bytes():
                    errors.append(f"ZIP: conteudo divergente {name}")
    except (BadZipFile, OSError, RuntimeError, NotImplementedError) as exc:
        errors.append(f"ZIP invalido: {exc}")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, help="ZIP existente")
    parser.add_argument("--somente-arquivos", action="store_true", help="Diagnostico parcial sem Git")
    args = parser.parse_args()
    errors = check_files(ROOT)
    if args.zip:
        errors += check_zip(ROOT, args.zip)
    if args.somente_arquivos:
        print("AVISO: reproducao pelo Git nao verificada")
    else:
        errors += check_git(ROOT)
    for error in errors:
        print(error)
    print(f"REPROVADO: {len(errors)} problema(s)" if errors else f"APROVADO: {len(REQUIRED)} arquivos")
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
