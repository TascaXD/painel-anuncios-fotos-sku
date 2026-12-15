const fs = require('node:fs');
const { parseGrupoTexto, validarAnuncio } = require('./validador-anuncio.cjs');

function carregarCampos(arquivo, sku) {
  const anuncio = parseGrupoTexto(fs.readFileSync(arquivo, 'utf8')).find(item => item.sku === sku);
  if (!anuncio) throw new Error('SKU ausente no grupo selecionado.');
  const { errors, pending } = validarAnuncio(anuncio);
  if (errors.length || pending) throw new Error('O painel ainda tem pendências ou campos inválidos neste SKU.');
  return { sku, campos: anuncio.values };
}

if (require.main === module) {
  try {
    const [, , arquivo, sku] = process.argv;
    const dados = carregarCampos(arquivo, sku);
    const linhas = [dados.sku, ...dados.campos].map(value => Buffer.from(value, 'utf8').toString('base64'));
    process.stdout.write(linhas.join('\n'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
