const assert = require('node:assert/strict');
const test = require('node:test');
const { validarGrupoTexto } = require('./validador-anuncio.cjs');

function anuncio(especificacao, observacao = '') {
  return `SKU 101
TÍTULO
Produto 101
DESCRIÇÃO RESUMIDA
<p><strong>Produto 101</strong> para uso diário.</p>
DESCRIÇÃO LONGA
<h2>Produto 101</h2><p><strong>Produto 101</strong> com acabamento preto.</p>
ESPECIFICAÇÕES TÉCNICAS
<ul><li>${especificacao}</li></ul>
OBS
- Conferência do Codex: Variante verificada em https://fabricante.example/produto
${observacao}`;
}

test('bloqueia observações de cadastro nos campos copiáveis', () => {
  for (const trecho of [
    'Monovolt (115V/127V conforme cadastro)',
    'Preto (cadastrado comercialmente como Preto)',
    'Referência X (cadastrado&nbsp;também <strong>como Y</strong>)'
  ]) {
    const resultado = validarGrupoTexto(anuncio(trecho), ['101']);
    assert.equal(resultado.ok, false, trecho);
    assert.match(resultado.errors[0], /observação interna de cadastro.*ESPECIFICAÇÕES TÉCNICAS/);
  }
});

test('permite a divergência nos comentários e preserva referências comerciais válidas', () => {
  const resultado = validarGrupoTexto(anuncio(
    'Modelo comercialmente conhecido como X',
    '- Divergência: cadastro comercial cadastrado também como Y.'
  ), ['101']);
  assert.equal(resultado.ok, true);
});
