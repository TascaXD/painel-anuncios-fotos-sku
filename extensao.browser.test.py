"""Run with Python Playwright and Chromium installed: python extensao.browser.test.py."""
import asyncio
import io
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlparse

from PIL import Image, ImageDraw
from playwright.async_api import async_playwright, expect


def product(url, title, photo, **fields):
    data = {"@type": "Product", "url": url, "name": title, "image": photo, **fields}
    return f'<script type="application/ld+json">{json.dumps(data)}</script><main><h1>{title}</h1></main>'


async def main():
    root = Path(__file__).resolve().parent / "extensao"
    photo = "https://loja.fortrek.com.br/qa-photo.png"
    generic = "https://loja.fortrek.com.br/og-image.png"
    blocked = "https://www.divacosmeticos.com.br/secador-qa-bloqueado"
    new = "https://www.divacosmeticos.com.br/secador-qa-novo"
    wrong = "https://www.divacosmeticos.com.br/secador-qa-outra-tensao"
    cover = "https://www.divacosmeticos.com.br/secador-qa-imagem-generica"
    variant_base = "https://loja.fortrek.com.br/mouse-qa-variantes"
    dryer = "Secador Cadence Eleva SEC565 127V"
    ram = "Memória Alltek 16GB DDR4 3200 ATK3200DDR4S/16 Notebook"
    bitmap = Image.new("RGB", (650, 600), "white")
    ImageDraw.Draw(bitmap).rounded_rectangle((100, 140, 400, 360), 20, fill="#123456")
    image_file = io.BytesIO()
    bitmap.save(image_file, "PNG")

    multi = "https://www.multichef.com.br/categoria-importar/mini-processador-qa"
    active_photo = "https://images.tcdn.com.br/img/img_prod/1154305/mp300g_br_95_1_aabbcc.png"
    other_photo = "https://images.tcdn.com.br/img/img_prod/1154305/espremedor_17_1_aabbcc.png"
    fortrek = "https://loja.fortrek.com.br/mouse-pad-qa-77414"
    responsive = "https://static.mundomax.com.br/produtos/77414"
    magalu = "https://www.magazineluiza.com.br/pen-drive-qa-pd590/p/eg4g0jckk9"
    amazon_processor = "https://www.amazon.com.br/dp/B000000001"
    hardstore = "https://hardstore.com.br/shop/products/adaptador-md9-hdmi-2-0-para-usb-3-0"
    md9_photo = "https://fotos.hardstore.com.br/24649/1280x960/1.webp"
    old_headphones = "https://www.oderco.com.br/fone-qa-taq2000.html"
    amazon_headphones = "https://www.amazon.com.br/dp/B0FBH7YK3Y"
    large_photo = photo + "?large=1"
    rear_photo = photo + "?rear=1"
    hits = []
    audit_dir = os.environ.get("SKU_TEST_AUDITOR_DIR")
    audit_images = {}
    if audit_dir:
        cache = json.loads(Path(audit_dir, "relatorio_fotos_cache.json").read_text(encoding="utf-8-sig"))
        audit_skus = ("57877", "58484", "58389", "58390", "58584")
        audit_images = {entry["url"]: Path(entry["local_file"]) for sku in audit_skus for entry in cache[sku]["images"]}

    async def respond(route):
        url = route.request.url
        parsed = urlparse(url)
        headers = {"access-control-allow-origin": "*"}
        if url in audit_images:
            await route.fulfill(path=audit_images[url], headers=headers, content_type="image/jpeg")
            return
        if url in (photo, generic, photo + "?second=1"):
            await route.fulfill(body=image_file.getvalue(), headers=headers, content_type="image/png")
            return
        if url in (large_photo, rear_photo):
            output = io.BytesIO()
            if url == large_photo:
                bitmap.resize((1100, 1000)).save(output, "PNG")
            else:
                detail = Image.new("RGB", (900, 900), "white")
                ImageDraw.Draw(detail).ellipse((320, 100, 510, 760), fill="#bb2416")
                detail.save(output, "PNG")
            await route.fulfill(body=output.getvalue(), headers=headers, content_type="image/png")
            return
        if url == blocked:
            hits.append("403")
            await route.fulfill(status=403, headers=headers)
            return
        if url.startswith(responsive + "/"):
            size = {"100": 2000, "550": 550, "1000": 1000}[url.split("/")[-2]]
            resized = io.BytesIO()
            bitmap.resize((size, size)).save(resized, "PNG")
            await route.fulfill(body=resized.getvalue(), headers=headers, content_type="image/png")
            return
        if url == old_headphones:
            body = product(url, "Fone Philips TAQ2000", photo, mpn="TAQ2000")
        elif url == amazon_headphones:
            body = product(url, "Fone Philips TAQ2000BK/00", [large_photo, rear_photo])
        elif url.startswith(amazon_processor):
            color = parse_qs(parsed.query).get("variant", [""])[0]
            assets = [photo + "?angle=" + color] if color else [photo, photo + "?second=1"]
            body = product(url, "Mini Processador Black+Decker MP300G 127V Cinza ou Preto",
                           assets, color=color, gtin13="7896525060345")
        elif url == fortrek:
            body = product(url, "Mouse Pad Fortrek Speed MPG101 Preto", responsive + "/550/1.jpg", sku="77414")
        elif url == magalu:
            body = '<main><h1>Pen Drive Multi PD590 64GB</h1><div data-testid="image-gallery">'
            body += f'<img src="{photo}"><img src="{photo}?second=1"></div></main>'
        elif url == hardstore:
            body = product(url, "Adaptador MD9 HDMI 2.0 para USB 3.0", md9_photo, mpn=9462,
                           gtin13="7897054619738", brand={"@type": "Brand", "name": "MD9"})
            body += ('<div class="product-gallery"><img src="https://hardstore.com.br/images/fabricantes/351.webp">'
                     '<img src="https://fotos.hardstore.com.br/99999/1280x960/1.webp"></div>')
        elif url == multi:
            body = product(url, "Mini Processador Black+Decker MP300G 127V", active_photo)
            body += f'<meta property="og:image" content="{active_photo}"><div class="product-gallery"><img src="{other_photo}"></div>'
        elif url in (new, wrong, cover):
            hits.append(url)
            title = dryer if url != wrong else dryer.replace("127V", "220V")
            body = product(url, title, generic if url == cover else photo, mpn="SEC565")
        elif url.startswith(variant_base):
            variant = parse_qs(parsed.query)["variant"][0]
            hits.append(variant)
            body = product(url, f"Mouse Fortrek M123 {'Preto' if variant == '101' else 'Branco'}",
                           photo + "?angle=" + variant, mpn="M123")
        elif parsed.hostname in ("www.bing.com", "www.google.com"):
            query = parse_qs(parsed.query).get("q", [""])[0]
            urls = []
            if '"Cadence" "SEC565"' in query:
                hits.append("second pass")
                urls = [new, wrong, cover]
            elif "SEC565" in query:
                urls = [blocked]
            body = "".join(f'<h2><a href="{link}">{dryer}</a></h2>' for link in urls)
        else:
            body = "<html><title>Sem resultados</title></html>"
        await route.fulfill(body=body, headers=headers, content_type="text/html; charset=utf-8")

    async with async_playwright() as playwright:
        with TemporaryDirectory(prefix="fotos-sku-qa-") as profile:
            downloads = Path(profile) / "downloads"
            browser = await playwright.chromium.launch_persistent_context(
                profile, downloads_path=downloads, executable_path=os.environ.get("SKU_TEST_CHROMIUM") or None,
                channel=None if os.environ.get("SKU_TEST_CHROMIUM") else "chromium",
                ignore_default_args=["--disable-extensions", "--disable-component-extensions-with-background-pages"],
                args=["--headless=new", f"--disable-extensions-except={root}", f"--load-extension={root}"],
            )
            try:
                page = await browser.new_page()
                await page.goto("chrome://extensions")
                extension = await page.evaluate(
                    'chrome.developerPrivate.getExtensionsInfo().then(xs => xs.find(x => x.name === "Fotos por SKU").id)'
                )
                base = f"chrome-extension://{extension}/"
                if os.environ.get("SKU_TEST_LIVE_PHOTOS") == "1":
                    fixtures = json.loads(Path(__file__).with_name("test-fixtures")
                                          .joinpath("dedup-live.json").read_text(encoding="utf-8"))
                    await page.goto(base + "manifest.json")
                    for sku, fixture in fixtures.items():
                        result = await page.evaluate("""async ({ urls, duplicates, distinct, galleryMetadata, expectedPhotos }) => {
                          const { deduplicateGallery } = await import("./gallery-quality.js");
                          const { loadPhotoBitmap } = await import("./image-loader.js");
                          const pairs = new Set(distinct.flat());
                          await Promise.all([...pairs].map(async position => {
                            const { bitmap } = await loadPhotoBitmap(urls[position]);
                            bitmap.close();
                          }));
                          const gallery = await deduplicateGallery({ ...galleryMetadata, photos: Object.values(urls) });
                          const neutral = galleryMetadata && await deduplicateGallery({ photos: Object.values(urls) });
                          const representative = position => gallery.duplicatePhotos[urls[position]] || urls[position];
                          return {
                            missed: duplicates.filter(([a,b]) => representative(a) !== representative(b)),
                            collapsed: distinct.filter(([a,b]) => representative(a) === representative(b)),
                            wrongCount: Boolean(expectedPhotos && gallery.photos.length !== expectedPhotos),
                            relaxedWithoutIdentity: Boolean(neutral && duplicates.some(([a,b]) =>
                              (neutral.duplicatePhotos[urls[a]] || urls[a]) === (neutral.duplicatePhotos[urls[b]] || urls[b])))
                          };
                        }""", fixture)
                        assert result == {"missed": [], "collapsed": [], "wrongCount": False, "relaxedWithoutIdentity": False}, (sku, result)
                    print("Deduplicacao com fotos reais: todos os pares e controles conferidos.")
                await browser.route("https://**/*", respond)
                await page.goto(base + "manifest.json")
                await page.evaluate('''async ({ ram, photo, rearPhoto, dryer }) => {
                  const { validateGallery } = await import("./sources.js");
                  const pending = { sku: "58439", title: "Memória 16GB DDR4 3200 Alltek Notebook",
                    vendor: "Alltek", barcode: "7908598501288", searchVersion: 40, selected: [photo] };
                  pending.gallery = { ...validateGallery({ url: "https://www.kabum.com.br/produto/728212", source: "KaBuM",
                    title: ram, descriptions: ["Conteúdo: memória 8 GB DDR4"], explicitCodes: [], photos: [photo, rearPhoto] }, pending, true),
                    validationVersion: 13 };
                  await chrome.storage.local.set({ fotosPorSku: { queue: [
                    pending, { sku: "58437", title: dryer, vendor: "Cadence", searchVersion: 0 }
                  ] }, catalogoInicialComDescricoes: true });
                }''', {"ram": ram, "photo": photo, "rearPhoto": rear_photo, "dryer": dryer})
                variants = await page.evaluate('''async base => {
                  const { identify, loadGallery } = await import("./sources.js");
                  const item = { title: "Mouse Fortrek M123", vendor: "Fortrek" };
                  return Promise.all(["101", "202"].map(async id => {
                    const entry = identify(base + "?variant=" + id + "&utm_source=test");
                    const gallery = await loadGallery(entry.url, item, { automatic: true });
                    return [entry.key, gallery.title, gallery.photos[0], gallery.variantPhotosBound];
                  }));
                }''', variant_base)
                assert variants[0][0] != variants[1][0]
                assert "Preto" in variants[0][1] and "Branco" in variants[1][1]
                assert variants[0][2].endswith("101") and variants[1][2].endswith("202")
                assert all(variant[3] for variant in variants)

                photos = await page.evaluate("""async url => {
                  const { loadGallery } = await import("./sources.js");
                  return (await loadGallery(url, { title: "Mini Processador Black+Decker MP300G 127V" }, { automatic: true })).photos;
                }""", multi)
                assert photos == [active_photo], photos
                responsive_results = await page.evaluate("""async ({fortrek, magalu}) => {
                  const { loadGallery } = await import("./sources.js");
                  const { chooseGallery } = await import("./gallery-quality.js");
                  const item = { title: "Mouse Pad Fortrek Speed MPG101 Preto - 77414", vendor: "Fortrek" };
                  const winner = await chooseGallery([await loadGallery(fortrek, item, { automatic: true })]);
                  const loaded = await loadGallery(magalu, { title: "Pen Drive Multi PD590 64GB" }, { automatic: true });
                  return [winner.photos[0], winner.photoDiagnostics.map(photo => photo.width).sort((a, b) => a - b), loaded.photos.length];
                }""", {"fortrek": fortrek, "magalu": magalu})
                assert responsive_results[0].endswith("/100/1.jpg")
                assert responsive_results[1:] == [[550, 1000, 2000], 2], responsive_results
                processor = await page.evaluate("""async url => {
                  const { loadGallery } = await import("./sources.js");
                  const item = { title: "Mini Processador Black+Decker MP300G 127V preto", barcode: "7896525060345" };
                  const generic = await loadGallery(url, item, { automatic: true });
                  const black = await loadGallery(url + "?variant=Preto", item, { automatic: true });
                  let rejection;
                  try { await loadGallery(url + "?variant=Cinza", item, { automatic: true }); }
                  catch (error) { rejection = error.message; }
                  return [generic.variantPending, black.variantPending, black.photos, rejection];
                }""", amazon_processor)
                assert processor[:2] == [True, False]
                assert processor[2] == [photo + "?angle=Preto"] and "cor" in processor[3]
                md9 = await page.evaluate("""async url => {
                  const { loadGallery } = await import("./sources.js");
                  const item = { sku: "57615", vendor: "MD9", barcode: "7897054619738",
                    title: "Cabo conversor USB 3.0 para HDMI MD9 - 9462" };
                  return loadGallery(url, item, { automatic: true });
                }""", hardstore)
                assert md9["photos"] == [md9_photo]
                assert md9["referenceConfirmed"] and md9["unreliableBarcode"] and not md9["exactBarcode"]
                fortrek_angles = await page.evaluate("""async () => {
                  const { extractProductGallery } = await import("./sources.js");
                  return [
                    ["86955", "soundbar-wireless-gamer-fortrek-sonar-bt-preto"],
                    ["86954", "mousepad-com-infusao-de-vidro-fortrek-quickglass-pro-preto"]
                  ].map(([code, slug]) => {
                    const html = '<h1>Fortrek</h1><p class="for-pdownloads">Cód.: ' + code +
                      '</p><script>["https://static.hayapek.com.br/produtos/' + code +
                      '/50/2.webp", "https://static.hayapek.com.br/produtos/99999/50/2.webp"]</script>';
                    const gallery = extractProductGallery(new DOMParser().parseFromString(html, "text/html"), "https://fortrek.com.br/" + slug);
                    return [gallery.explicitCodes, Object.values(gallery.photoAlternatives).flat()];
                  });
                }""")
                for code, (codes, urls) in zip(("86955", "86954"), fortrek_angles):
                    assert codes == [code]
                    assert len(urls) >= 3 and all(f"/{code}/" in url for url in urls), urls
                rose = await page.evaluate("""async () => {
                  const { extractProductGallery } = await import("./sources.js");
                  const parser = new DOMParser();
                  const taiff = '<h1>Escova Gloss Rose Bivolt</h1><script>["https://taiff.vtexassets.com/arquivos/ids/156026/7898588114942_1.jpg","https://taiff.vtexassets.com/arquivos/ids/156027/7898588114942_2.jpg","https://taiff.vtexassets.com/arquivos/ids/999999/0000000000000_1.jpg"]</script>';
                  const fujioka = '<h1>Escova Secadora Taiff Gloss 1200W Rosê Bivolt</h1><div class="value-field GTIN">7898588114942</div><a href="https://fujiokadistribuidor.vteximg.com.br/arquivos/ids/441359-1000-1000/a_691737_alta_1.png">Foto</a>';
                  return [
                    [taiff, "https://www.taiff.com.br/escova-gloss-rose-bivolt-tff-0005600171_pai/p"],
                    [fujioka, "https://www.fujiokadistribuidor.com.br/escova-secadora-taiff-gloss-potencia-1200w-3-niveis-de-velocidade-temperatura-cabo-giratorio-bivoltrose/p"]
                  ].map(([html,url]) => {
                    const g = extractProductGallery(parser.parseFromString(html, "text/html"), url);
                    return [g.barcode, g.photos.length];
                  });
                }""")
                assert rose == [["7898588114942", 2], ["7898588114942", 1]], rose
                await page.goto(base + "painel.html")
                pending = page.locator('[data-sku="58439"]')
                ready = page.locator('[data-sku="58437"]')
                await expect(pending.get_by_text("Galeria pendente", exact=False)).to_be_visible()
                await expect(pending.get_by_role("checkbox").first).to_be_disabled()
                await expect(pending.locator("[data-download]")).to_be_disabled()
                await expect(page.locator("#download-marked")).to_be_disabled()

                await ready.get_by_role("checkbox").scroll_into_view_if_needed(timeout=25000)
                try:
                    await expect(ready.get_by_role("checkbox")).to_be_enabled(timeout=8000)
                except AssertionError:
                    print(await ready.inner_text())
                    raise
                await ready.get_by_role("button", name="Selecionar todas (1)").click()
                await expect(ready.get_by_role("button", name="Desselecionar todas")).to_be_visible()
                await ready.get_by_role("button", name="Desselecionar todas").click()
                await expect(ready.get_by_role("checkbox")).not_to_be_checked()
                await page.locator("#select-all").click()
                await expect(ready.get_by_role("checkbox")).to_be_checked()
                await expect(pending.get_by_role("checkbox").first).not_to_be_checked()
                await expect(page.locator("#download-marked")).to_have_text("Baixar 1 foto de 1 SKU")
                await expect(pending.locator("[data-download]")).to_be_disabled()

                queue = await page.evaluate('''async () => (await chrome.storage.local.get("fotosPorSku")).fotosPorSku.queue''')
                assert queue[1]["gallery"]["url"] == new
                by_url = {row["url"]: row for row in queue[1]["candidates"]}
                assert by_url[wrong]["stage"] == "Rejeitada" and "voltagem" in by_url[wrong]["reason"]
                assert by_url[cover]["stage"] in ("Rejeitada", "Sem galeria") and "fotos" in by_url[cover]["reason"]
                assert by_url[blocked]["stage"] == "Bloqueada"
                assert "Segunda busca" in by_url[new]["entryReason"]
                assert hits.index("403") < hits.index("second pass")

                page.once("dialog", lambda modal: modal.accept())
                await pending.get_by_role("button", name="Confirmar variante").click()
                await pending.get_by_role("checkbox").first.scroll_into_view_if_needed()
                await expect(pending.get_by_role("checkbox").first).to_be_enabled()
                await pending.get_by_role("checkbox").first.check()
                await expect(pending.locator("[data-download]")).to_be_enabled()
                await expect(page.locator("#download-marked")).to_have_text("Baixar 2 fotos de 2 SKUs")
                await pending.get_by_role("button", name="Selecionar todas (2)").click()
                await expect(pending.get_by_role("checkbox").nth(1)).to_be_checked()
                await expect(page.locator("#download-marked")).to_have_text("Baixar 3 fotos de 2 SKUs")
                await ready.scroll_into_view_if_needed()
                await expect(page.locator("#download-tray")).to_be_in_viewport()
                await expect(ready.locator("[data-download]")).to_be_in_viewport()

                async def verify_jpegs(trigger, total, repeat=False):
                    await expect(trigger).to_be_enabled()
                    if repeat:
                        await trigger.evaluate("(button) => { button.click(); button.click(); }")
                    else:
                        await trigger.click()
                    for _ in range(120):
                        complete = await page.evaluate("""async () => (await chrome.downloads.search({ state: 'complete' })).map(entry => entry.filename)""")
                        if len(complete) >= total:
                            break
                        await asyncio.sleep(.2)
                    assert len(complete) == total, complete
                    for filename in complete:
                        with Image.open(filename) as output:
                            assert output.format == "JPEG" and output.size == (1000, 1000)

                await verify_jpegs(ready.locator("[data-download]"), 1)
                await page.locator("#overwrite").check()
                await page.evaluate("""() => {
                  window.downloadOptions = [];
                  const download = chrome.downloads.download.bind(chrome.downloads);
                  chrome.downloads.download = options => {
                    window.downloadOptions.push([options.filename, options.conflictAction]);
                    return download(options);
                  };
                }""")
                await verify_jpegs(page.locator("#download-marked"), 4, repeat=True)
                actions = await page.evaluate("window.downloadOptions")
                assert len(actions) == 3 and all(action == "overwrite" for _, action in actions), actions
                assert ["58437/58437_01.jpg", "overwrite"] in actions
                await page.locator("#overwrite").uncheck()
                await verify_jpegs(ready.locator("[data-download]"), 5)
                assert await page.evaluate("window.downloadOptions.at(-1)") == ["58437/58437_01.jpg", "uniquify"]
                await page.evaluate("""async ({ oldUrl, photo }) => {
                  const { fotosPorSku } = await chrome.storage.local.get("fotosPorSku");
                  fotosPorSku.queue = [{ sku: "58546", title: "Fone Philips TAQ2000", vendor: "Philips",
                    searchVersion: 29, selected: [photo], gallery: { url: oldUrl, source: "Oderço",
                      validationVersion: 14, manual: true, variantApproved: true, title: "Fone Philips TAQ2000", photos: [photo] } }];
                  await chrome.storage.local.set({ fotosPorSku });
                }""", {"oldUrl": old_headphones, "photo": photo})
                await page.reload()
                legacy = page.locator('[data-sku="58546"]')
                await expect(legacy.locator(".photo img")).to_have_count(2, timeout=25000)
                await expect(legacy.locator("input:checked")).to_have_count(1)
                saved = await page.evaluate('''async () => (await chrome.storage.local.get("fotosPorSku")).fotosPorSku.queue[0]''')
                assert saved["gallery"]["manual"] and saved["gallery"]["variantApproved"]
                assert saved["selected"] == [large_photo] and set(saved["gallery"]["photos"]) == {large_photo, rear_photo}
                await page.evaluate("""async ({ photo, largePhoto, rearPhoto }) => {
                  const { fotosPorSku } = await chrome.storage.local.get("fotosPorSku");
                  const item = fotosPorSku.queue[0];
                  item.sku = "58532";
                  item.searchVersion = 37;
                  item.selected = [photo];
                  item.gallery.photos = [photo, largePhoto, rearPhoto];
                  item.gallery.mixedFormatChecked = true;
                  delete item.gallery.photoDeduplicationVersion;
                  item.gallery.photoDiagnostics = [photo, largePhoto, rearPhoto].flatMap(url =>
                    [{ url, status: "Exibida" }, { url, status: "Exibida" }]);
                  for (const sku of ["38014", "20899"]) {
                    const tail = structuredClone(item);
                    tail.sku = sku;
                    tail.gallery.photos = sku === "38014" ? [photo, largePhoto] : [photo];
                    if (sku === "38014") tail.gallery.photoDeduplicationVersion = 2;
                    fotosPorSku.queue.push(tail);
                  }
                  await chrome.storage.local.set({ fotosPorSku });
                }""", {"photo": photo, "largePhoto": large_photo, "rearPhoto": rear_photo})
                await page.reload()
                await expect(page.locator('[data-sku="58532"] .photo img')).to_have_count(2, timeout=25000)
                for _ in range(100):
                    versions = await page.evaluate("""async () => (await chrome.storage.local.get("fotosPorSku"))
                      .fotosPorSku.queue.map(item => item.gallery.photoDeduplicationVersion)""")
                    if versions == [7, 7, 7]:
                        break
                    await asyncio.sleep(.15)
                assert versions == [7, 7, 7], versions
                migrated = await page.evaluate('''async () => (await chrome.storage.local.get("fotosPorSku")).fotosPorSku.queue[0]''')
                assert migrated["selected"] == [large_photo] and migrated["gallery"]["variantApproved"]
                assert sum(d["status"] == "Exibida" for d in migrated["gallery"]["photoDiagnostics"]) == 2
                assert sum(d["status"] == "Duplicada" for d in migrated["gallery"]["photoDiagnostics"]) == 1
                tail = await page.evaluate('''async () => (await chrome.storage.local.get("fotosPorSku"))
                  .fotosPorSku.queue.slice(1).map(item => [item.sku, item.selected, item.gallery.photos])''')
                assert tail == [["38014", [large_photo], [large_photo]], ["20899", [photo], [photo]]]
                migrated_card = page.locator('[data-sku="58532"]')
                rear_tile = migrated_card.locator(".photo").nth(1)
                await rear_tile.get_by_role("button", name="Definir principal").click()
                await expect(rear_tile.get_by_role("button", name="Principal", exact=True)).to_have_attribute("aria-pressed", "true")
                await page.evaluate("""() => {
                  const download = chrome.downloads.download.bind(chrome.downloads);
                  chrome.downloads.download = async options => {
                    if (options.filename === "58532/58532_01.jpg") {
                      const bitmap = await createImageBitmap(await (await fetch(options.url)).blob());
                      const context = new OffscreenCanvas(1, 1).getContext("2d");
                      context.drawImage(bitmap, -500, -500);
                      window.primaryPixel = [...context.getImageData(0, 0, 1, 1).data];
                      bitmap.close();
                    }
                    return download(options);
                  };
                }""")
                await verify_jpegs(migrated_card.locator("[data-download]"), 7)
                red, green, blue, _ = await page.evaluate("window.primaryPixel")
                assert red > 120 and green < 90 and blue < 90, (red, green, blue)

                comparisons = await page.evaluate("""async () => {
                  const { deduplicateGallery } = await import("./gallery-quality.js");
                  async function sample(width, height, area, type, color, alternate) {
                    const canvas = new OffscreenCanvas(width, height);
                    const ctx = canvas.getContext("2d");
                    ctx.fillStyle = "white";
                    ctx.fillRect(0, 0, width, height);
                    const [x, y, w, h] = area;
                    ctx.fillStyle = color;
                    ctx.fillRect(x, y, w, h);
                    ctx.fillStyle = color === "#252525" ? "#bb8833" : "#dedede";
                    ctx.fillRect(x + w * (alternate ? .56 : .12), y + h * .2, w * .34, h * .56);
                    return URL.createObjectURL(await canvas.convertToBlob({type, quality:.9}));
                  }
                  const cases = [];
                  for (const color of ["#252525", "#efefef"]) {
                    const original = await sample(440, 360, [60, 80, 300, 200], "image/webp", color, false);
                    const larger = await sample(960, 700, [170, 145, 600, 400], "image/jpeg", color, false);
                    const distinct = await sample(960, 700, [170, 145, 600, 400], "image/png", color, true);
                    const photos = [original, larger, distinct];
                    const output = await deduplicateGallery({ photos });
                    cases.push([output.photos.length, output.duplicatePhotos[original] === larger, output.photos.includes(distinct)]);
                    photos.forEach(url => URL.revokeObjectURL(url));
                  }
                  return cases;
                }""")
                assert comparisons == [[2, True, True], [2, True, True]], comparisons
                generic_quality = await page.evaluate("""async () => {
                  const { deduplicateGallery } = await import("./gallery-quality.js");
                  const { toJpeg } = await import("./photos.js");
                  async function sample(size, flipped, background) {
                    const canvas = new OffscreenCanvas(size, size);
                    const ctx = canvas.getContext("2d");
                    ctx.fillStyle = background;
                    ctx.fillRect(0, 0, size, size);
                    ctx.scale(flipped ? -size : size, size);
                    if (flipped) ctx.translate(-1, 0);
                    ctx.fillStyle = "#2255a0";
                    ctx.fillRect(.1, .15, .4, .7);
                    ctx.fillStyle = "#aa2000";
                    ctx.fillRect(.5, .53, .3, .32);
                    return URL.createObjectURL(await canvas.convertToBlob());
                  }
                  const [front, mirror, low, thumbnail, dark] = await Promise.all([
                    sample(650, false, "white"), sample(650, true, "white"),
                    sample(460, false, "white"), sample(380, false, "white"),
                    sample(650, false, "#343530")
                  ]);
                  const result = await deduplicateGallery({ photos: [front, mirror, thumbnail, dark] });
                  const lowGallery = await deduplicateGallery({ photos: [low] });
                  const darkExport = await toJpeg(dark).then(() => "", error => error.message);
                  return [result.photos.length, result.photoSimilarity[mirror], lowGallery.qualityReview,
                    ...[thumbnail, dark].map(url => result.photoDiagnostics.find(photo => photo.url === url).status), darkExport];
                }""")
                assert generic_quality[0] == 2 and "espelhada" in generic_quality[1], generic_quality
                assert "baixa resolução" in generic_quality[2] and generic_quality[3:5] == [
                    "Abaixo da resolução mínima", "Fundo fora do padrão"], generic_quality
                assert "fundo branco" in generic_quality[5], generic_quality
                if audit_dir:
                    real_photos = await page.evaluate("""async (photos) => {
                      const { chooseGallery, deduplicateGallery } = await import("./gallery-quality.js");
                      const { isAuditedWrongPhoto } = await import("./photo-audit.js");
                      const { toJpeg } = await import("./photos.js");
                      const result = {};
                      for (const [sku, urls] of Object.entries(photos)) {
                        const options = { shopifyFallback: { auditSku: sku, source: "Shopify" } };
                        const gallery = await chooseGallery([], undefined, urls, options);
                        const visible = gallery.photos.filter(url => !isAuditedWrongPhoto(sku, url));
                        const output = await Promise.all(visible.map(async url => {
                          const blob = await toJpeg(url);
                          const bitmap = await createImageBitmap(blob);
                          const canvas = new OffscreenCanvas(1, 1).getContext("2d");
                          canvas.drawImage(bitmap, 0, 0);
                          const white = [...canvas.getImageData(0, 0, 1, 1).data].every(value => value === 255);
                          const valid = blob.type === "image/jpeg" && bitmap.width === 1000 &&
                            bitmap.height === 1000 && blob.size <= 100000 && white;
                          bitmap.close();
                          return valid;
                        }));
                        const full = sku === "58390" && await deduplicateGallery({ auditSku: sku, photos: urls });
                        result[sku] = { visible: visible.map(url => urls.indexOf(url) + 1), valid: output.every(Boolean),
                          status: gallery.photoDiagnostics.find(photo => photo.url === urls[4])?.status,
                          original: full && full.duplicatePhotos[urls[4]] === urls[1],
                          notes: Object.keys(gallery.photoSimilarity).length };
                      }
                      return result;
                    }""", {sku: [entry["url"] for entry in cache[sku]["images"]] for sku in audit_skus})
                    assert all(result["valid"] for result in real_photos.values()), real_photos
                    assert 7 not in real_photos["57877"]["visible"] and all(n <= 6 for n in real_photos["58484"]["visible"]), real_photos
                    assert real_photos["58389"]["visible"] == [1, 2, 3, 4], real_photos
                    assert real_photos["58390"]["status"] == "Fundo fora do padrão" and real_photos["58390"]["original"], real_photos
                    assert 2 in real_photos["58584"]["visible"] and 3 not in real_photos["58584"]["visible"], real_photos
                    print("Auditoria local: ", json.dumps(real_photos, ensure_ascii=False))
                await page.evaluate("""async photo => {
                  await chrome.storage.local.set({ fotosPorSku: { queue: [{
                    sku: "49371", title: "Pilha Vinik AA C/4 VP2AB4A", vendor: "Vinik", searchVersion: 41,
                    gallery: { url: "https://www.amazon.com.br/dp/B000000001", title: "Pilha Vinik VP2AB4A",
                      source: "Amazon", validationVersion: 19, photoDeduplicationVersion: 7, photos: [photo],
                      photoDiagnostics: [{url: photo, status: "Exibida", width: 1000, height: 1000}] },
                    candidates: [
                      {url:"https://www.amazon.com.br/dp/B000000002", title:"Vinik Pilha AA C/2 VP2AB2A",
                        source:"Amazon", review:true, stage:"Rejeitada", reason:"A página não confirma a referência do produto."},
                      {url:"https://www.amazon.com.br/dp/B000000003", title:"Vinik Pilha AA C/4 VP2AB4A",
                        source:"Amazon", review:true, stage:"Rejeitada", reason:"A fonte não forneceu fotos utilizáveis com fundo branco."}
                    ]
                  }] } });
                }""", photo)
                await page.reload()
                await expect(page.locator("summary").filter(has_text="Detalhes das fotos")).to_have_count(1)
                assert "arquivos conferidos" not in await page.locator("body").inner_text()
                await page.get_by_role("button", name="Substituir fonte", exact=True).click()
                await expect(page.locator("#alternatives")).to_contain_text("4 pilhas (VP2AB4A). Este anúncio é de 2 pilhas")
                await expect(page.locator("#alternatives")).to_contain_text("Não foi possível deixar o fundo branco automaticamente")
                assert "Referência a conferir" not in await page.locator("#alternatives").inner_text()
                await page.keyboard.press("Escape")
                await page.route("https://raw.githubusercontent.com/**", lambda route: route.fulfill(
                    json={"version": "99.1.0", "notes": "Teste de nova versão"}))
                await page.reload()
                await expect(page.locator("#update-banner")).to_contain_text("99.1.0")
                await page.locator("#dismiss-update").click()
                await expect(page.locator("#update-banner")).to_be_hidden()
                # O Chromium suspende o worker durante execuções longas.
                sender = await browser.new_page()
                await sender.goto(base + "manifest.json")
                await sender.evaluate("chrome.runtime.sendMessage({type:'check-extension-update'}).catch(()=>{})")
                await sender.close()
                await expect(page.locator("#update-banner")).to_be_visible()
                await page.locator("#dismiss-update").click()
                await page.route("https://raw.githubusercontent.com/**", lambda route: route.abort())
                await page.locator("#check-version").click()
                await expect(page.locator("#check-version")).to_contain_text("Tentar novamente")
                await page.route("https://raw.githubusercontent.com/**", lambda route: route.fulfill(json={"version":"0.1.0"}))
                await page.locator("#check-version").click()
                await expect(page.locator("#check-version")).not_to_contain_text("Tentar novamente")
                await expect(page.locator("#update-banner")).to_be_hidden()
                print("Chromium: fotos, mensagens e verificação de versão validadas.")
            finally:
                await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
