# Plano — QA e Auditoria do Ecossistema Syma

## Objetivo e Escopo
Manter a memória compartilhada da frente de **auditoria / QA / diagnóstico independente** (não programador) sobre os aplicativos de cadastro da **Syma Solutions**:
- **Fotos por SKU** (`extensao/`)
- **Galerias por SKU** (`shopify-fotos/` e `preparar-shopify.cjs`)
- **Painel de anúncios** (`Painel-de-anuncios.html`, `painel-local.cjs`, `validador-anuncio.cjs`) — *preservando integralmente a memória existente em `ia/painel-anuncios/`*
- **Auditor Syma** (`C:\Users\Master\Documents\ChatGPT\Auditor Syma`)

## Regras Operacionais e de Negócio Consolidadas
- **Papel de QA:** investigar e diagnosticar sem alterar código dos aplicativos sem solicitação explícita; nunca gravar, aprovar ou enviar dados em sistemas reais (Shopify, INTERSIG, Trello, APIs pagas).
- **Padrão de fotos Syma:** JPEG `1000 × 1000`, produto centralizado (`frameSize = 840px`), fundo branco `#FFFFFF`, peso máximo `100 KB` por foto, sem duplicadas/espelhadas/miniaturas borradas, e conferência pela variante exata (EAN, referência, cor, capacidade, tensão/potência, layout).
- **Ambiente do usuário (Galerias por SKU / Shopify):** notebook extremamente lento (~60s por carregamento do Shopify Admin `https://admin.shopify.com/store/syma-n1/products`). Fluxos que dependam de múltiplos reloads por SKU ou timeouts curtos (`15s`) falham em massa.
- **Governança de chats e modelos:** registradas regras e skills globais (`GEMINI.md`, `papel-e-modelo-do-chat/SKILL.md`, `qa-apps-operacionais`, `qa-e-regressao-de-apps`) com checklists anti-pontos-cegos.

## Critérios de Aceite das Frentes Abertas
- **Fotos por SKU (`extensao/`):** `node --test extensao.test.mjs` 100% aprovado após remoção de exceções hardcoded por SKU, bloqueio/alerta de baixa resolução (`< 400px` / `< 600px`), detecção de espelhadas/rotacionadas 180° e alerta para galerias `> 8` fotos.
- **Galerias por SKU (`shopify-fotos/`):** correção de `navegar()` (sem igualdade estrita de `tab.url`), `validarSku` com timeout compatível (`90s`), feedback de progresso por etapa e descoberta/validação do endpoint GraphQL real de `admin.shopify.com`.
- **Auditor Syma e Painel de anúncios:** reauditoria após as correções já aplicadas pelo chat programador.
