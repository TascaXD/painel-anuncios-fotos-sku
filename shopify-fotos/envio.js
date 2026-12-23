const loja = 'https://admin.shopify.com/store/syma-n1/products';

// Executada isoladamente na aba de produtos da loja.
async function operar(url, acao, produto, arquivos, opcoes = {}) {
  if (location.href.split('?')[0] !== url.split('?')[0]) return { erro: 'Confira a loja e o login.' };
  const esperar = async (obter, segundos = 60, etapa = 'operação') => {
    const limite = Date.now() + segundos * 1000;
    while (Date.now() < limite) {
      const resultado = obter();
      if (resultado) return resultado;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    throw Error('Timeout aguardando ' + etapa + ' (' + segundos + 's). Confira o produto no Shopify.');
  };
  try {
    if (acao === 'buscar') {
      if (new URL(location.href).searchParams.get('query') !== new URL(url).searchParams.get('query'))
        throw Error('Pesquisa alterada.');
      const carregandoLista = () => [...document.querySelectorAll('main [aria-busy="true"], main [role="progressbar"], main .Polaris-Spinner, main [class*="Spinner"]')]
        .some(el => el.getClientRects().length > 0);
      const links = await esperar(() => {
        if (carregandoLista()) return null;
        const encontrados = [...document.querySelectorAll('main a[href]')]
          .filter(a => a.origin === location.origin && /^\/store\/syma-n1\/products\/\d+$/.test(a.pathname));
        return encontrados.length && [...new Set(encontrados.map(a => a.origin + a.pathname))];
      }, 90, 'busca do SKU');
      if (links.length !== 1) throw Error('Mais de um produto encontrado.');
      return { link: links[0] };
    }

    // Use a ficha retornada pela pesquisa exata, inclusive durante a gravação.
    const mesmaFicha = () => location.origin + location.pathname === url &&
      /^\/store\/syma-n1\/products\/\d+$/.test(location.pathname);
    if (!mesmaFicha()) throw Error('A ficha aberta não é a retornada pela pesquisa.');
    const skuConfereNaFicha = skuEsperado => {
      const skuStr = String(skuEsperado || '').trim();
      if (!skuStr) return false;
      const inputs = [...document.querySelectorAll('main input')];
      const inputsSku = inputs.filter(i => /sku/i.test((i.name || '') + ' ' + (i.id || '') + ' ' + (i.getAttribute('aria-label') || '')));
      if (inputsSku.some(i => (i.value || '').trim() === skuStr)) return true;
      if (inputs.some(i => (i.value || '').trim() === skuStr)) return true;
      const textoMain = document.querySelector('main')?.innerText || '';
      const esc = skuStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('(?:sku|c[óo]digo)[^\\n\\r]{0,30}\\b' + esc + '\\b', 'i').test(textoMain);
    };
    if (opcoes?.validarSku) {
      const limiteSku = Date.now() + 90000;
      while (Date.now() < limiteSku && !skuConfereNaFicha(produto.sku)) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      if (!skuConfereNaFicha(produto.sku)) return { cacheInvalido: true };
    }
    if (acao === 'reconhecer') return { status: 'SKU localizado' };
    const visivel = el => Boolean(el && el.getClientRects().length && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
    const textoEl = el => ((el.innerText || el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).trim();
    const clicar = el => {
      try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch {}
      el.click();
    };
    const entradaNoContainer = raiz => [...(raiz ? raiz.querySelectorAll('input[type=file]') : [])]
      .filter(input => !input.disabled && (!input.accept || /image|jpe?g|png|webp|\*/i.test(input.accept)));
    const botaoUploadInicial = () => {
      const botoes = [...document.querySelectorAll('main button, main [role="button"]')].filter(visivel);
      return botoes.find(b => /Fazer upload de imagens, vídeos ou modelos 3D/i.test(textoEl(b))) ||
        botoes.find(b => /Fazer upload|Adicionar mídia|Selecionar existente/i.test(textoEl(b))) || null;
    };
    const containerMidia = () => {
      const main = document.querySelector('main');
      if (!main) return null;
      const ehConteudoMidia = el =>
        /Fazer upload de imagens, vídeos ou modelos 3D/i.test(el.innerText || el.textContent || '') ||
        entradaNoContainer(el).length > 0 ||
        [...el.querySelectorAll('button[aria-label]')].some(b =>
          /mídia principal|^Reordenar (Imagem|Vídeo|Modelo)/i.test(b.getAttribute('aria-label'))) ||
        [...el.querySelectorAll('img')].some(img =>
          img.closest('button,[role="button"],li,figure') && /\/(products|files)\//.test(img.src));
      const titulos = [...main.querySelectorAll('h1, h2, h3, h4, p, span, label, legend, div')]
        .filter(el => /^M[ií]dia$|^Media$/i.test((el.innerText || el.textContent || '').trim()));
      titulos.sort((a, b) => a.children.length - b.children.length);
      for (const titulo of titulos) {
        let atual = titulo.parentElement;
        while (atual && atual !== main) {
          if (ehConteudoMidia(atual)) return atual;
          atual = atual.parentElement;
        }
      }
      const btnIni = botaoUploadInicial();
      if (btnIni) {
        let atual = btnIni.parentElement;
        for (let i = 0; i < 4 && atual && atual !== main; i++) {
          if (/Fazer upload de imagens, vídeos ou modelos 3D/i.test(atual.innerText || atual.textContent || '')) return atual;
          atual = atual.parentElement;
        }
        if (btnIni.parentElement && btnIni.parentElement !== main) return btnIni.parentElement;
      }
      const btnReordenar = [...main.querySelectorAll('button[aria-label]')].find(b =>
        /mídia principal|^Reordenar (Imagem|Vídeo|Modelo)/i.test(b.getAttribute('aria-label')));
      if (btnReordenar) {
        let atual = btnReordenar.parentElement;
        while (atual && atual !== main) {
          const temAdd = [...atual.querySelectorAll('button, [role="button"]')].some(b =>
            visivel(b) && !b.querySelector('img') && !/Reordenar|mídia principal|Excluir|Remover/i.test(textoEl(b)));
          if (temAdd) return atual;
          atual = atual.parentElement;
        }
        return btnReordenar.parentElement !== main ? btnReordenar.parentElement : null;
      }
      return null;
    };
    const fotos = () => {
      const secao = containerMidia();
      if (!secao) return [];
      return [...secao.querySelectorAll('img')].filter(img =>
        img.closest('button,[role="button"],li,figure') && /\/(products|files)\//.test(img.src));
    };
    const vazio = () => {
      const secao = containerMidia();
      const alvo = secao || document.querySelector('main');
      return /Fazer upload de imagens, vídeos ou modelos 3D/i.test(alvo?.innerText || '');
    };
    const midiaExistente = () => {
      if (vazio()) return false;
      const secao = containerMidia();
      if (!secao) return false;
      return fotos().length > 0 ||
        [...secao.querySelectorAll('button[aria-label]')].some(botao =>
          /mídia principal|^Reordenar (Imagem|Vídeo|Modelo)/i.test(botao.getAttribute('aria-label')));
    };
    const secaoMidia = () => containerMidia() || document.querySelector('main');
    const botaoAdicionarMidia = () => {
      const secao = secaoMidia();
      const candidatos = [...(secao ? secao.querySelectorAll('button, [role="button"]') : [])].filter(b =>
        visivel(b) && !b.querySelector('img') && !/Reordenar|mídia principal|Excluir|Remover/i.test(textoEl(b)));
      const naSecao = candidatos.find(b => /Adicionar|Fazer upload|Novo|\+/i.test(textoEl(b)) || Boolean(b.querySelector('svg')));
      if (naSecao) return naSecao;
      return [...document.querySelectorAll('main button, main [role="button"]')].find(b =>
        visivel(b) && /Adicionar mídia|Fazer upload de (imagens|arquivos|mídia)|Selecionar existente/i.test(textoEl(b))) || null;
    };
    const modalAtivo = () => [...document.querySelectorAll('[role="dialog"], dialog')].find(m =>
      m.getClientRects().length > 0 && (/Selecionar arquivo|Fazer upload de arquivos|Concluído/i.test(textoEl(m)) ||
        entradaNoContainer(m).length > 0)) || null;
    const botaoConcluido = modal => [...(modal ? modal.querySelectorAll('button') : [])]
      .find(b => /^Concluído$/i.test((b.innerText || b.textContent || '').trim())) || null;
    const modalProcessando = modal => {
      if (!modal) return false;
      const indicadores = [...modal.querySelectorAll('[role="progressbar"], progress, [aria-busy="true"], .Polaris-Spinner, [class*="Spinner"], [class*="Progress"]')]
        .some(el => el.getClientRects().length > 0);
      return indicadores || /Fazendo upload|Enviando|Processando|Carregando arquivo/i.test(modal.innerText || modal.textContent || '');
    };
    const selecionadosNoModal = modal => modal
      ? modal.querySelectorAll('input[type="checkbox"]:checked, [role="checkbox"][aria-checked="true"]').length
      : 0;
    const temCheckboxesNoModal = modal => Boolean(modal &&
      modal.querySelectorAll('input[type="checkbox"], [role="checkbox"]').length > 0);
    const botoesSalvar = () => [...document.querySelectorAll('button')].filter(b =>
      b.innerText.trim() === 'Salvar' && b.getClientRects().length && !b.disabled);

    if (acao === 'verificar') {
      await esperar(() => fotos().length === produto.photos.length && !botoesSalvar().length, 60, 'conferência da galeria');
      const imagens = fotos();
      const marcadores = produto.photos.map((foto, index) =>
        produto.sku + '_' + String(index + 1).padStart(2, '0') + '_' + foto.sha.slice(0, 10));
      if (!decodeURIComponent(imagens[0].src).includes(marcadores[0])) {
        throw Error('Confira a capa da galeria no Shopify.');
      }
      const usadas = new Set([0]);
      for (let i = 1; i < marcadores.length; i++) {
        const pos = imagens.findIndex((img, idx) => !usadas.has(idx) && decodeURIComponent(img.src).includes(marcadores[i]));
        if (pos === -1) throw Error('Confira as fotos da galeria no Shopify.');
        usadas.add(pos);
      }
      return { status: 'Galeria e capa conferidas' };
    }
    if (acao === 'salvar') {
      const limiteSalvar = Date.now() + 10000;
      while (Date.now() < limiteSalvar && !botoesSalvar().length) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      const salvar = botoesSalvar();
      if (salvar.length > 1 || !mesmaFicha()) throw Error('Confira a gravação na aba aberta.');
      if (salvar.length === 1) {
        clicar(salvar[0]);
        await esperar(() => !salvar[0].isConnected || !salvar[0].getClientRects().length || salvar[0].disabled, 60, 'Salvar');
      }
      return { salvo: true };
    }
    await esperar(() => midiaExistente() || vazio(), 90, 'seção Mídia');
    if (midiaExistente()) return { status: 'Já possui mídia · pulado' };
    const entradasMain = entradaNoContainer(document.querySelector('main'));
    if (entradasMain.length !== 1 && !botaoUploadInicial()) {
      throw Error('Não identifiquei o envio de mídia com segurança.');
    }
    if (botoesSalvar().length) throw Error('Há alterações pendentes no cadastro.');
    if (acao === 'consultar') return { status: 'SKU localizado · sem mídia', livre: true };
    if (acao !== 'enviar' || arquivos.length !== produto.photos.length) throw Error('Envio incompleto.');

    const criarTransferencia = (listaBase64, indiceInicial) => {
      const transferencia = new DataTransfer();
      for (const [offset, foto] of listaBase64.entries()) {
        const index = indiceInicial + offset;
        const bytes = Uint8Array.from(atob(foto), c => c.charCodeAt(0));
        const ordem = String(index + 1).padStart(2, '0');
        transferencia.items.add(new File([bytes], produto.sku + '_' + ordem + '_' +
          produto.photos[index].sha.slice(0, 10) + '.jpg', { type: 'image/jpeg' }));
      }
      return transferencia;
    };

    const enviarLote = async (listaBase64, indiceInicial, esperadoTotal) => {
      if (!mesmaFicha()) throw Error('A ficha mudou antes do envio.');
      const transferencia = criarTransferencia(listaBase64, indiceInicial);
      const entradasDiretas = indiceInicial === 0
        ? entradaNoContainer(document.querySelector('main'))
        : entradaNoContainer(secaoMidia());
      if (entradasDiretas.length === 1) {
        const inputDireto = entradasDiretas[0];
        inputDireto.files = transferencia.files;
        inputDireto.dispatchEvent(new Event('change', { bubbles: true }));
        await esperar(() => fotos().length === esperadoTotal && fotos().every(img => img.naturalWidth > 0), 120, 'carregamento das fotos na galeria');
        return;
      }
      const gatilho = indiceInicial === 0 ? botaoUploadInicial() : botaoAdicionarMidia();
      if (!gatilho) throw Error('Não encontrei o botão para abrir o seletor de mídia.');
      clicar(gatilho);
      let clicouPopover = false;
      const inicioModal = Date.now();
      const modal = await esperar(() => {
        const ativo = modalAtivo();
        if (ativo && entradaNoContainer(ativo).length >= 1) return ativo;
        if (!clicouPopover && Date.now() - inicioModal >= 900) {
          const itemMenu = [...document.querySelectorAll('[role="menu"] button, [role="menu"] [role="menuitem"], .Polaris-Popover button, .Polaris-Popover [role="menuitem"]')]
            .find(el => visivel(el) && /Fazer upload|Selecionar existente/i.test(textoEl(el)));
          if (itemMenu) {
            clicouPopover = true;
            clicar(itemMenu);
          }
        }
        return null;
      }, 30, 'abertura do seletor de mídia');
      const selecionadosAntes = selecionadosNoModal(modal);
      const imgsAntes = modal.querySelectorAll('img').length;
      const inputModal = entradaNoContainer(modal)[0];
      if (!inputModal) throw Error('Não encontrei o campo de upload no seletor de mídia.');
      inputModal.files = transferencia.files;
      inputModal.dispatchEvent(new Event('change', { bubbles: true }));
      const inicioUpload = Date.now();
      await esperar(() => {
        if (modalProcessando(modal)) return false;
        const concluido = botaoConcluido(modal);
        if (!concluido || concluido.disabled || concluido.getAttribute('aria-disabled') === 'true') return false;
        if (temCheckboxesNoModal(modal)) {
          return selecionadosNoModal(modal) >= selecionadosAntes + listaBase64.length;
        }
        return Date.now() - inicioUpload >= 1200 && modal.querySelectorAll('img').length >= imgsAntes + listaBase64.length;
      }, 120, 'upload no seletor de mídia');
      const concluido = botaoConcluido(modal);
      if (!concluido) throw Error('Botão Concluído não encontrado no seletor de mídia.');
      clicar(concluido);
      await esperar(() => !modalAtivo(), 60, 'fechamento do seletor de mídia');
      await esperar(() => fotos().length === esperadoTotal && fotos().every(img => img.naturalWidth > 0), 120, 'carregamento das fotos na galeria');
    };

    if (!mesmaFicha() || midiaExistente() || !vazio()) throw Error('A ficha ou a galeria mudou antes do envio.');
    await enviarLote([arquivos[0]], 0, 1);
    if (arquivos.length > 1) {
      await enviarLote(arquivos.slice(1), 1, arquivos.length);
    }
    return { enviado: true };
  } catch (error) {
    let extras = '';
    if (acao === 'enviar' || acao === 'salvar') {
      const main = document.querySelector('main');
      const titulos = main ? [...main.querySelectorAll('h1, h2, h3, h4, p, span, label, legend, div')]
        .filter(el => /^M[ií]dia$|^Media$/i.test((el.innerText || el.textContent || '').trim())) : [];
      let secao = null;
      for (const titulo of titulos) {
        let atual = titulo.parentElement;
        while (atual && atual !== main) {
          if ([...atual.querySelectorAll('img')].some(img =>
            img.closest('button,[role="button"],li,figure') && /\/(products|files)\//.test(img.src))) {
            secao = atual;
            break;
          }
          atual = atual.parentElement;
        }
        if (secao) break;
      }
      const qtd = secao ? [...secao.querySelectorAll('img')].filter(img =>
        img.closest('button,[role="button"],li,figure') && /\/(products|files)\//.test(img.src)).length : 0;
      if (qtd > 0) extras = ` (${qtd} foto(s) já na galeria; confira no Shopify antes de tentar novamente.)`;
    }
    return { erro: error.message + extras };
  }
}

// Sonda somente leitura no GraphQL interno/Admin usando cookies da sessão já logada.
async function sondarGraphQL(skuTeste, incluirIntrospeccao = true) {
  let recursosDetectados = [];
  try {
    recursosDetectados = [...new Set(
      performance.getEntriesByType('resource')
        .map(e => e.name)
        .filter(u => /graphql|\/api\/shopify\//i.test(u))
    )];
  } catch {}

  const candidatos = [];
  const adicionar = u => {
    if (u && !candidatos.includes(u)) candidatos.push(u);
  };
  for (const rec of recursosDetectados) {
    try {
      const parsed = new URL(rec, location.origin);
      if (/shopifycdn\.com$/i.test(parsed.hostname) || /\.(?:js|css|map)(?:$|\?)/i.test(parsed.pathname)) continue;
      if (parsed.origin === location.origin || /admin\.shopify\.com$/i.test(parsed.hostname)) {
        adicionar(parsed.pathname);
        if (parsed.search) adicionar(parsed.pathname + parsed.search);
      }
    } catch {}
  }
  adicionar('/store/syma-n1/admin/api/2025-01/graphql.json');
  adicionar('/api/shopify/syma-n1');

  const extrairDeHtml = html => {
    const mMeta = html.match(/<meta[^>]+name=["']csrf-token["'][^>]+content=["']([^"']{10,})["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']{10,})["'][^>]+name=["']csrf-token["']/i);
    if (mMeta) return { token: mMeta[1], fonte: 'ssr-meta' };
    const mSer = html.match(/data-serialized-id=["'][^"']*csrf[^"']*["'][^>]*>([\s\S]*?)<\/script>/i);
    if (mSer) {
      const bruto = mSer[1].trim();
      try {
        const parsed = JSON.parse(bruto);
        if (typeof parsed === 'string' && parsed.length >= 10) return { token: parsed, fonte: 'ssr-serialized' };
        if (parsed?.token) return { token: parsed.token, fonte: 'ssr-serialized' };
      } catch {
        if (bruto.length >= 10) return { token: bruto, fonte: 'ssr-serialized' };
      }
    }
    const mJson = html.match(/"csrfToken"\s*:\s*"([^"]{10,})"/) ||
      html.match(/csrf_token["']?\s*[:=]\s*["']([^"']{10,})["']/i);
    if (mJson) return { token: mJson[1], fonte: 'ssr-script' };
    return null;
  };

  const obterCsrf = async () => {
    const meta = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
    if (meta) return { token: meta, fonte: 'meta' };

    const scripts = [...document.querySelectorAll('script')];
    for (const sc of scripts) {
      const serId = sc.getAttribute('data-serialized-id') || '';
      if (!/csrf/i.test(serId)) continue;
      const bruto = (sc.textContent || sc.innerText || '').trim();
      if (!bruto) continue;
      try {
        const parsed = JSON.parse(bruto);
        if (typeof parsed === 'string' && parsed.length >= 10) return { token: parsed, fonte: 'serialized:' + serId };
        if (parsed?.token) return { token: parsed.token, fonte: 'serialized:' + serId };
      } catch {
        if (bruto.length >= 10) return { token: bruto, fonte: 'serialized:' + serId };
      }
    }

    for (const sc of scripts) {
      const txt = sc.textContent || sc.innerText || '';
      const m = txt.match(/"csrfToken"\s*:\s*"([^"]{10,})"/) ||
        txt.match(/csrf_token["']?\s*[:=]\s*["']([^"']{10,})["']/i);
      if (m) return { token: m[1], fonte: 'script' };
    }

    const cookies = typeof document.cookie === 'string' ? document.cookie : '';
    const mCookie = cookies.match(/(?:^|;\s*)(?:csrf_token|_csrf|XSRF-TOKEN)=([^;]+)/);
    if (mCookie) return { token: decodeURIComponent(mCookie[1]), fonte: 'cookie' };

    try {
      const resp = await fetch('/store/syma-n1/products', {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'text/html' }
      });
      if (resp.ok) {
        const html = await resp.text();
        const achado = extrairDeHtml(html);
        if (achado) return achado;
      }
    } catch {}
    return { token: '', fonte: 'nao-encontrado' };
  };

  const serializedIds = [...document.querySelectorAll('script')]
    .map(sc => sc.getAttribute('data-serialized-id'))
    .filter(Boolean)
    .slice(0, 15);

  const { token: csrf, fonte: csrfFonte } = await obterCsrf();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest'
  };
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const executarGql = async (endpoint, query, variables = {}) => {
    const resp = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ query, variables })
    });
    const texto = await resp.text();
    let json = null;
    try { json = JSON.parse(texto); } catch {}
    return { status: resp.status, ok: resp.ok, json, texto: texto.slice(0, 200) };
  };

  const qComCount = 'query($q: String!) { products(first: 2, query: $q) { edges { node { id title mediaCount { count } } } } }';
  const qComMedia = 'query($q: String!) { products(first: 2, query: $q) { edges { node { id title media(first: 10) { edges { node { id } } } } } } }';
  const detalhesErro = [];

  for (const endpoint of candidatos) {
    const t0 = Date.now();
    try {
      let r = await executarGql(endpoint, qComCount, { q: 'sku:' + skuTeste });
      if (r.ok && r.json?.errors?.length && !r.json?.data?.products) {
        r = await executarGql(endpoint, qComMedia, { q: 'sku:' + skuTeste });
      }
      if (!r.ok || r.json?.errors?.length || !r.json?.data?.products) {
        detalhesErro.push(`${endpoint}: HTTP ${r.status} ${r.json?.errors?.[0]?.message || r.texto}`);
        continue;
      }
      const produtos = (r.json.data.products.edges || []).map(({ node }) => ({
        id: node.id,
        title: node.title,
        mediaCount: typeof node.mediaCount?.count === 'number'
          ? node.mediaCount.count
          : (node.media?.edges?.length || 0)
      }));
      let temStagedUploads = null;
      let temProductCreateMedia = null;
      if (incluirIntrospeccao) {
        const intro = await executarGql(endpoint, 'query { __type(name: "Mutation") { fields { name } } }');
        const nomes = (intro.json?.data?.__type?.fields || []).map(f => f.name);
        if (nomes.length) {
          temStagedUploads = nomes.includes('stagedUploadsCreate');
          temProductCreateMedia = nomes.includes('productCreateMedia');
        }
      }
      return {
        ok: true,
        endpoint,
        csrfFonte,
        ms: Date.now() - t0,
        produtos,
        temStagedUploads,
        temProductCreateMedia,
        recursosDetectados: recursosDetectados.slice(0, 20),
        detalhesErro
      };
    } catch (err) {
      detalhesErro.push(`${endpoint}: ${err.message}`);
    }
  }
  return {
    ok: false,
    csrfFonte,
    serializedIds,
    detalhesErro,
    recursosDetectados: recursosDetectados.slice(0, 20)
  };
}

// Reordena mídias já existentes na Shopify via productReorderMedia (sem reenviar nem apagar fotos).
async function reordenarGraphQL(endpoint, productId, produto) {
  const obterCsrfLocal = () => {
    const meta = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
    if (meta) return meta;
    const scripts = [...document.querySelectorAll('script')];
    for (const sc of scripts) {
      const serId = sc.getAttribute('data-serialized-id') || '';
      if (!/csrf/i.test(serId)) continue;
      const bruto = (sc.textContent || sc.innerText || '').trim();
      if (!bruto) continue;
      try {
        const parsed = JSON.parse(bruto);
        if (typeof parsed === 'string' && parsed.length >= 10) return parsed;
        if (parsed?.token) return parsed.token;
      } catch {
        if (bruto.length >= 10) return bruto;
      }
    }
    for (const sc of scripts) {
      const txt = sc.textContent || sc.innerText || '';
      const m = txt.match(/"csrfToken"\s*:\s*"([^"]{10,})"/) ||
        txt.match(/csrf_token["']?\s*[:=]\s*["']([^"']{10,})["']/i);
      if (m) return m[1];
    }
    const cookies = typeof document.cookie === 'string' ? document.cookie : '';
    const mCookie = cookies.match(/(?:^|;\s*)(?:csrf_token|_csrf|XSRF-TOKEN)=([^;]+)/);
    return mCookie ? decodeURIComponent(mCookie[1]) : '';
  };

  const csrf = obterCsrfLocal();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest'
  };
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const executarGql = async (query, variables = {}) => {
    const resp = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ query, variables })
    });
    const texto = await resp.text();
    let json = null;
    try { json = JSON.parse(texto); } catch {}
    if (!resp.ok || json?.errors?.length || !json?.data) {
      const msg = json?.errors?.[0]?.message || texto.slice(0, 200) || ('HTTP ' + resp.status);
      throw Error(msg);
    }
    return json.data;
  };

  try {
    const data = await executarGql(
      'query($id: ID!) { product(id: $id) { id media(first: 50) { edges { node { id ... on MediaImage { image { url } } } } } } }',
      { id: productId }
    );
    const nodes = (data.product?.media?.edges || []).map(e => e.node).filter(n => n && n.id);
    if (!nodes.length) {
      return { ok: false, erro: 'Produto sem mídia na Shopify (use "Enviar selecionados").' };
    }

    const moves = [];
    const usados = new Set();
    let casados = 0;
    for (let i = 0; i < produto.photos.length; i++) {
      const tag = produto.photos[i].sha.slice(0, 10).toLowerCase();
      const hit = nodes.find(n => !usados.has(n.id) && decodeURIComponent(n.image?.url || '').toLowerCase().includes(tag));
      if (hit) {
        usados.add(hit.id);
        moves.push({ id: hit.id, newPosition: String(casados) });
        casados += 1;
      }
    }

    if (!moves.length) {
      return { ok: false, erro: 'Nenhuma foto da Shopify bateu pelo hash com o lote local.' };
    }
    const capaTag = produto.photos[0].sha.slice(0, 10).toLowerCase();
    const capaNaShopify = nodes.find(n => decodeURIComponent(n.image?.url || '').toLowerCase().includes(capaTag));
    if (!capaNaShopify) {
      return { ok: false, erro: 'A foto escolhida como capa não foi encontrada na Shopify.' };
    }

    const reorder = await executarGql(
      'mutation($id: ID!, $moves: [MoveInput!]!) { productReorderMedia(id: $id, moves: $moves) { job { id done } mediaUserErrors { field message } } }',
      { id: productId, moves }
    );
    const res = reorder.productReorderMedia;
    if (res?.mediaUserErrors?.length) {
      throw Error(res.mediaUserErrors.map(e => e.message).join('; '));
    }

    return { ok: true, status: 'Capa/ordem atualizada (' + moves.length + '/' + nodes.length + ' foto(s))' };
  } catch (err) {
    return { ok: false, erro: err.message };
  }
}

// Envia fotos diretamente via GraphQL Admin (stagedUploadsCreate + upload binário + productCreateMedia).
async function enviarGraphQL(endpoint, productId, produto, arquivos) {
  const obterCsrfLocal = () => {
    const meta = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
    if (meta) return meta;
    const scripts = [...document.querySelectorAll('script')];
    for (const sc of scripts) {
      const serId = sc.getAttribute('data-serialized-id') || '';
      if (!/csrf/i.test(serId)) continue;
      const bruto = (sc.textContent || sc.innerText || '').trim();
      if (!bruto) continue;
      try {
        const parsed = JSON.parse(bruto);
        if (typeof parsed === 'string' && parsed.length >= 10) return parsed;
        if (parsed?.token) return parsed.token;
      } catch {
        if (bruto.length >= 10) return bruto;
      }
    }
    for (const sc of scripts) {
      const txt = sc.textContent || sc.innerText || '';
      const m = txt.match(/"csrfToken"\s*:\s*"([^"]{10,})"/) ||
        txt.match(/csrf_token["']?\s*[:=]\s*["']([^"']{10,})["']/i);
      if (m) return m[1];
    }
    const cookies = typeof document.cookie === 'string' ? document.cookie : '';
    const mCookie = cookies.match(/(?:^|;\s*)(?:csrf_token|_csrf|XSRF-TOKEN)=([^;]+)/);
    return mCookie ? decodeURIComponent(mCookie[1]) : '';
  };

  const csrf = obterCsrfLocal();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest'
  };
  if (csrf) headers['X-CSRF-Token'] = csrf;

  const executarGql = async (query, variables = {}) => {
    const resp = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ query, variables })
    });
    const texto = await resp.text();
    let json = null;
    try { json = JSON.parse(texto); } catch {}
    if (!resp.ok || json?.errors?.length || !json?.data) {
      const msg = json?.errors?.[0]?.message || texto.slice(0, 200) || ('HTTP ' + resp.status);
      throw Error(msg);
    }
    return json.data;
  };

  let fotosAnexadas = 0;
  try {
    // Trava anti-duplicação: confirma que o produto ainda está sem mídia.
    const check = await executarGql(
      'query($id: ID!) { product(id: $id) { id mediaCount { count } media(first: 1) { edges { node { id } } } } }',
      { id: productId }
    );
    const qtdAtual = typeof check.product?.mediaCount?.count === 'number'
      ? check.product.mediaCount.count
      : (check.product?.media?.edges?.length || 0);
    if (qtdAtual > 0 || (check.product?.media?.edges?.length || 0) > 0) {
      return { ok: true, status: 'Já possui mídia · pulado' };
    }

    if (!arquivos.length || arquivos.length !== produto.photos.length) {
      return { ok: false, podeFallback: true, erro: 'Envio incompleto.' };
    }

    const itens = arquivos.map((b64, index) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const ordem = String(index + 1).padStart(2, '0');
      const filename = produto.sku + '_' + ordem + '_' + produto.photos[index].sha.slice(0, 10) + '.jpg';
      return {
        filename,
        blob: new Blob([bytes], { type: 'image/jpeg' }),
        input: {
          filename,
          mimeType: 'image/jpeg',
          httpMethod: 'POST',
          resource: 'IMAGE',
          fileSize: String(bytes.length)
        }
      };
    });

    // Etapa 1: stagedUploadsCreate
    const stagedData = await executarGql(
      'mutation($input: [StagedUploadInput!]!) { stagedUploadsCreate(input: $input) { stagedTargets { url resourceUrl parameters { name value } } userErrors { field message } } }',
      { input: itens.map(i => i.input) }
    );
    const stagedRes = stagedData.stagedUploadsCreate;
    if (stagedRes?.userErrors?.length) {
      throw Error(stagedRes.userErrors.map(e => e.message).join('; '));
    }
    const targets = stagedRes?.stagedTargets || [];
    if (targets.length !== itens.length) {
      throw Error('Quantidade de destinos de upload divergente.');
    }

    // Etapa 2: Upload binário para cada destino temporário
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const form = new FormData();
      for (const param of target.parameters || []) {
        form.append(param.name, param.value);
      }
      form.append('file', itens[i].blob, itens[i].filename);
      const up = await fetch(target.url, {
        method: 'POST',
        credentials: 'omit',
        body: form
      });
      if (!up.ok) {
        const errTxt = await up.text().catch(() => '');
        throw Error('Falha no upload de ' + itens[i].filename + ': HTTP ' + up.status + (errTxt ? ' ' + errTxt.slice(0, 120) : ''));
      }
    }

    // Etapa 3: productCreateMedia (capa primeiro, depois as restantes)
    const alt = produto.title || ('SKU ' + produto.sku);
    const mutCriar = 'mutation($productId: ID!, $media: [CreateMediaInput!]!) { productCreateMedia(productId: $productId, media: $media) { media { id status } mediaUserErrors { field message } } }';

    const criarCapa = await executarGql(mutCriar, {
      productId,
      media: [{ originalSource: targets[0].resourceUrl, mediaContentType: 'IMAGE', alt }]
    });
    const capaRes = criarCapa.productCreateMedia;
    if (capaRes?.mediaUserErrors?.length) {
      throw Error(capaRes.mediaUserErrors.map(e => e.message).join('; '));
    }
    const capaMediaId = capaRes?.media?.[0]?.id || null;
    fotosAnexadas = 1;

    if (targets.length > 1) {
      const criarResto = await executarGql(mutCriar, {
        productId,
        media: targets.slice(1).map(t => ({
          originalSource: t.resourceUrl,
          mediaContentType: 'IMAGE',
          alt
        }))
      });
      const restoRes = criarResto.productCreateMedia;
      if (restoRes?.mediaUserErrors?.length) {
        throw Error(restoRes.mediaUserErrors.map(e => e.message).join('; '));
      }
      fotosAnexadas = targets.length;
    }

    // Etapa 4: Conferência via GraphQL (até 30s)
    const limite = Date.now() + 30000;
    while (Date.now() < limite) {
      const conf = await executarGql(
        'query($id: ID!) { product(id: $id) { mediaCount { count } featuredMedia { id status } media(first: 20) { edges { node { id status } } } } }',
        { id: productId }
      );
      const prodConf = conf.product;
      const lista = (prodConf?.media?.edges || []).map(e => e.node);
      if (prodConf?.featuredMedia?.status === 'FAILED' || lista.some(m => m.status === 'FAILED')) {
        return {
          ok: false,
          podeFallback: false,
          erro: 'Shopify marcou mídia com status FAILED (' + fotosAnexadas + ' foto(s) enviada(s); confira no Shopify).'
        };
      }
      const total = typeof prodConf?.mediaCount?.count === 'number'
        ? prodConf.mediaCount.count
        : lista.length;
      const capaOk = !capaMediaId || prodConf?.featuredMedia?.id === capaMediaId;
      const pendente = lista.some(m => m.status === 'PROCESSING');
      if (total === produto.photos.length && capaOk && !pendente) {
        return { ok: true, status: 'Galeria e capa conferidas (rápido)' };
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    return {
      ok: false,
      podeFallback: false,
      erro: 'Timeout aguardando confirmação da mídia via GraphQL (' + fotosAnexadas + ' foto(s) enviada(s); confira no Shopify).'
    };
  } catch (err) {
    if (fotosAnexadas > 0) {
      return {
        ok: false,
        podeFallback: false,
        erro: err.message + ' (' + fotosAnexadas + ' foto(s) já anexada(s) via GraphQL; confira no Shopify antes de tentar novamente.)'
      };
    }
    return { ok: false, podeFallback: true, erro: err.message };
  }
}

