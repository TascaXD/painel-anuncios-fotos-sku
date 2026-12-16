const loja = 'https://admin.shopify.com/store/syma-n1/products';

// Executada isoladamente na aba de produtos da loja.
async function operar(url, acao, produto, arquivos) {
  if (location.href.split('?')[0] !== url.split('?')[0]) return { erro: 'Confira a loja e o login.' };
  const esperar = async (obter, segundos = 15) => {
    const limite = Date.now() + segundos * 1000;
    while (Date.now() < limite) {
      const resultado = obter();
      if (resultado) return resultado;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    throw Error('A tela não confirmou a operação. Confira o produto no Shopify.');
  };
  try {
    if (acao === 'buscar') {
      if (new URL(location.href).searchParams.get('query') !== new URL(url).searchParams.get('query'))
        throw Error('Pesquisa alterada.');
      const links = await esperar(() => {
        const encontrados = [...document.querySelectorAll('main a[href]')]
          .filter(a => a.origin === location.origin && /^\/store\/syma-n1\/products\/\d+$/.test(a.pathname));
        return encontrados.length && [...new Set(encontrados.map(a => a.origin + a.pathname))];
      }, 40);
      if (links.length !== 1) throw Error('Mais de um produto encontrado.');
      return { link: links[0] };
    }

    // Use a ficha retornada pela pesquisa exata, inclusive durante a gravação.
    const mesmaFicha = () => location.origin + location.pathname === url &&
      /^\/store\/syma-n1\/products\/\d+$/.test(location.pathname);
    if (!mesmaFicha()) throw Error('A ficha aberta não é a retornada pela pesquisa.');
    if (acao === 'reconhecer') return { status: 'SKU localizado' };
    const visivel = el => Boolean(el && el.getClientRects().length && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
    const textoEl = el => ((el.innerText || el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).trim();
    const clicar = el => {
      try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch {}
      el.click();
    };
    const fotos = () => [...document.querySelectorAll('main img')].filter(img =>
      img.closest('button,[role="button"],li,figure') && /\/(products|files)\//.test(img.src));
    const midiaExistente = () => fotos().length > 0 ||
      [...document.querySelectorAll('main button[aria-label]')].some(botao =>
        /mídia principal|^Reordenar (Imagem|Vídeo|Modelo)/i.test(botao.getAttribute('aria-label')));
    const vazio = () => /Fazer upload de imagens, vídeos ou modelos 3D/i.test(document.querySelector('main')?.innerText || '');
    const entradaNoContainer = raiz => [...(raiz ? raiz.querySelectorAll('input[type=file]') : [])]
      .filter(input => !input.disabled && (!input.accept || /image|jpe?g|png|webp|\*/i.test(input.accept)));
    const botaoUploadInicial = () => {
      const botoes = [...document.querySelectorAll('main button, main [role="button"]')].filter(visivel);
      return botoes.find(b => /Fazer upload de imagens, vídeos ou modelos 3D/i.test(textoEl(b))) ||
        botoes.find(b => /Fazer upload|Adicionar mídia|Selecionar existente/i.test(textoEl(b))) || null;
    };
    const secaoMidia = () => {
      const main = document.querySelector('main');
      const primeira = fotos()[0];
      let atual = primeira?.parentElement;
      while (atual && atual !== main) {
        const temBotaoAdd = [...atual.querySelectorAll('button, [role="button"]')].some(b =>
          visivel(b) && !b.querySelector('img') && !/Reordenar|mídia principal|Excluir|Remover/i.test(textoEl(b)));
        if (temBotaoAdd) return atual;
        atual = atual.parentElement;
      }
      return main;
    };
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
      await esperar(() => fotos().length === produto.photos.length);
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
    await esperar(() => midiaExistente() || vazio());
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
        await esperar(() => fotos().length === esperadoTotal && fotos().every(img => img.naturalWidth > 0), 90);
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
      }, 15);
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
      }, 90);
      const concluido = botaoConcluido(modal);
      if (!concluido) throw Error('Botão Concluído não encontrado no seletor de mídia.');
      clicar(concluido);
      await esperar(() => !modalAtivo(), 30);
      await esperar(() => fotos().length === esperadoTotal && fotos().every(img => img.naturalWidth > 0), 90);
    };

    if (!mesmaFicha() || midiaExistente() || !vazio()) throw Error('A ficha ou a galeria mudou antes do envio.');
    await enviarLote([arquivos[0]], 0, 1);
    if (arquivos.length > 1) {
      await enviarLote(arquivos.slice(1), 1, arquivos.length);
    }
    const limiteSalvar = Date.now() + 10000;
    while (Date.now() < limiteSalvar && !botoesSalvar().length) {
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    const salvar = botoesSalvar();
    if (salvar.length > 1 || !mesmaFicha()) throw Error('Confira a gravação na aba aberta.');
    if (salvar.length === 1) {
      clicar(salvar[0]);
      await esperar(() => !salvar[0].isConnected || !salvar[0].getClientRects().length || salvar[0].disabled, 30);
    }
    return { enviado: true };
  } catch (error) {
    let extras = '';
    if (acao === 'enviar') {
      const qtd = [...document.querySelectorAll('main img')].filter(img =>
        img.closest('button,[role="button"],li,figure') && /\/(products|files)\//.test(img.src)).length;
      if (qtd > 0) extras = ` (${qtd} foto(s) já na galeria; confira no Shopify antes de tentar novamente.)`;
    }
    return { erro: error.message + extras };
  }
}

async function navegar(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  for (let i = 0; i < 200; i++) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete' && tab.url === url) return;
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw Error('Confira a aba de produtos e o login da loja.');
}

async function processar(tabId, row, publicar) {
  const executar = async (url, acao, arquivos = []) => {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, func: operar, args: [url, acao, row, arquivos]
    });
    if (!result || result.erro) throw Error(result?.erro || 'Confira a aba da loja.');
    return result;
  };
  const busca = loja + '?query=' + encodeURIComponent('sku:' + row.sku);
  await navegar(tabId, busca);
  const { link } = await executar(busca, 'buscar');
  await navegar(tabId, link);
  if (!publicar) return (await executar(link, 'reconhecer')).status;
  const consulta = await executar(link, 'consultar');
  if (!consulta.livre) return consulta.status;
  const arquivos = [];
  for (const foto of row.photos) {
    const resposta = await fetch(chrome.runtime.getURL(foto.src));
    const dados = await resposta.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', dados)),
      b => b.toString(16).padStart(2,'0')).join('');
    if (hash !== foto.sha) throw Error('Arquivo alterado após a seleção.');
    const reader = new FileReader();
    arquivos.push(await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([dados]));
    }));
  }
  const envio = await executar(link, 'enviar', arquivos);
  if (!envio.enviado) return envio.status;
  await chrome.tabs.update(tabId, { url: 'about:blank' });
  await navegar(tabId, link);
  return (await executar(link, 'verificar')).status;
}

