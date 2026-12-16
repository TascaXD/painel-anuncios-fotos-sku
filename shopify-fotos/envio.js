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
      });
      if (links.length !== 1) throw Error('Mais de um produto encontrado.');
      return { link: links[0] };
    }

    const campos = () => [...document.querySelectorAll('main input,main textarea')];
    const valor = campo => campo.value.trim();
    const identidade = () => {
      const inputs = campos();
      const sku = inputs.filter(c => /sku/i.test([c.name,c.id,c.getAttribute('aria-label'),
        ...Array.from(c.labels || [], label => label.textContent)].join(' ')));
      return sku.length === 1 && valor(sku[0]) === produto.sku &&
        inputs.some(c => valor(c) === produto.barcode) &&
        inputs.some(c => valor(c).toUpperCase() === produto.title.trim().toUpperCase());
    };
    if (acao === 'reconhecer') {
      await esperar(() => campos().some(c => valor(c) === produto.sku) ||
        document.querySelector('main')?.innerText.split(/\s+/).includes(produto.sku));
      if (identidade()) return { status: 'Produto conferido · SKU, título e código de barras' };
      const titulo = campos().some(c => valor(c).toUpperCase() === produto.title.trim().toUpperCase());
      const ean = campos().some(c => valor(c) === produto.barcode);
      return { status: 'SKU localizado · revisar cadastro · título ' + (titulo ? 'OK' : 'não confirmado') +
        ' · EAN ' + (ean ? 'OK' : 'não confirmado') };
    }
    await esperar(() => campos().some(c => valor(c) === produto.sku));
    if (!identidade()) throw Error('Revisar SKU, variante, título e código de barras.');
    const fotos = () => [...document.querySelectorAll('main img')].filter(img =>
      img.closest('button,[role="button"],li,figure') && /\/(products|files)\//.test(img.src));
    const vazio = () => /Fazer upload de imagens, vídeos ou modelos 3D/i.test(document.querySelector('main').innerText);
    const entrada = () => [...document.querySelectorAll('main input[type=file]')]
      .filter(input => input.multiple && /image/i.test(input.accept) && !input.disabled);
    if (acao === 'verificar') {
      await esperar(() => fotos().length === produto.photos.length);
      const ordemCorreta = fotos().every((img, index) => {
        const ordem = String(index + 1).padStart(2, '0');
        return decodeURIComponent(img.src).includes(produto.sku + '_' + ordem + '_' +
          produto.photos[index].sha.slice(0,10));
      });
      if (!ordemCorreta) throw Error('Confira a ordem da galeria no Shopify.');
      return { status: 'Galeria e capa conferidas' };
    }
    await esperar(() => fotos().length || vazio());
    if (fotos().length || !vazio()) return { status: 'Já possui mídia · pulado' };
    if (entrada().length !== 1) throw Error('Não identifiquei o envio de mídia com segurança.');
    const botoesSalvar = () => [...document.querySelectorAll('button')].filter(b =>
      b.innerText.trim() === 'Salvar' && b.getClientRects().length && !b.disabled);
    if (botoesSalvar().length) throw Error('Há alterações pendentes no cadastro.');
    if (acao === 'consultar') return { status: 'Produto conferido · sem mídia', livre: true };
    if (acao !== 'enviar' || arquivos.length !== produto.photos.length) throw Error('Envio incompleto.');
    const transferencia = new DataTransfer();
    for (const [index, foto] of arquivos.entries()) {
      const bytes = Uint8Array.from(atob(foto), c => c.charCodeAt(0));
      const ordem = String(index + 1).padStart(2, '0');
      transferencia.items.add(new File([bytes], produto.sku + '_' + ordem + '_' +
        produto.photos[index].sha.slice(0,10) + '.jpg', { type: 'image/jpeg' }));
    }
    const input = entrada()[0];
    if (!identidade() || !vazio() || fotos().length) throw Error('Cadastro alterado durante a conferência.');
    input.files = transferencia.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(() => fotos().length === arquivos.length && fotos().every(img => img.naturalWidth > 0), 90);
    const salvar = botoesSalvar();
    if (salvar.length > 1 || !identidade()) throw Error('Confira a gravação na aba aberta.');
    if (salvar.length) {
      salvar[0].click();
      await esperar(() => !salvar[0].isConnected || !salvar[0].getClientRects().length);
    }
    return { enviado: true };
  } catch (error) {
    return { erro: error.message };
  }
}

async function navegar(tabId, url) {
  await chrome.tabs.update(tabId, { url });
  for (let i = 0; i < 100; i++) {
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
consultar.textContent = 'Conferir na loja';
enviar.textContent = 'Enviar selecionados';
const controles = cards.map((card, index) => {
  const selecionar = document.createElement('input');
  selecionar.type = 'checkbox';
  selecionar.style.width = 'auto';
  selecionar.disabled = !rows[index].photos.length || !rows[index].barcode;
  const label = document.createElement('label');
  label.append(selecionar, ' Incluir SKU ' + rows[index].sku);
  const estado = document.createElement('p');
  estado.textContent = localStorage.getItem(rows[index].sku) || '';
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
          localStorage.setItem(item.row.sku, item.estado.textContent);
          if (publicar) item.selecionar.checked = false;
        } catch (error) {
          item.estado.textContent = (publicar ? 'Fila pausada · ' : 'Não confirmado · ') + error.message;
          localStorage.setItem(item.row.sku, item.estado.textContent);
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
