const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { setTimeout: delay } = require('node:timers/promises');
const { createPanelHandler, lookupPublicSku } = require('./painel-local.cjs');
const { validarGrupoTexto } = require('./validador-anuncio.cjs');

const host = '127.0.0.1:4196';
const header = 'Handle,Title,Variant SKU,Variant Barcodes,Option1 Value,Option2 Value,Option3 Value';
const skus = ['101', '102', '103', '104', '105', '106'];

function call(handle, method, url, data) {
  const request = {
    method, url,
    headers: { host, origin: 'http://' + host, 'content-type': 'application/json', 'x-panel-token': 'teste' },
    async *[Symbol.asyncIterator]() { if (data) yield JSON.stringify(data); }
  };
  let status;
  let body;
  return handle(request, {
    writeHead(code) { status = code; },
    end(value) { body = JSON.parse(value); }
  }).then(() => ({ status, body }));
}

async function fixture(t, runCli = async () => ({ stderr: '' })) {
  const tempRoot = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(tempRoot, 'painel-regressao-'));
  t.after(async () => {
    assert.equal(path.dirname(root), tempRoot);
    assert.match(path.basename(root), /^painel-regressao-/);
    await fs.rm(root, { recursive: true, force: true });
  });
  const catalogPath = path.join(root, 'catalogo.csv');
  const outputFolder = path.join(root, 'pedidos');
  await fs.mkdir(outputFolder);
  const options = { catalogPath, outputFolder, runCli, openConversation() {}, token: 'teste', lookupSku: null };
  const handler = createPanelHandler(options);
  const api = (method, url, data) => call(handler, method, url, data);
  const writeCatalog = rows => fs.writeFile(catalogPath, [header, ...rows].join('\n'));
  await writeCatalog(skus.map(sku => 'produto-' + sku + ',Produto ' + sku + ',' + sku + ',000' + sku));
  return { api, options, outputFolder, writeCatalog };
}

async function confirmation(api, input = skus) {
  const { body } = await api('POST', '/preview', { skus: input });
  return { skus: input, approval: body.approval, attemptId: randomUUID() };
}

function ad(sku, marker = 'TÍTULO', obsHeader = 'OBS', reviewer = 'Conferência do Antigravity:') {
  const title = 'Produto ' + sku;
  return [
    'SKU ' + sku,
    marker + '\n' + title,
    'DESCRIÇÃO RESUMIDA\n<p>O <strong>' + title + '</strong> é um produto de teste.</p>',
    'DESCRIÇÃO LONGA\n<h2>' + title + '</h2><p>O <strong>' + title + '</strong> possui detalhes técnicos.</p>',
    'ESPECIFICAÇÕES TÉCNICAS\n<ul><li><strong>Modelo:</strong> ' + sku + '</li></ul>',
    obsHeader + '\n- ' + reviewer + ' https://fabricante.example/produto'
  ].join('\n\n');
}

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.events = {};
    this.dataset = {};
    this.textContent = '';
  }

  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(name, handler) { this.events[name] = handler; }
  setAttribute(name, value) { this[name] = value; }
}

async function browser(api, storage = {}, requests = []) {
  const html = await fs.readFile(path.join(__dirname, 'Painel-de-anuncios.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, new Element(id));
    return nodes.get(id);
  };
  const timers = [];
  const copied = [];
  const store = new Map(Object.entries({ 'syma-anuncios-ocultar-exemplo': '1', ...storage }));
  const fetch = async (url, settings) => {
    const method = settings.method || 'GET';
    const data = settings.body && JSON.parse(settings.body);
    requests.push({ method, url, data });
    const { status, body } = await api(method, url, data);
    return { ok: status < 400, status, json: async () => body };
  };
  vm.runInNewContext(scripts.at(-1)[1], {
    document: { querySelector: node, createElement: tag => new Element(tag) },
    navigator: { clipboard: { writeText: async text => copied.push(text) } },
    crypto: { randomUUID }, fetch, location: { protocol: 'http:' },
    localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) },
    setTimeout: callback => timers.push(callback), clearTimeout() {}
  });
  return { node, timers, store, copied };
}