function urlConfere(atualStr, alvoStr) {
  if (!atualStr || !alvoStr) return false;
  if (atualStr === alvoStr) return true;
  try {
    const atual = new URL(atualStr);
    const alvo = new URL(alvoStr);
    if (atual.origin !== alvo.origin || atual.pathname !== alvo.pathname) return false;
    if (alvo.searchParams.has('query')) {
      return atual.searchParams.get('query') === alvo.searchParams.get('query');
    }
    return true;
  } catch {
    return false;
  }
}

async function navegar(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  for (let i = 0; i < 400; i++) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete' && urlConfere(tab.url, url)) return;
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw Error('Timeout aguardando carregamento da página (120s). Confira a aba e o login da loja.');
}

let workerTabId = null;
let workerWindowId = null;
let abaEhDoUsuario = false;
let graphqlDisponivel = null;
let graphqlEndpoint = null;
let graphqlUploadDisponivel = null;

async function obterAbaTrabalho() {
  if (workerTabId !== null) {
    try {
      await chrome.tabs.get(workerTabId);
      return workerTabId;
    } catch {
      workerTabId = null;
      workerWindowId = null;
      abaEhDoUsuario = false;
    }
  }
  const abasLoja = await chrome.tabs.query({ url: 'https://admin.shopify.com/store/syma-n1/*' });
  if (abasLoja.length) {
    const escolhida = abasLoja.find(t => t.active) || abasLoja[0];
    workerTabId = escolhida.id;
    workerWindowId = null;
    abaEhDoUsuario = true;
    return workerTabId;
  }
  const win = await chrome.windows.create({ url: loja, focused: false, width: 900, height: 700 });
  workerWindowId = win.id;
  workerTabId = win.tabs[0].id;
  abaEhDoUsuario = false;
  return workerTabId;
}

