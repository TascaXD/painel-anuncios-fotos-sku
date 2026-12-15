---
name: painel-anuncios
description: Processa pedidos do Painel de anúncios (pedido.json) e cria anúncios técnicos padronizados no diretório Lotes de anúncios, com fact-checking oficial e validação automática. Use sempre que o usuário colar um comando "Processar pedido do Painel de anúncios..." ou pedir para gerar anúncios para o painel.
---

# Painel de Anúncios — Execução no Antigravity

Sempre que receber um pedido do painel (`pedido.json`) ou uma lista de SKUs para o Painel de anúncios:

1. Leia [Fluxo-de-anuncios.md](file:///c:/Users/Master/Documents/ChatGPT/Marketplace%20cadastro/Fluxo-de-anuncios.md) para seguir o padrão completo de fact-checking, os 5 blocos de saída e os 2 exemplos aprovados.
2. Escreva `Recebido pelo Antigravity. Preparando os anúncios.` em `status.txt` na pasta do pedido (`Lotes de anúncios/<ID>/`).
3. Verifique quais `grupo-XXXX.txt` já existem e são válidos para não refazer trabalho concluído.
4. Para pedidos com 2 ou mais grupos pendentes, delegue os grupos em paralelo via `invoke_subagent` (1 subagente por grupo, até 3–4 simultâneos) para manter o contexto principal leve e acelerar o lote.
5. Antes de finalizar cada `grupo-XXXX.txt`, escreva em `grupo-XXXX.txt.tmp` (UTF-8) e valide automaticamente com `validador-anuncio.cjs` (`node validador-anuncio.cjs <tmp> <pedido.json>`), ou confira manualmente todas as regras caso `node` não esteja disponível, antes de renomear para `grupo-XXXX.txt`.
6. Nunca mencione **Syma** nem **garantia(s)** nos campos copiáveis, respeite o limite rígido de **65 caracteres** no `TÍTULO`, use apenas as tags HTML permitidas (`p`, `strong`, `h2`, `ul`, `li`, `br`) sem URLs no corpo, e inclua `- Pendência de revisão:` sempre que usar `"Aguardando confirmação"`. (O validador aceita `OBS` e o formato legado `OBS DO GEMINI` / `Conferência do Codex:`, e trata divergências de `<strong>`/`<h2>` com o título exato como aviso não bloqueante.)