async function eventually(predicate) {
  for (let i = 0; i < 120; i++) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail('O estado esperado do painel não apareceu.');
}

test('distingue Handles, deduplica variantes repetidas e lê o título em qualquer ordem', async t => {
  const { api, writeCatalog } = await fixture(t);
  const rows = [
    'duplo-a,Mesmo título,101,000101,Vermelho',
    'duplo-b,Mesmo título,101,000101,Vermelho',
    'unico,,102,000102,Azul',
    'unico,Título posterior,,,,,',
    'unico,Título posterior,102,000102,Azul'
  ];
  await writeCatalog(rows);
  const first = await api('POST', '/preview', { skus: ['101', '102'] });
  await writeCatalog([...rows].reverse());
  const second = await api('POST', '/preview', { skus: ['101', '102'] });
  assert.equal(first.body.records.length, 1);
  assert.deepEqual(first.body.records, second.body.records);
  assert.equal(first.body.records[0].title, 'Título posterior');
  assert.deepEqual(first.body.issues[0].candidates.map(row => row.handle), ['duplo-a', 'duplo-b']);
  assert.equal(second.body.issues[0].candidates.length, 2);
});

test('envia direto em 1 clique e exibe opções ambíguas quando houver pendências', async t => {
  let sends = 0;
  const { api, writeCatalog } = await fixture(t, async () => { sends++; return { stderr: '' }; });
  await writeCatalog(['alfa,Produto,101,000101', 'beta,Produto,101,000101', 'gama,Único,102,000102']);
  const front = await browser(api);
  front.node('#sku-input').value = '101\n102';
  await front.node('#sku-form').events.submit({ preventDefault() {} });
  assert.equal(sends, 1);
  const issue = front.node('#preview-records').children[0];
  assert.match(issue.children[0].children[0].textContent, /Handle: alfa/);
  assert.match(issue.children[0].children[1].textContent, /Handle: beta/);
  await eventually(() => front.timers.length === 1);
  assert.ok(front.store.get('syma-anuncios-lote'));
});

test('confirmação inválida é rejeitada e envios concorrentes reaproveitam o mesmo pedido', async t => {
  const cliCalls = [];
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const cliStarted = new Promise(resolve => { entered = resolve; });
  const { api, outputFolder } = await fixture(t, async prompt => {
    cliCalls.push(prompt);
    entered();
    await gate;
    return { stderr: 'could not resume' };
  });
  const approved = await confirmation(api);
  const bad = await api('POST', '/queue', { ...approved, approval: 'inválida' });
  assert.equal(bad.status, 409);
  assert.deepEqual(await fs.readdir(outputFolder), []);
  const first = api('POST', '/queue', approved);
  const second = api('POST', '/queue', approved);
  try {
    await cliStarted;
    assert.equal(cliCalls.length, 1);
    assert.deepEqual(await fs.readdir(outputFolder), [approved.attemptId]);
    assert.equal((await api('GET', '/result/' + approved.attemptId)).body.dispatch.state, 'dispatching');
  } finally {
    release();
  }
  const results = await Promise.all([first, second]);
  assert.deepEqual(results.map(response => response.body.id), [approved.attemptId, approved.attemptId]);
  assert.equal(results[0].body.dispatch.warning, true);
  await api('POST', '/queue', approved);
  assert.equal(cliCalls.length, 1);
  const newAttempt = { ...approved, attemptId: randomUUID() };
  assert.equal((await api('POST', '/queue', newAttempt)).body.id, newAttempt.attemptId);
  assert.equal(cliCalls.length, 2);
});

