const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { localizarGrupo, carregarCampos } = require('./painel-dados-site.cjs');

function lote(root, nome, sku, instante) {
  const pasta = fs.mkdirSync(path.join(root, nome), { recursive: true });
  const pedido = path.join(pasta, 'pedido.json');
  const file = 'grupo-0001.txt';
  fs.writeFileSync(pedido, JSON.stringify({ groups: [{ file, records: [{ sku }] }] }));
  fs.utimesSync(pedido, instante, instante);
  return path.join(pasta, file);
}

test('localiza o grupo do pedido mais recente que contém o SKU', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dados-site-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const antigo = lote(root, 'antigo', '0007', 10);
  const atual = lote(root, 'atual', '0007', 20);
  lote(root, 'outro', '0008', 30);
  fs.writeFileSync(antigo, 'rascunho antigo');
  assert.throws(() => localizarGrupo('0007', root), /ainda não chegou/);
  fs.writeFileSync(atual, 'rascunho atual');
  const grupo = localizarGrupo('0007', root);
  assert.equal(fs.readFileSync(grupo.arquivo, 'utf8'), 'rascunho atual');
  assert.deepEqual(grupo.skus, ['0007']);
  assert.throws(() => localizarGrupo('7', root), /SKU ausente/);
});

test('bloqueia grupo incompatível com o pedido e SKU com revisão pendente', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dados-site-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const arquivo = lote(root, 'atual', '0007', 20);
  const texto = [
    'SKU 0007', 'TÍTULO', 'Produto de teste',
    'DESCRIÇÃO RESUMIDA', '<p><strong>Produto de teste</strong></p>',
    'DESCRIÇÃO LONGA', '<h2>Produto de teste</h2><p><strong>Produto de teste</strong></p>',
    'ESPECIFICAÇÕES TÉCNICAS', '<ul><li>Material de teste</li></ul>',
    'OBS', '- Conferência do Antigravity: Revisado em https://example.org/produto'
  ].join('\n');
  fs.writeFileSync(arquivo, texto);
  assert.equal(carregarCampos(arquivo, '0007', ['0007']).campos.length, 4);
  assert.throws(() => carregarCampos(arquivo, '0007', ['0008']), /não corresponde/);
  fs.writeFileSync(arquivo, texto + '\n- Pendência de revisão: Detalhe ausente.');
  assert.throws(() => carregarCampos(arquivo, '0007', ['0007']), /pendências/);
});
