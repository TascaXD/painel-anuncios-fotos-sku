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

test('INTERSIG respeita o lote, a conclusão manual e a versão conferida', t => {
  const { sincronizar, executar } = require('./fila-intersig.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fila-site-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const id = require('node:crypto').randomUUID();
  const file = lote(root, id, '0007', 20);
  const job = JSON.parse(fs.readFileSync(path.join(root, id, 'pedido.json')));
  const ad = ['SKU 0007','TÍTULO','Teste','DESCRIÇÃO RESUMIDA','<p>Teste</p>',
    'DESCRIÇÃO LONGA','<p>Teste</p>','ESPECIFICAÇÕES TÉCNICAS','<ul><li>Teste</li></ul>',
    'OBS','- Conferência do Antigravity: https://example.org/item'].join('\n');
  fs.writeFileSync(file, ad);
  const sync = skus => sincronizar(root, id, skus, job);
  sync(['0007']);
  assert.deepEqual(executar(root, 'listar'), [id, '0007']);
  const [digest] = executar(root, 'ler', id, '0007');
  sync([]);
  assert.deepEqual(executar(root, 'ler', id, '0007'), ['pular']);
  sync(['0007']);
  fs.writeFileSync(file, ad.replace('Teste', 'Outro'));
  assert.throws(() => executar(root, 'concluir', id, '0007', digest), /mudou/);
  assert.deepEqual(sync(['0007']).done, []);
  fs.writeFileSync(file, ad);
  executar(root, 'concluir', id, '0007', digest);
  assert.deepEqual(sync(['0007']).done, ['0007']);
  assert.deepEqual(executar(root, 'listar'), [id]);
  assert.throws(() => executar(root, 'ler', 'outro', '0007'), /mudou/);
});
