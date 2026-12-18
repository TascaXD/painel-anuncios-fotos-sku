# Índice de arquitetura e retomada

Consulte primeiro o estado do Git e o repasse específico da tarefa vigente. Para gerar anúncios, consulte Fluxo-de-anuncios.md.

| Domínio | Código | Testes |
|---|---|---|
| Painel e persistência | Painel-de-anuncios.html, painel-local.cjs | painel.test.cjs |
| Dados do site | painel-dados-site.cjs, DadosSiteApp.cs | painel-dados-site.test.cjs |
| Validação de anúncios | validador-anuncio.cjs | validador-anuncio.test.cjs |
| Fotos por SKU | extensao/workspace.js, matching.js, sources.js, gallery-quality.js (sob extensao/) | extensao.test.mjs, extensao.browser.test.py |
| Shopify | shopify-fotos/envio.js, fotos-shopify.py, preparar-shopify.cjs | simulações e homologação autorizada |
| Fila INTERSIG | fila-intersig.cjs | regressões do painel |
| Entrega Fotos por SKU | validar-entrega-extensao.py | test-validar-entrega-extensao.py |

## Distribuição

- `python -B validar-entrega-extensao.py` verifica inventário e reprodução pelo HEAD Git.
- Acrescente `--zip Fotos-por-SKU-0.7.10.zip` para comparar o pacote existente ao disco.
- `--somente-arquivos` permite diagnóstico parcial sem verificar Git.
- Atualize o inventário ao mudar a composição da extensão. Confirme autorização antes de versionar dados do catálogo.
- `python -B test-validar-entrega-extensao.py` executa testes sintéticos.