for (const [description, failure, state] of [
  ['falha explícita', { code: 1 }, 'failed'],
  ['timeout após possível envio', { code: 'ETIMEDOUT', killed: true }, 'uncertain']
]) {
  test(description + ' mantém o pedido e recupera a mesma tentativa após reiniciar', async t => {
    let executions = 0;
    const { api, options } = await fixture(t, async () => {
      executions++;
      throw Object.assign(new Error(description), failure);
    });
    const approved = await confirmation(api);
    const sent = await api('POST', '/queue', approved);
    assert.equal(sent.body.id, approved.attemptId);
    assert.equal(sent.body.dispatch.state, state);
    const reopened = createPanelHandler(options);
    const byId = await call(reopened, 'GET', '/result/' + approved.attemptId);
    assert.equal(byId.body.dispatch.state, state);
    assert.match(byId.body.dispatch.prompt, /pedido\.json/);
    assert.match(byId.body.dispatch.prompt, new RegExp(approved.attemptId));
    assert.equal((await call(reopened, 'POST', '/queue', approved)).body.id, approved.attemptId);
    assert.equal(executions, 1);
    const front = await browser((method, url, data) => call(reopened, method, url, data), { 'syma-anuncios-lote': approved.attemptId });
    await eventually(() => front.node('#manual-send').hidden === false);
    assert.equal(front.node('#reset-tracking').hidden, false);
    await front.node('#copy-request').events.click();
    assert.equal(front.copied[0], byId.body.dispatch.prompt);
  });
}

for (const issue of ['marcador errado', 'SKU divergente']) {
  test(issue + ' no segundo TXT preserva o primeiro grupo e retoma sem duplicar', async t => {
    const { api, outputFolder } = await fixture(t);
    const approved = await confirmation(api);
    const { body } = await api('POST', '/queue', approved);
    const folder = path.join(outputFolder, body.id);
    const groupFile = path.join(folder, 'grupo-0002.txt');
    await fs.writeFile(path.join(folder, 'grupo-0001.txt'), skus.slice(0, 3).map(sku => ad(sku)).join('\r\n\r\n'));
    const bad = issue === 'marcador errado' ? ad('104', 'MARCADOR ERRADO') : ad('999');
    await fs.writeFile(groupFile, [bad, ad('105'), ad('106')].join('\n\n'));
    const requests = [];
    const front = await browser(api, { 'syma-anuncios-lote': body.id }, requests);
    await eventually(() => front.node('#message').textContent.includes('grupo-0002.txt'));
    assert.match(front.node('#message').textContent, /104/);
    assert.match(front.node('#batch-summary').textContent, /^1\/2 grupos recebidos · 3 liberados/);
    assert.equal(front.node('#products').children.length, 3);
    await fs.writeFile(groupFile, skus.slice(3).map(sku => ad(sku)).join('\n\n'));
    front.timers.shift()();
    await eventually(() => front.node('#batch-summary').textContent.startsWith('2/2 grupos recebidos'));
    assert.equal(front.node('#products').children.length, 6);
    assert.ok(requests.at(-1).url.endsWith('?from=1'));
    assert.equal(front.node('#sku-input').disabled, false);
  });
}

test('pedido inexistente oferece limpeza e falha temporária preserva a retomada', async t => {
  const { api } = await fixture(t);
  const stale = randomUUID();
  const missing = await api('GET', '/result/' + stale);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'ORDER_NOT_FOUND');
  const obsolete = await browser(api, { 'syma-anuncios-lote': stale });
  await eventually(() => obsolete.node('#reset-tracking').hidden === false);
  assert.equal(obsolete.timers.length, 0);
  obsolete.node('#reset-tracking').events.click();
  assert.equal(obsolete.node('#sku-input').disabled, false);
  assert.equal(obsolete.store.has('syma-anuncios-lote'), false);

  const approved = await confirmation(api);
  const { body } = await api('POST', '/queue', approved);
  let first = true;
  const recover = await browser((...args) => {
    if (first) {
      first = false;
      throw new Error('Falha temporária');
    }
    return api(...args);
  }, { 'syma-anuncios-lote': body.id });
  await eventually(() => recover.timers.length === 1);
  assert.equal(recover.store.get('syma-anuncios-lote'), body.id);
  assert.equal(recover.node('#sku-input').disabled, true);
  recover.timers.shift()();
  await eventually(() => recover.node('#batch-summary').textContent.startsWith('0/2 grupos recebidos'));
});

