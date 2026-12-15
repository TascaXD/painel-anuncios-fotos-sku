"""Prepara a galeria local do lote. A primeira imagem é a capa."""
import hashlib
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageStat


def qualidade(imagem):
    # Enquadramento, nitidez e contraste com o fundo branco.
    cinza = imagem.convert("L")
    area = cinza.point(lambda v: 255 if v < 235 else 0).getbbox()
    if not area:
        return -1
    x, y, direita, base = area
    centro = abs(x + direita - 256) + abs(y + base - 256)
    bordas = cinza.crop(area).filter(ImageFilter.FIND_EDGES)
    contraste = ImageStat.Stat(cinza).stddev[0]
    return (direita - x + base - y) / 8 + ImageStat.Stat(bordas).mean[0] + contraste / 3 - centro / 4


def galeria(pasta, sku, ordem):
    arquivos = [p for p in pasta.glob("*.jpg") if
                re.fullmatch(rf"{sku}_\d+( \(\d+\))?\.jpg", p.name, re.I) and not p.is_symlink()]
    if not arquivos:
        return []
    recente = max(p.stat().st_mtime for p in arquivos)
    candidatas = {}
    for arquivo in sorted(arquivos, key=lambda p: p.stat().st_mtime, reverse=True):
        if recente - arquivo.stat().st_mtime > 86400:
            continue
        numero = int(arquivo.name.split("_")[1].split(".")[0].split()[0])
        if numero in candidatas or (ordem and numero not in ordem):
            continue
        with Image.open(arquivo) as foto:
            if foto.format != "JPEG":
                continue
            mini = foto.convert("RGB").resize((256, 256))
        if any(sum(ImageStat.Stat(ImageChops.difference(mini, outra)).mean) < 4
               for _, outra in candidatas.values()):
            continue
        candidatas[numero] = arquivo, mini
    if ordem:
        indices = [n for n in ordem if n in candidatas]
    else:
        indices = sorted(candidatas, key=lambda n: qualidade(candidatas[n][1]), reverse=True)
    resultado = []
    for numero in indices:
        arquivo = candidatas[numero][0]
        resultado.append(dict(name=arquivo.name, src=arquivo.as_uri(),
                              sha=hashlib.sha256(arquivo.read_bytes()).hexdigest()))
    return resultado


def preparar(lote):
    pedido = json.loads((lote / "pedido.json").read_text(encoding="utf-8-sig"))
    arquivo = lote / "selecao-fotos.json"
    escolhas = json.loads(arquivo.read_text()) if arquivo.exists() else {}
    itens = []
    for grupo in pedido["groups"]:
        for registro in grupo["records"]:
            sku = registro["sku"]
            if not re.fullmatch(r"\d+", sku) or not (lote / f"intersig-{sku}.json").exists():
                continue
            fotos = galeria(Path.home() / "Downloads" / sku, sku, escolhas.get(sku))
            itens.append(dict(sku=sku, title=registro["title"], barcode=registro.get("barcode"),
                              photos=fotos, reviewed=sku in escolhas))
    dados = json.dumps(itens, ensure_ascii=False, indent=2)
    (lote / "fotos-shopify.json").write_text(dados, encoding="utf-8")
    modelo = Path(__file__).with_name("previa-shopify.html").read_text(encoding="utf-8")
    pagina = modelo.replace("__GALERIAS__", dados.replace("<", "\\u003c"))
    (lote / "Fotos Shopify.html").write_text(pagina, encoding="utf-8")
    print(len(itens), "SKUs,", sum(len(i["photos"]) for i in itens), "fotos")
    print("Sem fotos:", [i["sku"] for i in itens if not i["photos"]])


if __name__ == "__main__":
    preparar(Path(sys.argv[1]).resolve())