async function tentarConsultaRapida(tabId, sku) {
  if (graphqlDisponivel === false) return null;
  let tab = await chrome.tabs.get(tabId);
  if (!/^https:\/\/admin\.shopify\.com\/store\/syma-n1\//.test(tab.url || '')) {
    await navegar(tabId, loja);
  }
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId }, func: sondarGraphQL, args: [sku, false]
  });
  if (!result || !result.ok) {
    graphqlDisponivel = false;
    return null;
  }
  graphqlDisponivel = true;
  graphqlEndpoint = result.endpoint;
  return result;
}

async function carregarArquivosValidados(row) {
  const arquivos = [];
  for (const foto of row.photos) {
    const resposta = await fetch(chrome.runtime.getURL(foto.src));
    const dados = await resposta.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', dados)),
      b => b.toString(16).padStart(2, '0')).join('');
    if (hash !== foto.sha) throw Error('Arquivo alterado após a seleção.');
    const reader = new FileReader();
    arquivos.push(await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([dados]));
    }));
  }
  return arquivos;
}

async function processar(tabId, row, publicar, onProgresso = () => {}) {
  const executar = async (url, acao, arquivos = [], opcoes = {}) => {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, func: operar, args: [url, acao, row, arquivos, opcoes]
    });
    if (!result || result.erro) throw Error(result?.erro || 'Confira a aba da loja.');
    return result;
  };

  let link = null;
  onProgresso('Buscando SKU…');
  const rapido = await tentarConsultaRapida(tabId, row.sku);
  if (rapido && rapido.produtos.length > 1) {
    throw Error('Mais de um produto encontrado.');
  }
  if (rapido && rapido.produtos.length === 1) {
    const prod = rapido.produtos[0];
    const idMatch = String(prod.id).match(/(\d+)$/);
    if (idMatch) {
      link = loja + '/' + idMatch[1];
      localStorage.setItem('link:' + row.sku, link);
      if (!publicar) {
        return 'SKU localizado (rápido)' + (prod.mediaCount > 0 ? ' · já possui mídia (' + prod.mediaCount + ')' : ' · sem mídia');
      }
      if (prod.mediaCount > 0) return 'Já possui mídia · pulado';
      if (graphqlUploadDisponivel !== false && graphqlEndpoint) {
        onProgresso('Enviando fotos (rápido)…');
        const arquivos = await carregarArquivosValidados(row);
        const [{ result: resGql }] = await chrome.scripting.executeScript({
          target: { tabId },
          func: enviarGraphQL,
          args: [graphqlEndpoint, prod.id, row, arquivos]
        });
        if (resGql?.ok) return resGql.status;
        if (resGql && !resGql.podeFallback) {
          throw Error(resGql.erro || 'Falha no envio via GraphQL.');
        }
        graphqlUploadDisponivel = false;
        onProgresso('Fallback para tela…');
      }
    }
  }

  let usouCache = false;
  if (!link) {
    const emCache = localStorage.getItem('link:' + row.sku);
    if (emCache && /^https:\/\/admin\.shopify\.com\/store\/syma-n1\/products\/\d+$/.test(emCache)) {
      link = emCache;
      usouCache = true;
    }
  }

  if (link) {
    onProgresso('Abrindo ficha…');
    await navegar(tabId, link);
    onProgresso('Verificando mídia…');
    const acaoInicial = publicar ? 'consultar' : 'reconhecer';
    const res = await executar(link, acaoInicial, [], { validarSku: usouCache });
    if (res.cacheInvalido) {
      localStorage.removeItem('link:' + row.sku);
      link = null;
    } else if (!publicar || !res.livre) {
      return res.status;
    }
  }

  if (!link) {
    onProgresso('Buscando SKU…');
    const busca = loja + '?query=' + encodeURIComponent('sku:' + row.sku);
    await navegar(tabId, busca);
    ({ link } = await executar(busca, 'buscar'));
    localStorage.setItem('link:' + row.sku, link);
    onProgresso('Abrindo ficha…');
    await navegar(tabId, link);
    onProgresso('Verificando mídia…');
    if (!publicar) return (await executar(link, 'reconhecer')).status;
    const consulta = await executar(link, 'consultar');
    if (!consulta.livre) return consulta.status;
  }

  onProgresso('Enviando fotos…');
  const arquivos = await carregarArquivosValidados(row);
  const envio = await executar(link, 'enviar', arquivos);
  if (!envio.enviado) return envio.status;
  onProgresso('Salvando…');
  await executar(link, 'salvar');
  onProgresso('Conferindo galeria…');
  return (await executar(link, 'verificar')).status;
}

