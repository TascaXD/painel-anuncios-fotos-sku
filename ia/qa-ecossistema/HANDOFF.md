# Handoff — QA e Auditoria do Ecossistema Syma

## Estado e Versão Git
- **Repositório:** `C:\Users\Master\Documents\ChatGPT\Marketplace cadastro`
- **Branch / HEAD observados:** `master` @ `b41208c` (`Valida qualidade e identidade das galerias`).
- **Alterações locais de outros agentes preservadas:** `Painel-de-anuncios.html`, `painel.test.cjs` (ver `ia/painel-anuncios/HANDOFF.md`).
- **Arquivos criados por este chat de QA (somente entregáveis de fotos e memória):**
  - `Fotos-corrigidas/` (`57615/57615_01.jpg`, `57615/57615_02.jpg`, `58584/58584_03.jpg`, `58386/58386_01..03.jpg`, `57930/57930_05.jpg`)
  - `ia/qa-ecossistema/{PLAN.md,TASKS.md,HANDOFF.md}`
- **Artefatos de auditoria no brain da conversa (`0276aaa3-333f-4fef-a6c8-ba5b1c028da2`):**
  - `auditoria-painel-anuncios.md`
  - `analise-auditor-syma.md`
- **Auditor Syma (`C:\Users\Master\Documents\ChatGPT\Auditor Syma`):** sem repositório `.git`.

## Funcionalidades, Bugs Diagnosticados e Correções Aplicadas

### 1. Fotos por SKU (`extensao/`) — Diagnóstico concluído (sem editar código)
- **Causas raiz encontradas por revisão estática em `extensao/gallery-quality.js`, `extensao/photos.js` e `extensao/photo-audit.js`:**
  1. `minimumPhotoSize = 150` permite upscaling forte até `840px` sem alerta de baixa resolução/borramento (caso `57615`).
  2. Exceção hardcoded `auditSku === "58390"` (`gallery-quality.js:350,377`) desliga o filtro de fundo branco; `photo-audit.js` concentra regras em nomes fixos de arquivo de apenas 4 SKUs (`57877`, `58484`, `58389`, `58390`).
  3. `sameAlignedPhoto` (`gallery-quality.js:103-130`) exige proporção `<= 1.045` e deslocamento `±2px`, não detectando espelhamento/rotação 180° (`58584`) nem quase-duplicadas (`58389`, `20440`).
  4. Falta alerta para galerias extensas (`> 8` fotos, caso `58484` com 13 fotos misturando gabinetes) e reforço visual de margem na origem (`photos.js:361-362`).
- **Fotos corrigidas entregues em `Fotos-corrigidas/`** (todas validadas visualmente, JPEG `1000 × 1000`, fundo `#FFFFFF`, `<= 100 KB`):
  - `57615` (Cabo MD9 USB 3.0 × HDMI `9462` / EAN `7897054619738`): `57615_01.jpg` (`42 KB`), `57615_02.jpg` (`70 KB`).
  - `58584` (Pen Drive 64GB Lexar JumpDrive V40): `58584_03.jpg` (`60 KB`, rotação 180° corrigida).
  - `58386` (Microfone Fortrek MIC10): `58386_01.jpg` (`47 KB`), `58386_02.jpg` (`46 KB`), `58386_03.jpg` (`75 KB`) com margem branca e sem foto de braço articulado.
  - `57930` (Acer TravelMate X2 `TMX214-51-50WH` / `NX.BU2AL.001`): `57930_05.jpg` (`28,5 KB`, removidas linhas verticais da tampa); confirmado que a Acer Brasil não publica foto de estúdio com teclado ABNT2 (foto #4 é o render global oficial).
- **SKUs apenas para limpeza manual no Shopify:** `58484` (apagar #7–#13), `57877` (apagar #7), `58390` (apagar #5), `58389` (apagar #5 e revisar #4), `20440` (apagar #3), `20899` (apagar #2).
- **Prompt de correção entregue ao usuário** para rodar no chat programador.

### 2. Galerias por SKU (`shopify-fotos/`) — Reauditoria em andamento
- **Corrigido pelo programador (commit `becfe32` e anteriores):** falso positivo `"Já possui mídia · pulado"` no SKU `58438`, acúmulo de abas do Shopify (`obterAbaTrabalho()`), timeouts ampliados (`90s`/`120s`), remoção do 3º reload (`about:blank`), lote `933e284e-1ef5-481c-8e7b-10d5b30ac271` regenerado (35 SKUs, 173 fotos).
- **Testado ao vivo pelo usuário (com pendências restantes):**
  - Sonda GraphQL falhou nos endpoints chutados (`/store/syma-n1/admin/internal/web/graphql/core` -> `404`; `/store/syma-n1/admin/api/2025-01/graphql.json` -> `403`).
  - Envio do SKU `58438` ficou em `"Conferindo…"` sem feedback de progresso; identificados na revisão estática de `envio.js`: `tab.url === url` rígido (`L368`), `validarSku` com `15s` (`L47`) e ausência de atualização de status por etapa (`L553`).

### 3. Auditor Syma & Painel de anúncios & Skills globais
- **Auditor Syma:** programador aplicou correções de segurança (remoção de chave no pacote, `x-goog-api-key` no header, proteção CSRF/Host/Origin, sanitização CSV), parsing HTML, contradições de voltagem e integração `syma_ecosystem.py` (`16/16` testes unitários reportados pelo programador; ainda pendente de reauditoria independente).
- **Skills e regras globais atualizadas:** `papel-e-modelo-do-chat`, `GEMINI.md`, `qa-apps-operacionais`, `qa-e-regressao-de-apps`.

## Pendências e Próximos Passos
1. **Fotos por SKU (`extensao/`):** aguardar retorno do chat programador sobre o prompt dos 4 ajustes genéricos e reauditar `extensao.test.mjs` + diff.
2. **Galerias por SKU (`shopify-fotos/`):** aguardar os 4 ajustes em `envio.js` (auto-descoberta GraphQL via `performance.getEntriesByType`, `validarSku` `90s`, `navegar()` flexível e progresso ao vivo) + reteste controlado do SKU `58438`.
3. **Auditor Syma e Painel de anúncios:** reauditar quando o usuário trouxer as alterações.
4. **Decisão pendente do usuário:** confirmar se deseja definir **Astra 6.3** como padrão na colinha de bolso (`GEMINI.md` e `papel-e-modelo-do-chat/SKILL.md`).
