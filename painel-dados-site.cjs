const fs = require('node:fs');
const path = require('node:path');
const { parseGrupoTexto, validarAnuncio } = require('./validador-anuncio.cjs');

function localizarGrupo(sku, lotes = path.join(__dirname, 'Lotes de anúncios')) {
  if (!fs.existsSync(lotes)) throw new Error('A pasta de lotes do Painel de anúncios ainda não existe.');
  const pedidos = fs.readdirSync(lotes, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(lotes, entry.name, 'pedido.json'))
    .filter(file => fs.existsSync(file))
    .map(file => ({ file, updatedAt: fs.statSync(file).mtimeMs }))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.file.localeCompare(b.file));

  for (const { file } of pedidos) {
    const pedido = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(pedido.groups)) continue;
    const grupos = pedido.groups.filter(grupo => Array.isArray(grupo.records) &&
      grupo.records.some(registro => registro.sku === sku));
    if (!grupos.length) continue;
    if (grupos.length !== 1 || !/^grupo-[0-9]+\.txt$/.test(grupos[0].file)) {
      throw new Error('O pedido mais recente deste SKU tem um grupo ambíguo ou inválido.');
    }

    const grupo = grupos[0];
    const arquivo = path.join(path.dirname(file), grupo.file);
    if (!fs.existsSync(arquivo)) {
      throw new Error('O resultado do SKU ainda não chegou no pedido mais recente do Painel de anúncios.');
    }
    return { arquivo, skus: grupo.records.map(registro => registro.sku) };
  }
  throw new Error('SKU ausente nos pedidos do Painel de anúncios.');
}

function carregarCampos(arquivo, sku, skus) {
  const anuncios = parseGrupoTexto(fs.readFileSync(arquivo, 'utf8'));
  if (skus && (anuncios.length !== skus.length || anuncios.some((item, index) => item.sku !== skus[index]))) {
    throw new Error('O TXT não corresponde aos SKUs confirmados no pedido mais recente.');
  }
  const anuncio = anuncios.find(item => item.sku === sku);
  if (!anuncio) throw new Error('SKU ausente no grupo selecionado.');
  const { errors, pending } = validarAnuncio(anuncio);
  if (errors.length || pending) throw new Error('O painel ainda tem pendências ou campos inválidos neste SKU.');
  return { sku, campos: anuncio.values };
}

if (require.main === module) {
  try {
    const [, , primeiraOpcao, skuExplicito] = process.argv;
    const sku = skuExplicito ?? primeiraOpcao;
    if (!/^[0-9]+$/.test(sku ?? '')) throw new Error('Informe um SKU numérico.');
    const { arquivo, skus } = skuExplicito ? { arquivo: primeiraOpcao } : localizarGrupo(sku);
    const dados = carregarCampos(arquivo, sku, skus);
    const linhas = [dados.sku, ...dados.campos].map(value => Buffer.from(value, 'utf8').toString('base64'));
    process.stdout.write(linhas.join('\n'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { localizarGrupo, carregarCampos };
