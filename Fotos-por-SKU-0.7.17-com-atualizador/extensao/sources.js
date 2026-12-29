import { extractGallery as extractKabumGallery } from "./kabum.js";
import { auditedSourceConflict, packageContentWarning, photoIdentityReview } from "./photo-audit.js";
import { pageByteLimit, readLimitedBytes } from "./response-limits.js";
import { barcodeConflict, brandConflict, capacityAssessment, checkPhotoVariant, conflictingRamDetails, evaluateMatch, includesReference, isVinikHub, matchingBrand, poweraPartFamily, poweraPartNumber, productReference, rankCandidates, references, sameBarcode, searchBarcode, searchPhrase, variantConflict, vinikHubBarcode } from "./matching.js";

const sources = [
  { name: "RotaShop", host: "rotashop.com.br", path: /^\/camera-de-seguranca-ip-fisheye-12mp-hikvision-(ds-2cd63c5g0-ivs)-1-29mm\/?$/i },
  { name: "Net Computadores", host: "netcomputadores.com.br", path: /^\/p\/[\w-]+\/(\d+)\/?$/i },
  { name: "KaBuM", host: "kabum.com.br", path: /^\/produto\/(\d+)/, search: (q) => `https://www.kabum.com.br/busca/${q}` },
  { name: "Amazon", host: "amazon.com.br", path: /\/(?:dp|gp\/product)\/([a-z0-9]{10})\b/i, search: (q) => `https://www.amazon.com.br/s?k=${q}` },
  { name: "Mercado Livre", host: "mercadolivre.com.br", path: /\/(?:p\/)?(MLB-?\d+)\b/i, search: (q) => `https://lista.mercadolivre.com.br/${q.replaceAll("%20", "-")}` },
  { name: "Pichau", host: "pichau.com.br", path: /^\/([\w-]{8,})\/?$/, search: (q) => `https://www.pichau.com.br/search?q=${q}` },
  { name: "Magalu", host: "magazineluiza.com.br", path: /\/p\/([\w]+)\b/i, search: (q) => `https://www.magazineluiza.com.br/busca/${q.replaceAll("%20", "%2B")}/` },
  { name: "Inlog Store", host: "inlogstore.com.br", path: /^\/produto\/[\w-]+\/?$/i },
  { name: "BFTech", host: "bftech.inf.br", path: /^\/todos\/[\w-]+\/?$/i },
  { name: "Bz Tech", host: "bztech.com.br", path: /^\/hp\/[\w-]+\/?$/i },
  { name: "Diva Cosméticos", host: "divacosmeticos.com.br", path: /^\/[\w-]+\/?$/i },
  { name: "Multi Chef", host: "multichef.com.br", path: /^\/categoria-importar\/[\w-]+\/?$/i },
  { name: "Maxxi Tech", host: "maxxitech.com.br", path: /^\/produto\/[\w-]+\/?$/i },
  { name: "Kadri", host: "kadri.com.br", path: /^\/[\w-]+\/p\/?$/i },
  { name: "Taiff", host: "taiff.com.br", path: /^\/[\w-]+\/p\/?$/i },
  { name: "Grupo Premium", host: "grupopremium.com.br", path: /^\/camera-[\w-]+\/?$/i },
  { name: "Tropical Distribuidora", host: "tropicaldistribuidora.com.br", path: /^\/produtos\/[\w-]+\/?$/i },
  { name: "PowerA", host: "powera.com", path: /\/p\/.+/i, catalog: true },
  { name: "Creative", host: "creative.com", path: /^\/p\/speakers\/([\w-]+)\/?$/i, catalog: true },
  { name: "ThunderX3", host: "tx3brasil.com.br", path: /^\/cadeira-[\w-]+\/?$/i, catalog: true },
  { name: "Fortrek", host: "fortrek.com.br", path: /^\/(?:(?:teclado-|gabinete-|mousepad-|mouse-pad-|mouse-|suporte-|soundbar-)[\w-]+|html\/produto\/\d+\/index\.html)\/?$/i, catalog: true },
  { name: "Philips", host: "philips.com.br", path: /^\/c-p\/([A-Z0-9_]+)\/[^/]+\/?$/i, catalog: true },
  { name: "Lenovo", host: "lenovo.com", path: /\/p\/(?:[\w-]+\/)*([a-z]+\d[a-z\d]+)\/?$/i, catalog: true },
  { name: "Intelbras", host: "intelbras.com", path: /^\/(?:en\/)?([\w-]+)\/?$/i, catalog: true },
  { name: "One Security", host: "lojaonesecurity.com.br", path: /^\/([\w-]+-\d+)\/?$/i },
  { name: "MGA Virtual", host: "mgavirtual.com.br", path: /^\/[\w-]+-p(\d+)\/?$/i },
  { name: "Tramontina", host: "tramontina.com.br", path: /^\/[\w-]+\/(\d{8})\.html$/i, catalog: true },
  { name: "Leroy Merlin", host: "leroymerlin.com.br", path: /^\/[\w%,-]+_(\d+)\/?$/i },
  { name: "DeepCool", host: "deepcool.com", path: /^\/products\/.*\/(\d+)\.shtml$/i, catalog: true },
  { name: "Gigabyte", host: "gigabyte.com", path: /^\/(?:br\/)?Power-Supply\/([\w-]+)\/?$/i, catalog: true },
  { name: "Samsung", host: "samsung.com", path: /^\/br\/(?:support\/model\/([\w-]+)|(?:tablets|monitors)\/[\w-]+\/[\w-]+-(sm-[\w-]+|ls[a-z0-9]+))\/?$/i, catalog: true },
  { name: "CiaPC", host: "ciapc.com.br", path: /^\/hardware\/cooler\/para-gabinete\/(fan-[\w-]+)\/?$/i },
  { name: "RDW Brasil", host: "rdwbrasil.com.br", path: /^\/produto\/([\w-]+)\/?$/i },
  { name: "Compumaq", host: "compumaq.com.br", path: /^\/loja\/produto\/(\d+)\/[\w-]+\/?$/i },
  { name: "RAR", host: "rar.com.br", path: /^\/(?:multifuncionais|toner-tintas)\/(?:[\w-]+\/)+([\w-]+)\/?$/i },
  { name: "BenQ", host: "benq.com", path: /^\/[\w-]+\/(?:business\/wireless-presentation|accessory\/projectoraccessory)\/([\w-]+)\.html$/i, catalog: true },
  { name: "Inpower", host: "inpower.com.br", path: /^\/[\w-]+-p(\d+)\/?$/i },
  { name: "APA Móveis", host: "apamoveis.com.br", path: /^\/[\w-]+-p(\d+)\/?$/i },
  { name: "Ultra Máquinas", host: "ultramaquinas.com.br", path: /^\/produto\/([\w-]+)\/?$/i },
  { name: "Xtech", host: "xtech.com.br", path: /^\/[\w-]+\/p\/(\d+)\/?$/i },
  { name: "SDE", host: "loja.sdedistribuidora.com.br", path: /^\/(camera-[\w-]+)\/?$/i },
  { name: "Eletrônica Santana", host: "eletronicasantana.com.br", path: /^\/([\w-]+)\/p\/?$/i },
  { name: "PCYes", host: "pcyes.com.br", path: /^\/([\w-]{12,})\/?$/, catalog: true },
  { name: "Oderço", host: "oderco.com.br", path: /^\/([\w-]+)\.html$/, catalog: true },
  { name: "Visionlook", host: "visiondistribuidor.com.br", path: /^\/produto\/([\w-]+)\/?$/, search: (q) => "https://visiondistribuidor.com.br/?post_type=product&s=" + q },
  { name: "Oficina dos Bits", host: "oficinadosbits.com.br", path: /^\/produto\/([\w-]+)\/?$/ },
  { name: "Quarup Informática", host: "quarupinformatica.com.br", path: /^\/(?:[\w-]+\/)+([\w-]+)\/?$/ },
  { name: "Mega Eletros", host: "megaeletros.com.br", path: /^\/produto\/([\w-]+)\/?$/ },
  { name: "Baroni Informática", host: "baroni.com.br", path: /^\/produto\/(\d+)\/?$/ },
  { name: "Pontográfica", host: "pontografica.com.br", path: /^\/produtos\/([\w-]+)\/?$/ },
  { name: "DataPlus", host: "dataplus.com.br", path: /^\/([\w-]*ribbon[\w-]*)\/?$/i },
  { name: "TK Shopping", host: "tkshopping.com.br", path: /^\/produto\/([\w-]+)\/?$/ },
  { name: "Papelaria Dolly", host: "papelariadolly.com.br", path: /^\/produto\/([\w-]+)\/?$/ },
  { name: "Yakao", host: "yakao.com.br", path: /^\/(?:[\w-]+\/)+([\w-]+)\/p\/?$/ },
  { name: "Gaúcha Distribuidora", host: "gauchadistribuidora.com.br", path: /^\/([\w-]+)\/?$/ },
  { name: "Hardstore", host: "hardstore.com.br", path: /^\/shop\/products\/([\w-]+)\/?$/ },
  { name: "Gigantec", host: "gigantec.com.br", path: /^\/([\w-]+)\.html$/ },
  { name: "Eletro Info & Cia", host: "eletroinfocia.com.br", path: /^\/([\w-]+)\/?$/ },
  { name: "Mirão", host: "mirao.com.br", path: /^\/([\w-]+)\.html$/ },
  { name: "Artbox3D", host: "artbox3d.com.br", path: /^\/produtos\/([\w-]+)\/?$/ },
  { name: "M3D", host: "m3d.com.br", path: /^\/products\/([\w-]+)\/?$/ },
  { name: "HD Store", host: "hdstore.com.br", path: /^\/([\w-]*ae-mc[\w-]+)\/?$/i },
  { name: "EloConnect", host: "distribuidoraeloconnect.com.br", path: /^\/(ae-mc[\w-]+)\/?$/i },
  { name: "FGTEC", host: "fgtec.com.br", path: /^\/([\w-]+)\/?$/ },
  { name: "BringIT", host: "bringit.com.br", path: /^\/([\w-]+)\.html$/ },
  { name: "Fujioka Distribuidor", host: "fujiokadistribuidor.com.br", path: /^\/([\w-]+)\/p\/?$/ },
  { name: "Wzetta", host: "wzetta.com.br", path: /^\/produtos\/([\w-]+)\/?$/ }
];

const hiksemiRetailPhotos = {
  "6976695091606": { model: "HSC408U32C4-8G", color: "Preto", file: "hsc408u32c48g" },
  "6976695098056": { model: "HSC408U32F4-8G", color: "Branca", file: "hsc408u32f4-8g" }
};

function hiksemiRetailPage(entry) {
  return "https://www.pichau.com.br/memoria-hiksemi-future-rgb-8gb-1x8gb-ddr4-3200mhz-c18-" +
    entry.color.toLowerCase() + "-" + entry.model.toLowerCase();
}

function documentedMemoryGallery(item, url) {
  const entry = hiksemiRetailPhotos[item.barcode];
  if (!entry || item.catalogBarcodeConflict || url !== hiksemiRetailPage(entry)) return null;
  const catalog = [item.title, item.description].join(" ").toUpperCase().replace(/[ -]/g, "");
  if (!catalog.includes(entry.model.replace("-", ""))) return null;
  return { url, source: "Pichau", model: entry.model, title: `Memória Hiksemi Future RGB 8GB DDR4 3200MHz ${entry.color} ${entry.model}`,
    photos: ["", "1"].map(suffix => `https://media.pichau.com.br/media/catalog/product/h/s/${entry.file}${suffix}.jpg`),
    explicitCodes: [entry.model], descriptions: [], notes: [] };
}

