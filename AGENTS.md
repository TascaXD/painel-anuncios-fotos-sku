# Regras do Projeto — Marketplace Cadastro (Syma Solutions)

## Atualização automática da extensão Fotos por SKU via GitHub

A extensão `Fotos por SKU` (`extensao/`) usa um atualizador local em 1 clique (*Native Messaging*, pasta `atualizador/`) que consulta e baixa novas versões direto do repositório público **`TascaXD/PROJETOS`**.

Sempre que uma alteração em `extensao/` for concluída e autorizada para distribuição/teste:

1. **Incremente `"version"`** em `extensao/manifest.json` (ex.: `0.7.18` → `0.7.19`).
2. **Gere o pacote ZIP de atualização SEM `catalogo-inicial.csv`** (ex.: `Fotos-por-SKU-<versao>-sem-csv.zip`).
   - **Nunca** publique `catalogo-inicial.csv`, dados internos, chaves ou tokens no repositório público `TascaXD/PROJETOS`.
   - O atualizador local (`atualizador/host.py`) já preserva o `catalogo-inicial.csv` que está no PC de cada operador.
3. **Publique uma Release no GitHub** `TascaXD/PROJETOS` com tag `v<versao>` e o ZIP sem CSV anexado:
   ```cmd
   gh release create v<versao> Fotos-por-SKU-<versao>-sem-csv.zip --repo TascaXD/PROJETOS --title "Fotos por SKU v<versao>" --notes "<resumo>"
   ```
4. **Atualize `fotos-por-sku/versao.json`** no `TascaXD/PROJETOS` contendo obrigatoriamente `version`, `notes` e `downloadUrl`:
   ```json
   {
     "version": "<versao>",
     "notes": "<resumo curto em PT-BR>",
     "downloadUrl": "https://github.com/TascaXD/PROJETOS/releases/download/v<versao>/Fotos-por-SKU-<versao>-sem-csv.zip"
   }
   ```
5. **Aviso de cache:** `raw.githubusercontent.com` tem cache de CDN de até ~5 minutos após atualizar `versao.json`.
6. **Validação da pasta local:** mantenha apenas os 19 arquivos esperados em `extensao/` (verifique com `python -B validar-entrega-extensao.py --somente-arquivos`). Os arquivos do atualizador ficam separados em `atualizador/`.
7. **Antes de publicar:** rode `node --test extensao.test.mjs galeria-fila.test.mjs identidade-fila.test.mjs` e, se mexeu em `atualizador/`, `python -B atualizador\test_host.py`.

## Preservação de regras e segurança

- Não relaxe validações de EAN, referência ou variante para forçar fotos incorretas.
- Só faça commit, push ou publicação de release no GitHub quando solicitado/autorizado pelo usuário.
