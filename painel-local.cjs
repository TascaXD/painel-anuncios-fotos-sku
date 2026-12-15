const http = require('node:http');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { validarGrupoTexto } = require('./validador-anuncio.cjs');

const port = 4196;
const origin = 'http://127.0.0.1:' + port;
const auth = randomBytes(32).toString('hex');
const defaultOutputFolder = path.join(__dirname, 'Lotes de anúncios');
const defaultCatalogPath = path.join(__dirname, 'Catalogo-Shopify-completo.csv');
const opera = 'C:\\Users\\Master\\AppData\\Local\\Programs\\Opera GX\\opera.exe';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const browserHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
};

function csvRows(source) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"' && quoted && source[i + 1] === '"') {
      field += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && char === ',') {
      row.push(field);
      field = '';
    } else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && source[i + 1] === '\n') i++;
      rows.push([...row, field]);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (row.length || field) rows.push([...row, field]);
  return rows;
}

const REQUIRED_CSV_COLUMNS = ['Handle', 'Title', 'Option1 Value', 'Option2 Value', 'Option3 Value', 'Variant SKU', 'Variant Barcodes'];

async function catalogRecords(skus, catalogPath) {
  const csv = await fsp.readFile(catalogPath, 'utf8');
  const [header, ...rows] = csvRows(csv.replace(/^\uFEFF/, ''));
  if (!header) {
    throw Object.assign(new Error('CSV inválido: cabeçalho ausente.'), { status: 400 });
  }
  const index = Object.fromEntries(header.map((column, i) => [column.trim(), i]));
  const missing = REQUIRED_CSV_COLUMNS.filter(col => !(col in index));
  if (missing.length > 0) {
    throw Object.assign(new Error('CSV inválido: coluna(s) obrigatória(s) ausente(s): ' + missing.join(', ') + '.'), { status: 400 });
  }
  const names = new Map();
  for (const row of rows) {
    const handle = row[index.Handle]?.trim();
    const title = row[index.Title]?.trim();
    if (handle && title) names.set(handle, title);
  }
  const records = new Map(skus.map(sku => [sku, new Map()]));
  for (const row of rows) {
    const sku = row[index['Variant SKU']]?.trim();
    if (!records.has(sku)) continue;
    const handle = row[index.Handle]?.trim() || '';
    const barcode = row[index['Variant Barcodes']]?.trim() || '';
    const variant = [1, 2, 3].map(i => {
      const value = row[index['Option' + i + ' Value']]?.trim();
      return value && value !== 'Default Title' ? value : '';
    });
    const options = variant.filter(Boolean);
    const record = { sku, handle, title: names.get(handle) || row[index.Title]?.trim() || '', barcode, options };
    records.get(sku).set(JSON.stringify([handle, barcode, variant]), record);
  }
  const found = [], issues = [];
  for (const sku of skus) {
    const matches = [...records.get(sku).values()];
    if (matches.length > 1) {
      issues.push({ sku, reason: 'Mais de um produto ou variante no CSV', candidates: matches });
    } else if (matches[0]?.title) {
      found.push(matches[0]);
    } else {
      issues.push({ sku, reason: matches.length ? 'Título não informado no CSV' : 'Não encontrado no CSV' });
    }
  }
  return { records: found, issues };
}

function makeGroups(records) {
  const groups = [];
  for (let offset = 0; offset < records.length;) {
    const remaining = records.length - offset;
    const size = remaining <= 5 ? remaining : 3;
    groups.push(records.slice(offset, offset + size));
    offset += size;
  }
  return groups;
}

function groupFilename(index) {
  return 'grupo-' + String(index + 1).padStart(4, '0') + '.txt';
}

function promptFor(folder) {
  return 'Processar pedido do Painel de anúncios seguindo Fluxo-de-anuncios.md: ' + path.join(folder, 'pedido.json');
}

function reply(res, status, data) {
  res.writeHead(status, { ...browserHeaders, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) {
      throw Object.assign(new Error('A lista excede a capacidade do catálogo local.'), { status: 413 });
    }
  }
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw Object.assign(new Error('Corpo JSON inválido.'), { status: 400 });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw Object.assign(new Error('Corpo JSON inválido.'), { status: 400 });
  }
  return parsed;
}

