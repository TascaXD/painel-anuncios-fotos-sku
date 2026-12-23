# Plano — Envio de Fotos Shopify (`Galerias por SKU`)

## Objetivo e Escopo
Automatizar o envio de fotos de produtos para a loja Shopify `syma-n1` pelo Opera GX através da extensão local **Galerias por SKU**, garantindo identidade, ordenação de capa e padronização visual no padrão Syma.

Arquivos principais do escopo:
- `shopify-fotos/envio.js` (automação de consulta, upload visual Fase 1, upload direto GraphQL Fase 2 e conferência)
- `shopify-fotos/manifest.json` (permissões da extensão, incluindo `tabs`)
- `shopify-fotos/abrir.js` (atalho de abertura)
- `preparar-shopify.cjs` (montagem da extensão do lote a partir de `fotos-shopify.json`)
- `Lotes de anúncios/<ID>/fotos-shopify.json` e `Lotes de anúncios/<ID>/Galerias por SKU/` (dados e pacote carregado no navegador)

## Funcionalidades
- **Identificação por SKU:** pesquisa `sku:<SKU>` no Shopify Admin, aceitando exclusivamente retorno com exato 1 produto (dispensa segunda leitura interna de SKU/título/EAN).
- **Fase 1 — Fluxo visual otimizado (fallback seguro e notebook lento):**
  - Suporte ao seletor de mídia atual (`Selecionar arquivo`), enviando a capa primeiro, clicando em `Concluído` e depois subindo as fotos restantes.
  - Timeouts ampliados com identificação da etapa no erro (`navegar` 120s, busca 90s, seção Mídia 90s, upload 120s, `Salvar` 60s).
  - Eliminação do 3º carregamento (`about:blank` + reload) após salvar, conferindo galeria e capa direto na ficha aberta.
  - Reaproveitamento de aba do Shopify Admin já aberta ou janela dedicada `900×700` (anti-throttling), com fechamento automático ao concluir sem erros.
  - Checkbox `"Continuar fila se um SKU falhar"`, cache local `link:<SKU>` em `localStorage` (validação 90s), comparação flexível de URL (`urlConfere`) e progresso ao vivo no card.
- **Fase 2 — Modo rápido via GraphQL da sessão:**
  - Sonda diagnóstica + auto-descoberta de endpoints via `performance.getEntriesByType('resource')`.
  - Extração de CSRF da SPA do Shopify (`meta`, `data-serialized-id`, scripts inline, cookie e fallback SSR).
  - Consulta de produto e `mediaCount` em `< 1s` em `/store/syma-n1/admin/api/2025-01/graphql.json`.
  - Upload direto (`stagedUploadsCreate` → `FormData` com `credentials: 'omit'` → `productCreateMedia` em 2 chamadas: capa primeiro + restantes → polling de conferência de `featuredMedia` e `mediaCount`), com fallback automático para a Fase 1 antes de anexar mídia.

## Decisões de Arquitetura e Negócio
- **Fonte de identificação:** a busca `sku:<SKU>` com 1 resultado único define o produto.
- **Isolamento do card Mídia:** toda detecção (`fotos()`, `vazio()`, `midiaExistente()`, contagem de erro) é ancorada em `containerMidia()`, com precedência de `vazio()` para evitar falsos positivos por imagens em descrições/canais/metafields.
- **Trava anti-duplicação no fallback:** fallback para Fase 1 só ocorre se `fotosAnexadas === 0`; se falhar após anexar mídia, o fallback é bloqueado (`podeFallback: false`).
- **Preservação do lote:** manter integralmente a ordem das fotos em `fotos-shopify.json` (1ª foto = capa) ao regerar a extensão com `preparar-shopify.cjs`.
- **Auditoria da vitrine pública:** `www.syma.com.br` aplica bloqueio `HTTP 429` (`web-bot-auth` Cloudflare) ao scraping do `Auditor Syma`; conferências em lote devem priorizar CSV atualizado do Shopify Admin ou consulta autenticada via GraphQL do Admin.

## Regras de Negócio e Segurança
- **Nunca** sobrescrever ou adicionar fotos em produto que já possua mídia (`mediaCount > 0` ou card Mídia preenchido → `Já possui mídia · pulado`).
- **Nunca** enviar sem validar o SHA-256 local de cada imagem antes do upload.
- **Nunca** executar escrita em massa sem autorização explícita do usuário.
- **Padrão Syma de imagens:** `1000×1000` px, JPEG, fundo branco puro `#FFFFFF`, produto centralizado com margem de respiro, sem duplicatas e 100% fiel ao modelo/marca/quantidade.

## Critérios de Aceite
- Suíte simulada `test-envio.cjs` passando (`13/13` cenários).
- Extensão do lote regerada via `preparar-shopify.cjs` preservando `fotos-shopify.json`.
- Conferência real no Shopify confirmando quantidade de fotos, capa principal e ausência de duplicações.
- Nenhum arquivo fora do escopo alterado; memória compartilhada sem segredos ou logs extensos.