test('perda da resposta HTTP reutiliza a confirmação persistida ao recarregar', async t => {
  let sends = 0;
  const { api } = await fixture(t, async () => { sends++; return { stderr: '' }; });
  const opened = await browser(async (method, url, data) => {
    const answer = await api(method, url, data);
    if (url === '/queue') throw new Error('Resposta perdida');
    return answer;
  });
  opened.node('#sku-input').value = '101';
  await opened.node('#sku-form').events.submit({ preventDefault() {} });
  await opened.node('#queue-button').events.click();
  const saved = opened.store.get('syma-anuncios-envio');
  const requests = [];
  const returned = await browser(api, { 'syma-anuncios-envio': saved }, requests);
  await eventually(() => returned.timers.length === 1);
  assert.equal(requests[0].data.attemptId, JSON.parse(saved).attemptId);
  assert.equal(returned.store.get('syma-anuncios-lote'), JSON.parse(saved).attemptId);
  assert.equal(sends, 1);
});

test('resume um lote misto com anúncio liberado, pendência de revisão e título acima do limite', async t => {
  const { api, outputFolder } = await fixture(t);
  const input = skus.slice(0, 3);
  const approved = await confirmation(api, input);
  const { body } = await api('POST', '/queue', approved);
  const titles = ['A'.repeat(65), 'B'.repeat(66), 'Produto 103'];
  const group = input.map((sku, index) => ad(sku).replace('Produto ' + sku, titles[index]));
  group[2] += '\n- Pendência de revisão: confirmar modelo';
  await fs.writeFile(path.join(outputFolder, body.id, 'grupo-0001.txt'), group.join('\n\n'));
  const front = await browser(api, { 'syma-anuncios-lote': body.id });
  await eventually(() => front.node('#products').children.length === 3);
  const [accepted, overflow, pending] = front.node('#products').children.map(card =>
    card.children.filter(row => row.className === 'field'));
  const copyButton = row => row.children[0].children.find(child => child.tag === 'button');
  assert.ok(accepted.every(row => !copyButton(row).disabled));
  assert.equal(copyButton(overflow[0]).disabled, true);
  assert.match(overflow[0].children[1].textContent, /66 caracteres.*até 65/);
  assert.ok(overflow.slice(1).every(row => !copyButton(row).disabled));
  assert.ok(pending.every(row => copyButton(row).disabled));
  await copyButton(accepted[0]).events.click();
  assert.deepEqual(front.copied, [titles[0]]);
  assert.equal(front.node('#batch-summary').textContent,
    '1/1 grupos recebidos · 1 liberado · 1 pendente de revisão · 1 com ajuste no título');
});

const validationOrder = process.env.PAINEL_LOTE_VALIDACAO;
test('validação local do CSV e do lote já existente, sem despacho', {
  skip: validationOrder ? false : 'Defina PAINEL_LOTE_VALIDACAO com o ID de um lote existente para executar o piloto.'
}, async () => {
  const handle = createPanelHandler({ token: 'teste', runCli: () => assert.fail('O despacho real é proibido neste teste.') });
  const api = (method, url, data) => call(handle, method, url, data);
  const duplicates = ['55733', '55673', '55657', '55645', '55639', '55641', '55653', '55734'];
  const { body: preview } = await api('POST', '/preview', { skus: duplicates });
  assert.deepEqual(preview.records, []);
  assert.deepEqual(preview.issues.map(issue => issue.sku), duplicates);
  assert.ok(preview.issues.every(issue => new Set(issue.candidates.map(item => item.handle)).size > 1));
  const { body: existing } = await api('GET', '/result/' + validationOrder);
  assert.equal(existing.total, 8);
  assert.equal(existing.batches.length, 8);
  const front = await browser(api, { 'syma-anuncios-ultimo-lote': validationOrder });
  await eventually(() => front.node('#batch-summary').textContent.startsWith('8/8 grupos recebidos'));
  assert.match(front.node('#batch-summary').textContent,
    /^8\/8 grupos recebidos · 16 liberados · 10 pendentes de revisão(?: · \d+ SKU\(s\) com pendência no CSV)?$/);
  const cards = front.node('#products').children;
  const copyButtons = card => card.children.filter(row => row.className === 'field')
    .map(row => row.children[0].children.find(child => child.tag === 'button'));
  assert.equal(cards.length, 26);
  assert.equal(cards.filter(card => copyButtons(card).every(button => !button.disabled)).length, 16);
  assert.equal(cards.filter(card => copyButtons(card).every(button => button.disabled)).length, 10);
  assert.ok(cards.every(card => copyButtons(card).length === 4));
});