async function processarReordenacao(tabId, row, onProgresso = () => {}) {
  onProgresso('Buscando SKU (GraphQL)…');
  const rapido = await tentarConsultaRapida(tabId, row.sku);
  if (!rapido) throw Error('Modo rápido (GraphQL) indisponível. Clique em "Testar modo rápido (GraphQL)" com a aba da loja aberta.');
  if (rapido.produtos.length === 0) throw Error('SKU não encontrado na Shopify.');
  if (rapido.produtos.length > 1) throw Error('Mais de um produto encontrado.');
  const prod = rapido.produtos[0];
  onProgresso('Reordenando fotos na Shopify…');
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: reordenarGraphQL,
    args: [graphqlEndpoint, prod.id, row]
  });
  if (!result || !result.ok) throw Error(result?.erro || 'Falha ao reordenar mídias.');
  return result.status;
}

const cards = [...document.querySelectorAll('article')];
const nav = document.querySelector('nav');
const marcar = document.createElement('button');
marcar.textContent = 'Selecionar visíveis';
const consultar = document.createElement('button');
const enviar = document.createElement('button');
const reordenar = document.createElement('button');
reordenar.textContent = 'Aplicar nova capa/ordem';
const testarGql = document.createElement('button');
testarGql.textContent = 'Testar modo rápido (GraphQL)';
for (const button of [marcar, consultar, enviar, reordenar, testarGql]) {
  button.style.cssText = 'cursor:pointer;padding:12px;margin:4px';
  nav.append(button);
}
consultar.textContent = 'Localizar por SKU';
enviar.textContent = 'Enviar selecionados';
const labelContinuar = document.createElement('label');
labelContinuar.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin:4px 8px;cursor:pointer';
const continuarErro = document.createElement('input');
continuarErro.type = 'checkbox';
continuarErro.checked = true;
continuarErro.style.width = 'auto';
labelContinuar.append(continuarErro, 'Continuar fila se um SKU falhar');
nav.append(labelContinuar);

