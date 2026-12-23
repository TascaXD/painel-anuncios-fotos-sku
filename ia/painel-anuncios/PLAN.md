# Plano — Painel de Anúncios

## Objetivo e Escopo
Operar e manter o **Painel de Anúncios** local diretamente pelo Antigravity, preparando anúncios técnicos padronizados para cadastro manual no **INTERSIG** (`Produtos → pesquisar pelo SKU → Cadastro site`).

Arquivos principais do escopo:
- `Painel-de-anuncios.html` (interface local)
- `painel-local.cjs` (servidor local, leitura de CSV, geração e status de lotes)
- `validador-anuncio.cjs` (validador automático de estrutura, conteúdo e regras de negócio)
- `painel.test.cjs` (suíte de testes automatizados)
- `Fluxo-de-anuncios.md` e `.agents/skills/painel-anuncios/SKILL.md` (contrato operacional e prompts)

## Funcionalidades
- Entrada de listas grandes de SKUs (ex.: 40–50) com divisão automática em grupos de 3 a 5 SKUs por arquivo `grupo-XXXX.txt`.
- Prévia via `Catalogo-Shopify-completo.csv` com detecção de ambiguidade por `Handle` e preservação de zeros à esquerda nos SKUs.
- Envio direto em 1 clique (`"Enviar SKUs"`) mantendo a exibição de pendências e ambiguidades na interface.
- Idempotência por `attemptId` + `approval` (fingerprint do catálogo) e gravação atômica de `pedido.json` em `Lotes de anúncios/<ID>/`.
- Validação automática no servidor (`validador-anuncio.cjs`) consumida diretamente pela UI.
- Persistência local de SKUs marcados como `"Concluído"`.
- Sincronização da fila e dos SKUs conferidos no INTERSIG com o painel (commit `c080d2c`, realizado por outro agente).

## Decisões de Arquitetura e Negócio
- **Fluxo direto no Antigravity:** o processamento dos lotes ocorre no Antigravity usando `Fluxo-de-anuncios.md` e a skill `painel-anuncios`, sem depender de automação via aba do Gemini/Codex.
- **Servidor como fonte única de verdade:** a UI usa exclusivamente o retorno de `validation` do servidor (`available = validation.ok && !pending`) para liberar ou bloquear o botão de cópia.
- **Encaminhamento automático para chat aberto:** não é suportado nativamente (`agy` CLI ausente e `ConversationService` cria apenas novas conversas). A alternativa nativa recomendada para processamento sem copiar comando é um watcher via `/schedule` monitorando `Lotes de anúncios/` por `pedido.json` sem `status.txt`.

## Regras de Negócio e Validação
- **Título:** texto puro com no máximo **65 caracteres** (contando espaços e pontuação), colocando a medida antes da referência quando houver risco de confusão entre variantes da mesma família.
- **4 campos copiáveis (nessa ordem):**
  1. Título (texto puro)
  2. Resumo / descrição curta (tom leigo/acessível, um `<p>` com o título exato em `<strong>...</strong>`)
  3. Descrição longa (tom técnico, `<h2>` com título exato + `<p>` repetindo `<strong>...</strong>`)
  4. Especificações técnicas (`<ul><li>`) e Itens inclusos (somente se confirmados em fonte oficial)
- **HTML permitido:** apenas `p`, `strong`, `h2`, `ul`, `li`, `br`; zero URLs no corpo copiável e rejeição de tags/atributos inseguros (`script`, `iframe`, `img`, `a`, `style`, `on*`, `javascript:`).
- **Proibições absolutas:** qualquer menção a **Syma**, **garantia/garantias** (inclusive com caracteres invisíveis; `"garantem"` continua permitido) ou observações internas nos campos copiáveis (commit `4c489ff`).
- **Conferência e pendências:** exige `- Conferência do Antigravity:` (ou formato aceito pelo validador) com URL HTTPS válida (`https://host.tld/...`). O uso de `"Aguardando confirmação"` sem `- Pendência de revisão:` bloqueia a cópia.
- **Publicação atômica:** gravar sempre em `.tmp` na mesma pasta, validar com `node validador-anuncio.cjs <tmp> <pedido.json>` (exit 0) e renomear atomicamente para `grupo-XXXX.txt`.

## Critérios de Aceite
- Suíte `node --test painel.test.cjs` passando sem falhas.
- Todos os arquivos `grupo-*.txt` de lotes reais aprovados com 0 erros no `validador-anuncio.cjs`.
- Nenhum arquivo de código do aplicativo alterado fora de tarefas explicitamente autorizadas; nenhum dado privado ou credencial registrado na memória compartilhada.