test('validador-anuncio aprova formato novo/legado e bloqueia título longo, Syma e garantia', () => {
  const okNovo = validarGrupoTexto(ad('101'), ['101']);
  assert.equal(okNovo.ok, true);
  assert.equal(okNovo.errors.length, 0);

  const okLegado = validarGrupoTexto(ad('102', 'TÍTULO', 'OBS DO GEMINI', 'Conferência do Codex:'), ['102']);
  assert.equal(okLegado.ok, true);

  const longo = validarGrupoTexto(ad('103').replace(/Produto 103/g, 'X'.repeat(66)), ['103']);
  assert.equal(longo.ok, false);
  assert.match(longo.errors[0], /66 caracteres/);

  const comSyma = validarGrupoTexto(ad('104').replace('é um produto de teste', 'vendido pela Syma'), ['104']);
  assert.equal(comSyma.ok, false);
  assert.match(comSyma.errors[0], /Syma/);

  const comGarantia = validarGrupoTexto(ad('105').replace('detalhes técnicos', 'garantia de 1 ano'), ['105']);
  assert.equal(comGarantia.ok, false);
  assert.match(comGarantia.errors[0], /garantia/);

  const semSync = validarGrupoTexto(ad('106').replace('<h2>Produto 106</h2>', '<h2>Outro Título</h2>'), ['106']);
  assert.equal(semSync.ok, true);
  assert.match(semSync.warnings[0], /<h2>/);
});

test('botão Concluído remove o card e pedido com 50 SKUs divide em grupos de 3 a 5 no modo Antigravity', async t => {
  const manySkus = Array.from({ length: 50 }, (_, i) => String(5000 + i));
  const { api, outputFolder, writeCatalog } = await fixture(t, null);
  await writeCatalog(manySkus.map(sku => 'prod-' + sku + ',Produto ' + sku + ',' + sku + ',000' + sku));
  const { body: preview } = await api('POST', '/preview', { skus: manySkus });
  assert.equal(preview.records.length, 50);

  const attemptId = randomUUID();
  const queued = await api('POST', '/queue', { skus: manySkus, approval: preview.approval, attemptId });
  assert.equal(queued.status, 202);
  assert.equal(queued.body.dispatch.state, 'ready');
  assert.match(queued.body.dispatch.prompt, /pedido\.json/);

  const pedido = JSON.parse(await fs.readFile(path.join(outputFolder, attemptId, 'pedido.json'), 'utf8'));
  assert.ok(pedido.groups.length > 10);
  assert.ok(pedido.groups.every(g => g.records.length >= 3 && g.records.length <= 5));
  assert.equal(pedido.groups.reduce((sum, g) => sum + g.records.length, 0), 50);

  await fs.writeFile(
    path.join(outputFolder, attemptId, 'grupo-0001.txt'),
    pedido.groups[0].records.map(r => ad(r.sku)).join('\n\n')
  );
  const front = await browser(api, { 'syma-anuncios-lote': attemptId });
  await eventually(() => front.node('#products').children.length === 3);
  const firstCard = front.node('#products').children[0];
  const doneButton = firstCard.children[0].children.find(child => child.className === 'done-btn');
  doneButton.events.click();
  assert.equal(front.node('#products').children.length, 2);
});

