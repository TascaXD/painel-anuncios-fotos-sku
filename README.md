# Painel de Anúncios & Fotos por SKU

Conjunto de ferramentas locais para acelerar o cadastro, revisão e padronização de anúncios e imagens de produtos para e-commerce e marketplaces.

> **Origem:** a extensão **Fotos por SKU** evoluiu a partir da [extensao-webp-para-jpg](https://github.com/TascaXD/extensao-webp-para-jpg) (conversão unitária de WEBP para JPG no clique direito).

## Prévia

**Painel de anúncios** — lote de exemplo com validação de título, descrição e alertas de revisão:

![Painel de anúncios](docs/screenshots/painel-anuncios.png)

<details>
<summary>Ver também: Extensão Fotos por SKU (fila de fotos, alertas e download)</summary>

**Fotos por SKU** — exemplo com SKUs sem foto, galeria conferida, alertas por arquivo e seleção para download:

![Extensão Fotos por SKU](docs/screenshots/fotos-por-sku.png)

</details>

## O que tem neste projeto
- **`Painel-de-anuncios.html` / `painel-local.cjs`:** painel local para organizar lotes de anúncios (3 a 5 SKUs por grupo), revisar textos gerados e copiar campos validados.
- **`extensao/` (Fotos por SKU — Manifest V3):** extensão para Chrome/Opera que busca, confere e baixa imagens em lote por SKU.
- **`validador-anuncio.cjs`:** validador automático das regras de anúncio (limite de título, tags HTML permitidas, ausência de termos proibidos e URLs).
- **`DadosSiteApp.cs` / `PreencherDadosSite.cs` / `Abrir Preenchedor Dados SITE.cmd`:** utilitário para auxiliar no preenchimento dos dados do site.
- **`Fluxo-de-anuncios.md`:** guia operacional completo usado por pessoas e por assistentes de IA (Codex/Antigravity) para processar lotes.

## Como rodar em casa
1. **Painel / validador:** requer **Node.js** para rodar `validador-anuncio.cjs` e os testes (`node --test`). O `Painel-de-anuncios.html` abre direto no navegador.
2. **Extensão Fotos por SKU:** abra `chrome://extensions` ou `opera://extensions`, ative **Modo do desenvolvedor** → **Carregar sem compactação** → selecione a pasta `extensao/`.
3. **Dados de trabalho (opcional, privado):** `Catalogo-Shopify-completo.csv` e `Lotes de anúncios/` ficam no repositório privado `TascaXD/arquivos-privados-trabalho` (em `marketplace-cadastro/`).

## Validar
```cmd
node --test extensao.test.mjs galeria-fila.test.mjs identidade-fila.test.mjs
node validador-anuncio.test.cjs
node painel.test.cjs
node painel-dados-site.test.cjs
```

## Para assistentes de IA (Codex / Antigravity)
- Leia `Fluxo-de-anuncios.md` antes de processar lotes ou alterar regras de validação.
- Não altere nomes de arquivos existentes (os atalhos e scripts locais dependem deles).
- Nunca commite `Catalogo-Shopify-completo.csv`, `Lotes de anúncios/`, `config_local.json` ou `.env`.