const catalogLinks = {
  "711719587910": ["https://www.kabum.com.br/produto/697723", "https://www.amazon.com.br/dp/B0DSWL1FH8"],
  "711719588276": ["https://www.kabum.com.br/produto/697721", "https://www.amazon.com.br/dp/B0DSWLN6FM"],
  "196388601073": ["https://www.amazon.com.br/dp/B0H8Q974PL", "https://www.amazon.com.br/dp/B0GXYK97YT"],
  "196388590995": ["https://www.kabum.com.br/produto/1030027", "https://www.amazon.com.br/dp/B0FJ3R5N5D"],
  "196388591015": ["https://www.kabum.com.br/produto/1030028", "https://www.amazon.com.br/dp/B0FLLXHPM9"],
  "7898742251513": ["https://www.ciapc.com.br/hardware/cooler/para-gabinete/fan-120mm-round5-siroco-reverse-black-r5-siroco-rv-b-2217"],
  "PVPCR30508GB128B2F": ["https://www.amazon.com.br/dp/B0HS2JZBNV"],
  "7897054601146": ["https://www.amazon.com.br/dp/B0CZS87R7Q"],
  "711719023876": ["https://www.kabum.com.br/produto/939943", "https://www.amazon.com.br/dp/B0FPGF9J2J"],
  "LS27F320GALMZD": ["https://www.samsung.com/br/monitors/full-hd-1080p/essential-monitor-s3-s32gf-27-inch-fhd-ips-120hz-ls27f320galmzd/"],
  "7908020903178": ["https://www.pcyes.com.br/fonte-gamer-electro-v2-pcyes-650w-80plus-bronze-elecv2pto650w"],
  "7898742251957": ["https://www.kabum.com.br/produto/1069015"],
  "7898742251728": ["https://www.kabum.com.br/produto/1003494"],
  "7898742251735": ["https://www.kabum.com.br/produto/1003495"],
  "7898742251414": ["https://www.kabum.com.br/produto/957218"],
  "7898742251759": ["https://www.kabum.com.br/produto/1003513"],
  "7898742251742": ["https://www.kabum.com.br/produto/1003512"],
  "7898742251643": ["https://www.kabum.com.br/produto/1003506"],
  "7898742251582": ["https://www.kabum.com.br/produto/1003508"],
  "7898554609625": ["https://loja.fortrek.com.br/teclado-gamer-magnetico-fortrek-ora-pro-preto"],
  "7898554608994": ["https://loja.fortrek.com.br/mouse-gamer-fortrek-rogue-wirelles-preto"],
  "7893137330316": ["https://netcomputadores.com.br/p/35120196-furukawa-patch-cord-cat-6/109476"],
  "DS-2CD63C5G0-IVS": ["https://www.rotashop.com.br/camera-de-seguranca-ip-fisheye-12mp-hikvision-ds-2cd63c5g0-ivs-1-29mm"],
  "W1030XZ": ["https://www.kabum.com.br/produto/1060369"],
  "730BT": ["https://www.kabum.com.br/produto/996909"],
  "912-V397-1008": ["https://hardstore.com.br/shop/products/placa-de-video-msi-geforce-rtx-3060-ventus-2x-oc-v1-12gb-gddr6-192-bits-pci-express-4-0"],
  "DS-2CD1041G2-LIU": ["https://www.kabum.com.br/produto/921584"],
  "7908445427686": ["https://www.kabum.com.br/produto/565331"],
  "7908445435810": ["https://www.kabum.com.br/produto/954984"],
  "6931847199579": ["https://www.kabum.com.br/produto/538367"],
  "730143313377": ["https://www.kabum.com.br/produto/203463"],
  "7899298637943": ["https://www.kabum.com.br/produto/291970"],
  "097855209078": ["https://www.pichau.com.br/teclado-mecanico-logitech-g-g512-x-75-switch-dual-swap-branco-920-013948",
    "https://www.kabum.com.br/produto/1051577/teclado-magnetico-mecanico-gamer-logitech-g512-x-75-hot-swappable-rapid-trigger-rgb-lightsync-pc-e-mac-layout-us-920-013948"],
  "7897013534249": ["https://www.kabum.com.br/produto/549951/bateria-elgin-alcalina-9v-cartela-com-1-cod-82158",
    "https://www.gauchadistribuidora.com.br/bateria-alcalina-9v-82158-emb1-elgin",
    "https://www.yakao.com.br/energia/bateria-alcalina/bateria-9-volts-alcalina-elgin-82158-blister-com-1-unidade/p"],
  PD590: ["https://www.kabum.com.br/produto/62359/pen-drive-64gb-multi-twist-usb-2-0-preto-e-prata-pd590",
    "https://www.gigantec.com.br/pen-drive-multilaser-twist-64gb-preto.html"],
  "4711530962633": ["https://loja.tx3brasil.com.br/cadeira-gamer-tx3-solo-360-loft-grafite"],
  "843367105229": ["https://www.pichau.com.br/pen-drive-lexar-v40-64gb-usb-2-0-ljdv40-64gab",
    "https://inlogstore.com.br/produto/pen-drive-lexar-jump-drive-64gb-preto-ljdv40-64gab"],
  "TAQ2000": ["https://www.amazon.com.br/dp/B0FBH7YK3Y"],
  "TAT1139BK": ["https://www.amazon.com.br/dp/B0FS268X4B", "https://www.philips.com.br/c-p/TAT1139BK_00/1000-series-fones-de-ouvido-true-wireless"],
  "PMGZ49C24": ["https://www.pcyes.com.br/monitor-gamer-pcyes-z-max-z-49-c-49-curvo-dqhd-240-hz-0-1-ms-hdmi-dp-usb-c-has-speaker-freesync-black-vulcan-pmgz-49-c-240-bv",
    "https://www.oderco.com.br/monitor-gamer-pcyes-z-max-z49c-49-curvo-dqhd-240hz-0-1ms-hdmi-dp-usb-c-has-speaker-freesync-black-vulcan-pmgz49c240bv-cp394305.html"],
  "4711474990594": ["https://www.kadri.com.br/notebook-acer-aspire-go-15-ag15-51p-53vz-153-wuxga-intel-core-5-120u-8gb-ram-25/p"],
  "7908598501288": ["https://www.kabum.com.br/produto/728212"],
  "7898762151275": ["https://www.kabum.com.br/produto/1061512/fan-kalkan-strix-unibody-360mm-argb-pwm-preto"],
  "7898588114942": ["https://www.taiff.com.br/escova-gloss-rose-bivolt-tff-0005600171_pai/p",
    "https://www.amazon.com.br/dp/B0FHM8YGGR",
    "https://www.fujiokadistribuidor.com.br/escova-secadora-taiff-gloss-potencia-1200w-3-niveis-de-velocidade-temperatura-cabo-giratorio-bivoltrose/p"],
  "7898742841219": ["https://www.divacosmeticos.com.br/secador-de-cabelos-cadence-eleva-565-127v"],
  "7908598500663": ["https://maxxitech.com.br/produto/ssd-alltek-2-5-sata-iii-6-gbs-atkssds-512gb/"],
  "7898554609908": ["https://loja.fortrek.com.br/gabinete-gamer-fortrek-prysm-angular-otx-aquario-branco"],
  "7898554609892": ["https://loja.fortrek.com.br/gabinete-gamer-fortrek-prysm-angular-otx-aquario-preto"],
  "7898554609700": ["https://loja.fortrek.com.br/suporte-para-headset-rgb-com-hub-usb-2-entradas-fortrek-nexus"],
  "7898554607379": ["https://loja.fortrek.com.br/mouse-pad-gamer-fortrek-speed-mpg102-350x440mm-preto"],
  "7898554607362": ["https://loja.fortrek.com.br/mouse-pad-gamer-fortrek-speed-mpg101-240x320x3mm-preto"],
  "7898554609779": ["https://loja.fortrek.com.br/mousepad-com-infusao-de-vidro-fortrek-quickglass-pro-branco"],
  "7898554609595": ["https://fortrek.com.br/soundbar-wireless-gamer-fortrek-sonar-bt-preto"],
  "7898554609588": ["https://fortrek.com.br/mousepad-com-infusao-de-vidro-fortrek-quickglass-pro-preto"],
  "7898554609663": ["https://loja.fortrek.com.br/mouse-wireless-com-dock-de-carregamento-magnetico-fortrek-loyal-preto"],
  "7896525060345": ["https://www.multichef.com.br/categoria-importar/mini-processador-2-velocidades-2l-300w-127v-ref-mp300g-br-black-decker"],
  "BO193": ["https://www.kabum.com.br/produto/39573/multi-case-universal-para-tablet-ate-9-7-smart-cover-preto-bo193",
    "https://www.eletroinfocia.com.br/case-p-tablet-cover-universal-premium-9-7-pol-bo193-multilaser"],
  "6976695091606": [hiksemiRetailPage(hiksemiRetailPhotos["6976695091606"]), "https://www.bftech.inf.br/todos/memoria-8gb-ddr4-3200mhz-hiksemi-future-rgb-preto-hsc408u32c4-8g", "https://www.kabum.com.br/produto/699118"],
  "6976695098056": [hiksemiRetailPage(hiksemiRetailPhotos["6976695098056"]), "https://www.kabum.com.br/produto/1008348"],
  "886111609857": ["https://www.bztech.com.br/hp/cartucho-tinta-cn046ab-ciano", "https://www.kabum.com.br/produto/64861", "https://www.kabum.com.br/produto/619824"],
  "7897072053279": ["https://www.tropicaldistribuidora.com.br/produtos/estabilizador-ragtech-1000va-side-way-20sdw-5327-115v-4-tomadas-789334223"],
  "7899298721703": ["https://grupopremium.com.br/camera-ip-wi-fi-vipw-3230-b-fc-ap-ia-4900500-intelbras/"],
  "7908347900607": ["https://www.kabum.com.br/produto/309473"],
  "097855201836": ["https://www.kabum.com.br/produto/359636"],
  "6932391922170": ["https://www.amazon.com.br/dp/B08JFZG4XY"],
  "4718466010858": ["https://www.amazon.com.br/dp/B09MLY1VKC"],
  "619659177171": ["https://www.amazon.com.br/dp/B07YYK13LF"],
  "0193268735224": ["https://www.lenovo.com/gb/en/p/accessories-and-software/audio/headsets/gxd0t69864"],
  "7898554607911": ["https://loja.fortrek.com.br/teclado-gamer-mecanico-fortrek-gravity-65-compact-switch-outemu-red"],
  "4719331551582": ["https://www.inpower.com.br/fonte-gigabyte-p550b-550w-80-plus-bronze-preta-gp-p550b-p998136", "https://www.gigabyte.com/Power-Supply/GP-P550B"],
  "6950376781406": ["https://www.kabum.com.br/produto/182085/gabinete-gamer-redragon-demolisher-preto-mid-tower-lateral-vidro-temperado-sem-fan-e-atx-gc-706b",
    "https://www.oficinadosbits.com.br/produto/gabinete-gamer-redragon-demolisher-gc-706b-lateral-em-vidro-temperado-usb-3-0-preto/"],
  "6933412774617": ["https://www.kabum.com.br/produto/730364/gabinete-gamer-deepcool-cc560-v2-mid-tower-lateral-em-vidro-preto-r-cc560-bkgaa4-g-2",
    "https://jp.deepcool.com/products/Cases/CC560-V2-Mid-Tower-Airflow-Case/2023/17815.shtml"],
  "7896502889518": ["https://www.ultramaquinas.com.br/produto/faqueiro-bellagio-inox-24-pcs-5103-102-brinox-78777"],
  "7896443136573": ["https://www.apamoveis.com.br/liquidificador-taurus-1000-3-1l-b91202301-127v-vermelho-preto-mallory-p12397"],
  "7891112354340": ["https://www.tramontina.com.br/jogo-de-assadeiras-tramontina-brasil-em-aluminio-com-revestimento-antiaderente-starflon-max-preto-3-pecas/20099090.html",
    "https://www.leroymerlin.com.br/jogo-de-assadeiras-tramontina-brasil-20099090-preto_1572620190"],
  "4560151": ["https://www.lojaonesecurity.com.br/camera-tv-vhd-3250-vf-g8-4560151", "https://www.intelbras.com/en/multi-hd-infrared-varifocal-camera-vhd-3250-vf-g8"],
  "4570009": ["https://loja.sdedistribuidora.com.br/camera-speed-dome-vip-3216-sd-ir-ia-9093-14", "https://www.mgavirtual.com.br/camera-vip-3216-sd-ir-ia-p3606"],
  LH55VMBEBGBXZD: ["https://www.kabum.com.br/produto/471193/monitor-profissional-samsung-55-full-hd-78-mhz-hdmi-usb-videowall-lh55vmbebgbxzd",
    "https://xtech.com.br/Monitor-Profissional-Samsung-55-Videowall-Lh55vmbebgbxzd/p/54685/", "https://www.samsung.com/br/support/model/LH55VMBEBGBXZD/"],
  WDC10: ["https://www.benq.com/es-la/accessory/projectoraccessory/wdc10.html"],
  "50UT801C0SA": ["https://www.kabum.com.br/produto/876157/smart-tv-lg-50-4k-ultra-hd-thinq-ai-webos-50ut801c0sa-"],
  "7893299913099": [
    "https://www.kabum.com.br/produto/482950/micro-ondas-lg-solo-30l-1250w-220v-branco-ms3091bca-fwhglgz",
    "https://www.fujiokadistribuidor.com.br/forno-de-microondas-lg-ms3091bca-solo-com-funcao-eco-on-30-litros---220v/p"
  ],
  "7893299913082": [
    "https://www.kabum.com.br/produto/482951/micro-ondas-lg-solo-30l-1250w-127v-branco-ms3091bc-fwhflgz",
    "https://www.leroymerlin.com.br/micro-ondas-lg-easy-clean-branco-30l-127v-ms3091bc_1566939173"
  ],
  "50UT8050PSA": ["https://www.kabum.com.br/produto/634525/smart-tv-50-polegadas-lg-led-4k-3-hdmi-2-usb-thinq-alexa-50ut8050psa"],
  "55UT8050PSA": ["https://www.kabum.com.br/produto/642924/smart-tv-55-polegadas-lg-uhd-4k-3-hdmi-2-usb-com-alexa-chromecast-integrado-55ut8050",
    "https://www.kabum.com.br/produto/649610/smart-tv-55-polegadas-lg-uhd-4k-3-hdmi-usb-bluetooth-thinq-alexa-otimizador-de-jogos-e-modo-filmmaker-55ut8050"],
  [vinikHubBarcode]: [
    "https://rdwbrasil.com.br/produto/hub-usb-tipo-c-type-c-10-em-1-3-usb-3-0-cartao-sd-tf-hdmi-vga-audio-p2-rj45-power-delivery-pd-60w-hc-10/",
    "https://www.compumaq.com.br/loja/produto/29777/hub-usb-c-3-portas-30-leitor-de-cartao-sd-tf-hdmi-vga-audio-p2-conversor-rj45-power-delivery-60w-vinik",
    "https://www.leroymerlin.com.br/hub-usb-tipo-c-type-c-10-em-1-3-usb3-0-cartaosd-tf-hdmi-vga-audio-p2-rj45-power-delivery-pd-60whc-10_1571172441"
  ],
  "SM-P625NZADZTO": [
    "https://www.kabum.com.br/produto/543553/tablet-samsung-galaxy-tab-s6-lite-2024-64gb-4g-10-4-android-14-camera-traseira-8mp-cinza-sm-p625nzadzto",
    "https://www.kabum.com.br/produto/543736/tablet-samsung-galaxy-tab-s6-lite-64gb-4g-wifi-tela-imersiva-10-4-android-14-camera-traseira-8mp-cinza"
  ],
  "SM-P625NZAHZTO": [
    "https://www.samsung.com/br/tablets/galaxy-tab-s/galaxy-tab-s6-lite--2024--gray-128gb-sm-p625nzahzto/",
    "https://www.mercadolivre.com.br/tablet-samsung-galaxy-tab-s6-lite-128gb-4gb-ram-104-4g-cor-cinza/p/MLB24605623"
  ],
  "T962120-AL": ["https://www.kabum.com.br/produto/610062/bolsa-de-tinta-epson-t962120-40k-preta",
    "https://www.leroymerlin.com.br/bolsa-de-tinta-epson-t962120al-wf-m5799-wf-m5299-preto-40k_1569845829"],
  "C3326I": ["https://www.rar.com.br/multifuncionais/multifuncionais-laser-color/impressorac3326i"],
  CB125: ["https://www.kabum.com.br/produto/97421/carregador-portatil-multilaser-4000mah-usb-preto-cb125",
    "https://www.kabum.com.br/produto/256354/smartogo-carregador-portatil-multi-4000mah-usb-preto-cb125"],
  "617885170911": ["https://www.eletronicasantana.com.br/case-gamer-slim-nintendo-switch-2-pokemon-nscs0602-01c-176443-power-a/p"],
  "617885176616": ["https://www.eletronicasantana.com.br/bolsa-de-transporte-east-west-para-nintendo-switch-2-zelda-nsgp0634-01b-179736-power-a-/p"],
  "7898555217416": ["https://www.amazon.com.br/dp/B08GNG6WSD",
    "https://www.fgtec.com.br/carregador-usb-filtro-coletek-bem-ligado-2x-usb-e-2x-tomadas-fl-usb21gbk"],
  "7908445417731": ["https://www.amazon.com.br/dp/B0BSMGCWCL",
    "https://www.kabum.com.br/produto/444885/suporte-de-mesa-para-monitor-de-14-a-32-vinik-sm420c-vesa-100x100",
    "https://www.oderco.com.br/suporte-para-monitor-14-a-32-vesa-100x100-sm420c-cp152839.html"],
  "7908445413610": ["https://www.fgtec.com.br/carregador-vinik-2-porta-20w-usb-a-12v-tipo-c-140029",
    "https://www.amazon.com.br/dp/B0C87KKWSK",
    "https://wzetta.com.br/produtos/carregador-de-parede-20w-com-1-saida-usb-12v-1-67a-quick-charge-vinik/"],
  "7896637625593": ["https://www.eletroinfocia.com.br/carregador-universal-veicular-ecv2-fast-intelbras"],
  "7898555217423": ["https://www.mirao.com.br/carregador-de-tomada-c3tech-usb-2-1a-filtro-bem-ligado-branco-fl-usb21gwh.html"],
  "6975337032328": ["https://maker.artbox3d.com.br/produtos/filamento-3d-bambu-lab-pla-carretel-reutilizavel-cor-cinza/",
    "https://www.kabum.com.br/produto/903354/filamento-pla-cinza-c-carretel-1kg-1-75mm-bambulab"],
  "6937285501127": ["https://www.m3d.com.br/products/filamento-3d-bambu-lab-pla-lite-c-carretel-reutilizavel-preto"],
  "6975337031024": ["https://www.gigantec.com.br/filamento-bambu-lab-pla-basic-branco-jade-jade-white-1-75mm-1kg-com-carretel-a00-w1-1-75-1000-spl.html"],
  "7895110176072": [
    "https://www.papelariadolly.com.br/produto/formulario-continuo-razao-1via-6000-folhas-praticform-17607-jandaia/",
    "https://www.yakao.com.br/material-de-escritorio/formulario/formulario-80c-1-via-razao-folha-dividido-ao-meio-branco-6000f-pratic-form-jandaia-17607/p",
    "https://www.tkshopping.com.br/produto/formulario-continuo-razao-1-via-bc80-colunas-56g-cx6000"
  ],
  "7908445413634": ["https://baroni.com.br/produto/13098/",
    "https://megaeletros.com.br/produto/carregador-de-parede-20w-com-1-saida-tipo-c-12v-preto/"],
  "AE-MC0201-2": ["https://visiondistribuidor.com.br/produto/cabo-extensao-veicular-2m-hikvision-ae-mc0201-2/",
    "https://www.distribuidoraeloconnect.com.br/ae-mc0201-2"],
  "AE-MC0201-4": ["https://www.hdstore.com.br/cabo-extensao-ae-mc0201-4-hikvision"],
  SMN500: ["https://www.oficinadosbits.com.br/produto/suporte-para-monitor-ate-32-vinik-com-suporte-para-notebook-articulado-de-mesa-ajuste-de-inclinacao-e-rotacao-smn500/",
    "https://www.quarupinformatica.com.br/monitores/suporte-articulado-para-monitor-e-notebook-de-13-a-32-vinik-articulacao-dupla-smn500"]
};

// These pages identify the photographed variant even when their structured data omits the GTIN.
const reviewedTitles = {
  "711719587910": [/\bheadset\b/i, /\bpulse elite\b/i, /midnight black/i, /ps5|playstation/i],
  "711719588276": [/playstation portal/i, /reprodutor remoto/i, /midnight black/i],
  "196388601073": [/\bcontrole\b/i, /\bxbox\b/i, /\bforza horizon 6\b/i],
  "196388590995": [/\bcontrole\b/i, /\bxbox\b/i, /\bstorm breaker\b/i],
  "196388591015": [/\bcontrole\b/i, /\bxbox\b/i, /\bice breaker\b/i],
  "711719023876": [/playstation.?\s*5/i, /825\s*gb/i, /digital/i, /astro bot/i, /gran turismo 7/i],
  "7898742251643": [/round5/i, /R5-WC-EURUS-240B-2230\b/i, /240mm/i, /black|preto/i],
  "7898742251582": [/round5/i, /R5-WC-ZEPHYRO-360B-2224\b/i, /360mm/i, /black|preto/i],
  "7898742251414": [/round5/i, /R5-SIROCO-FW-B-2205\b/i, /120mm/i],
  "7898742251735": [/round5/i, /jetta/i, /R5-JETTA-FW-W-2239\b/i, /120\s*mm/i, /branco|white/i],
  "730BT": [/\bjbl\b/i, /tune\s*730bt\b/i, /JBLT730BTBLKBR\b/i, /preto/i],
  "DS-2CD1041G2-LIU": [/hikvision/i, /DS-2CD1041G2-LIU\b/i, /2[.,]8\s*mm/i],
  "7908445435810": [/pilha/i, /\bAA\b/i, /C\/4/i, /VP2AB4A\b/i],
  TAQ2000: [/philips/i, /TAQ2000BK(?:\/00)?\b/i],
  PMGZ49C24: [/pcyes/i, /z49c/i, /49/, /240\s*hz/i, /black vulcan/i],
  "7908598501288": [/alltek/i, /atk3200ddr4s[ /-]+16/i, /notebook/i, /16\s*gb/i],
  "7898762151275": [/kalkan/i, /strix/i, /360\s*mm/i, /preto/i, /klk00020/i],
  "7898588114942": [/escova/i, /gloss/i, /ros[eéê]/i, /bivolt/i],
  "7898742841219": [/cadence/i, /eleva/i, /565/, /127\s*v/i],
  "7908598500663": [/alltek/i, /atkssds/i, /512\s*gb/i, /sata/i],
  "7896525060345": [/mp300g-br/i, /127\s*v/i],
  "6976695091606": [/hiksemi/i, /future/i, /rgb/i, /8\s*gb/i, /3200/i],
  "6976695098056": [/hiksemi/i, /hsc408u32f4[ -]*8g/i, /branc/i],
  "097855201836": [/logitech/i, /master 3s/i, /grafite/i, /910-006561/]
};