test('M1: placeholder Aguardando confirmação exige Pendência de revisão e avisa quando tudo está preenchido', async t => {
  const { api, outputFolder } = await fixture(t);
  const input = skus.slice(0, 3);
  const approved = await confirmation(api, input);
  const { body } = await api('POST', '/queue', approved);

  const semPendencia = ad('101').replace('é um produto de teste.', 'Aguardando confirmação.');
  const comPendencia = ad('102').replace('é um produto de teste.', 'Aguardando confirmação.') + '\n- Pendência de revisão: confirmar cor';
  const pendenciaPreenchida = ad('103') + '\n- Pendência de revisão: checar detalhe';

  assert.equal(validarGrupoTexto(semPendencia, ['101']).ok, false);
  assert.match(validarGrupoTexto(semPendencia, ['101']).errors[0], /Aguardando confirmação/);

  const resPend = validarGrupoTexto(comPendencia, ['102']);
  assert.equal(resPend.ok, true);
  assert.equal(resPend.results[0].pending, true);

  const resAviso = validarGrupoTexto(pendenciaPreenchida, ['103']);
  assert.equal(resAviso.ok, true);
  assert.match(resAviso.warnings[0], /todos os campos estão preenchidos/);

  await fs.writeFile(path.join(outputFolder, body.id, 'grupo-0001.txt'), [semPendencia, comPendencia, pendenciaPreenchida].join('\n\n'));
  const front = await browser(api, { 'syma-anuncios-lote': body.id });
  await eventually(() => front.node('#products').children.length === 3);
  const copyButtons = card => card.children.filter(row => row.className === 'field')
    .map(row => row.children[0].children.find(child => child.tag === 'button'));
  const cards = front.node('#products').children;
  assert.ok(copyButtons(cards[0]).every(btn => btn.disabled));
  assert.ok(copyButtons(cards[1]).every(btn => btn.disabled));
  assert.ok(copyButtons(cards[2]).every(btn => btn.disabled));
});

test('M2: UI consome validation do servidor e bloqueia cópia quando spec não tem ul', async t => {
  const { api, outputFolder } = await fixture(t);
  const input = ['101'];
  const approved = await confirmation(api, input);
  const { body } = await api('POST', '/queue', approved);

  const semUl = ad('101').replace('<ul><li><strong>Modelo:</strong> 101</li></ul>', '<p>Modelo: 101</p>');
  await fs.writeFile(path.join(outputFolder, body.id, 'grupo-0001.txt'), semUl);

  const { body: result } = await api('GET', '/result/' + body.id);
  assert.equal(result.batches[0].validation.ok, false);

  const front = await browser(api, { 'syma-anuncios-lote': body.id });
  await eventually(() => front.node('#products').children.length === 1);
  const card = front.node('#products').children[0];
  const copyButtons = card.children.filter(row => row.className === 'field')
    .map(row => row.children[0].children.find(child => child.tag === 'button'));
  assert.equal(card.dataset.copyState, 'pending');
  assert.ok(copyButtons.every(btn => btn.disabled));
});