const cards = [...document.querySelectorAll('article')];
const nav = document.querySelector('nav');
const marcar = document.createElement('button');
marcar.textContent = 'Selecionar visíveis';
const consultar = document.createElement('button');
const enviar = document.createElement('button');
for (const button of [marcar, consultar, enviar]) {
  button.style.cssText = 'cursor:pointer;padding:12px;margin:4px';
  nav.append(button);
}
consultar.textContent = 'Localizar por SKU';
enviar.textContent = 'Enviar selecionados';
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
  return { selecionar, estado, row: rows[index] };
});

async function iniciar(publicar) {
  const fila = controles.filter(item => item.selecionar.checked);
  if (!fila.length) return alert('Marque os produtos que deseja processar.');
  if (publicar && !confirm('Enviar fotos para a loja syma-n1? SKUs: ' + fila.map(i => i.row.sku).join(', '))) return;
  await navigator.locks.request('galerias-shopify', { ifAvailable: true }, async lock => {
    if (!lock) return alert('Outra fila está em execução.');
    consultar.disabled = enviar.disabled = true;
    try {
      const tab = await chrome.tabs.create({ active: false, url: 'about:blank' });
      for (const item of fila) {
        item.estado.textContent = 'Conferindo…';
        try {
          item.estado.textContent = await processar(tab.id, item.row, publicar);
          localStorage.setItem('sku:' + item.row.sku, item.estado.textContent);
          if (publicar) item.selecionar.checked = false;
        } catch (error) {
          item.estado.textContent = (publicar ? 'Fila pausada · ' : 'Não confirmado · ') + error.message;
          localStorage.setItem('sku:' + item.row.sku, item.estado.textContent);
          if (publicar) break;
        }
      }
    } finally {
      consultar.disabled = enviar.disabled = false;
    }
  });
}
marcar.onclick = () => {
  const visiveis = controles.filter((item, i) => !item.selecionar.disabled && cards[i].style.display !== 'none');
  const selecionar = visiveis.some(item => !item.selecionar.checked);
  for (const item of visiveis) item.selecionar.checked = selecionar;
  marcar.textContent = selecionar ? 'Desmarcar visíveis' : 'Selecionar visíveis';
};
consultar.onclick = () => iniciar(false);
enviar.onclick = () => iniciar(true);