function reviewedTitleMatch(item, gallery) {
  const key = searchBarcode(item) || productReference(item)?.toUpperCase();
  if (!Object.hasOwn(reviewedTitles, key) || item.catalogBarcodeConflict) return false;
  const page = identify(gallery.url);
  if (!page || !catalogLinks[key].some(url => identify(url)?.key === page.key)) return false;
  if (consoleEditions.has(key) && (!consoleEditions.get(key).test(item.title) ||
      barcodeConflict(item.barcode, gallery.barcode) || /\b(?:capa|case|pel[ií]cula|suporte)\b/i.test(gallery.title))) return false;
  if (key === "6976695091606" && !/HSC408U32C4[ -]*8G/i.test([gallery.title, gallery.model, ...gallery.descriptions].join(" "))) return false;
  return reviewedTitles[key].every(pattern => pattern.test(gallery.title));
}

const taiffGlossRoseEan = "7898588114942";
const taiffGlossRoseTitle = (title) => [/\bescova\b/i, /\bgloss\b/i, /\bros[eéê](?![\p{L}\p{N}])/iu,
  /\bbivolt\b/i].every(pattern => pattern.test(title));

export function taiffGlossOtherColor(item, title) {
  return sameBarcode(item.barcode, taiffGlossRoseEan) && /\b(?:azul|blue|pret[ao]|black|branc[ao]|white)\b/i.test(title || "");
}

async function fujiokaGlossRoseGallery(item, url, signal) {
  if (!sameBarcode(item.barcode, taiffGlossRoseEan) ||
      identify(url)?.key !== identify(catalogLinks[taiffGlossRoseEan][2]).key) return null;
  const timeout = AbortSignal.timeout(5000);
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const endpoint = new URL("/api/catalog_system/pub/products/search", url);
    endpoint.searchParams.set("fq", "alternateIds_Ean:" + taiffGlossRoseEan);
    const response = await fetch(endpoint, { credentials: "omit", signal: deadline });
    if (!response.ok) return null;
    const bytes = await readLimitedBytes(response, pageByteLimit, "Catálogo Fujioka", deadline);
    const products = JSON.parse(new TextDecoder().decode(bytes));
    const product = products.find(entry => identify(entry.link)?.key === identify(url).key && taiffGlossRoseTitle(entry.productName || ""));
    const photos = (product?.items || []).filter(entry => sameBarcode(entry.ean, taiffGlossRoseEan))
      .flatMap(entry => (entry.images || []).map(image => httpsUrl(image.imageUrl)))
      .filter(image => image?.hostname === "fujiokadistribuidor.vteximg.com.br" &&
        /^\/arquivos\/ids\/\d+\/a_691737_alta_\d+\.png$/i.test(image.pathname))
      .map(image => image.href);
    if (!photos.length) return null;
    return { url, source: "Fujioka Distribuidor", title: product.productName, barcode: taiffGlossRoseEan, brand: "Taiff",
      photos: [...new Set(photos)], descriptions: [], explicitCodes: [] };
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

const creativeT60 = { barcode: "5390660194795", reference: "51MF1705AA001", url: "https://us.creative.com/p/speakers/creative-t60" };
const manufacturerNames = new Set(["PowerA", "Creative", "Fortrek", "Lenovo", "Intelbras", "Tramontina", "DeepCool", "Gigabyte", "Samsung", "BenQ"]);
const lenovoH500 = { barcode: "0193268735224", reference: "GXD0T69864" };
const lgMicrowaves = {
  MS3091BC: { barcode: "7893299913082", voltage: 127, alias: /\bMS3091BC\.FWHFLGZ(?![\w./-])/gi },
  MS3091BCA: { barcode: "7893299913099", voltage: 220, alias: /\bMS3091BCA\.FWHGLGZ(?![\w./-])/gi }
};
const lgTelevisions = {
  "50UT8050PSA": /\b50UT8050(?![\w./-])/gi,
  "55UT8050PSA": /\b55UT8050(?![\w./-])/gi
};
const vinikDualCharger = { catalogBarcode: "7908445413610", dualBarcode: "7908445413641", model: "140029" };
const md9Converter = {
  barcode: "7897054619738", model: "9462",
  url: "https://hardstore.com.br/shop/products/adaptador-md9-hdmi-2-0-para-usb-3-0"
};
const md9ConverterCatalog = (item) => sameBarcode(item.barcode, md9Converter.barcode) &&
  /\bmd9\b/i.test([item.vendor, item.title].join(" ")) && productReference(item) === md9Converter.model;
const elgin9vBattery = (item) => sameBarcode(item.barcode, "7897013534249") &&
  /\belgin\b/i.test([item.vendor, item.title].join(" ")) && /\bbateria\b/i.test(item.title || "");
const privacyFilter = /\bfiltro (?:de )?privacidade\b.*\bnotebook\b/i;
const privacySize = (title) => String(title || "").match(/\b(1[0-9](?:[.,]\d)?)\b/)?.[1].replace(",", ".");
const instaxWhitePackPage = "https://www.kabum.com.br/produto/164680/fujifilm-filme-instax-mini-com-20-fotos";
const instaxWhiteBorder = /\b(?:borda|moldura)\s+branca\b/i;
const instaxTwentyPhotos = /\b20\s*(?:poses|fotos|impress[oõ]es)\b/i;

function catalogBarcodeConflict(item) {
  const descriptionBarcode = item.description?.match(/\b(?:ean(?:\s+do produto)?|c[oó]digo de barras)\s*[:#-]\s*(\d{8,14})\b/i)?.[1];
  return barcodeConflict(item.barcode, descriptionBarcode) ? descriptionBarcode : "";
}

export function catalogWarnings(item) {
  const notes = [];
  const descriptionBarcode = catalogBarcodeConflict(item);
  if (descriptionBarcode) {
    notes.push(`Possível erro no cadastro Shopify: a descrição informa o EAN ${descriptionBarcode}, diferente do EAN ${item.barcode} do produto.`);
  }
  if (md9ConverterCatalog(item)) {
    notes.push(`O EAN ${md9Converter.barcode} também aparece em anúncio de outra marca. Confirme o fabricante MD9 e a referência ${md9Converter.model}.`);
  }
  const text = [searchPhrase(item), item.description].join(" ");
  if (sameBarcode(item.barcode, creativeT60.barcode) && includesReference(text, creativeT60.reference) && /\b60\s*W\s*RMS\b/i.test(text)) {
    notes.push("Modelo confirmado. O Shopify indica 60 W RMS. A Creative informa 30 W RMS e 60 W de pico.");
  }
  return notes;
}

function expectsInstaxWhitePack(item) {
  return /\binstax\s+mini\b/i.test(searchPhrase(item)) && instaxTwentyPhotos.test(searchPhrase(item)) &&
    instaxWhiteBorder.test(item.description || "");
}

const documentedPowerA = [
  { barcode: "617885159817", catalog: "NSGP0549-01", official: "NSGP0549-01",
    url: "https://www.powera.com/pt-br/p/nintendo/nintendo-switch-2/controles/controles-sem-fio-nintendo-switch-2/controle-advantage-sem-fio-powera-para-nintendo-switch-2-pokemon-mega-evolutions-nsgp0549-01/" },
  { barcode: "617885170911", catalog: "NSCS0602-01", official: "NSCS0602",
    url: "https://www.powera.com/en-gb/p/nintendo/nintendo-switch-2/protection/protection-case-for-nintendo-switch-2-pok%C3%A9mon-pikachu-moments-nscs0602/" },
  { barcode: "617885176616", catalog: "NSGP0634-01B", official: "NSCS0634-01",
    url: "https://www.powera.com/p/nintendo/nintendo-switch-2/protection/east-west-bag-for-nintendo-switch-2-hyrule-crest-nscs0634-01/" },
  { barcode: "617885108211", catalog: "XBGP0378-02", official: "XBGP0378-01",
    url: "https://www.powera.com/en-gb/p/xbox/xbox-series-xs/controllers/wired/wired-controller-for-xbox-pink-xbgp0378-01/" },
  { barcode: "617885168710", catalog: "XBGP0589-01", official: "XBGP0589-01",
    url: "https://www.powera.com/pt-br/p/xbox/xbox-series-xs/controles/sem-fio/controle-sem-fio-advantage-para-xbox-cinza-sustent%C3%A1vel-xbgp0589-01/",
    catalogColor: /\b(?:regen black|regen preto|preto regen)\b/i,
    officialColor: /\b(?:regen slate|cinza sustent[aá]vel)\b/i }
];

function poweraCatalogEntry(item, model) {
  return documentedPowerA.find((entry) => poweraPartFamily(model) === entry.catalog && sameBarcode(item.barcode, entry.barcode));
}

function waxRibbonSize(text) {
  return /\brib{1,2}on\b/i.test(text) && /\bcera\b/i.test(text) && !/\b(?:resina|mist[oa])\b/i.test(text)
    ? text.match(/\b(\d{2,4})\s*(?:mm)?\s*[x×]\s*(\d{2,4})\s*(?:m\b|(?=\D|$))/i)?.slice(1).join("x")
    : undefined;
}

function bambuSpoolReference(value) {
  return String(value || "").replace(/\b(A\d{2}-[A-Z]\d)-1[.,-]75-1000-SPL\b/gi, "$1");
}

const imageAttr = ["data-zoom-image", "data-large-image", "data-full-image", "data-large_image", "data-full", "data-original", "data-src", "src"];
const gallerySelector = [
  '[data-testid="product-image-gallery"]', '[data-testid="image-gallery"]',
  "#altImages", "#imageBlock", "#imageBlock_feature_div", "#imgTagWrapperId",
  "figure.zoom-image[data-desktop]",
  ".ui-pdp-gallery", ".woocommerce-product-gallery", "[data-testid*=gallery]", "[data-testid*=Gallery]",
  "[class*=productGallery]", "[class*=ProductGallery]", "[class*=product-gallery]",
  "[class*=ProductImages]", "[itemprop=image]", "[data-product-image]",
  "[class*=SliderGallery]", '[data-testid="image-selected"]'
].join(",");

// The distributor lists WCDLY240BV in the title and ZT07-ARGB-240B as the part number.
const documentedDuley = {
  reference: "WCDLY240BV",
  partNumber: "ZT07-ARGB-240B",
  evidence: "https://www.oderco.com.br/water-cooler-pcyes-duley-240mm-black-vulcan-argb-240mm-wcdly240bv-cp340615.html",
  manufacturerPage: "https://www.pcyes.com.br/water-cooler-duley-240mm-argb-display-285w",
  pages: [
    "https://www.kabum.com.br/produto/1069764/water-cooler-pcyes-duley-240mm-black-vulcan-argb-240mm-com-display-tdp-285w-wcdly240bv",
    "https://www.pichau.com.br/water-cooler-pcyes-duley-argb-240mm-com-display-preto-wcdly240bv"
  ],
  pichauPhotos: ["3", "2", "1", "4", "5", ""].map((suffix) =>
    `https://media.pichau.com.br/media/catalog/product/w/c/wcdly240bv${suffix}.jpg`)
};

const duleyPhotoViews = [
  ["340615-17737360561791010.png", "3", "1795822412", "3D453E9A454E3542E0630300A8C0FE0E"],
  ["340615_2-17737360585744799.png", "2", "1795822414", "4D2905A560FB5D97E0630300A8C096F3"],
  ["340615_3-17737360610183248.png", "1", "1795822413", "4D2905A560FC5D97E0630300A8C096F3"],
  ["340615_4-17737360634577302.png", "", "1795822415", "4D2905A560FD5D97E0630300A8C096F3"],
  ["340615_5-17737360658268662.png", "5", "1795822416", "4D2905A560FE5D97E0630300A8C096F3"],
  ["340615_6-17737360683135733.png", "4", "", "4D2905A560FF5D97E0630300A8C096F3"]
];
const duleyPhotoPath = "/api/pcyes/image/cdn.oderco.com.br/produtos/340615/";

// These known copies show the same view of the Gloss Rosé, including the version with dimensions.
const taiffRoseViews = [
  { id: 156026, position: 1, revision: "638822382503730000", taiff: [1, 5], fujioka: [441354, 441359], amazon: ["51GMAHRVsRL", "41clCss9AbL"] },
  { id: 156027, position: 2, revision: "638835302853330000", taiff: [2], fujioka: [441355, 441360], amazon: ["41ft8gx0ZPL"] },
  { id: 156028, position: 3, revision: "638835302853500000", taiff: [3], fujioka: [], amazon: ["41Txx1JYBcL", "51JCXPVbULL"] },
  { id: 156029, position: 4, revision: "638835302853500000", taiff: [4], fujioka: [441357, 441362], amazon: ["41b1Ms7UUzL"] },
  { id: 156031, position: 6, revision: "638835302853630000", taiff: [6], fujioka: [], amazon: ["510le+WNvVL"] }
];

function taiffRoseOriginal(url) {
  const taiff = /^taiff\.vtex(?:assets\.com|img\.com\.br)$/.test(url.hostname) &&
    /^\/arquivos\/ids\/(15602[6-9]|156030|156031)(?:-\d+-\d+)?\/7898588114942_([1-6])\.jpg$/i.exec(url.pathname);
  const fujioka = url.hostname === "fujiokadistribuidor.vteximg.com.br" &&
    /^\/arquivos\/ids\/(\d+)(?:-\d+-\d+)?\/a_691737_alta_[124]\.png$/i.exec(url.pathname);
  const amazon = url.hostname === "m.media-amazon.com" &&
    /^\/images\/I\/([A-Za-z0-9+]+)(?:\._[^/]+_)?\.jpg$/i.exec(url.pathname);
  const view = taiffRoseViews.find(entry =>
    (taiff && Number(taiff[1]) === 156025 + Number(taiff[2]) && entry.taiff.includes(Number(taiff[2]))) ||
    (fujioka && entry.fujioka.includes(Number(fujioka[1]))) ||
    (amazon && entry.amazon.includes(amazon[1])));
  if (!view) return "";
  return "https://taiff.vtexassets.com/arquivos/ids/" + view.id + "/7898588114942_" + view.position + ".jpg?v=" + view.revision;
}

export function documentedPhotoOriginal(value) {
  const url = httpsUrl(value);
  if (!url) return "";
  const taiff = taiffRoseOriginal(url);
  if (taiff) return taiff;
  const file = url.pathname.split("/").at(-1);
  const view = duleyPhotoViews.find(([oderco, pichau, kabum, official]) =>
    url.hostname === "www.oderco.com.br" && url.pathname.startsWith("/media/catalog/product/") && file === oderco ||
    url.hostname === "media.pichau.com.br" && url.pathname.endsWith("/w/c/wcdly240bv" + pichau + ".jpg") ||
    url.hostname === "images.kabum.com.br" && url.pathname.startsWith("/produtos/fotos/sync_mirakl/1069764/") &&
      kabum && file.endsWith("_" + kabum + ".jpg") ||
    url.hostname === "www.pcyes.com.br" && (url.pathname === duleyPhotoPath + official ||
      url.pathname === "/_next/image" && url.searchParams.get("url") === duleyPhotoPath + official));
  return view ? "https://www.pcyes.com.br" + duleyPhotoPath + view[3] : "";
}

function httpsUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (url.protocol === "https:" && !url.username && !url.password) return url;
  } catch {
    // Optional attributes and malformed links are ignored.
  }
  return null;
}

function sourceOf(url) {
  return sources.find((source) => url.hostname === source.host || url.hostname.endsWith("." + source.host));
}

export function identify(value, base) {
  const url = value && httpsUrl(value, base);
  if (!url) return null;
  const source = sourceOf(url);
  const path = source?.path.exec(url.pathname);
  if (!path || (source.name === "Pichau" && /^(institucional|atendimento|computadores|perifericos|hardware|promocoes|monitores|eletronicos)$/i.test(path[1]))) return null;
  const id = path.slice(1).find(Boolean) || url.pathname;
  if (source.name === "Amazon") url.pathname = "/dp/" + id.toUpperCase();
  const seller = url.searchParams.get("seller_id");
  const variant = url.searchParams.get("variant");
  const marketplaceVariant = source.name === "Mercado Livre" ? url.searchParams.get("variation") || url.searchParams.get("variation_id") : "";
  url.search = "";
  if (seller && source.name === "Magalu") url.searchParams.set("seller_id", seller);
  if (variant) url.searchParams.set("variant", variant);
  if (marketplaceVariant) url.searchParams.set("variation", marketplaceVariant);
  url.hash = "";
  return { url: url.href, source: source.name, priority: sources.indexOf(source), key: source.name + ":" + id.replace(/^MLB-/i, "MLB") + url.search, slug: url.pathname.replace(/[-_/]/g, " ") };
}

function* structuredProducts(document) {
  function* scan(entry) {
    if (!entry || typeof entry !== "object") return;
    if (Array.isArray(entry)) {
      for (const item of entry) yield* scan(item);
      return;
    }
    if ([entry["@type"]].flat().some((type) => type === "Product" || type === "ProductGroup")) yield entry;
    for (const field of ["@graph", "mainEntity", "itemListElement", "item", "hasVariant"]) yield* scan(entry[field]);
  }
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      yield* scan(JSON.parse(script.textContent));
    } catch {
      // Continue with any remaining scripts and visible product links.
    }
  }
}