test('M3: bloqueia HTML proibido, atributos de evento, javascript: e URLs no corpo, mantendo exemplos do Fluxo válidos', async () => {
  const payloads = [
    ['script', ad('101').replace('detalhes técnicos.', '<script>alert(1)</script>')],
    ['a', ad('101').replace('detalhes técnicos.', '<a href="https://x.com">link</a>')],
    ['img', ad('101').replace('detalhes técnicos.', '<img src="x" onerror="alert(1)">')],
    ['iframe', ad('101').replace('detalhes técnicos.', '<iframe src="x"></iframe>')],
    ['onclick', ad('101').replace('<p>O <strong>', '<p onclick="x()">O <strong>')],
    ['javascript:', ad('101').replace('detalhes técnicos.', 'javascript:alert(1)')],
    ['url no corpo', ad('101').replace('detalhes técnicos.', 'veja https://exemplo.com/a')]
  ];
  for (const [label, sample] of payloads) {
    const res = validarGrupoTexto(sample, ['101']);
    assert.equal(res.ok, false, 'Esperava falha para ' + label);
  }

  const fluxo = await fs.readFile(path.join(__dirname, 'Fluxo-de-anuncios.md'), 'utf8');
  const blocoExemplo = fluxo.match(/## 4\. Exemplos de Referência do Padrão Aprovado[\s\S]*?```text\r?\n([\s\S]*?)```/);
  assert.ok(blocoExemplo, 'Bloco de exemplos não encontrado em Fluxo-de-anuncios.md');
  const validacaoExemplos = validarGrupoTexto(blocoExemplo[1], ['58547', '58532']);
  assert.equal(validacaoExemplos.ok, true);
  assert.deepEqual(validacaoExemplos.errors, []);
});

test('M4: CSV sem coluna obrigatória retorna erro 400 claro', async t => {
  const badHeader = 'Handle,Title,Variant SKU,Variant Barcode,Option1 Value,Option2 Value,Option3 Value';
  const tempRoot = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(tempRoot, 'painel-csv-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const badCsv = path.join(root, 'bad.csv');
  await fs.writeFile(badCsv, badHeader + '\nprod-1,Produto 1,101,000101,,,\n');
  const handler = createPanelHandler({ catalogPath: badCsv, outputFolder: root, token: 'teste' });
  const res = await call(handler, 'POST', '/preview', { skus: ['101'] });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /Variant Barcodes/);
});

test('B1 e B2: bloqueia garantias e unicode invisível, preserva garantem e exige URL https válida na conferência', () => {
  assert.equal(validarGrupoTexto(ad('101').replace('detalhes técnicos', 'garantias estendidas'), ['101']).ok, false);
  assert.equal(validarGrupoTexto(ad('101').replace('detalhes técnicos', 'gara\u200Bntia oficial'), ['101']).ok, false);
  assert.equal(validarGrupoTexto(ad('101').replace('detalhes técnicos', 'Sy\u200Bma'), ['101']).ok, false);
  assert.equal(validarGrupoTexto(ad('101').replace('detalhes técnicos', 'recursos que garantem desempenho'), ['101']).ok, true);

  assert.equal(validarGrupoTexto(ad('101').replace('https://fabricante.example/produto', 'https://a'), ['101']).ok, false);
  assert.equal(validarGrupoTexto(ad('101').replace('https://fabricante.example/produto', 'ok https://'), ['101']).ok, false);
  assert.equal(validarGrupoTexto(ad('101'), ['101']).ok, true);
});

test('B4: Concluído persiste no localStorage e não reaparece ao recarregar', async t => {
  const { api, outputFolder } = await fixture(t);
  const input = skus.slice(0, 3);
  const approved = await confirmation(api, input);
  const { body } = await api('POST', '/queue', approved);
  await fs.writeFile(path.join(outputFolder, body.id, 'grupo-0001.txt'), input.map(s => ad(s)).join('\n\n'));

  const sharedStore = { 'syma-anuncios-lote': body.id };
  const firstOpen = await browser(api, sharedStore);
  await eventually(() => firstOpen.node('#products').children.length === 3);
  const doneButton = firstOpen.node('#products').children[0].children[0].children.find(child => child.className === 'done-btn');
  doneButton.events.click();
  assert.equal(firstOpen.node('#products').children.length, 2);

  const persisted = Object.fromEntries(firstOpen.store.entries());
  const reopened = await browser(api, persisted);
  await eventually(() => reopened.node('#batch-summary').textContent.startsWith('1/1 grupos recebidos'));
  assert.equal(reopened.node('#products').children.length, 2);
});

test('B6: trata body null como 400, payload > 2MB como 413 e /health?x=1 como 200', async t => {
  const { api } = await fixture(t);
  const handler = createPanelHandler({ token: 'teste' });

  let status400;
  await handler({
    method: 'POST', url: '/preview',
    headers: { host, origin: 'http://' + host, 'content-type': 'application/json', 'x-panel-token': 'teste' },
    async *[Symbol.asyncIterator]() { yield 'null'; }
  }, { writeHead(c) { status400 = c; }, end() {} });
  assert.equal(status400, 400);

  let status413;
  await handler({
    method: 'POST', url: '/preview',
    headers: { host, origin: 'http://' + host, 'content-type': 'application/json', 'x-panel-token': 'teste' },
    async *[Symbol.asyncIterator]() { yield 'x'.repeat(2_000_005); }
  }, { writeHead(c) { status413 = c; }, end() {} });
  assert.equal(status413, 413);

  const health = await api('GET', '/health?x=1');
  assert.equal(health.status, 200);
  assert.equal(health.body.app, 'painel-anuncios-syma');
});

function mockJsonResponse(data, { status = 200, contentType = 'application/json' } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: name => name.toLowerCase() === 'content-type' ? contentType : null },
    async text() { return JSON.stringify(data); }
  };
}

