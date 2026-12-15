const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { carregarCampos } = require('./painel-dados-site.cjs');

function salvar(file, data) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(data), { flag: 'wx' });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function recibo(root, id, sku) {
  return path.join(root, id, 'intersig-' + sku + '.json');
}

function sincronizar(root, id, visible, job) {
  const allowed = new Set(job.groups.flatMap(g => g.records.map(r => r.sku)));
  if (!Array.isArray(visible) || visible.some(s => typeof s !== 'string' || !allowed.has(s))) {
    throw new Error('Lista de produtos incompatível com o lote.');
  }
  const skus = [...new Set(visible)].filter(s => /^\d{1,64}$/.test(s));
  const done = skus.filter(s => fs.existsSync(recibo(root, id, s)));
  const completed = new Set(done);
  salvar(path.join(root, 'fila-intersig.json'), { id, skus: skus.filter(s => !completed.has(s)), time: Date.now() });
  return { done };
}

function executar(root, action, id, sku, hash) {
  const file = path.join(root, 'fila-intersig.json');
  if (!fs.existsSync(file)) throw new Error('Abra o lote no Painel de anúncios atualizado.');
  const fila = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!/^[a-f0-9-]{36}$/.test(fila.id) || Date.now() - fila.time > 120000) {
    throw new Error('Atualize a página do Painel de anúncios para sincronizar a fila.');
  }
  if (action === 'listar') return [fila.id, ...fila.skus];
  if (fila.id !== id) throw new Error('O lote aberto no painel mudou.');
  if (!/^\d{1,64}$/.test(sku)) throw new Error('SKU inválido.');
  const receipt = recibo(root, id, sku);
  if (!fila.skus.includes(sku) || fs.existsSync(receipt)) return ['pular'];
  const folder = path.join(root, id);
  const job = JSON.parse(fs.readFileSync(path.join(folder, 'pedido.json'), 'utf8'));
  const groups = job.groups.filter(g => g.records.some(r => r.sku === sku));
  if (groups.length !== 1 || !/^grupo-\d+\.txt$/.test(groups[0].file)) throw new Error('Grupo inválido.');
  const group = groups[0];
  const { campos } = carregarCampos(path.join(folder, group.file), sku, group.records.map(r => r.sku));
  const digest = createHash('sha256').update(JSON.stringify(campos)).digest('hex');
  if (action === 'ler') return [digest, ...campos];
  if (action !== 'concluir' || digest !== hash) throw new Error('O texto do painel mudou durante a conferência.');
  salvar(receipt, { sku, digest, time: Date.now() });
  return ['concluido'];
}

if (require.main === module) {
  try {
    const rows = executar(path.join(__dirname, 'Lotes de anúncios'), ...process.argv.slice(2));
    process.stdout.write(rows.map(value => Buffer.from(value).toString('base64')).join('\n'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { sincronizar, executar };