const productModel = (p) => [p?.mpn, typeof p?.model === "object" ? p.model?.name : p?.model, p?.sku]
  .filter((model) => typeof model === "string" || typeof model === "number").join(" ");
const productBarcode = (p) => [p?.gtin, p?.gtin13, p?.gtin14, p?.gtin12, p?.gtin8].filter(Boolean).join(" ");
const productBrand = (p) => typeof p?.brand === "string" ? p.brand : p?.brand?.name || "";

export function extractCandidates(document, pageUrl) {
  const entries = new Map();
  const add = (value, title, details = {}) => {
    const found = identify(value, pageUrl);
    if (!found || !title?.trim()) return;
    const previous = entries.get(found.key);
    if (!previous || /^ver produto|^saiba mais/i.test(previous.title)) {
      entries.set(found.key, { ...found, title: title.trim(), ...details });
    }
  };
  for (const product of structuredProducts(document)) {
    const offers = [product.offers].flat();
    const url = product.url || offers.find((offer) => offer?.url)?.url;
    add(url, String(product.name || ""), { model: productModel(product), barcode: productBarcode(product), brand: productBrand(product) });
  }
  const main = document.querySelector("main") || document;
  for (const anchor of main.querySelectorAll("a[href]")) {
    const value = anchor.getAttribute("href");
    const heading = anchor.querySelector("h2,h3,[data-testid=product-title]");
    const title = heading?.textContent || anchor.getAttribute("title") ||
      anchor.querySelector("img[alt]")?.alt || anchor.getAttribute("aria-label") || anchor.textContent?.trim();
    if (!title || title.trim().length < 8 || title.length > 450) continue;
    add(value, title);
  }
  const current = identify(pageUrl) || identify(document.querySelector('link[rel=canonical]')?.getAttribute("href"), pageUrl);
  if (current) add(current.url, main.querySelector("h1")?.textContent || document.title);
  return [...entries.values()];
}

function indexedUrl(value, base) {
  const link = httpsUrl(value, base);
  if (!link) return "";
  if (/bing\.com$/.test(link.hostname)) {
    const encoded = link.searchParams.get("u");
    if (!encoded?.startsWith("a1")) return "";
    try { return atob(encoded.slice(2).replace(/-/g, "+").replace(/_/g, "/")); } catch { return ""; }
  }
  if (/google\.com$/.test(link.hostname) && link.pathname === "/url") {
    return link.searchParams.get("q") || link.searchParams.get("url") || "";
  }
  return link.href;
}

function indexedCandidates(document, pageUrl) {
  const candidates = [];
  for (const anchor of document.querySelectorAll("h2 a[href], a[href]:has(h3)")) {
    const href = indexedUrl(anchor.getAttribute("href"), pageUrl);
    const found = href && identify(href);
    const title = anchor.querySelector("h3")?.textContent || anchor.textContent;
    if (found && title?.trim()) candidates.push({ ...found, title: title.trim() });
  }
  return candidates;
}

async function fetchDocument(url, signal) {
  let response;
  for (let attempt = 0; attempt < 2; attempt++) {
    const limits = signal ? AbortSignal.any([signal, AbortSignal.timeout(7500)]) : AbortSignal.timeout(7500);
    response = await fetch(url, { credentials: "omit", signal: limits });
    if (attempt === 0 && response.status === 429 && !signal?.aborted) {
      const retryAfter = Number(response.headers.get("retry-after"));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 3000) : 1000;
      await response.body?.cancel?.().catch(() => {});
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, delayMs);
        const onAbort = () => { clearTimeout(timer); reject(signal.reason || new DOMException("Aborted", "AbortError")); };
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      continue;
    }
    break;
  }
  const limits = signal ? AbortSignal.any([signal, AbortSignal.timeout(7500)]) : AbortSignal.timeout(7500);
  if (!response.ok) {
    const error = new Error(`A fonte respondeu com HTTP ${response.status}.`);
    error.sourceBlocked = response.status === 403;
    throw error;
  }
  if (!(response.headers.get("content-type") || "").includes("html")) throw new Error("O endereço não retornou uma página de produto.");
  const bytes = await readLimitedBytes(response, pageByteLimit, "A página", limits);
  const utf8 = new TextDecoder().decode(bytes);
  const charset = response.headers.get("content-type")?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ||
    utf8.slice(0, 4096).match(/<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i)?.[1];
  let html = utf8;
  if (charset && /^(?:iso-8859-1|windows-1252|latin1)$/i.test(charset) && utf8.includes("\uFFFD")) {
    html = new TextDecoder("windows-1252").decode(bytes);
  }
  return { document: new DOMParser().parseFromString(html, "text/html"), url: response.url || url };
}

async function searchStore(source, query, signal) {
  try {
    const page = await fetchDocument(source.search(encodeURIComponent(query)), signal);
    return extractCandidates(page.document, page.url).filter((candidate) => candidate.source === source.name);
  } catch {
    return null;
  }
}

let poweraPages;

