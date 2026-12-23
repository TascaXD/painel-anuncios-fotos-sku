# Frentes — QA e Auditoria do Ecossistema Syma

| Frente | Estado | Responsável | Próxima ação |
|---|---|---|---|
| **Fotos corrigidas (lote atual)** | Concluído | QA / Operação | Usuário subir os JPEGs de `Fotos-corrigidas/` (`57615`, `58584`, `58386`, `57930`) e limpar fotos no Shopify (`58484`, `57877`, `58390`, `58389`, `20440`, `20899`). |
| **Fotos por SKU (`extensao/`)** | Aguardando programador | Chat Programador -> QA | Executar prompt com os 4 ajustes genéricos em `gallery-quality.js`, `photos.js`, `photo-audit.js` e `extensao.test.mjs`; depois reauditar. |
| **Galerias por SKU (`shopify-fotos/`)** | Aguardando retorno/programador | Chat Programador -> QA | Aplicar os 4 ajustes pendentes em `envio.js` (`performance.getEntriesByType`, `validarSku` 90s, `navegar()`, progresso ao vivo) e validar 1 SKU (`58438`). |
| **Auditor Syma** | Aguardando reauditoria | QA | Reauditar pasta `C:\Users\Master\Documents\ChatGPT\Auditor Syma` (programador reportou `16/16` testes OK). |
| **Painel de anúncios** | Aguardando reauditoria | QA | Reauditar correções descritas em `ia/painel-anuncios/HANDOFF.md` quando o usuário retornar. |
