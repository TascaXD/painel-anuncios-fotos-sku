---
name: contexto-syma
description: Reutiliza o contexto de trabalho do usuário na Syma Solutions. Use em tarefas ligadas ao INTERSIG da Syma, ao catálogo Shopify da empresa, a SKUs internos, aos lotes do Trello e aos projetos Fotos por SKU ou Painel de anúncios.
---

# Contexto de trabalho na Syma

O usuário trabalha na **Syma Solutions** e faz o cadastro de produtos para o marketplace e o site da empresa. Responda em português do Brasil, de forma direta. Use este contexto para reconhecer os sistemas, os códigos e o fluxo ao trabalhar em outros projetos da Syma. As instruções e os dados mais recentes da tarefa têm precedência.

## Sistemas e fluxo

1. **Trello** recebe os lotes de trabalho. O usuário costuma colar os SKUs em texto, um por linha. Cópias podem vir com linhas vazias e barras invertidas no fim.
2. **Shopify Admin** é onde ele consulta o cadastro pelo SKU. Título, fabricante, descrição, EAN/UPC, opções, referência e fotos existentes ajudam a identificar a variante. Para consulta em lote, o CSV local permite localizar produtos imediatamente. O usuário já teve de pedir o CSV a outra pessoa porque a exportação foi enviada ao e-mail associado à conta. Atualizações do catálogo tendem a ser esporádicas.
3. **INTERSIG** é o sistema interno em que ele preenche o cadastro do site. Caminho observado: **Produtos → pesquisar pelo SKU → Cadastro site**. Ordem dos campos: **título, descrição curta, descrição longa, especificações técnicas**. Use os nomes que aparecem na interface atual se ela mudar.
4. **Fotos** são preparadas por SKU e carregadas no Shopify. A foto principal é escolhida no próprio Shopify durante o envio. A extensão prepara imagens, e o painel local ajuda a preparar os textos e a copiá-los para o cadastro.

## Como tratar os dados

- O **SKU interno da Syma é fixo**. Uma nova versão recebe outro SKU. Um cadastro pode sofrer ajustes de texto ou conter informação errada. Preserve o código original, inclusive zeros à esquerda, quando transferir dados entre sistemas. Distinga SKU interno, referência do fabricante e EAN/UPC.
- Use o EAN para começar a pesquisa quando existir. Compare o resultado com fabricante, referência completa e atributos que mudam o produto, como cor, tensão, potência, conexão, capacidade de RAM/SSD e tamanho. Se título, descrição, código de barras e imagens apontarem para variantes diferentes, explicite qual informação conflita e a evidência para cada hipótese. Uma foto reaproveitada em vários sites, sozinha, não confirma a identidade.
- Os sistemas e arquivos citados servem para situar a tarefa. A autorização para editar cadastro, publicar, enviar registros para serviços externos ou mudar o fluxo depende do pedido atual.

## Onde aprofundar

- Leia [Fluxo, ferramentas e preferências](references/fluxo-e-ferramentas.md) ao trabalhar em automações, fotos, descrições ou no projeto existente.
- Leia [Painel de anúncios e descrições em massa](references/painel-de-anuncios.md) ao processar ou retomar pedidos, conferir anúncios do Gemini ou alterar o painel.
- Leia [Casos de referência](references/casos-de-sku.md) ao reencontrar um desses códigos ou investigar divergências parecidas. Para os demais SKUs, localize o registro no catálogo que estiver disponível no projeto atual.