test('fallback público da loja resolve SKU ausente no CSV, detecta ambiguidade e trata falha sem quebrar o lote', async t => {
  const { options, outputFolder } = await fixture(t, null);
  const fetchMock = async url => {
    if (url.includes('q=9991')) {
      return mockJsonResponse({ resources: { results: { products: [{ handle: 'cooler-9991' }] } } });
    }
    if (url.endsWith('/products/cooler-9991.js')) {
      return mockJsonResponse({
        handle: 'cooler-9991',
        title: ' Cooler Round5 Jetta 9991 ',
        variants: [{ id: 1, sku: '9991', barcode: '7890000009991', public_title: 'Preto' }]
      }, { contentType: 'text/javascript' });
    }
    if (url.includes('q=9992')) {
      return mockJsonResponse({ resources: { results: { products: [{ handle: 'dup-a' }, { handle: 'dup-b' }] } } });
    }
    if (url.endsWith('/products/dup-a.js')) {
      return mockJsonResponse({ handle: 'dup-a', title: 'Produto A', variants: [{ id: 11, sku: '9992', barcode: '', public_title: 'Default Title' }] });
    }
    if (url.endsWith('/products/dup-b.js')) {
      return mockJsonResponse({ handle: 'dup-b', title: 'Produto B', variants: [{ id: 12, sku: '9992', barcode: '', public_title: 'Default Title' }] });
    }
    if (url.includes('q=9993')) {
      return mockJsonResponse({ resources: { results: { products: [] } } });
    }
    if (url.includes('q=9994')) {
      return mockJsonResponse({}, { status: 503 });
    }
    return mockJsonResponse({}, { status: 404 });
  };

  const handler = createPanelHandler({
    ...options,
    lookupSku: sku => lookupPublicSku(sku, { fetchImpl: fetchMock })
  });
  const api = (method, url, data) => call(handler, method, url, data);
  const input = ['101', '9991', '9992', '9993', '9994'];
  const preview = await api('POST', '/preview', { skus: input });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.records.map(r => r.sku), ['101', '9991']);
  assert.equal(preview.body.records[1].source, 'syma-publico');
  assert.equal(preview.body.records[1].title, 'Cooler Round5 Jetta 9991');
  assert.equal(preview.body.records[1].barcode, '7890000009991');
  assert.deepEqual(preview.body.records[1].options, ['Preto']);

  const bySku = Object.fromEntries(preview.body.issues.map(i => [i.sku, i]));
  assert.equal(bySku['9992'].reason, 'Mais de uma variante encontrada na loja');
  assert.equal(bySku['9992'].candidates.length, 2);
  assert.equal(bySku['9993'].reason, 'Não encontrado no CSV nem na loja');
  assert.equal(bySku['9994'].reason, 'Não encontrado no CSV (consulta à loja falhou)');

  const attemptId = randomUUID();
  const queued = await api('POST', '/queue', { skus: input, approval: preview.body.approval, attemptId });
  assert.equal(queued.status, 202);
  const job = JSON.parse(await fs.readFile(path.join(outputFolder, attemptId, 'pedido.json'), 'utf8'));
  assert.equal(job.total, 2);
  assert.equal(job.groups[0].records[1].source, 'syma-publico');
});
