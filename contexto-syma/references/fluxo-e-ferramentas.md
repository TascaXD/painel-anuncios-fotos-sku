# Fluxo, ferramentas e preferências da Syma

## Projeto local

O projeto de origem fica em `C:/Users/Master/Documents/ChatGPT/Marketplace cadastro`. Confira os arquivos disponíveis e suas versões no momento da tarefa.

| Arquivo ou pasta | Para que serve |
| --- | --- |
| `Catalogo-Shopify-completo.csv` | Consulta em lote do cadastro exportado. O catálogo pode ter correções posteriores. |
| `extensao/` | Código da extensão Chromium **Fotos por SKU**. A versão está no `manifest.json`. |
| `extensao/catalogo-inicial.csv` | Catálogo inicial incluído no pacote da extensão. |
| `extensao.test.mjs` | Testes de regressão da extensão, executados com `node --test extensao.test.mjs`. |
| `Fotos-por-SKU-*.zip` | Pacotes para distribuição. A versão verificada em 03/12/2026 era 0.6.2. |
| `Painel-de-anuncios.html` e `painel-local.cjs` | Interface e serviço local do painel de textos. |
| `Fluxo-de-anuncios.md` | Procedimento e formato vigentes dos pedidos do painel. Leia antes de processar um pedido. |
| `Lotes de anúncios/` | Lotes e arquivos de saída por pedido. |

## Fotos por SKU

- Quando o produto já tiver fotos no Shopify, sinalize isso no cartão e pule a busca externa automática. Para os demais, abra a galeria do produto mais provável por SKU. Mantenha as outras fontes encontradas em **Substituir fonte**, inclusive as que exigem conferência, com motivo visível. Permita colar uma URL.
- Destaque em verde as confirmações que realmente existem, como referência, EAN, título compatível ou coincidência visual entre fontes. Mantenha as divergências visíveis perto da galeria. Se uma galeria provável for exibida enquanto houver dúvida, diga para qual variante as fotos foram obtidas e o que precisa ser conferido. Deixe pendente quando a identidade não puder ser sustentada.
- KaBuM, Amazon Brasil, Mercado Livre, Pichau, Magalu, fabricante e distribuidores são fontes usuais. Identidade e qualidade da foto pesam mais que a ordem das lojas. Considere revendedores menores quando a ficha confirmar a mesma variante. Quando uma página tiver várias fotos, procure a galeria original e suas URLs maiores em vez de usar só a capa ou miniaturas.
- Remova cópias da mesma foto, inclusive versões com dimensões ou formatos diferentes, mantendo a de melhor qualidade. Preserve ângulos e detalhes distintos. Prévia e saída devem mostrar fundo branco. Componha PNG transparente sobre branco e conserve o contorno do produto ao tratar um fundo escuro. Preserve textos, logotipos, conectores e detalhes da embalagem em melhorias manuais. O usuário prefere tratar manualmente as poucas fotos que exigem restauração por IA.
- Saída padrão da extensão em **JPEG 1000 × 1000**, centralizada, com ocupação visual consistente e arquivos nomeados dentro da pasta do SKU. Na extensão, a compressão tenta ficar em até 100 KB e pode sinalizar arquivos acima do limite. Para restaurações individuais pedidas no chat, o usuário solicitou limite de **100 KB por arquivo** e pediu que o tamanho visual acompanhe as outras fotos do SKU.
- O usuário revisa a fila pelo resumo de SKUs sem foto e quer selecionar, desselecionar e baixar fotos em lote. Se o catálogo confirmar outra variante, descarte a seleção antiga e qualquer resultado em andamento para aquele cadastro. Se o cadastro continuar igual, preserve a seleção.

## Textos para o Cadastro site

- Os campos seguem a ordem usada no INTERSIG. No fluxo do painel, use **título em texto de até 65 caracteres contando os espaços**, **descrição curta em um parágrafo HTML**, **descrição longa em HTML** e **especificações em lista HTML**. Inclua itens da caixa quando a fonte os confirmar. A observação de conferência deve ficar fora dos HTMLs de cadastro.
- Em famílias com várias versões, mantenha a ordem dos títulos consistente e destaque a variante. Se a medida puder ser confundida com o final da referência, escreva a medida antes do código no título e separe os dois em campos próprios nas especificações. Exemplo: `Cabo Extensor Veicular Hikvision 2 m – AE-MC0201-2`.
- A conversa do Gemini **ANUNCIOS DESCRIÇÃO** foi preparada pelo usuário para produzir rascunhos. No painel, os pedidos agrupam até cinco SKUs e geram um TXT por grupo. Confira os dados de cada SKU com fontes independentes antes de liberar a cópia. O **Modo IA** da extensão é um recurso para investigar dúvidas de identificação e não equivale ao fluxo de produção de textos do painel.
- No fluxo de anúncios da Syma, use o catálogo da empresa como pista de identificação. Para comprovar especificações use a documentação da variante exata do fabricante ou de um distribuidor independente. Não use a própria Syma, seus espelhos ou trechos copiados como confirmação independente. Omita garantia e especificações sem fonte. Registre divergências e dados essenciais pendentes em separado.
