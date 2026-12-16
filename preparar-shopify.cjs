const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { fileURLToPath } = require('node:url');

function preparar(lote) {
  const rows = JSON.parse(fs.readFileSync(path.join(lote, 'fotos-shopify.json'), 'utf8'));
  const destino = path.join(lote, 'Galerias por SKU');
  const imagens = path.join(destino, 'imagens');
  const vistos = new Set();
  for (const row of rows) {
    if (!/^\d+$/.test(row.sku) || vistos.has(row.sku)) throw Error('SKU inválido ou repetido');
    vistos.add(row.sku);
    for (const foto of row.photos) {
      const arquivo = fileURLToPath(foto.src);
      const pasta = path.join(require('node:os').homedir(), 'Downloads', row.sku);
      if (path.dirname(arquivo) !== pasta || path.basename(arquivo) !== foto.name ||
          !foto.name.startsWith(row.sku + '_') || !/\.jpg$/i.test(foto.name)) throw Error('Pasta divergente');
      const bytes = fs.readFileSync(arquivo);
      if (createHash('sha256').update(bytes).digest('hex') !== foto.sha)
        throw Error('Imagem alterada desde a revisão: ' + foto.name);
      fs.mkdirSync(imagens, { recursive: true });
      foto.src = 'imagens/' + foto.sha + '.jpg';
      fs.writeFileSync(path.join(destino, foto.src), bytes);
    }
  }
  const template = fs.readFileSync(path.join(__dirname, 'previa-shopify.html'), 'utf8');
  const script = template.match(/<script>([\s\S]+?)<\/script>/)[1];
  fs.mkdirSync(destino, { recursive: true });
  fs.writeFileSync(path.join(destino, 'galerias.js'), script.replace('__GALERIAS__', () => JSON.stringify(rows)));
  fs.writeFileSync(path.join(destino, 'galerias.html'), template.replace(/<script>[\s\S]+?<\/script>/,
    '<script src="galerias.js"></script><script src="envio.js"></script>'));
  for (const nome of ['manifest.json','abrir.js','envio.js'])
    fs.copyFileSync(path.join(__dirname, 'shopify-fotos', nome), path.join(destino, nome));
  console.log(destino, rows.length, rows.flatMap(row => row.photos).length);
}

preparar(path.resolve(process.argv[2]));