async function readJob(folder) {
  try {
    return JSON.parse(await fsp.readFile(path.join(folder, 'pedido.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function saveJob(folder, job) {
  const temporary = path.join(folder, randomUUID() + '.tmp');
  await fsp.writeFile(temporary, JSON.stringify(job, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  try {
    await fsp.rename(temporary, path.join(folder, 'pedido.json'));
  } finally {
    await fsp.rm(temporary, { force: true });
  }
}

function sameSubmission(first, second) {
  return first?.approval === second.approval && JSON.stringify(first.skus) === JSON.stringify(second.skus);
}

function dispatchInfo(job, folder, inProgress) {
  const dispatch = job.dispatch;
  if (!dispatch) return { state: 'ready', prompt: promptFor(folder) };
  const state = dispatch.state === 'dispatching' && !inProgress ? 'uncertain' : dispatch.state;
  const includePrompt = state === 'ready' || state === 'failed' || state === 'uncertain';
  return { ...dispatch, state, ...(includePrompt ? { prompt: promptFor(folder) } : {}) };
}

async function submitJob(panel, id, submission) {
  const folder = path.join(panel.outputFolder, id);
  const existing = await readJob(folder);
  if (existing) {
    if (!sameSubmission(existing.submission, submission)) {
      return { status: 409, data: { error: 'Esta tentativa pertence a outra confirmação.' } };
    }
    return { status: 200, data: { id, dispatch: dispatchInfo(existing, folder, false) } };
  }

  const catalog = await catalogRecords(submission.skus, panel.catalogPath);
  if (submission.approval !== fingerprint(catalog)) {
    return { status: 409, data: { error: 'O catálogo mudou. Confira o lote novamente antes de enviar.' } };
  }
  if (!catalog.records.length) return { status: 400, data: { error: 'Nenhum SKU localizado no catálogo.' } };
  const groups = makeGroups(catalog.records).map((records, index) => ({
    file: groupFilename(index), records
  }));
  const job = { id, total: catalog.records.length, issues: catalog.issues, groups, submission, dispatch: { state: panel.runCli ? 'dispatching' : 'ready' } };
  await fsp.mkdir(folder, { recursive: true });
  await saveJob(folder, job);

  if (panel.runCli) {
    try {
      const queued = await panel.runCli(promptFor(folder));
      job.dispatch = { state: 'queued', warning: /failed to resume|could not resume/i.test(queued.stderr) };
    } catch (error) {
      const uncertain = error.killed || error.signal || error.code === 'ETIMEDOUT' || /Queued message/i.test(error.stdout);
      job.dispatch = { state: uncertain ? 'uncertain' : 'failed' };
    }
    if (job.dispatch.state !== 'failed' && panel.openConversation) {
      try {
        panel.openConversation();
      } catch {
        job.dispatch.warning = true;
      }
    }
    try {
      await saveJob(folder, job);
    } catch {
      return { status: 200, data: { id, dispatch: dispatchInfo({ dispatch: { state: 'uncertain' } }, folder, false) } };
    }
  }
  const accepted = job.dispatch.state === 'ready' || job.dispatch.state === 'queued';
  return { status: accepted ? 202 : 200, data: { id, dispatch: dispatchInfo(job, folder, false) } };
}

function fingerprint(catalog) {
  return createHash('sha256').update(JSON.stringify(catalog)).digest('hex');
}

function createPanelHandler({
  catalogPath = defaultCatalogPath, outputFolder = defaultOutputFolder, runCli = null,
  openConversation = null, token = auth
} = {}) {
  const panel = { catalogPath, outputFolder, runCli, openConversation, token, submissions: new Map() };
  return (req, res) => handle(req, res, panel);
}

async function handle(req, res, panel) {
  if (req.headers.host !== '127.0.0.1:' + port) return reply(res, 403, { error: 'Endereço inválido.' });
  const pathname = new URL(req.url || '/', origin).pathname;
  if (req.method === 'GET' && pathname === '/') {
    const html = await fsp.readFile(path.join(__dirname, 'Painel-de-anuncios.html'), 'utf8');
    res.writeHead(200, { ...browserHeaders, 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html.replace('__TOKEN_LOCAL__', panel.token));
  }
  if (req.method === 'GET' && pathname === '/extensao/syma-logo.webp') {
    const logo = await fsp.readFile(path.join(__dirname, 'extensao', 'syma-logo.webp'));
    res.writeHead(200, { ...browserHeaders, 'Content-Type': 'image/webp' });
    return res.end(logo);
  }
  if (req.method === 'GET' && pathname === '/health') {
    return reply(res, 200, { app: 'painel-anuncios-syma' });
  }
  if (req.headers['x-panel-token'] !== panel.token) return reply(res, 403, { error: 'Reabra o painel pelo atalho.' });
  if (req.method === 'POST' && pathname === '/intersig') {
    if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json'))
      return reply(res, 403, { error: 'Origem inválida.' });
    const { id, skus } = await readBody(req);
    const job = uuid.test(id) && await readJob(path.join(panel.outputFolder, id));
    if (!job) return reply(res, 404, { error: 'Lote indisponível.' });
    return reply(res, 200, require('./fila-intersig.cjs').sincronizar(panel.outputFolder, id, skus, job));
  }
  if (req.method === 'POST' && pathname === '/open-chat' && req.headers.origin === origin) {
    if (panel.openConversation) panel.openConversation();
    return reply(res, 200, {});
  }
  if (req.method === 'POST' && (pathname === '/preview' || pathname === '/queue')) {
    if (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json')) {
      return reply(res, 403, { error: 'Origem inválida.' });
    }
    try {
      const { skus, approval, attemptId } = await readBody(req);
      if (!Array.isArray(skus) || skus.length < 1 ||
          new Set(skus).size !== skus.length ||
          skus.some(sku => typeof sku !== 'string' || !/^[A-Za-z0-9._/-]{1,64}$/.test(sku))) {
        return reply(res, 400, { error: 'Informe SKUs válidos, sem repetir.' });
      }
      if (pathname === '/preview') {
        const catalog = await catalogRecords(skus, panel.catalogPath);
        return reply(res, 200, { ...catalog, approval: fingerprint(catalog) });
      }
      if (typeof attemptId !== 'string' || !uuid.test(attemptId) || typeof approval !== 'string') {
        return reply(res, 400, { error: 'Confirmação do lote inválida.' });
      }
      const submission = { skus, approval };
      const active = panel.submissions.get(attemptId);
      if (active) {
        if (!sameSubmission(active.submission, submission)) {
          return reply(res, 409, { error: 'Esta tentativa pertence a outra confirmação.' });
        }
        const result = await active.promise;
        return reply(res, result.status, result.data);
      }
      const promise = submitJob(panel, attemptId, submission);
      panel.submissions.set(attemptId, { submission, promise });
      try {
        const result = await promise;
        return reply(res, result.status, result.data);
      } finally {
        panel.submissions.delete(attemptId);
      }
    } catch (error) {
      if (error.status) return reply(res, error.status, { error: error.message });
      throw error;
    }
  }
  const result = /^\/result\/([^?]+)(?:\?from=(\d+))?$/.exec(req.url || '');
  if (req.method === 'GET' && result) {
    const id = result[1];
    const missing = { code: 'ORDER_NOT_FOUND', error: 'O pedido salvo não existe. Limpe o vínculo local para iniciar outro lote.' };
    if (!uuid.test(id)) return reply(res, 404, missing);
    const folder = path.join(panel.outputFolder, id);
    const from = Number(result[2] || 0);
    const job = await readJob(folder);
    if (!job) return reply(res, 404, missing);
    if (!Number.isSafeInteger(from) || from > job.groups.length) return reply(res, 400, { error: 'Posição inválida.' });
    const batches = [];
    let cursor = from;
    let blocked = null;
    while (cursor < job.groups.length && batches.length < 20) {
      const group = job.groups[cursor];
      const file = groupFilename(cursor);
      try {
        const text = await fsp.readFile(path.join(folder, file), 'utf8');
        const expected = group.records.map(record => record.sku);
        const validation = validarGrupoTexto(text, expected);
        if (validation.structureError) {
          blocked = { file, message: validation.structureError };
          break;
        }
        batches.push({
          file,
          text,
          validation: {
            ok: validation.ok,
            errors: validation.errors,
            warnings: validation.warnings,
            results: validation.results
          }
        });
        cursor++;
      } catch (error) {
        if (error.code !== 'ENOENT') blocked = { file, message: 'Falha temporária ao ler o arquivo.' };
        break;
      }
    }
    let status = '';
    try {
      status = await fsp.readFile(path.join(folder, 'status.txt'), 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const dispatch = dispatchInfo(job, folder, panel.submissions.has(id));
    return reply(res, 200, { batches, cursor, total: job.groups.length, status, issues: job.issues, blocked, dispatch });
  }
  return reply(res, 404, { error: 'Página não encontrada.' });
}

function openOpera() {
  const browser = spawn(opera, [origin + '/'], { detached: true, stdio: 'ignore' });
  browser.on('error', error => console.error(error.message));
  browser.unref();
}

function startPanel() {
  const handle = createPanelHandler();
  const server = http.createServer((req, res) => {
    handle(req, res).catch(error => {
      if (!res.headersSent) reply(res, error.status || (error instanceof SyntaxError ? 400 : 500), { error: error.message });
    });
  });
  server.on('error', error => {
    if (error.code !== 'EADDRINUSE') return console.error(error.message);
    http.get(origin + '/health', response => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        if (body === '{"app":"painel-anuncios-syma"}') openOpera();
        else console.error('A porta do painel está em uso.');
      });
    }).on('error', error => console.error(error.message));
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('Painel de anúncios em ' + origin);
    if (!process.env.PAINEL_NO_BROWSER) openOpera();
  });
}

if (require.main === module) startPanel();
module.exports = { createPanelHandler };