async function searchManufacturer(item, signal) {
  if (!/\bpower[\s-]?a\b/i.test(searchPhrase(item))) return [];
  const expected = poweraPartFamily(poweraPartNumber(productReference(item)));
  if (!expected) return [];
  const deadline = AbortSignal.timeout(9000);
  poweraPages ||= fetch("https://www.powera.com/powerasitemap.xml", {
    credentials: "omit", signal: deadline
  }).then(async (response) => {
    if (!response.ok) throw new Error("Catálogo PowerA indisponível.");
    const bytes = await readLimitedBytes(response, pageByteLimit, "O catálogo da PowerA", deadline);
    const document = new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml");
    if (document.querySelector("parsererror")) throw new Error("Catálogo PowerA ilegível.");
    return [...document.querySelectorAll("loc")].map((entry) => httpsUrl(entry.textContent.trim()))
      .filter((url) => url?.hostname === "www.powera.com" && url.pathname.includes("/p/"));
  }).catch(() => {
    poweraPages = undefined;
    return [];
  });
  const pages = await poweraPages;
  signal?.throwIfAborted();
  return pages.filter((url) => poweraPartFamily(poweraPartNumber(decodeURIComponent(url.pathname).split("/").filter(Boolean).at(-1))) === expected)
    .sort((a, b) => Number(b.pathname.startsWith("/pt-br/")) - Number(a.pathname.startsWith("/pt-br/")) ||
      Number(/^\/p\//.test(b.pathname)) - Number(/^\/p\//.test(a.pathname)))
    .slice(0, 3).map((url) => ({ ...identify(url.href), title: item.title, reason: "Catálogo oficial PowerA" }));
}

async function searchIndex(query, signal, restrictToStores = true) {
  const restrict = sources.map((source) => "site:" + source.host).join(" OR ");
  const qualified = restrictToStores ? query + " (" + restrict + ")" : query;
  const engines = [
    "https://www.bing.com/search?q=", "https://www.google.com/search?q="
  ];
  const results = await Promise.all(engines.map(async (engine) => {
    try {
      const page = await fetchDocument(engine + encodeURIComponent(qualified), signal);
      return indexedCandidates(page.document, page.url);
    } catch {
      return null;
    }
  }));
  return results.every((result) => result === null) ? null : results.filter(Boolean).flat();
}

export async function findSources(item, signal) {
  const title = searchPhrase(item);
  const model = productReference(item);
  const barcode = item.catalogBarcodeConflict && model ? "" : searchBarcode(item);
  const discoveryItem = barcode ? item : { ...item, barcode: "" };
  const query = barcode || model || title;
  const faxCompatibility = /\bfax\b/i.test(title) && title.match(/\bKX[- ]?FA\d+[A-Z]?\b/i)?.[0];
  const alternate = poweraCatalogEntry(item, model);
  const linkKey = Object.hasOwn(catalogLinks, barcode) ? barcode : model?.toUpperCase();
  const catalogPages = expectsInstaxWhitePack(item) ? [instaxWhitePackPage] :
    md9ConverterCatalog(item) ? [md9Converter.url] :
    sameBarcode(barcode, creativeT60.barcode) && includesReference(title, creativeT60.reference) ? [creativeT60.url] :
    /^bring\s*it$/i.test(item.vendor || "") && privacyFilter.test(title) && privacySize(title) === "15.6" ?
      ["https://www.kabum.com.br/produto/781956/filtro-privacidade-para-notebook-de-15-6",
        "https://www.bringit.com.br/filtro-privacidade-para-notebook-de-15-6-16-9-344mm-x-194mm.html",
        "https://www.bringit.com.br/filtro-privacidade-bringit-para-notebook-15-6.html"] :
    Object.hasOwn(catalogLinks, linkKey) ? catalogLinks[linkKey] :
    model?.toUpperCase() === "G50" && waxRibbonSize(title) === "110x74" ? [
      "https://pontografica.com.br/produtos/ribbon-cera-110x74-mastercorp-g50-premium/",
      "https://www.dataplus.com.br/ribbon-cera-110x74-g50-premium"
    ] : [];
  const secondary = title === query ? "" : title;
  const found = await Promise.all([
    ...sources.filter((source) => source.search).map(async (source) => {
      const direct = await searchStore(source, query, signal);
      if (signal?.aborted || !secondary || (direct && rankCandidates(discoveryItem, direct).some((candidate) => candidate.level >= (barcode ? 3 : 2)))) return direct;
      const specific = model && model !== query && /\d/.test(model) && model.length >= 5;
      const byTitle = await searchStore(source, specific ? model : secondary, signal);
      return direct || byTitle ? [...(direct || []), ...(byTitle || [])] : null;
    }),
    searchIndex(barcode || model ? `"${query}"` : query, signal, !barcode),
    searchIndex(faxCompatibility ? `"${faxCompatibility}" filme fax ${item.vendor || ""}` :
      model ? `"${model}" ${waxRibbonSize(title) ? "ribbon cera " + waxRibbonSize(title) : title.replace(model, "").trim()}` :
      !barcode && item.vendor && !includesReference(title, item.vendor) ? `${title} ${item.vendor}` : title, signal, false),
    searchManufacturer(item, signal)
  ]);
  signal?.throwIfAborted();
  if (found.slice(0, -1).every((result) => result === null) && !found.at(-1)?.length && !alternate &&
      model?.toUpperCase() !== documentedDuley.reference && !catalogPages.length) {
    throw new Error("As buscas nas lojas estão indisponíveis. Tente novamente.");
  }
  const official = alternate ? [{ ...identify(alternate.url), title, reason: "Catálogo oficial PowerA" }, ...found.at(-1)] : found.at(-1);
  const discovered = found.slice(0, -1).filter(Boolean).flat();
  const ranked = rankCandidates(discoveryItem, discovered);
  const unique = new Map();
  const perSource = new Map();
  for (const candidate of ranked) {
    const count = perSource.get(candidate.source) || 0;
    if (count >= 2 || unique.has(candidate.key)) continue;
    unique.set(candidate.key, candidate);
    perSource.set(candidate.source, count + 1);
  }
  const documented = model?.toUpperCase() === documentedDuley.reference
    ? [...documentedDuley.pages, documentedDuley.manufacturerPage].map((url) => ({ ...identify(url), title, reason: "Referência na ficha do distribuidor" }))
    : [];
  const catalogCandidates = catalogPages.map((url) => ({ ...identify(url), title, documentedSource: true, reason: "Referência em loja especializada" }));
  const faxCandidates = faxCompatibility ? discovered.filter((candidate) =>
    /\bfilme\b/i.test(candidate.title) && includesReference(candidate.title, faxCompatibility)) : [];
  const selected = new Map();
  for (const candidate of [...official, ...documented, ...catalogCandidates, ...unique.values(), ...faxCandidates]) {
    if (!selected.has(candidate.key)) selected.set(candidate.key, candidate);
  }
  return [...selected.values()].slice(0, 10);
}

export async function discoverMoreSources(item, attempted, signal) {
  const model = productReference(item);
  const title = searchPhrase(item);
  const brand = item.vendor?.trim();
  if (!model || !brand) return [];
  const variant = title.replace(model, "").trim().slice(0, 160);
  const found = await searchIndex(`"${brand}" "${model}" ${variant}`, signal, false);
  signal?.throwIfAborted();
  const seen = new Set(attempted.map(url => identify(url)?.key || url));
  return rankCandidates(item, found || []).filter(candidate => {
    if (seen.has(candidate.key)) return false;
    seen.add(candidate.key);
    return true;
  }).slice(0, 4).map(candidate => ({ ...candidate, discovery: "Segunda busca por fabricante, modelo e variante" }));
}

function nuvemshopPhotoSize(url) {
  return /(?:^|\.)mitiendanube\.com$/i.test(url.hostname)
    ? url.pathname.match(/-(\d{2,4})-(\d{1,4})(?=\.(?:jpe?g|png|webp|avif)$)/i)
    : null;
}

export function imageIdentity(url) {
  if (["static.mundomax.com.br", "static.hayapek.com.br"].includes(url.hostname) &&
    /^\/produtos\/\d+\/\d+\/\d+\./.test(url.pathname)) return "static.mundomax.com.br" + url.pathname.replace(/^(\/produtos\/\d+)\/\d+(?=\/\d+\.)/, "$1")
    .replace(/\.(?:webp|jpe?g|png)$/i, "");
  if (url.hostname === "kadritecnologia.jetassets.com.br") return url.hostname + "/" + url.pathname.split("/").at(-1);
  const nuvemshopSize = nuvemshopPhotoSize(url);
  if (nuvemshopSize) return url.hostname + url.pathname.replace(nuvemshopSize[0], "");
  if (url.pathname.startsWith("/media/catalog/product/")) {
    return url.hostname + url.pathname.replace(/\/cache\/[a-f0-9]+\//i, "/");
  }
  if (url.hostname === "images.tcdn.com.br") {
    return url.hostname + url.pathname.replace(/\/\d{2,4}_(?=[^/]+$)/, "/");
  }
  if (url.hostname === "media.pichau.com.br") {
    return url.hostname + url.pathname.replace(/\/cache\/[a-f0-9]+\//i, "/");
  }
  if (url.hostname.endsWith("media-amazon.com") || url.hostname.endsWith("ssl-images-amazon.com")) {
    return url.hostname + url.pathname.replace(/\._[^/]+_\.(?=\w+$)/, ".");
  }
  if (url.hostname.endsWith(".mlstatic.com")) {
    return url.hostname + url.pathname.replace(/_2X_/i, "_").replace(/-(?:O|F|V|S)\.(?:webp|jpe?g|png)$/i, "");
  }
  const path = url.pathname.replace(/\/(?:\d{2,4}x\d{2,4}|original|large|medium|small|thumb)\//gi, "/")
    .replace(/-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png|webp|avif)$)/i, "")
    .replace(/-(?:O|F|V|S)\.(?=webp|jpe?g|png)/i, ".");
  const params = new URLSearchParams(url.search);
  for (const key of ["width", "height", "w", "h"]) params.delete(key);
  params.sort();
  return url.hostname + path + "?" + params.toString();
}

function imageQuality(url) {
  if (url.hostname === "images.tcdn.com.br") {
    return Number(url.pathname.match(/\/(\d{2,4})_(?=[^/]+$)/)?.[1]) || 1200;
  }
  const size = url.pathname.match(/(?:\/|_|-)(\d{2,4})x(\d{2,4})(?=\/|[._-])/i)?.slice(1).map(Number);
  const amazon = url.pathname.match(/_(?:AC_)?(?:SL|SX|SY)(\d+)_/i)?.[1];
  const query = ["width", "w", "height", "h"].map((name) => parseInt(url.searchParams.get(name), 10) || 0);
  return Math.max(...(size || []), Number(amazon) || 0, ...query) ||
    (/\/(?:original|xlarge)\/|-[OF]\.(?:webp|jpe?g|png)$/i.test(url.pathname) ? 1400 : 0);
}

function amazonActiveImages(html) {
  const script = html.match(/['"]colorImages['"]\s*:\s*\{\s*['"]initial['"]\s*:\s*A\.\$\.parseJSON\('((?:\\.|[^'\\])*)'\)/i)?.[1];
  try {
    if (script) return JSON.parse(script.replace(/\\'/g, "'"));
    const section = html.match(/['"]colorImages['"]\s*:\s*(\{[^]{0,60000}?\})\s*,\s*['"](?:colorToAsin|colorToImage|landingAsin)['"]/i)?.[1];
    return section ? JSON.parse(section).initial : undefined;
  } catch {
    return undefined;
  }
}

function fortrekProductCode(document) {
  return document.querySelector(".for-pdownloads")?.textContent.match(/^\s*c[oó]d\.?\s*:\s*(\d{5})\b/i)?.[1] ||
    document.querySelector('input[name="prod_id"]')?.value;
}

function galleryImages(document, pageUrl, product, photoAlternatives) {
  const images = new Map();
  const add = (value, hint = 0) => {
    if (typeof value === "string") {
      value = value.replace(/^http:\/\/(dcdn(?:-us)?\.mitiendanube\.com\/)/i, "https://$1");
    }
    const url = (typeof value === "string" && value) ? httpsUrl(value, pageUrl) : null;
    if (!url || /\.(svg|gif|ico)(?:$|\?)/i.test(url.pathname) ||
        /(?:placeholder|loading\.png|sprite|logo[-_.])/i.test(url.pathname)) return;
    const group = imageIdentity(url);
    const productMedia = url.pathname.startsWith("/media/catalog/product/");
    const original = productMedia && !url.pathname.includes("/cache/");
    const nuvemshopSize = nuvemshopPhotoSize(url);
    const score = (nuvemshopSize ? Math.max(Number(nuvemshopSize[1]), Number(nuvemshopSize[2])) :
      Math.max(hint, imageQuality(url))) + (original ? 10000 : 0);
    if (["static.mundomax.com.br", "static.hayapek.com.br", "kadritecnologia.jetassets.com.br"].includes(url.hostname)) {
      const alternatives = photoAlternatives[group] ||= new Set();
      alternatives.add(url.href);
    }
    if (!images.has(group) || images.get(group).score < score) images.set(group, { url: url.href, score });
  };
  const addStructured = (image) => {
    if (typeof image === "string") add(image);
    else if (image) {
      const score = Math.max(Number(image.width) || 0, Number(image.height) || 0);
      add(image.contentUrl || image.url, score);
    }
  };
  if (sourceOf(new URL(pageUrl))?.name === "Inlog Store") {
    const slug = new URL(pageUrl).pathname.match(/^\/produto\/([a-z0-9-]+)\/?$/i)?.[1];
    if (slug) {
      const productMedia = new RegExp(`/media/inlog/produtos/${slug}-\\d+\\.(?:webp|jpg|png)`, "gi");
      for (const image of document.documentElement.innerHTML.match(productMedia) || []) add(image, 1800);
    }
  }
  for (const image of [product?.image].flat()) addStructured(image);
  for (const script of document.querySelectorAll('script[type="text/x-magento-init"]')) {
    if (!script.textContent.includes("mage/gallery/gallery")) continue;
    try {
      for (const component of Object.values(JSON.parse(script.textContent))) {
        for (const image of component?.["mage/gallery/gallery"]?.data || []) {
          add(image.full || image.img, image.full ? 1800 : 1000);
        }
      }
    } catch { /* The product may omit structured gallery data. */ }
  }
  if (sourceOf(new URL(pageUrl))?.name === "Pichau") {
    const reference = references(document.querySelector("h1")?.textContent)[0];
    const html = document.documentElement.innerHTML.replaceAll("\\/", "/");
    for (const value of html.match(/https:\/\/media\.pichau\.com\.br\/media\/catalog\/product\/[^\s"'<>\\,]+/gi) || []) {
      const url = httpsUrl(value);
      const filename = url?.pathname.split("/").pop() || "";
      if (reference && filename.toLowerCase().startsWith(reference.toLowerCase())) add(value);
    }
  }
  const selector = ["Pontográfica", "Artbox3D", "Wzetta"].includes(sourceOf(new URL(pageUrl))?.name)
    ? ".js-product-slide, .js-product-slider" : gallerySelector;
  for (const tag of document.querySelectorAll(selector)) {
    if (tag.matches("figure.zoom-image")) add(tag.getAttribute("data-desktop"));
    const items = tag.matches("img,source,meta") ? [tag] : tag.querySelectorAll("img,source");
    for (const image of items) {
      const link = image.closest(".woocommerce-product-gallery__image")?.querySelector("a[href]");
      if (link) add(link.getAttribute("href"), 1600);
      add(image.getAttribute("data-old-hires"), 1600);
      add(image.getAttribute("content"));
      const sets = (image.getAttribute("srcset") || image.getAttribute("data-srcset") || "").split(",");
      let best;
      for (const member of sets) {
        const [url, descriptor] = member.trim().split(/\s+/);
        const width = /w$/.test(descriptor || "") ? parseInt(descriptor, 10) : parseFloat(descriptor) * 500;
        if (url && (!best || (width || 0) > best.width)) best = { url, width: width || 0 };
      }
      if (best) add(best.url, best.width);
      for (const attr of imageAttr) {
        const src = image.getAttribute(attr);
        if (src) add(src, /zoom|full|large|original/.test(attr) ? 1500 : 0);
      }
      try {
        const variants = Object.entries(JSON.parse(image.getAttribute("data-a-dynamic-image") || "{}"));
        for (const [url, dimensions] of variants) add(url, Math.max(...dimensions));
      } catch { /* Optional image metadata can be absent. */ }
    }
  }
  if (sourceOf(new URL(pageUrl))?.name === "Amazon") {
    const active = amazonActiveImages(document.documentElement.innerHTML);
    if (Array.isArray(active) && active.some((image) => httpsUrl(image?.hiRes || image?.large))) {
      images.clear();
      for (const image of active) {
        if (!image || /video/i.test(image.variant || "")) continue;
        const bySize = Object.entries(image.main || {}).filter(([, size]) => Array.isArray(size)).sort((a, b) =>
          Math.max(...b[1]) - Math.max(...a[1]));
        const [url, size] = bySize[0] || [];
        add(image.hiRes || url || image.large, image.hiRes ? 1800 : size ? Math.max(...size) : 0);
      }
    }
  }
  const source = sourceOf(new URL(pageUrl))?.name;
  if (source === "Multi Chef") {
    images.clear();
    const cover = httpsUrl(document.querySelector('meta[property="og:image"]')?.content, pageUrl);
    const prefix = cover?.hostname === "images.tcdn.com.br" && cover.pathname.match(/^(.*_\d+)_\d+_[a-f0-9]+\.(?:png|webp|jpe?g)$/i)?.[1];
    if (prefix) {
      const markup = document.documentElement.innerHTML.replaceAll("\\/", "/");
      for (const candidate of markup.match(/https:\/\/images\.tcdn\.com\.br\/[^\s"'<>\\]+?\.(?:png|webp|jpe?g)/gi) || []) {
        const url = new URL(candidate);
        if (url.pathname.match(/^(.*_\d+)_\d+_[a-f0-9]+\.(?:png|webp|jpe?g)$/i)?.[1] === prefix) add(candidate);
      }
    }
    return [...images.values()].slice(0, 24).map(image => image.url);
  }
  if (["Fortrek", "ThunderX3", "Kadri"].includes(source)) {
    const markup = document.documentElement.innerHTML.replaceAll("\\/", "/").replaceAll("%2F", "/");
    const main = [...images.values()].map(({ url }) => url);
    const cdn = source === "Kadri" ? "kadritecnologia.jetassets.com.br" : "static.mundomax.com.br";
    const galleryCodes = source === "Kadri"
      ? [/\/(\d{5,})-MAIN-/i.exec(main.find(url => url.includes(cdn)) || "")?.[1]]
      : [source === "Fortrek" ? fortrekProductCode(document) : "", product?.sku,
        ...main.map(url => /\/produtos\/(\d+)\//.exec(url)?.[1])];
    const code = galleryCodes.find(value => /^\d{4,10}$/.test(value || ""));
    if (code) {
      const pattern = source === "Kadri" ? `/produto/(?:multifotos/(?:hd/)?)?${code}-(?:\\d+-)?MAIN-[a-z0-9]+\\.(?:png|webp|jpe?g)`
        : `/produtos/${code}/(?:100|550|1000)/\\d+\\.jpg`;
      for (const path of new Set(markup.match(new RegExp(pattern, "gi")) || [])) add(`https://${cdn}${path}`);
      if (source === "Fortrek") {
        const official = new RegExp("https://static\\.hayapek\\.com\\.br/produtos/" + code + "/\\d+/\\d+\\.webp", "gi");
        for (const url of new Set(markup.match(official) || [])) {
          add(url);
          for (const size of ["550", "1000"]) {
            add(url.replace(/^https:\/\/static\.hayapek\.com\.br\/produtos\/(\d+)\/\d+\/(\d+)\.webp$/i,
              "https://static.mundomax.com.br/produtos/$1/" + size + "/$2.jpg"));
          }
        }
      }
    }
  }
  if (!images.size) for (const image of document.querySelectorAll('meta[property="og:image"], link[rel="image_src"]')) {
    add(image.getAttribute("content") || image.getAttribute("href"));
  }
  if (["Fortrek", "ThunderX3"].includes(source)) {
    for (const urls of Object.values(photoAlternatives)) {
      const original = [...urls].find(url => /^https:\/\/static\.mundomax\.com\.br\/produtos\/\d+\/\d+\/\d+\.jpg$/i.test(url));
      if (!original) continue;
      for (const size of ["100", "1000"]) urls.add(original.replace(/(\/produtos\/\d+\/)\d+\//, `$1${size}/`));
    }
  }
  return [...images.values()].slice(0, 24).map((image) => image.url);
}

export function extractProductGallery(document, pageUrl) {
  const page = httpsUrl(pageUrl);
  if (!page) throw new Error("Informe um endereço HTTPS.");
  const store = sourceOf(page);
  const info = identify(page.href);
  const products = [...structuredProducts(document)].filter((entry) => [entry["@type"]].flat().includes("Product"));
  const productUrl = (entry) => httpsUrl(entry.url || [entry.offers].flat().find((offer) => offer?.url)?.url ||
    (typeof entry["@id"] === "string" && !entry["@id"].startsWith("#") ? entry["@id"] : undefined), pageUrl);
  const selectedVariant = url => url.searchParams.get("variant") || (store?.name === "Mercado Livre" &&
    (url.searchParams.get("variation") || url.searchParams.get("variation_id")));
  const requestedVariant = selectedVariant(page);
  const variantProduct = requestedVariant && products.find(entry => {
    const url = productUrl(entry);
    return url?.origin === page.origin && url.pathname.replace(/\/$/, "") === page.pathname.replace(/\/$/, "") &&
      selectedVariant(url) === requestedVariant;
  });
  const product = variantProduct || (!requestedVariant && (products.find((product) => {
    const url = productUrl(product);
    if (!url) return false;
    const match = identify(url.href);
    return info && match ? match.key === info.key :
      url.origin === page.origin && url.pathname.replace(/\/$/, "") === page.pathname.replace(/\/$/, "");
  }) || (products.length === 1 && !productUrl(products[0]) ? products[0] : null)));
  const heading = (document.querySelector("#productTitle, h1.page-title, main h1") || document.querySelector("h1"))?.textContent?.trim();
  let title = variantProduct?.name || heading || product?.name || document.querySelector('meta[property="og:title"]')?.content || "";
  const kabum = store?.name === "KaBuM" && store.path.exec(page.pathname);
  const knownGallery = kabum ? extractKabumGallery(document, kabum[1]) : null;
  const photoAlternatives = {};
  let photos = knownGallery?.photos.length ? knownGallery.photos : galleryImages(document, pageUrl, product, photoAlternatives);
  const officialTaiffGlossRose = store?.name === "Taiff" && taiffGlossRoseTitle(title);
  const taiffPhotosByUrl = new Map();
  if (officialTaiffGlossRose) {
    const markup = document.documentElement.innerHTML.replaceAll("\\/", "/").replaceAll("&amp;", "&");
    for (const url of markup.match(/https:\/\/taiff\.vtexassets\.com\/arquivos\/ids\/\d+\/7898588114942_\d+\.jpg(?:\?v=\d+)?/gi) || []) {
      taiffPhotosByUrl.set(new URL(url).pathname, url);
    }
    if (taiffPhotosByUrl.size) photos = [...taiffPhotosByUrl.values()];
  }
  if (store?.name === "Fujioka Distribuidor" && taiffGlossRoseTitle(title) &&
      document.querySelector(".value-field.GTIN")?.textContent.trim() === taiffGlossRoseEan) {
    const markup = document.documentElement.innerHTML.replaceAll("\\/", "/");
    for (const url of markup.match(/https:\/\/fujiokadistribuidor\.vteximg\.com\.br\/arquivos\/ids\/\d+-1000-1000\/a_691737_alta_\d+\.png/gi) || []) {
      taiffPhotosByUrl.set(new URL(url).pathname, url);
    }
    if (taiffPhotosByUrl.size) photos = [...taiffPhotosByUrl.values()];
  }
  if (info?.key === "Amazon:B0FHM8YGGR" && taiffGlossRoseTitle(title)) {
    photos = photos.filter(url => !new URL(url).pathname.includes("/41dr3H2Qf1L."));
  }
  if (store?.name === "Philips" && info) {
    const productImages = new Set();
    for (const overlay of document.querySelectorAll('[data-testid="gallery-image-overlay-inline"]')) {
      const sourceImage = overlay.nextElementSibling?.querySelector("source[srcset]");
      const url = httpsUrl(sourceImage?.getAttribute("srcset").split(",")[0]?.trim(), pageUrl);
      if (url?.hostname !== "images.philips.com" || !url.pathname.startsWith("/is/image/philipsconsumer/")) continue;
      productImages.add(url.origin + url.pathname + "?$png$&wid=1600&hei=1600&fit=constrain");
    }
    if (productImages.size) {
      photos = [...productImages];
      title = "Philips " + title + " " + page.pathname.split("/")[2].replace("_", "/");
    }
  }
  if (store?.name === "PCYes" && heading) {
    const originals = new Set();
    for (const image of document.querySelectorAll('img[class*="gallery_thumbImg"]')) {
      if (image.alt.replace(/\s+\d+$/, "").trim() !== heading) continue;
      const path = httpsUrl(image.getAttribute("src"), pageUrl)?.searchParams.get("url");
      if (/^\/api\/pcyes\/image\/cdn\.oderco\.com\.br\/produtos\/\d+\/[\da-f]+$/i.test(path)) {
        originals.add(new URL(path, page.origin).href);
      }
    }
    if (originals.size) photos = [...originals, ...photos];
  }
  if (store?.name === "Hardstore") {
    const productPhotoGroup = (value) => {
      const url = httpsUrl(value, pageUrl);
      return url?.hostname === "fotos.hardstore.com.br" ? url.pathname.match(/^\/(\d+)\//)?.[1] : "";
    };
    const cover = document.querySelector('meta[property="og:image"]')?.content;
    const group = [product?.image].flat().map(value => typeof value === "string" ? value : value?.contentUrl || value?.url)
      .map(productPhotoGroup).find(Boolean) || productPhotoGroup(cover);
    photos = group ? photos.filter(url => productPhotoGroup(url) === group) : [];
  }
  const samsungModel = store?.name === "Samsung" && store.path.exec(page.pathname)?.[2]?.toUpperCase();
  const samsungPhotos = samsungModel ? [...new Set([...document.querySelectorAll("img[data-desktop-src][alt]")]
    .filter((tag) => /^(?:front|back|l-side|r-side|l-perspective|r-perspective|dynamic|pen-front)\b/i.test(tag.alt))
    .map((tag) => httpsUrl(tag.getAttribute("data-desktop-src"), pageUrl))
    .filter((url) => url?.hostname === "images.samsung.com" &&
      url.pathname.toLowerCase().startsWith(`/is/image/samsung/p6pim/br/${samsungModel.toLowerCase()}/gallery/`))
    .map((url) => url.href))] : [];
  if (samsungModel && samsungModel.startsWith("LS")) {
    const folder = "/is/image/samsung/p6pim/br/" + samsungModel.toLowerCase() + "/gallery/";
    const urls = document.documentElement.innerHTML.match(/\/\/images\.samsung\.com\/is\/image\/samsung\/p6pim\/br\/[\w/-]+/gi) || [];
    const originals = urls.map(path => new URL("https:" + path)).filter(url =>
      url.pathname.startsWith(folder) && !url.pathname.includes("-thumb-"));
    // A versão móvel da ficha exibe somente a capa e uma miniatura.
    if (samsungModel === "LS27F320GALMZD" && originals.length) {
      const prefix = "https://images.samsung.com" + folder + "br-full-hd-1080p-ls27f320galmzd-";
      for (const view of ["back-black-548329094", "r-dynamic-black-548329104", "back-r-dynamic-black-548329096",
        "r-side-black-548329108", "top-black-548329110", "detail-connectivity--black-548329098", "front--black-548329102"]) {
        originals.push(new URL(prefix + view));
      }
    }
    samsungPhotos.splice(0, samsungPhotos.length, ...new Set(originals.map(url => url.href + "?$1164_776_PNG$")));
    photos = [];
  }
  if (samsungPhotos.length) {
    title = `${document.title.split("|")[0].trim() || title} – ${samsungModel}`;
    photos = samsungPhotos;
  }
  if (store?.name === "RAR" && /\bC3326I\b/i.test(title)) {
    photos = photos.filter((url) => /\bc3326i\b/i.test(new URL(url).pathname.replaceAll("_", "-")));
  }
  if (store?.name === "Pichau" && info?.key === identify(documentedDuley.pages[1]).key &&
      includesReference(title, documentedDuley.reference)) {
    const originals = new Map([...photos, ...documentedDuley.pichauPhotos].map((url) => [imageIdentity(new URL(url)), url]));
    photos = [...originals.values()];
  }
  const activeVariant = store?.name === "PowerA" &&
    document.querySelector('[data-gtm-product-id][data-gtm-variant-id]')?.getAttribute("data-gtm-variant-id");
  const visibleModel = samsungPhotos.length ? samsungModel : store?.name === "PowerA"
    ? activeVariant ||
      (document.querySelector("main") || document.body)?.textContent.match(/\bSKU\s*:?\s*((?:[A-Z]{4}\d{4}|\d{7})-\d{2}[A-Z]?)\b/i)?.[1]
    : store?.name === "BenQ" ? page.pathname.match(/\/(wdc\d+[a-z]?)\.html$/i)?.[1] : "";
  const modelValue = typeof product?.model === "object" ? product.model?.name : product?.model;
  const declared = [modelValue, product?.mpn, ...(knownGallery?.explicitCodes || []),
    store?.name === "Fortrek" ? fortrekProductCode(document) : ""].filter(Boolean);
  const description = document.createElement("div");
  description.innerHTML = String(product?.description || "");
  const sections = [description, ...(variantProduct ? [] : document.querySelectorAll('[itemprop="description"], #productDescription, [data-testid*="description" i], [id*="descricao" i], [id*="description" i], [id*="specification" i], #productDetails_techSpec_section_1'))];
  const descriptions = sections.map((section) => {
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    const parts = [];
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (text.textContent.trim()) parts.push(text.textContent.trim());
    }
    return parts.join(" ");
  });
  for (const row of variantProduct ? [] : document.querySelectorAll("tr,dt")) {
    const label = row.matches("dt") ? row : row.firstElementChild;
    if (/^(?:modelo|refer[eê]ncia|mpn|part number|p\.\s*n\.?|model number|número do modelo)\s*:?$/i.test(label?.textContent.trim() || "")) {
      declared.push(label.nextElementSibling?.textContent || "");
    }
  }
  const technicalText = variantProduct ? description.textContent : (document.querySelector("main") || document.body)?.textContent || "";
  if (store?.name === "Compumaq" && /\bmodelo\s*:\s*HC-10\s*-\s*34224\b/i.test(technicalText)) {
    declared.push("HC-10", "34224");
  }
  const visibleBrand = store?.name === "RDW Brasil" && /\bmarca\s*:\s*vinik\b/i.test(technicalText) ? "Vinik" : "";
  const numericReferences = [...new Set([...technicalText.matchAll(/\b(?:refer[eê]ncia|mpn|part number)\s*:\s*(\d{5,10})\b/gi)].map((match) => match[1]))];
  if (numericReferences.length === 1) declared.push(numericReferences[0]);
  const visibleBarcodes = [...new Set([...technicalText.matchAll(/\b(?:ean|gtin|c[oó]digo de barras)(?:\s*\(ean\)|-1[234])?\s*[:#-]*\s*(\d{14}|\d{13}|\d{12}|\d{8})\b|\b(?:sku|c[oó]digo|barra)\s*[:#-]+\s*#?(\d{13}|\d{14})\b/gi)].map((match) => match[1] || match[2]))];
  let declaredPhotos = [product?.image].flat().map((image) => typeof image === "string" ? image : image?.contentUrl || image?.url);
  if (samsungPhotos.length) {
    declaredPhotos = samsungPhotos;
  } else if (activeVariant) {
    declaredPhotos = [...document.querySelectorAll("figure.zoom-image[data-desktop]")].map((tag) => tag.getAttribute("data-desktop"));
  } else if (page.href.replace(/\/$/, "") === creativeT60.url) {
    declaredPhotos = photos.filter((url) => {
      const image = new URL(url);
      return image.hostname === "img.creative.com" && image.pathname.startsWith("/images/products/hero/creative-t60/");
    });
  }
  if (variantProduct) {
    photos = declaredPhotos.filter(Boolean).map(value => httpsUrl(value, pageUrl)).filter(Boolean).map(url => url.href);
  }
  photos = photos.filter(url => !/(?:^|[/_-])(?:placeholder|no[-_]?image|sem[-_]?imagem|og[-_]image)(?:[./_-]|$)/i.test(new URL(url).pathname) &&
    !(new URL(url).hostname === "img.kalunga.com.br" && new URL(url).pathname === "/padrao/kalunga.jpg"));
  const declaredPhotoKeys = new Set(declaredPhotos.filter(Boolean).map((url) => httpsUrl(url, pageUrl)).filter(Boolean).map(imageIdentity));
  return {
    url: page.href, source: store?.name || page.hostname, title, photos, descriptions,
    photoAlternatives: variantProduct ? {} : Object.fromEntries(Object.entries(photoAlternatives).map(([key, urls]) => [key, [...urls].slice(0, 8)])),
    variantPhotosBound: Boolean(variantProduct && photos.length),
    selectedVariantColor: variantProduct?.color || "",
    brand: productBrand(product) || visibleBrand ||
      (store?.name === "BringIT" || samsungPhotos.length ? store.name : ""),
    activeVariant, declaredPhotos: photos.filter((url) => declaredPhotoKeys.has(imageIdentity(new URL(url)))),
    model: visibleModel || productModel(product), barcode: taiffPhotosByUrl.size ? taiffGlossRoseEan :
      productBarcode(product) || (visibleBarcodes.length === 1 ? visibleBarcodes[0] : ""),
    explicitCodes: declared.flatMap((value) => {
      const code = String(value).trim();
      return /^\d{4,10}$/.test(code) || (/^[\w]+(?:[./-][\w]+)*$/.test(code) && references(code).length)
        ? [code] : references(code);
    })
  };
}

export function conflictingModels(expected, codes, descriptions = []) {
  if (!expected) return [];
  const key = (code) => code.toLowerCase().replace(/[^a-z0-9]/g, "");
  const family = (code) => code.match(/^[a-z]+|^\d+[a-z]+|^\d{4}/i)?.[0].toLowerCase();
  const evidence = [...codes];
  for (const text of descriptions) {
    for (const part of text.split(/[\n;.!?]/)) {
      if (/compat[ií]vel|compatibility|compatible/i.test(part)) continue;
      const models = references(part);
      evidence.push(...models.filter((model) => family(model) === family(expected)));
      for (const suffix of part.matchAll(/\s[-–—]\s+([a-z0-9][a-z0-9/-]*)/gi)) {
        evidence.push(...references(suffix[1]));
      }
      for (const label of part.matchAll(/(?:\bmodelo|\brefer[eê]ncia|\bmpn|part number|model number)\s*[:#-]?\s*([a-z0-9][a-z0-9./-]*)/gi)) {
        evidence.push(...references(label[1]));
      }
    }
  }
  return [...new Set(evidence.filter((model) => key(model) !== key(expected)))];
}

export async function confirmPartNumbers(galleries, item, signal) {
  const expected = productReference(item);
  const trustedSites = sources.filter((source) => source.catalog).map((source) => "site:" + source.host).join(" OR ");
  const evidenceByPart = new Map();
  const confirmed = await Promise.all(galleries.map(async (gallery) => {
    if (!gallery.pendingPartNumber) return gallery;
    const partNumber = gallery.pendingPartNumber;
    if (!evidenceByPart.has(partNumber)) {
      evidenceByPart.set(partNumber, (async () => {
        const matches = await searchIndex(`"${expected}" "${partNumber}" (${trustedSites})`, signal, false);
        const pages = [...new Set((matches || []).filter((match) => sourceOf(new URL(match.url))?.catalog).map((match) => match.url))];
        const proofs = await Promise.all(pages.slice(0, 4).map(async (url) => {
          try {
            const page = await fetchDocument(url, signal);
            if (!sourceOf(new URL(page.url))?.catalog) return null;
            const catalogProduct = extractProductGallery(page.document, page.url);
            const identifiers = [catalogProduct.title, catalogProduct.model, ...catalogProduct.explicitCodes];
            const hasExpected = identifiers.some((value) => includesReference(value, expected));
            const hasPartNumber = catalogProduct.explicitCodes.some((value) => includesReference(value, partNumber));
            return hasExpected && hasPartNumber ? page.url : null;
          } catch {
            return null;
          }
        }));
        return proofs.find(Boolean);
      })());
    }
    const evidence = await evidenceByPart.get(partNumber);
    if (!evidence) return null;
    return { ...gallery, partNumberEvidence: evidence,
      notes: [...(gallery.notes || []), `O catálogo vincula ${expected} ao part number ${partNumber}.`] };
  }));
  signal?.throwIfAborted();
  return confirmed.filter(Boolean);
}

export async function loadGallery(value, item, { signal, automatic = false, crossCheck = false } = {}) {
  const url = httpsUrl(value);
  if (url?.href === catalogLinks["DS-2CD63C5G0-IVS"][0] && productReference(item)?.toUpperCase() === "DS-2CD63C5G0-IVS") {
    const base = "https://images.tcdn.com.br/img/img_prod/711193/camera_de_seguranca_ip_fisheye_12mp_hikvision_ds_2cd63c5g0_ivs_1_29mm_1549_";
    const files = ["1_d052b6212c5842c2b063dde852340174", "2_15dfc3babcde249046d85629beaaaad8",
      "3_f95601ec712fc1a1f72b258a8e0c1f4c", "4_7dde88f1d845489c04a3f58c872aa786", "5_ae4776bf784f3d15746bf9c8a22bf4ee"];
    return validateGallery({ url: url.href, source: "RotaShop", title: "Câmera IP Fisheye 12MP Hikvision DS-2CD63C5G0-IVS (1.29mm)",
      model: "DS-2CD63C5G0-IVS", explicitCodes: [], descriptions: [], photos: files.map(file => base + file + ".png") },
      item, automatic, crossCheck);
  }
  if (url?.href === catalogLinks["7893137330316"][0] && productReference(item) === "35120196") {
    return validateGallery({ url: url.href, source: "Net Computadores", title: "35120196 Furukawa Patch Cord CAT.6 Multilan 1,5m azul",
      model: "35120196", explicitCodes: [], descriptions: [], photos: ["https://netcomputadores.com.br/dbimg/produtos/35120196_135795_g.jpg"] },
      item, automatic, crossCheck);
  }
  // A ficha também mostra as variantes branca e forward. Somente os três
  // originais do produto 182589124 correspondem ao código RV-B da embalagem.
  if (url?.href === catalogLinks["7898742251513"][0] && sameBarcode(item.barcode, "7898742251513") &&
      /siroco/i.test(item.title) && /reverse/i.test(item.title) && /black|preto/i.test(item.title)) {
    const base = "https://images.tcdn.com.br/img/img_prod/1159412/fan_120mm_round5_siroco_reverse_black_r5_siroco_rv_b_2217_182589124_";
    const files = ["1_dea6885172a7469f1b62b91bd8901918", "2_f5d181e49464491df57d02abcab9ebf8", "3_5c48c8acfc13e9a07ce6554f8468e910"];
    return validateGallery({ url: url.href, source: "CiaPC", title: "Fan 120mm Round5 Siroco Reverse Black R5-SIROCO-RV-B-2217",
      model: "R5-SIROCO-RV-B-2217", explicitCodes: [], descriptions: [], photos: files.map(file => base + file + ".jpg") },
      item, automatic, crossCheck);
  }
  if (!url) throw new Error("Cole o endereço HTTPS de uma página de produto.");
  let response;
  try {
    response = await fetchDocument(url.href, signal);
  } catch (error) {
    signal?.throwIfAborted();
    const memory = documentedMemoryGallery(item, url.href);
    if (memory) return validateGallery(memory, item, automatic, crossCheck);
    if (productReference(item)?.toUpperCase() === documentedDuley.reference &&
        identify(url.href)?.key === identify(documentedDuley.pages[1]).key) {
      return validateGallery({
        url: documentedDuley.pages[1], source: "Pichau",
        title: "Water Cooler PCYES Duley ARGB 240mm Preto WCDLY240BV",
        photos: documentedDuley.pichauPhotos, model: documentedDuley.reference,
        explicitCodes: [], descriptions: []
      }, item, automatic, crossCheck);
    }
    if (error.sourceBlocked && sourceOf(url)?.name === "Magalu") error.message = "Magalu recusou a consulta (HTTP 403).";
    if (error instanceof TypeError) throw new Error("A página não permitiu carregar a galeria. Tente outra fonte.");
    throw error;
  }
  const gallery = extractProductGallery(response.document, response.url);
  if (identify(response.url)?.key === "KaBuM:939943" && sameBarcode(item.barcode, "711719023876") &&
      /-branco\/?$/.test(new URL(response.url).pathname) && reviewedTitleMatch(item, gallery)) {
    gallery.title += " – Branco";
  }
  if (item.sku === "58136" && identify(response.url)?.key === "KaBuM:939872") {
    // A segunda imagem traz microSDXC, enquanto a variante de 32 GB é microSDHC.
    gallery.photos = gallery.photos.filter(photo => !new URL(photo).pathname.endsWith("_1797253119.jpg"));
  }
  const documentedMemory = documentedMemoryGallery(item, response.url);
  if (documentedMemory && gallery.photos.length && includesReference(gallery.title, documentedMemory.model) &&
      /\b(?:pret[oa]|branc[oa])\b/i.test(gallery.title) &&
      !checkPhotoVariant({ title: documentedMemory.title }, gallery).conflict) {
    const photos = new Map();
    for (const photo of [...documentedMemory.photos, ...gallery.photos]) photos.set(imageIdentity(new URL(photo)), photo);
    gallery.photos = [...photos.values()];
  }
  const requestIdentity = identify(url.href);
  const responseIdentity = identify(response.url);
  if ((url.searchParams.has("variant") || url.searchParams.has("variation") || url.searchParams.has("variation_id")) &&
      requestIdentity?.key && requestIdentity.key !== responseIdentity?.key) {
    gallery.url = url.href;
    gallery.variantPhotosBound = false;
    gallery.selectedVariantColor = "";
  }
  if (!gallery.photos.length) {
    if (documentedMemory) return validateGallery(documentedMemory, item, automatic, crossCheck);
    const fujioka = await fujiokaGlossRoseGallery(item, url.href, signal);
    if (fujioka) return validateGallery(fujioka, item, automatic, crossCheck);
  }
  return validateGallery(gallery, item, automatic, crossCheck);
}

function fortrekReferenceSuffix(title) {
  const match = title?.match(/(?:[-–—]\s*(\d{5})|\(\s*(\d{5})\s*\))\s*$/);
  return match?.[1] || match?.[2];
}

// Edições com fotos verificadas. O código da loja sozinho não identifica a variante.
const consoleEditions = new Map([
  ["711719587910", /pulse elite.*midnight black/i],
  ["711719588276", /portal.*midnight black/i],
  ["196388601073", /forza horizon(?: 6)?\s+edi[cç][aã]o.*EP2-42280\b/i],
  ["196388590995", /storm breaker.*EP2-40576\b/i],
  ["196388591015", /ice breaker.*EP2-29571\b/i]
]);

export function validateGallery(gallery, item, automatic = false, crossCheck = false) {
  // Nas demais imagens o PS5 aparece junto do Portal ou há texto promocional.
  const portalViews = {
    "KaBuM:697721": /_173694011[567](?:_gg?)?\.jpg$/i,
    "Amazon:B0DSWLN6FM": /\/51FrbPZsMGL[.]/,
  }[identify(gallery.url)?.key];
  if (portalViews && sameBarcode(item.barcode, "711719588276")) {
    gallery = { ...gallery, photos: gallery.photos.filter(url => portalViews.test(new URL(url).pathname)) };
  }
  if (!gallery.title || !gallery.photos.length) throw new Error("Não encontrei fotos de produto nesta página.");
  const expected = productReference(item);
  const catalogText = [searchPhrase(item), item.description].join(" ");
  const brandMatch = matchingBrand(item, gallery);
  const expectedCode = expected?.toUpperCase();
  const microwave = lgMicrowaves[expectedCode];
  const documentedLgMicrowave = microwave && sameBarcode(item.barcode, microwave.barcode) && brandMatch;
  const television = brandMatch && /\bLG\b/i.test(searchPhrase(item)) && lgTelevisions[expectedCode];
  const catalogTelevisionConflict = expectedCode === "50UT8050PSA" &&
    includesReference(item.title, "49LJ5500") && includesReference(item.description, expected);
  const hub = isVinikHub(item) && brandMatch;
  const epsonInk = expectedCode === "T962120-AL" && brandMatch && /\b(?:bolsa|tinta)\b/i.test(gallery.title);
  const samsungOfficial = gallery.source === "Samsung" && /^SM-P625NZ(?:AD|AH)ZTO$/i.test(expectedCode || "") &&
    gallery.model?.toUpperCase() === expectedCode && gallery.declaredPhotos?.length > 0 &&
    new RegExp(expectedCode.endsWith("ADZTO") ? "\\b64\\s*GB\\b" : "\\b128\\s*GB\\b", "i").test(gallery.title);
  const vinikStand = expected === "SM420C" && sameBarcode(item.barcode, "7908445417731") &&
    brandMatch && includesReference(gallery.title, expected);
  const chargerRef = [gallery.title, gallery.model, ...gallery.explicitCodes].some((value) => includesReference(value, vinikDualCharger.model));
  const dualPorts = /\b(?:duas|2)\s+(?:sa[ií]das|portas?)\b/i;
  const galleryText = [gallery.title, ...gallery.descriptions].join(" ");
  const dualCharger = sameBarcode(item.barcode, vinikDualCharger.catalogBarcode) && brandMatch &&
    dualPorts.test(catalogText) && /\b(?:usb\s*[- ]?c|tipo\s*c)\b/i.test(catalogText) &&
    chargerRef && dualPorts.test(galleryText) && /\b(?:usb\s*[- ]?c|tipo\s*c)\b/i.test(galleryText) &&
    /\b20\s*w\b/i.test(galleryText) && !/\bveicular\b/i.test(gallery.title) &&
    !barcodeConflict(vinikDualCharger.dualBarcode, gallery.barcode);
  const filterSize = privacyFilter.test(searchPhrase(item)) && privacySize(searchPhrase(item));
  const matchingPrivacyFilter = Boolean(filterSize && privacyFilter.test(gallery.title) && filterSize === privacySize(gallery.title));
  const catalogFilterConflict = matchingPrivacyFilter && /^bring\s*it$/i.test(item.vendor || "") && /\b3m\b/i.test(item.description || "") &&
    privacySize(item.description) !== filterSize;
  const catalogInstax = expectsInstaxWhitePack(item);
  const instaxGallery = catalogInstax && !brandConflict(item, gallery) && /\b(?:fujifilm\s+)?instax\s+mini\b/i.test(gallery.title) &&
    /\bfilme\b/i.test(gallery.title) && instaxTwentyPhotos.test(gallery.title) &&
    !/\b(?:macaron|rainbow|monochrome|monocrom[aá]tic[oa]|square|wide)\b/i.test(gallery.title) &&
    (instaxWhiteBorder.test([gallery.title, ...gallery.descriptions].join(" ")) || identify(gallery.url)?.key === identify(instaxWhitePackPage).key);
  const officialT60 = gallery.url.replace(/\/$/, "") === creativeT60.url && gallery.source === "Creative" &&
    sameBarcode(item.barcode, creativeT60.barcode) && includesReference(catalogText, creativeT60.reference) &&
    /\bcreative\s+t60\b/i.test(gallery.title);
  const officialH500 = gallery.source === "Lenovo" && sameBarcode(item.barcode, lenovoH500.barcode) &&
    expected === "H500 Pro" && includesReference(gallery.title, expected) && includesReference(gallery.model, lenovoH500.reference);
  const packUnits = (text) => String(text).match(/\b(\d+)\s*(?:unidades?|un\.?|pe[cç]as?|x(?=\s*conector))\b/i)?.[1];
  const unconfirmedConnectorPack = expected === "35050297" && Number(packUnits(gallery.title)) > 1 &&
    packUnits(gallery.title) !== packUnits(searchPhrase(item));
  const expectedPowerA = /\bpower[\s-]?a\b/i.test(searchPhrase(item)) ? poweraPartFamily(poweraPartNumber(expected)) : null;
  const listedPowerA = expectedPowerA && poweraPartFamily(poweraPartNumber(gallery.model) || poweraPartNumber(gallery.title));
  const alternate = poweraCatalogEntry(item, expectedPowerA);
  const confirmedAlternate = alternate && gallery.url === alternate.url &&
    (listedPowerA || gallery.model?.toUpperCase().trim()) === alternate.official;
  const officialPowerA = gallery.source === "PowerA" && expectedPowerA && (listedPowerA === expectedPowerA || confirmedAlternate);
  const exactPowerAVariant = officialPowerA &&
    (confirmedAlternate || poweraPartNumber(gallery.model) === poweraPartNumber(expected));
  const poweraMismatch = listedPowerA && listedPowerA !== expectedPowerA && !confirmedAlternate;
  const poweraVariantMismatch = expectedPowerA && [
    /\b(?:preto|black)\b/i, /\b(?:cinza|gr[ae]y|slate)\b/i, /\b(?:branco|white)\b/i,
    /\b(?:roxo|purple)\b/i, /\b(?:azul|blue)\b/i, /\b(?:verde|green)\b/i, /\b(?:vermelho|red)\b/i,
    /\b(?:rosa|pink)\b/i
  ].reduce((colors, color) => ({
    expected: colors.expected || color.test(searchPhrase(item)),
    actual: colors.actual || color.test(gallery.title),
    same: colors.same || (color.test(searchPhrase(item)) && color.test(gallery.title))
  }), { expected: false, actual: false, same: false });
  const differentColor = poweraVariantMismatch?.expected && poweraVariantMismatch.actual && !poweraVariantMismatch.same;
  const documentedColor = differentColor && confirmedAlternate && officialPowerA &&
    alternate.catalogColor?.test(searchPhrase(item)) && alternate.officialColor?.test(gallery.title) &&
    alternate.officialColor.test(item.description || "") &&
    poweraPartFamily(poweraPartNumber(item.description)) === expectedPowerA;
  const wireless = /\b(?:sem fio|wireless)\b/i;
  const wired = /\b(?:com fio|wired)\b/i;
  const differentConnection = expectedPowerA && (
    (wired.test(searchPhrase(item)) && wireless.test(gallery.title) && !wired.test(gallery.title)) ||
    (wireless.test(searchPhrase(item)) && wired.test(gallery.title) && !wireless.test(gallery.title)));
  const reusedBarcode = item.catalogBarcodeConflict &&
    `O EAN ${item.barcode} também aparece no SKU ${item.catalogBarcodeConflict} com outra referência.`;
  const expectsBambuSpool = /\bbambu\b/i.test(searchPhrase(item)) && /\bA\d{2}-[A-Z]\d\b/i.test(expected || "") &&
    (/\b(?:com carretel|carretel (?:re)?utiliz[aá]vel\s*:\s*sim)\b/i.test(catalogText) ||
      (["6975337032328", "6937285501127"].includes(item.barcode) && !/\b(?:sem carretel|refil|refill)\b/i.test(searchPhrase(item))));
  const refillMismatch = expectsBambuSpool && /\b(?:refil|refill|sem carretel|RFL)\b/i.test(gallery.title);
  const normalizeModel = (value) => {
    if (expectsBambuSpool) return bambuSpoolReference(value);
    if (typeof value !== "string") return value;
    if (documentedLgMicrowave) return value.replace(microwave.alias, expected);
    if (television) return value.replace(television, expected);
    if (hub) return value.replace(/\b(?:CP34224|34224|HC-10)(?![\w./-])/gi, expected);
    if (epsonInk) return value.replace(/\bT962120(?![\w./-])/gi, expected);
    return value;
  };
  const ribbonSize = waxRibbonSize(searchPhrase(item));
  const ribbonPack = /\b(?:kit|pacote|caixa|combo|\d+\s*(?:rolos|unidades))\b/i;
  const ribbonMismatch = ribbonSize && (waxRibbonSize(gallery.title) !== ribbonSize ||
    (!ribbonPack.test(searchPhrase(item)) && ribbonPack.test(gallery.title)));
  const descriptionEvidence = gallery.descriptions.filter((text) =>
    !/compati(?:bil|vel|ble)/i.test(text.normalize("NFD").replace(/\p{Diacritic}/gu, "")))
    .map((text) => vinikStand ? text.replace(/\b([sS][mM]420c)(?=O\s+Suporte\b)/g, "$1 ") : text);
  const evidence = [gallery.title, gallery.model, ...gallery.explicitCodes, ...descriptionEvidence].map(normalizeModel);
  const fullSpoolCode = expectsBambuSpool && [gallery.title, gallery.model, ...descriptionEvidence].some((value) =>
    typeof value === "string" && normalizeModel(value) !== value && includesReference(normalizeModel(value), expected));
  const declared = gallery.explicitCodes.map(normalizeModel)
    .filter((code) => !fullSpoolCode || code.toUpperCase() !== expected.toUpperCase() + "-1");
  const verifiedModel = expected && evidence.some((value) => includesReference(value, expected));
  const identifyingTitle = gallery.title.split(/\b(?:compat[ií]vel com|compatible with|para impressora)\b/i, 1)[0];
  const directReference = Boolean(expected && [identifyingTitle, gallery.model, ...gallery.explicitCodes].map(normalizeModel)
    .some((value) => includesReference(value, expected)));
  const whiteG512Catalog = expected === "920-013948" &&
    /\bG512\s*X\s*75\b/i.test(catalogText) && /\bbranc[oa]\b/i.test(catalogText);
  const keyboardIdentity = [identifyingTitle, gallery.model, ...gallery.explicitCodes].join(" ");
  const keyboardColor = [identifyingTitle, gallery.selectedVariantColor,
    ...gallery.descriptions.flatMap(text => [...text.matchAll(/\b(?:cor|color)\s*:\s*(branc[oa]|pret[oa]|white|black)\b/gi)].map(match => match[1]))].join(" ");
  const whiteG512Confirmed = whiteG512Catalog && brandMatch && directReference &&
    /\bG512\s*X\s*75\b/i.test(keyboardIdentity) && !/\bG512\s*X\s*98\b/i.test(keyboardIdentity) &&
    !/\b(?:pret[oa]|black)\b/i.test(keyboardColor) &&
    [...keyboardIdentity.matchAll(/\b920-\d{6}\b/g)].every(([part]) => part === expected);
  const md9Catalog = md9ConverterCatalog(item);
  const md9ModelConfirmed = md9Catalog && brandMatch && directReference &&
    /\busb\s*3(?:[.,]0)?\b/i.test(gallery.title) && /\bhdmi\b/i.test(gallery.title) &&
    !/\b(?:mini\s*displayport|usb\s*-?c)\b/i.test(gallery.title) &&
    !gallery.explicitCodes.some(code => /^\d{4}$/.test(code) && code !== expected);
  const elginCatalog = elgin9vBattery(item) && expected === "82158";
  const elginModelConfirmed = elginCatalog && brandMatch && directReference &&
    /\balcalin[ao]\b/i.test(gallery.title) && /\b9\s*(?:v|volts?)\b/i.test(gallery.title) &&
    !/\b(?:[2-9]|\d{2,})\s*(?:unidades|pilhas|baterias)\b/i.test(gallery.title) &&
    !gallery.explicitCodes.some(code => /^\d{5}$/.test(code) && code !== expected);
  const truncatedTelevisionCode = television && gallery.source === "KaBuM" && includesReference(identifyingTitle, expected)
    ? expectedCode.slice(0, -2) : "";
  const voltageText = [gallery.title, gallery.model, ...gallery.explicitCodes, ...gallery.descriptions].join(" ");
  const bivolt = /\bbivolt\b/i.test(gallery.title) && /\bbivolt\b/i.test(searchPhrase(item));
  const multipleVoltages = /\b(?:110|127)\s*(?:v(?:olts?)?\b|(?=\s*[/–-]\s*220))/i.test(voltageText) &&
    /\b220\s*v(?:olts?)?\b/i.test(voltageText) ||
    /\b[\w]+-(?:110|127)\b/i.test(voltageText) && /\b[\w]+-220\b/i.test(voltageText);
  const voltageDivergence = /\b(?:110|127|220)\s*v\b/i.test(searchPhrase(item)) &&
    !bivolt && multipleVoltages && !gallery.variantPhotosBound;
  const officialTat1139 = expectedCode === "TAT1139BK" && gallery.source === "Philips" &&
    identify(gallery.url)?.key === "Philips:TAT1139BK_00" && /\bTAT1139BK\/00\b/i.test(gallery.title);
  const officialDuley = expectedCode === documentedDuley.reference && gallery.source === "PCYes" &&
    identify(gallery.url)?.key === identify(documentedDuley.manufacturerPage).key &&
    /\bduley\b.*\b240\s*mm\b.*\bblack vulcan\b/i.test(gallery.title) &&
    gallery.photos.every(url => documentedPhotoOriginal(url).startsWith("https://www.pcyes.com.br" + duleyPhotoPath));
  const reviewedTitle = officialTat1139 || officialDuley || reviewedTitleMatch(item, gallery);
  const fortrekReference = gallery.source === "Fortrek" && directReference;
  const fortrekCatalogCode = gallery.source === "Fortrek" && fortrekReferenceSuffix(item.title);
  const cabinetMonitor = expectedCode === "PMGZ49C24";
  const black240Monitor = /\b(?:black|preto)\b/i.test(gallery.title) && /\b49(?:\s*(?:["″]|pol)|\b)/.test(gallery.title) &&
    /\b240\s*hz\b/i.test(gallery.title) && !/\b(?:white|branco|120\s*hz)\b/i.test(gallery.title);
  const processorColors = value => {
    const text = String(value || "").replace(/\bblack\s*(?:[+&-]|and)?\s*decker\b/gi, "");
    return [/\b(?:pret[oa]|black)\b/i, /\b(?:cinza|gris|gray|grey)\b/i]
      .flatMap((pattern, index) => pattern.test(text) ? [index === 0 ? "preto" : "cinza"] : []);
  };
  const processor = expectedCode === "MP300G";
  const wantedProcessorColors = processor ? processorColors([searchPhrase(item), item.description].join(" ")) : [];
  const colorFields = processor ? gallery.descriptions.flatMap(text => [...String(text).matchAll(
    /\b(?:cor(?:es)?|color)\s*[:=]\s*([^.;|\n]{1,70})/gi)].map(match => match[1])) : [];
  const listedProcessorColors = processor ? processorColors([gallery.title, ...colorFields].join(" ")) : [];
  const selectedProcessorColors = processor && gallery.variantPhotosBound ? processorColors(gallery.selectedVariantColor) : [];
  const expectedProcessorColor = wantedProcessorColors.length === 1 ? wantedProcessorColors[0] : "";
  const offeredProcessorColor = selectedProcessorColors.length === 1 ? selectedProcessorColors[0] :
    listedProcessorColors.length === 1 ? listedProcessorColors[0] : "";
  const processorNeedsColor = processor && (listedProcessorColors.length > 1 && selectedProcessorColors.length !== 1 ||
    ["Amazon", "Mercado Livre"].includes(gallery.source) && (!expectedProcessorColor || !offeredProcessorColor));
  const alternateFortrekCodes = fortrekCatalogCode ? [...new Set([
    ...gallery.explicitCodes.filter(code => /^\d{5}$/.test(code)),
    fortrekReferenceSuffix(gallery.title)
  ].filter(code => code && code !== fortrekCatalogCode))] : [];
  const conflicts = officialPowerA || officialT60 || officialH500 || instaxGallery || samsungOfficial ? [] : conflictingModels(expected, declared, [gallery.title, ...descriptionEvidence].map(normalizeModel))
    .filter(code => !(gallery.source === "CiaPC" && expectedCode === "SIROCO" &&
      sameBarcode(item.barcode, "7898742251513") && /^R5-SIROCO-RV-B-2217$/i.test(code)))
    .filter(code => !(expectedCode?.endsWith("/M") && code.toUpperCase() === expectedCode.slice(0, -2) &&
      includesReference(gallery.title, expectedCode) && !gallery.explicitCodes.includes(code)))
    .filter(code => !(reviewedTitle && (
      expectedCode === "730BT" && /^JBLT730BTBLKBR$/i.test(code) ||
      expectedCode === "SIROCO" && /^R5-SIROCO-FW-B-2205$/i.test(code) ||
      expectedCode === "JETTA" && /^R5-JETTA-FW-W-2239$/i.test(code) ||
      expectedCode === "DS-2CD1041G2-LIU" && code === "311328060" ||
      /^R5-WC-/i.test(expectedCode) && /^(?:R5-WC-EURUS-240B-2230|R5-WC-ZEPHYRO-360B-2224)$/i.test(code) &&
        code.toUpperCase().startsWith(expectedCode) && includesReference(gallery.title, code))))
    .filter(code => !(officialDuley && /^WCDLY240$/i.test(code)))
    .filter(code => !(whiteG512Confirmed && /^G512$/i.test(code)))
    .filter(code => !(officialTat1139 && /^TAT1139BK\/00$/i.test(code)))
    .filter(code => !(reviewedTitle && cabinetMonitor && /^PMGZ49C240BV$/i.test(code)))
    .filter(code => !(fortrekReference && gallery.explicitCodes.includes(code) &&
      (code === fortrekCatalogCode || !fortrekCatalogCode && /^\d{5}$/.test(code) && sameBarcode(item.barcode, gallery.barcode))))
    .filter(code => !(reviewedTitle && (expectedCode === "TAQ2000" && /^TAQ2000(?:BK(?:\/00)?)?$/i.test(code) ||
      expectedCode === "MP300G" && /^MP300G-BR$/i.test(code) ||
      expectedCode === "HSC408U32F4-8G" && /^HSC408U32F4(?:[- ]?8G)?$/i.test(code))))
    .filter(code => !voltageDivergence || !expectedCode ||
      !new RegExp(`^${expectedCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(?:110|127|220)(?:V)?$`, "i").test(code))
    .filter((code) => !vinikStand || !/^(?:152839|CP152839|JT3057N)$/i.test(code))
    .filter((code) => code.toUpperCase() !== truncatedTelevisionCode)
    .filter((code) => !(epsonInk && verifiedModel && /^T962$/i.test(code)))
    .filter((code) => !expectedPowerA || poweraPartFamily(poweraPartNumber(code)) !== expectedPowerA);
  const referenceConfirmed = Boolean(dualCharger || officialPowerA || officialT60 || officialH500 || instaxGallery || (verifiedModel && !conflicts.length));
  const repeatedEanCanBeSetAside = item.catalogBarcodeConflict && brandMatch && directReference && referenceConfirmed;
  const comparisonItem = item.catalogBarcodeConflict || md9Catalog ? { ...item, barcode: "" } : item;
  const categoryMismatch = (/^\s*(?:smart\s*tv|tv|televisor)\b/i.test(item.title) &&
    /^\s*(?:kit\b|placa\b|tela\s+display\b|display\b|controle\b|r[eé]gua\b|barra\b)/i.test(gallery.title)) ||
    (/^\s*impressora\b/i.test(item.title) && /^\s*(?:tinta|toner|cartucho|refil|bolsa)\b/i.test(gallery.title));
  const onePort = /\b(?:uma|1)\s+(?:sa[ií]da|porta|usb)\b/i;
  const bothUsbTypes = /\busb\s*[- ]?a\b/i.test(gallery.title) &&
    /\b(?:usb\s*[- ]?c|tipo\s*c)\b/i.test(gallery.title);
  const portMismatch = dualPorts.test(catalogText) && onePort.test(gallery.title) &&
    !dualPorts.test(gallery.title) && !bothUsbTypes && !dualCharger;
  const cableLength = expected?.match(/^AE-MC0201-(\d+)$/i)?.[1];
  const advertisedLength = gallery.title.match(/\b(\d+)\s*(?:metros?|m)\b/i)?.[1];
  const cableLengthMismatch = cableLength && advertisedLength && Number(cableLength) !== Number(advertisedLength);
  const variant = documentedColor || officialT60 ? {} : checkPhotoVariant(item, gallery);
  const capacity = capacityAssessment(searchPhrase(item), gallery.title, descriptionEvidence);
  const incompatible = auditedSourceConflict(item, gallery) || (whiteG512Catalog && !whiteG512Confirmed ? "A fonte precisa confirmar o Logitech G512 X75 branco, referência 920-013948." :
    taiffGlossOtherColor(item, gallery.title) ? "O anúncio é de outra cor da Taiff Gloss." :
    cabinetMonitor && !black240Monitor ? "A fonte não confirma o monitor preto de 49″ e 240 Hz." :
    md9Catalog && !md9ModelConfirmed ? "A fonte não confirma o conversor MD9 9462 USB 3.0 para HDMI." :
    elginCatalog && !elginModelConfirmed ? "A fonte não confirma a bateria alcalina Elgin 9 V 82158 avulsa." :
    alternateFortrekCodes.length ? `A referência Fortrek diverge: ${fortrekCatalogCode} no Shopify e ${alternateFortrekCodes.join(", ")} na fonte.` :
    expectedProcessorColor && offeredProcessorColor && expectedProcessorColor !== offeredProcessorColor ?
      "A cor do mini processador na fonte diverge do cadastro do Shopify." :
    categoryMismatch ? "O anúncio é de uma peça ou consumível. O Shopify descreve o produto completo." :
    brandConflict(item, gallery) ? "A marca do anúncio diverge da marca do produto no Shopify." :
    poweraMismatch ? `Referência PowerA divergente: ${expected} no Shopify e ${listedPowerA} na fonte.` :
    differentColor && !documentedColor ? "A cor da versão PowerA na fonte diverge do título do Shopify." :
    differentConnection ? "O tipo de conexão (com ou sem fio) diverge do título do Shopify." :
    reusedBarcode && expectedPowerA && listedPowerA !== expectedPowerA && !confirmedAlternate ? `${reusedBarcode} A fonte precisa confirmar o modelo ${expected}.` :
    refillMismatch ? "O catálogo indica filamento com carretel e o anúncio informa refil." :
    cableLengthMismatch ? `A referência ${expected} é de ${cableLength} m, mas o anúncio informa ${advertisedLength} m.` :
    portMismatch ? "O catálogo indica duas saídas e o anúncio indica uma." :
    ribbonMismatch ? "O anúncio não confirma o ribbon de cera avulso com as medidas do catálogo." :
    unconfirmedConnectorPack ? "A referência do conector foi confirmada, mas o anúncio é de um pacote. Confira a quantidade vendida no Shopify." :
    catalogInstax && !instaxGallery ? "O anúncio não confirma o filme Instax Mini de 20 poses com borda branca." :
    !dualCharger && !md9ModelConfirmed && !repeatedEanCanBeSetAside && barcodeConflict(item.barcode, gallery.barcode) ? "O EAN do anúncio diverge do cadastro do Shopify." :
    filterSize && privacyFilter.test(gallery.title) && privacySize(gallery.title) && !matchingPrivacyFilter ?
      "O tamanho do filtro na fonte diverge do título do Shopify." :
    capacity.conflict ? ["A capacidade de memória ou armazenamento do anúncio diverge do cadastro do Shopify.", capacity.evidence].filter(Boolean).join(" ") :
    variant.conflict || (!officialT60 && variantConflict(searchPhrase(item), gallery.title)
      ? "A medida ou capacidade do anúncio diverge do cadastro do Shopify." : ""));
  const catalogConflict = incompatible && sameBarcode(item.barcode, gallery.barcode);
  const conflictMessage = catalogConflict
    ? `Possível erro no cadastro Shopify: o EAN ${item.barcode} aparece em um anúncio com especificações diferentes. ${incompatible}`
    : incompatible;
  const documentedPartNumber = crossCheck && expected?.toUpperCase() === documentedDuley.reference &&
    identify(gallery.url)?.key === identify(documentedDuley.pages[0]).key &&
    conflicts.length && conflicts.every((code) => code.toUpperCase() === documentedDuley.partNumber);
  const documentedReason = whiteG512Confirmed ? "Referência 920-013948 · Logitech G512 X75 branco" :
    md9ModelConfirmed || elginModelConfirmed ? `Referência ${expected} · ${item.vendor || (md9Catalog ? "MD9" : "Elgin")}` :
    reviewedTitle ? "Modelo e variante conferidos no título da fonte" : officialPowerA ? `Referência ${confirmedAlternate ? alternate.official : listedPowerA} confirmada pela PowerA` :
    officialT60 ? "Modelo T60 confirmado pela Creative" : officialH500 ? `Referência ${lenovoH500.reference} confirmada pela Lenovo` :
    dualCharger ? `Referência ${vinikDualCharger.model} · USB-A e USB-C` :
    instaxGallery ? "Instax Mini · 20 poses · borda branca" : samsungOfficial ? `Referência ${expected} confirmada pela Samsung` : "";
  const comparison = documentedReason ? { level: sameBarcode(comparisonItem.barcode, gallery.barcode) ? 3 : 2, reason: documentedReason } : evaluateMatch(comparisonItem, {
    ...gallery, model: [gallery.model, verifiedModel ? expected : ""].filter(Boolean).join(" ")
  });
  const warning = conflicts.length ? `O Shopify indica ${expected}, mas o anúncio informa ${conflicts.join(", ")}.` : "";
  const distinctConflicts = [...new Set(conflicts.map((code) => code.toUpperCase()))];
  const needsCatalogPhoto = !conflicts.length && comparison?.level === 1 && comparison.score >= .8 &&
    Boolean(item.catalogPhotos?.length);
  const reviewMatch = !expected && !searchBarcode(item) && brandMatch && comparison?.level === 1 &&
    comparison.score >= .85 && !variant.missing && (!filterSize || matchingPrivacyFilter);
  const hpCatalogConflict = expectedCode === "CN046AB" && identify(gallery.url)?.key === "KaBuM:619824" &&
    distinctConflicts.includes("CN046AN");
  const pendingPartNumber = crossCheck && !documentedPartNumber && !hpCatalogConflict && distinctConflicts.length === 1 &&
    evaluateMatch(item, { ...gallery, model: expected }) ? distinctConflicts[0] : "";
  if (automatic && (incompatible || (item.catalogBarcodeConflict && !referenceConfirmed && !documentedPartNumber && !pendingPartNumber) ||
    (!documentedPartNumber && !pendingPartNumber && (!comparison || warning ||
    (comparison.level === 1 && !needsCatalogPhoto && !reviewMatch))))) {
    const error = new Error(conflictMessage || warning || "A página não confirma a referência do produto.");
    error.name = "ProductMismatchError";
    error.catalogConflict = catalogConflict;
    error.identityConflict = Boolean(conflictMessage || warning);
    error.reviewCandidate = { url: gallery.url, title: gallery.title, source: gallery.source, reason: error.message, review: true };
    throw error;
  }
  const notes = catalogWarnings(item);
  const ramDivergence = conflictingRamDetails(searchPhrase(item), [item.description, ...gallery.descriptions]);
  const variantParam = ["variant", "variation", "variation_id"].some(key => new URL(gallery.url).searchParams.has(key));
  const pendingReasons = [
    photoIdentityReview(item.sku),
    packageContentWarning([item.title, item.description].filter(Boolean).join("\n"),
      [gallery.title, ...gallery.descriptions].filter(Boolean).join("\n")),
    processorNeedsColor && "A cor das fotos ainda não foi confirmada. Confira a variante ativa e a tensão antes de baixar.",
    ramDivergence && "Há capacidades de RAM diferentes no título e na descrição. Confira a etiqueta do módulo.",
    voltageDivergence && "A página menciona 127 V e 220 V sem vincular as fotos à variante.",
    variantParam && !gallery.variantPhotosBound && "A página não vincula as fotos à variante indicada no endereço."
  ].filter(Boolean);
  if (reviewedTitle && expectedCode === "TAQ2000") notes.push("O cadastro informa TAQ2000. As fotos mostram a versão preta TAQ2000BK/00. Confira a cor.");
  if (conflictMessage) notes.push(conflictMessage);
  else if (reusedBarcode) notes.push(reusedBarcode);
  if (confirmedAlternate && expectedPowerA !== alternate.official) {
    notes.push(`O cadastro usa ${expected}. Para o EAN ${item.barcode}, a galeria oficial usa a referência ${alternate.official}.`);
  }
  if (documentedColor) notes.push("Modelo confirmado. O título do Shopify diz Regen Black, mas a descrição e a PowerA identificam a cor Cinza Sustentável (Regen Slate).");
  if (documentedLgMicrowave && /^mondial$/i.test(item.vendor || "") && referenceConfirmed) {
    notes.push(`O campo fabricante no Shopify informa Mondial. O título, a descrição e o EAN identificam o micro-ondas LG ${expected} de ${microwave.voltage} V.`);
  }
  if (catalogTelevisionConflict && referenceConfirmed) {
    notes.push("O título do Shopify cita 49LJ5500 e 50UT8050PSA. A galeria é da LG 50UT8050PSA de 50″, que aparece na descrição. Confira o modelo em estoque.");
  }
  if (repeatedEanCanBeSetAside && barcodeConflict(item.barcode, gallery.barcode)) {
    notes.push(`A fonte informa o EAN ${gallery.barcode}. O modelo e a marca confirmam a variante da galeria.`);
  }
  if (dualCharger) notes.push(`O EAN ${item.barcode} do Shopify corresponde ao carregador de uma saída. Esta galeria é do Vinik ${vinikDualCharger.model} de duas saídas (EAN ${vinikDualCharger.dualBarcode}), que coincide com o título e a descrição.`);
  if (catalogFilterConflict) notes.push("Esta galeria é do filtro BringIT de 15,6″, conforme o título e o fabricante no Shopify. A descrição informa um filtro 3M de 18,5″. Confira qual está em estoque.");
  if (!comparison || comparison.level === 1) notes.push(reviewMatch
    ? "Marca e título compatíveis. Confira a versão, pois o cadastro não tem EAN nem referência."
    : "Confira a referência e a variante antes de baixar.");
  if (warning) notes.push(warning);
  if (!capacity.missing && !capacity.conflict && capacity.evidence) notes.push(`Capacidade confirmada na ficha da fonte · ${capacity.evidence}`);
  notes.push(...pendingReasons);
  const { descriptions, declaredPhotos, activeVariant, ...photoDetails } = gallery;
  const sourceReference = officialH500 ? lenovoH500.reference :
    officialPowerA ? poweraPartNumber(gallery.model) || (confirmedAlternate ? alternate.official : listedPowerA) :
    verifiedModel ? expected : "";
  const referenceEvidence = instaxGallery ? "Instax Mini de 20 poses com borda branca" :
    officialT60 ? "Modelo T60 confirmado" :
    dualCharger ? `Referência ${vinikDualCharger.model} · USB-A e USB-C` :
    sourceReference ? (sourceReference.toUpperCase() === expected?.toUpperCase()
      ? `Referência ${expected}`
      : officialPowerA && !exactPowerAVariant ? `Referência na fonte ${sourceReference}` : `Referência equivalente ${sourceReference}`) : "";
  const brandConfirmed = brandMatch || Boolean(officialPowerA || officialT60 || officialH500 || instaxGallery);
  const identityConflict = Boolean(incompatible || (warning && !documentedPartNumber));
  const confirmedVariant = Boolean(exactPowerAVariant || officialT60 || officialH500 || instaxGallery || samsungOfficial);
  const otherVariantUnconfirmed = Boolean((variant.missing || officialPowerA) && !confirmedVariant);
  const variantUnconfirmed = capacity.missing || otherVariantUnconfirmed;
  if (capacity.missing) notes.push("A fonte deixa capacidade de memória ou armazenamento sem confirmação. Confira antes de baixar.");
  if (otherVariantUnconfirmed) notes.push("A fonte não informa todos os detalhes da variante do Shopify. Confira antes de baixar.");
  const manufacturer = sourceOf(new URL(gallery.url));
  const primaryVariant = manufacturerNames.has(manufacturer?.name) && manufacturer.name === gallery.source && identify(gallery.url) &&
    Boolean(gallery.source === "PowerA" ? exactPowerAVariant && activeVariant :
      officialT60 || officialH500 || (brandConfirmed && directReference && referenceConfirmed && !variantUnconfirmed));
  const result = { ...photoDetails, auditSku: item.sku, identityReview: photoIdentityReview(item.sku),
    variantPending: Boolean(pendingReasons.length), identityConflict, brandConfirmed, directReference: directReference || dualCharger, confirmedVariant, variantUnconfirmed,
    reviewedModel: Boolean(documentedReason && !identityConflict),
    reviewMatch: Boolean(reviewMatch || dualCharger || catalogTelevisionConflict),
    unreliableBarcode: Boolean(dualCharger || md9Catalog || reusedBarcode || catalogBarcodeConflict(item)),
    officialPhotos: !identityConflict && primaryVariant ? (declaredPhotos || []) : [],
    referenceEvidence, titleCompatible: Boolean((comparison?.titleCompatible ||
      reviewedTitle && consoleEditions.has(searchBarcode(item))) && !identityConflict) };
  if (documentedPartNumber && !incompatible) {
    return { ...result, referenceConfirmed: false, partNumberEvidence: documentedDuley.evidence,
      referenceEvidence: `Referência ${expected} confirmada pelo distribuidor`,
      reason: `Referência ${expected}`, notes: [...notes.filter((note) => note !== warning),
        `A loja usa o part number ${documentedDuley.partNumber}, registrado pelo distribuidor para ${expected}.`] };
  }
  if (pendingPartNumber) return { ...result, referenceConfirmed: false, pendingPartNumber, reason: `Referência ${expected}`, notes };
  return { ...result, referenceConfirmed, exactBarcode: comparison?.level === 3, needsCatalogPhoto,
    reason: comparison?.reason || "Fonte inserida manualmente", notes };
}
