# Handoff — Painel de Anúncios

## Estado e Versão Git
- **Branch:** `master`
- **HEAD atual:** `b41208c` (`Valida qualidade e identidade das galerias`)
- **Commits recentes do Painel de Anúncios:**
  - `b4f27ed` — `feat(painel-anuncios): endurece validador, sincroniza UI com servidor e versiona painel` (este chat)
  - `c080d2c` — `Sincroniza a fila e os SKUs conferidos no INTERSIG com o painel` (outro agente)
  - `4c489ff` — `Bloqueia observações internas nos anúncios` (outro agente)
- **Alterações locais não commitadas (deste chat):**
  - `Painel-de-anuncios.html`: envio direto em 1 clique pelo botão `"Enviar SKUs"`, sem parar na prévia manual, mantendo exibição de SKUs ambíguos quando houver.
  - `painel.test.cjs`: teste de regressão atualizado para o envio direto em 1 clique.

## Bugs e Melhorias Corrigidos neste Chat
1. **Endurecimento de QA (`b4f27ed`):**
   - **M1:** `"Aguardando confirmação"` sem `- Pendência de revisão:` agora falha no validador e bloqueia cópia.
   - **M2:** UI passou a consumir `validation` do servidor como fonte única de verdade.
   - **M3:** sanitização estrita de tags HTML permitidas (`p, strong, h2, ul, li, br`), bloqueando `script/iframe/img/a/style`, `on*`, `javascript:` e URLs no corpo.
   - **M4:** validação explícita de colunas obrigatórias no CSV (`Handle, Title, Option1-3 Value, Variant SKU, Variant Barcodes`).
   - **M5:** arquivos principais do painel versionados no Git.
   - **B1/B2:** normalização NFKC/caracteres invisíveis para `garantias?` (preservando `"garantem"`) e validação real de URL HTTPS na conferência.
   - **B3/B4:** lote de exemplo rotulado e não copiável; estado `"Concluído"` persistido localmente.
2. **Envio direto em 1 clique (não commitado):** elimina a etapa manual intermediária `"Conferir lote"`, disparando `/send` logo após `/preview` quando há registros válidos.
3. **Limpeza operacional:** encerramento de 17 subagentes que permaneciam em `waiting_for_dependents` após concluir os grupos.

## Estado do Último Lote Processado
- **Lote:** `Lotes de anúncios/933e284e-1ef5-481c-8e7b-10d5b30ac271` (40 SKUs, 13 grupos `grupo-0001.txt` a `grupo-0013.txt`)
- **Validação:** `13/13` arquivos aprovados no `validador-anuncio.cjs` (`ok: true`, 0 erros).
- **Resumo dos SKUs:**
  - **37 liberados** para cópia (incluindo confirmações do usuário: `58441` Mondial `MC-JU-02`, `58427` Multi `AC445` EAN `7908685679005`, `58276` Lexar 64GB `LMS0633064G-BNNNG` UPC `843367128891`, `57877` Logitech MX Master 3S Bluetooth Edition Grafite `910-007502` UPC `097855201836`).
  - **2 pendentes** aguardando marca/PN/EAN: `3167` (`grupo-0003.txt`) e `47132` (`grupo-0007.txt`).
  - **1 ignorado** por decisão do usuário: `38014` (`grupo-0013.txt`, desktop montado pela Syma).

## Testes Verificados
- `node --test painel.test.cjs` após a última edição em `Painel-de-anuncios.html` e `painel.test.cjs`: **19 passando, 0 falhando, 1 ignorado** (teste piloto opcional dependente de `PAINEL_LOTE_VALIDACAO`).

## Pendências e Próximos Passos
1. Revisar e commitar as alterações locais do envio em 1 clique (`Painel-de-anuncios.html` e `painel.test.cjs`) quando autorizado pelo usuário.
2. Confirmar marca/PN/EAN dos SKUs `3167` e `47132` caso o usuário queira liberá-los no lote `933e284e-1ef5-481c-8e7b-10d5b30ac271`.
3. Configurar opcionalmente um watcher `/schedule` em `Lotes de anúncios/` para automatizar o processamento de novos `pedido.json` sem `status.txt`.
4. Executar QA independente caso haja novas alterações de risco no painel.