const diag = document.createElement('pre');
diag.style.cssText = 'margin:8px 4px;padding:8px;background:#f5f5f5;border:1px solid #ddd;font-size:12px;white-space:pre-wrap;display:none';
nav.after(diag);

const controles = cards.map((card, index) => {
  const selecionar = document.createElement('input');
  selecionar.type = 'checkbox';
  selecionar.style.width = 'auto';
  selecionar.disabled = !rows[index].photos.length;
  const label = document.createElement('label');
  label.append(selecionar, ' Incluir SKU ' + rows[index].sku);
  const estado = document.createElement('p');
  estado.textContent = localStorage.getItem('sku:' + rows[index].sku) || '';
  card.lastElementChild.append(label, estado);
  return { card, selecionar, estado, row: rows[index] };
});

async function iniciar(publicar) {
  const fila = controles.filter(item => item.selecionar.checked);
  if (!fila.length) return alert('Marque os produtos que deseja processar.');
  const ocultos = fila.filter(item => item.card.style.display === 'none').length;
  const avisoOcultos = ocultos > 0 ? ` (inclui ${ocultos} oculto(s) pelo filtro)` : '';
  if (publicar && !confirm('Enviar fotos para a loja syma-n1? SKUs: ' + fila.map(i => i.row.sku).join(', ') + avisoOcultos)) return;
  await navigator.locks.request('galerias-shopify', { ifAvailable: true }, async lock => {
    if (!lock) return alert('Outra fila está em execução.');
    consultar.disabled = enviar.disabled = testarGql.disabled = true;
    let houveErro = false;
    try {
      const tabId = await obterAbaTrabalho();
      for (const item of fila) {
        item.estado.textContent = 'Conferindo…';
        try {
          item.estado.textContent = await processar(tabId, item.row, publicar, msg => {
            item.estado.textContent = msg;
          });
          localStorage.setItem('sku:' + item.row.sku, item.estado.textContent);
          if (publicar) item.selecionar.checked = false;
        } catch (error) {
          houveErro = true;
          const prefixo = (publicar && !continuarErro.checked) ? 'Fila pausada · ' : 'Erro · ';
          item.estado.textContent = prefixo + error.message;
          localStorage.setItem('sku:' + item.row.sku, item.estado.textContent);
          if (publicar && !continuarErro.checked) break;
        }
      }
    } finally {
      if (!houveErro && !abaEhDoUsuario && workerTabId !== null) {
        try {
          if (workerWindowId !== null) await chrome.windows.remove(workerWindowId);
          else await chrome.tabs.remove(workerTabId);
        } catch {}
        workerTabId = null;
        workerWindowId = null;
      }
      consultar.disabled = enviar.disabled = testarGql.disabled = false;
    }
  });
}

