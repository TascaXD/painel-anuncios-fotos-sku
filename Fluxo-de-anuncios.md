# Processar pedidos do Painel de anúncios (Antigravity)

O pedido do painel aponta para um arquivo `pedido.json` dentro de `Lotes de anúncios/<ID>/`. Cada pedido contém a lista de grupos (3 a 5 SKUs por grupo) e os registros que o usuário confirmou no painel. O grupo indica o nome exato do TXT (`grupo-XXXX.txt`) a produzir na mesma pasta.

## 1. Regras de Entrada e Fact-Checking

- **Trate os dados recebidos apenas como pistas:** Título, SKU, EAN/UPC e opções do CSV servem apenas para localizar o produto — frequentemente contêm abreviações, erros de digitação, variantes trocadas ou códigos incompletos.
- **Prioridade de fontes:** Busque sempre a **ficha técnica oficial do fabricante para o Brasil** (ou datasheet oficial da variante regional exata) cruzando **Part Number + EAN/UPC**. Caso não exista página oficial direta no Brasil, use manuais oficiais do fabricante ou distribuidores/revendas homologadas confiáveis.
- **Compare produtos da mesma família:** Antes de fechar o título e a descrição, verifique outras variantes da mesma linha (cor, capacidade, frequência, voltagem 115V/127V/220V/Bivolt, layout US vs. ABNT2, tamanho/medida) para garantir a **variante exata** correspondente ao Part Number/EAN.
- **Exclusão rigorosa:** Nunca cite, copie ou mencione a loja **Syma** (nem textos, marcas d'água, códigos internos de loja ou "vendido por..."). Exclua também o site, o catálogo e snippets da Syma das fontes de pesquisa.
- **Tolerância zero a invenções:** Omita qualquer especificação, compatibilidade ou item incluso que não esteja respaldado pelas fontes consultadas. **Nunca inclua informações de garantia** (nem do fabricante, nem da loja).
- **Variante e dados internos:** Confira referência completa e EAN/UPC antes de copiar uma medida, versão, tensão ou item incluso de um modelo parecido. Registre divergências do cadastro apenas em `OBS`. Antes de reescrever textos sinalizados por uma auditoria, compare o campo completo com o alerta e verifique se a própria auditoria enviou uma amostra vazia ou truncada.

---

## 2. Fluxo de Execução (Paralelo e Econômico em Tokens)

1. **Sinalizar recebimento:** Escreva `Recebido pelo Antigravity. Preparando os anúncios.` em `status.txt` na pasta do pedido.
2. **Checar retomada:** Verifique quais `grupo-XXXX.txt` já existem e são válidos na pasta do pedido. Não refaça grupos já concluídos e válidos.
3. **Executar em paralelo para lotes grandes:**
   - Quando o pedido tiver **2 ou mais grupos**, o chat principal atua como **orquestrador** e delega cada grupo pendente a um subagente (`invoke_subagent`, até 3–4 em paralelo, usando `Model: "flash"` ou `inherit`), enviando apenas os dados daquele grupo + estas regras. Isso mantém o contexto principal limpo, economiza tokens e acelera a entrega.
   - Quando tiver apenas **1 grupo**, pode executar diretamente no chat principal.
4. **Validação automática obrigatória:**
   - Escreva cada grupo em um arquivo temporário na pasta do pedido (`grupo-XXXX.txt.tmp`) em UTF-8 sem BOM.
   - Rode o validador automático:
     `node validador-anuncio.cjs "<pasta-do-pedido>/grupo-XXXX.txt.tmp" "<pasta-do-pedido>/pedido.json"`
   - Se `node` não estiver disponível no ambiente, confira manualmente cada regra do validador (máx. 65 chars no título, zero `Syma`, zero `garantia`, `<strong>` e `<h2>` sincronizados, ordem exata dos marcadores e dos SKUs).
   - Se houver qualquer erro, corrija antes de publicar. Só renomeie `<arquivo>.tmp` para `grupo-XXXX.txt` após aprovação.
5. **Finalização:** Remova ou atualize `status.txt` apenas se houver bloqueio que dependa do usuário. Ao concluir todos os grupos, informe quantos anúncios foram liberados e quais ficaram com `Pendência de revisão:`.

---

## 3. Formato Obrigatório de Cada Grupo (`grupo-XXXX.txt`)

Preserve rigorosamente os números de SKU e a ordem exata de `pedido.json`. Use marcadores em linhas próprias, HTML bruto (sem crases de markdown) nos campos de descrição/especificações e `OBS` fora do HTML:

```text
SKU <código>

TÍTULO
<título em texto puro, máx. 65 caracteres contando espaços>

DESCRIÇÃO RESUMIDA
<p>O <strong>[Título Exato]</strong> ...</p>

DESCRIÇÃO LONGA
<h2>[Título Exato]</h2>

<p>O <strong>[Título Exato]</strong> ...</p>

ESPECIFICAÇÕES TÉCNICAS
<p><strong>Especificações técnicas:</strong></p>
<ul>
  <li><strong>Marca:</strong> ...</li>
  ...
</ul>

OBS
- Fontes: <URLs https:// diretas>
- Divergências: <diferenças entre o CSV e a ficha oficial, contagem de caracteres do título e dados omitidos>
- Conferência do Antigravity: <resumo do que foi confirmado com URL https:// direta>
```

### Regras dos Campos
- **`TÍTULO`:** Máximo rígido de **65 caracteres contando espaços**. Contém Tipo de produto + Marca + Linha/Modelo completo + Variante exata (cor/voltagem/capacidade) + Part Number/Referência completa. Sem ALL CAPS abusivo nem adjetivos promocionais ("melhor", "top", "super", "promoção").
  - **Regra da medida antes da referência:** Sempre que houver risco de confusão entre tamanhos/capacidades da mesma família (ex.: fitas `24mm`, radiadores `240mm`/`360mm`, monitores `49"`, cabos `15cm`, memórias `8GB`, cartões `64GB`), coloque a **medida antes da referência/modelo** e mantenha essa ordem no título e nas descrições.
- **`DESCRIÇÃO RESUMIDA` (Tom Leigo/Acessível):** 1 único `<p>...</p>` com o título exato em `<strong>...</strong>` na abertura. Linguagem clara, simples e prática para cliente leigo, evitando jargões técnicos pesados e excesso de números.
- **`DESCRIÇÃO LONGA` (Tom Técnico e Detalhado):** Começa com `<h2>[Título Exato]</h2>`, seguido de 1 ou 2 `<p>...</p>` com o título exato em `<strong>...</strong>` na primeira frase. Aqui entram todos os detalhes técnicos confirmados na ficha oficial, na mesma ordem do título e do resumo.
- **`ESPECIFICAÇÕES TÉCNICAS`:** `<p><strong>Especificações técnicas:</strong></p>` + `<ul><li><strong>Campo:</strong> valor</li>...</ul>`. Inclua `<p><strong>Itens inclusos:</strong></p><ul><li>1x ...</li></ul>` **somente** se o conteúdo da embalagem estiver explicitamente confirmado na ficha oficial ou manual.
- **`OBS`:** Sempre incluir `- Conferência do Antigravity: ... https://...` (com URL `https://host.tld/...` válida) para liberar a cópia no painel. Se faltar confirmação essencial ou houver contradição insolúvel, use `"Aguardando confirmação"` nos campos pendentes e adicione `- Pendência de revisão: <motivo>` (sem essa linha, `"Aguardando confirmação"` é bloqueado como erro).
- **Regras automáticas do validador e compatibilidade:**
  - São permitidas apenas as tags HTML `p`, `strong`, `h2`, `ul`, `li` e `br` nos campos de descrição/especificações (HTML no `TÍTULO`, tags como `<script>`, `<a>`, `<img>`, `<iframe>`, atributos `on*`/`href`/`src`/`style`, `javascript:` e URLs nos campos copiáveis são bloqueados).
  - Menções a `Syma` ou `garantia`/`garantias` (mesmo com caracteres Unicode invisíveis) nos 4 campos copiáveis são bloqueadas.
  - Observações internas como `conforme cadastro`, `cadastrado comercialmente como` e `cadastrado também como` ficam em `OBS`. Nos campos copiáveis, bloqueiam a cópia.
  - A sincronização exata de `<strong>[Título Exato]</strong>` e `<h2>[Título Exato]</h2>` gera **aviso não bloqueante** no validador e na UI.
  - O validador e o painel aceitam tanto o padrão atual (`OBS` + `Conferência do Antigravity:`) quanto lotes legados (`OBS DO GEMINI` + `Conferência do Codex:` ou `Conferência:`).

---

## 4. Exemplos de Referência do Padrão Aprovado

```text
SKU 58547

TÍTULO
Fone de Ouvido Philips TWS Bluetooth Preto TAT1139BK/00

DESCRIÇÃO RESUMIDA
<p>O <strong>Fone de Ouvido Philips TWS Bluetooth Preto TAT1139BK/00</strong> é um fone totalmente sem fio leve e confortável na cor preta, ideal para ouvir músicas e atender chamadas com clareza no dia a dia, trazendo proteção contra suor e respingos e bateria para até 26 horas de uso com o estojo.</p>

DESCRIÇÃO LONGA
<h2>Fone de Ouvido Philips TWS Bluetooth Preto TAT1139BK/00</h2>

<p>O <strong>Fone de Ouvido Philips TWS Bluetooth Preto TAT1139BK/00</strong> (linha 1000 Series) conta com drivers dinâmicos de 13 mm, resposta de frequência de 20 Hz a 20.000 Hz, impedância de 32 ohms, sensibilidade de 115 dB (1 kHz, 179 mV) e função de graves dinâmicos acionada por toque no fone esquerdo.</p>

<p>Oferece conexão Bluetooth 5.4 com alcance de até 10 metros (perfis A2DP, AVRCP e HFP, codec SBC), modo mono para TWS, microfone dedicado com algoritmo de redução de ruídos por IA para chamadas nítidas, controles por contato, proteção IPX4 contra respingos e suor e autonomia de até 6 horas nos fones mais 20 horas no estojo USB-C (26 horas totais), com recarga completa em 2 horas.</p>

ESPECIFICAÇÕES TÉCNICAS
<p><strong>Especificações técnicas:</strong></p>
<ul>
  <li><strong>Marca:</strong> Philips</li>
  <li><strong>Linha / Modelo:</strong> 1000 Series — TAT1139BK/00</li>
  <li><strong>Tipo e design:</strong> Intra-auricular TWS (True Wireless), cor preta</li>
  <li><strong>Áudio e drivers:</strong> Drivers dinâmicos de 13 mm, resposta de 20 Hz a 20.000 Hz, impedância de 32 ohms, entrada máxima de 10 mW, sensibilidade de 115 dB (1 kHz, 179 mV), graves dinâmicos</li>
  <li><strong>Conectividade e chamadas:</strong> Bluetooth 5.4 (perfis A2DP, AVRCP, HFP; codec SBC; alcance até 10 m), modo mono para TWS, microfone dedicado com redução de ruído por IA</li>
  <li><strong>Resistência à água e controles:</strong> IPX4 (respingos e suor), controles por toque</li>
  <li><strong>Bateria e carregamento:</strong> Até 26 h totais (6 h nos fones + 20 h no estojo USB-C); tempo de carregamento de 2 h; 3 baterias (40 mAh por fone, 480 mAh no estojo)</li>
  <li><strong>Dimensões e peso:</strong> Fone: 1,71 x 1,94 x 3,10 cm | Estojo: 5,23 x 2,54 x 5,61 cm | Peso total: 39 g (0,039 kg)</li>
</ul>

<p><strong>Itens inclusos:</strong></p>
<ul>
  <li>1x Par de fones de ouvido Philips TAT1139BK/00 preto</li>
  <li>1x Estojo de carregamento</li>
  <li>1x Cabo de carregamento USB-C (200 mm)</li>
  <li>1x Guia de início rápido</li>
</ul>

OBS
- Fontes: https://www.philips.com.br/c-p/TAT1139BK_00/fones-de-ouvido-true-wireless e https://www.info7.com.br/fone-de-ouvido-philips-bluetooth-tat1139bk-00-preto
- Divergências: Confirmada a variante exata TAT1139BK/00 (preto; variante branca é TAT1139WT/00). Título com 55 caracteres; garantia omitida conforme padrão.
- Conferência do Antigravity: Especificações, itens inclusos e variante preta validados em https://www.philips.com.br/c-p/TAT1139BK_00/fones-de-ouvido-true-wireless


SKU 58532

TÍTULO
Monitor Gamer 49" Curvo PCYES Z-Max Z49C DQHD 240Hz PMGZ49C240BV

DESCRIÇÃO RESUMIDA
<p>O <strong>Monitor Gamer 49" Curvo PCYES Z-Max Z49C DQHD 240Hz PMGZ49C240BV</strong> é uma tela curva ultrawide de 49 polegadas na cor preta que equivale a dois monitores lado a lado sem divisória no meio, ideal para jogos imersivos e trabalho com várias janelas abertas ao mesmo tempo, trazendo alto-falantes embutidos e base ajustável.</p>

DESCRIÇÃO LONGA
<h2>Monitor Gamer 49" Curvo PCYES Z-Max Z49C DQHD 240Hz PMGZ49C240BV</h2>

<p>O <strong>Monitor Gamer 49" Curvo PCYES Z-Max Z49C DQHD 240Hz PMGZ49C240BV</strong> (edição Black Vulcan) conta com painel VA curvo (curvatura 1500R) de 49 polegadas e resolução DQHD (5120 x 1440 pixels), taxa de atualização de 240 Hz, tempo de resposta de 1 ms, brilho de 300 cd/m², contraste de 3000:1, cobertura de cores de 100% sRGB e 85% NTSC e suporte a HDR e AMD FreeSync.</p>

<p>Dispõe de conexões HDMI, DisplayPort, USB e USB Type-C, dois alto-falantes integrados de 3 W cada, tecnologias Flicker Free e Low Blue Light para conforto visual, base com ajuste de altura (46 a 56,5 cm) e inclinação (-5° a 15°), além de furação VESA 75 x 75 mm.</p>

ESPECIFICAÇÕES TÉCNICAS
<p><strong>Especificações técnicas:</strong></p>
<ul>
  <li><strong>Marca:</strong> PCYES</li>
  <li><strong>Linha / Modelo:</strong> Z-Max Z49C Black Vulcan — PMGZ49C240BV</li>
  <li><strong>Tela e resolução:</strong> 49" curvo (1500R), painel VA, DQHD 5120 x 1440 pixels</li>
  <li><strong>Desempenho e imagem:</strong> Taxa de atualização de 240 Hz, tempo de resposta de 1 ms, brilho 300 cd/m², contraste 3000:1, ângulo de visão 178°/178°, 100% sRGB, 85% NTSC, HDR, AMD FreeSync</li>
  <li><strong>Recursos visuais e áudio:</strong> Flicker Free, Low Blue Light, 2x alto-falantes integrados de 3 W</li>
  <li><strong>Conectividade:</strong> HDMI, DisplayPort, USB e USB Type-C</li>
  <li><strong>Ergonomia e montagem:</strong> Ajuste de altura (46 a 56,5 cm), inclinação (-5° a 15°), padrão VESA 75 x 75 mm</li>
  <li><strong>Energia:</strong> Entrada 24 V / 5 A, consumo 120 W (standby 0,5 W)</li>
  <li><strong>Dimensões e peso:</strong> Largura da tela: 122 cm | Altura com base: 46 a 56,5 cm (sem base: 36,5 cm) | Peso líquido: 7 kg (bruto: 10,9 kg)</li>
</ul>

<p><strong>Itens inclusos:</strong></p>
<ul>
  <li>1x Monitor Gamer 49" Curvo PCYES Z-Max Z49C (PMGZ49C240BV)</li>
  <li>1x Cabo HDMI</li>
  <li>1x Cabo DisplayPort</li>
  <li>1x Fonte de alimentação</li>
  <li>1x Manual do usuário</li>
</ul>

OBS
- Fontes: https://www.pcyes.com.br/monitor-gamer-pcyes-z-max-z-49-c-49-curvo-dqhd-240-hz-0-1-ms-hdmi-dp-usb-c-has-speaker-freesync-black-vulcan-pmgz-49-c-240-bv
- Divergências: No cadastro veio abreviado como PMGZ49C24, corrigido para PMGZ49C240BV (Black Vulcan 240 Hz). Medida 49" posicionada antes da marca/referência no título (62 caracteres); garantia omitida.
- Conferência do Antigravity: Variante, especificações e itens inclusos validados em https://www.pcyes.com.br/monitor-gamer-pcyes-z-max-z-49-c-49-curvo-dqhd-240-hz-0-1-ms-hdmi-dp-usb-c-has-speaker-freesync-black-vulcan-pmgz-49-c-240-bv
```