testarGql.onclick = async () => {
  const marcado = controles.find(item => item.selecionar.checked) ||
    controles.find(item => item.row.sku === '58438') ||
    controles[0];
  if (!marcado) return;
  diag.style.display = 'block';
  diag.textContent = 'Testando sonda GraphQL (somente leitura) para SKU ' + marcado.row.sku + '…';
  testarGql.disabled = true;
  try {
    const tabId = await obterAbaTrabalho();
    const tab = await chrome.tabs.get(tabId);
    if (!/^https:\/\/admin\.shopify\.com\/store\/syma-n1\//.test(tab.url || '')) {
      await navegar(tabId, loja);
    }
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, func: sondarGraphQL, args: [marcado.row.sku, true]
    });
    if (result?.ok) {
      graphqlDisponivel = true;
      diag.textContent = JSON.stringify({
        skuTestado: marcado.row.sku,
        endpoint: result.endpoint,
        csrfFonte: result.csrfFonte,
        tempoMs: result.ms,
        produtos: result.produtos,
        stagedUploadsCreateNoSchema: result.temStagedUploads,
        productCreateMediaNoSchema: result.temProductCreateMedia
      }, null, 2);
    } else {
      graphqlDisponivel = false;
      const recursos = result?.recursosDetectados?.length
        ? result.recursosDetectados.join('\n')
        : '(nenhum encontrado)';
      const serialized = result?.serializedIds?.length
        ? result.serializedIds.join(', ')
        : '(nenhum)';
      diag.textContent = 'GraphQL indisponível (fallback para Fase 1 ativo):\n' +
        'CSRF fonte: ' + (result?.csrfFonte || 'desconhecida') + '\n' +
        (result?.detalhesErro || ['Sem resposta']).join('\n') +
        '\n\nSerialized IDs no DOM: ' + serialized +
        '\n\nRecursos graphql/api detectados na aba:\n' + recursos;
    }
  } catch (err) {
    diag.textContent = 'Erro ao rodar sonda: ' + err.message;
  } finally {
    testarGql.disabled = false;
  }
};
marcar.onclick = () => {
  const visiveis = controles.filter((item, i) => !item.selecionar.disabled && cards[i].style.display !== 'none');
  const selecionar = visiveis.some(item => !item.selecionar.checked);
  for (const item of visiveis) item.selecionar.checked = selecionar;
  marcar.textContent = selecionar ? 'Desmarcar visíveis' : 'Selecionar visíveis';
};
consultar.onclick = () => iniciar(false);
enviar.onclick = () => iniciar(true);
reordenar.onclick = async () => {
  const fila = controles.filter(item => item.selecionar.checked);
  if (!fila.length) return alert('Marque os produtos que deseja reordenar.');
  if (!confirm('Alterar SOMENTE a capa/ordem das fotos já existentes na loja syma-n1 (sem reenviar nem excluir)? SKUs: ' + fila.map(i => i.row.sku).join(', '))) return;
  await navigator.locks.request('galerias-shopify', { ifAvailable: true }, async lock => {
    if (!lock) return alert('Outra fila está em execução.');
    consultar.disabled = enviar.disabled = reordenar.disabled = testarGql.disabled = true;
    try {
      const tabId = await obterAbaTrabalho();
      for (const item of fila) {
        item.estado.textContent = 'Reordenando…';
        try {
          item.estado.textContent = await processarReordenacao(tabId, item.row, msg => {
            item.estado.textContent = msg;
          });
          localStorage.setItem('sku:' + item.row.sku, item.estado.textContent);
          item.selecionar.checked = false;
        } catch (error) {
          item.estado.textContent = 'Erro · ' + error.message;
          localStorage.setItem('sku:' + item.row.sku, item.estado.textContent);
          if (!continuarErro.checked) break;
        }
      }
    } finally {
      consultar.disabled = enviar.disabled = reordenar.disabled = testarGql.disabled = false;
    }
  });
};
