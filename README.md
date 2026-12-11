# Mental Math

> **Manutenção:** sempre atualize este README quando mudar o funcionamento do app, especialmente a geração, a seleção, a progressão ou a recompensa.

Treino de cálculo mental para virar uma "calculadora humana": poupar tempo em prova e no dia a dia. PWA local — roda direto no navegador (abra `index.html`), funciona offline e guarda tudo no `localStorage` do aparelho. Sem conta, sem servidor.

> **Única exceção ao offline:** as fontes do Google Fonts (`index.html`). Depois da primeira visita online ficam em cache; só a primeira abertura offline usa fontes locais de reserva.

## Ideia central (v2)

A v1 sorteava a próxima conta entre ~40 famílias, uma a uma, e ajustava a dificuldade com limiares duros — daí o "conta de 4 dígitos e depois uma de 2" e as pausas/"vou pegar mais leve". A v2 troca isso por três princípios:

1. **Trilhas com levels.** Cada operação é uma escada de levels. Um level fixa a *forma* das contas (ex.: "3 dígitos × 1 dígito") e uma **meta de tempo** própria. Só o que varia suavemente dentro do level (tamanho dos números, vai-um…) é adaptativo.
2. **Adaptação contínua e suave.** Dentro do level existe uma posição `m ∈ [0,1]` que anda um passinho a cada conta rumo à **taxa de acerto desejada** (ρ\*). Nunca há salto de dígitos entre contas seguidas.
3. **Recompensa e motivo para voltar.** XP, level por trilha, level geral, estrelas, prova de nível, rodadas curtas com fim, meta diária, sequência de dias.

## Trilhas e levels

14 trilhas; 4 ativas por padrão (as demais são ligadas na aba **Trilhas**):

| Trilha | Levels | Ativa por padrão |
|---|---|---|
| Soma | 14 (unidades → 5 dígitos, com **3 levels de várias parcelas** no meio e no fim) | sim |
| Subtração | 13 (até 5 dígitos, com empréstimos e **3 levels de várias parcelas**) | sim |
| Multiplicação | 14 (tabuada → 3 dígitos × 3 dígitos, incluindo **3 levels de 3 fatores**) | sim |
| Divisão | 12 (tabuada → divisores de 2 dígitos e divisões em sequência) | sim |
| Porcentagem | 6 (10% e 50% → acréscimo/desconto → "é quantos %?" → valor original, variação e descontos sucessivos) | não |
| Contas com vírgula | 6 | não |
| Frações | 11 (comparação, **simplificação**, soma/subtração com **denominadores diferentes**, **fração de uma quantidade**, multiplicação/divisão, tudo com resultado **simplificado**) | não |
| Expressões | 15 (parênteses, cadeias, dois parênteses, **potências, cubos e raízes simples**, **ordem das operações**, **sinal na frente do parêntese**, **× e ÷ em ordem**, **colchetes**, **chaves** **potência de grupo** e, depois deles, **4 levels de misturas com números maiores**) | não |
| Equações | 10 (`x + b = c` até **`x/a ± b = c`**, **`a(x + b) = c`**, **`(x + b)/a = c`**, **proporção** e **parênteses com x dos dois lados**) | não |
| Comparações | 9 (porcentagem → potências → misturas de fração, % e potência; a resposta é **`<`**, **`=`** ou **`>`**) | não |
| Base 10 | 9 (×/÷ por 10, 100 e 1000 → `4 × 10³` e `5 × 10⁻²` → expoente, coeficiente e produto em notação científica) | não |
| Unidades | 9 (km↔m↔cm, massa, capacidade, tempo em base 60, área/volume e velocidade km/h↔m/s) | não |
| Potências e raízes | 7 (quadrados/cubos, bases negativas, raízes exatas, expoentes negativos e combinações) | não |
| Razões e proporções | 6 (simplificação, taxa unitária, proporção direta, escalas e proporção inversa) | não |

Potências e raízes também aparecem em Expressões e Comparações; as trilhas próprias dão prática progressiva desses conteúdos. Razões e proporções incluem contextos de preço por unidade, escalas e trabalho com proporcionalidade inversa.

### Sub-tipos no treino (grupos de levels)

Ao abrir uma trilha na aba **Trilhas**, o **nível atual** aparece em destaque (número, nome e próximo nível) e a seção **Sub-tipos no treino** aparece como um card recolhido (no mesmo padrão dos cards de Ajustes) e, ao tocar, deixa ligar/desligar grupos inteiros de levels. Desligar um grupo tira os levels dele do **treino normal** — treino geral, **"Treinar só esta"**, nivelamento, prova, subida pedida, subida automática, aquecimento e reforço. O **Modo livre continua igual**, mostrando todos os levels.

- Sempre fica **pelo menos um** sub-tipo ligado.
- **Nada é apagado:** estrelas, recordes e histórico dos levels desligados ficam guardados (a escada mostra esses levels apagados).
- A progressão **pula** os levels desligados. Se o nível atual for desligado, a trilha vai para o level ligado mais próximo e a barra/`m` recomeçam nesse level.
- Uma subida em andamento para um level que acabou de ser desligado é **cancelada** (sem perder level nem estrelas).
- A trilha é considerada **concluída** quando todos os levels dos sub-tipos **ligados** foram passados. Se um sub-tipo com levels pendentes for religado, a trilha **reabre** no primeiro level sem estrela.

| Trilha | Sub-tipos (levels) |
|---|---|
| Soma / Subtração | 1–2 dígitos (1–4) · 3–4 dígitos (6, 7, 9, 10) · Várias parcelas (5, 8, 11) |
| Multiplicação | Tabuada (1–2) · Dois fatores (5, 8, 9, 10) · Fatores 11–19 (4, 7) · Três fatores (3, 6, 11) |
| Divisão | Tabuada (1–2) · Divisão por 1 dígito (4, 5, 8) · Divisão por 2 dígitos (7) · Divisões em sequência (3, 6, 9) |
| Porcentagem | Básicas (1–3) · Desconto e acréscimo (4) · "É quantos %?" (5) · Valor original e variação (6) |
| Contas com vírgula | Soma e subtração (1–3) · Multiplicação e divisão (4–6) |
| Frações | Comparação (1, 3, 9) · Simplificação (2) · Soma e subtração (4, 5, 8, 11) · Fração de uma quantidade (6) · Multiplicação e divisão (7, 10) |
| Expressões | Parênteses (1, 2, 4) · Ordem das operações (3, 6, 8) · Potências, raízes e sinais (5, 7, 11) · Colchetes e chaves (9, 10) · Números maiores (12–15) |
| Equações | Básicas (1–2) · Constante ou fração (3, 4, 7) · Parênteses (5, 10) · x dos dois lados (6) · Proporção (8) · Números negativos (9) |
| Comparações | Porcentagem (1–3) · Potência (4–6) · Misto (7–9) |
| Base 10 | Deslocar a vírgula (1–3) · Notação com expoente (4–5) · Notação científica (6–9) |
| Unidades | Comprimento (1–3) · Massa e capacidade (4–5) · Tempo (6–7) · Área e volume (8) · Velocidade (9) |
| Potências e raízes | Potências (1–3, 6) · Raízes e combinações (4, 5, 7) |
| Razões e proporções | Simplificar (1) · Taxa unitária (2) · Proporção direta (3) · Escalas (4) · Proporção inversa (5) · Aplicações (6) |

Cada level tem nome, **meta de tempo** (ex.: Soma Nv 1 = 1,0 s … Nv 10 = 5,8 s) e uma **dica de tática** (mostrada na primeira vez que o level aparece, na prova e na aba Trilhas). **Números negativos:** nos levels finais de dois números de Subtração (3 dígitos − 3 dígitos em diante), Multiplicação (2 dígitos × 2 dígitos em diante) e Divisão (3 dígitos ÷ 2 dígitos e 4 dígitos ÷ 1 dígito) — os levels de várias parcelas não têm sinais —, de ~22% a ~38% das contas (sobe com `m`) vêm com sinal — `menor − maior`, `a − (−b)`, `(−a) × b`, `(−a) ÷ (−b)` — mantendo o número de dígitos do level. A resposta pode ser negativa (tecla ±, ✓ para confirmar) e a dica do level explica a regra de sinais. Essas contas não entram nos pesos de vai-um/empréstimo.

### Expressões: grupos, colchetes e chaves

Os 5 últimos levels da trilha (7–11) usam uma **árvore de expressão** (`X` em `05-expression-terms.js`) em vez de lista de termos, para poder aninhar grupos. Contas **pequenas de propósito**: o foco é a estrutura (sinal, ordem, aninhamento), não o cálculo pesado — o gerador rejeita qualquer conta cujo resultado **ou operando** passe do limite do level (100 nos levels 7–9, 150 no 10, 120 no 11).

| Lv | Nome | O que treina | Exemplo |
|---|---|---|---|
| 7 | Sinal na frente do parêntese | `−` na frente do grupo troca o sinal de tudo dentro | `20 − (5 − 2)`, `−(3 − 8) + 4` |
| 8 | Multiplicação e divisão em ordem | `×` e `÷` têm a mesma prioridade (esq → dir), antes de `+`/`−` | `24 ÷ 6 × 2`, `(14 + 10) ÷ 6` |
| 9 | Colchetes e parênteses | `[ ]` é só um parêntese de outro formato; de dentro para fora | `[(8 + 4) × 2] − 5` |
| 10 | Chaves, colchetes e parênteses | idem, três níveis: `( )` → `[ ]` → `{ }` | `{30 − [4 + (9 − 6)]} × 2` |
| 11 | Potência de grupo e sinais | potência aplicada ao grupo; `−3²` ≠ `(−3)²` | `(2 + 3)²`, `−3² + 20`, `(−4)² − 5` |

- **O formato do símbolo vem do aninhamento**, não é sorteado: o grupo mais interno é `( )`, o que contém um `( )` é `[ ]` e o que contém um `[ ]` é `{ }` (máx. 3 níveis). Os três são o mesmo símbolo matemático (agrupar); a tela os desenha igual, só muda o formato.
- Divisões são sempre **exatas** em todos os passos (o gerador parte do quociente) e a resposta é inteira; pode ser negativa (tecla ±).
- **Voz:** cada símbolo é dito pelo nome ("abre colchetes", "fecha chaves") e o `−` na frente de grupo/base é lido como "menos".
- **Tela:** a fonte encolhe com o tamanho da conta (`.fit-chars`) para não passar da largura do celular.
- **Migração:** quem já tinha concluído a trilha (6/6) antes dos levels novos volta ao level 7 (as estrelas ficam); trilhas realmente concluídas não mudam.

### Frações e Equações (v2 da escada)

**Frações (11 levels)** — a resposta pode ser uma **fração simplificada**: o teclado troca `±` e vírgula pela tecla **`/`** (também vale o `/` do teclado físico) e a pessoa digita `3/4`. Fração não simplificada (`6/8`) conta como erro; resposta inteira digita-se só o número. Nunca há auto-envio nesses levels (use ✓). Item: `answerFrac {n,d}` (irredutível) + `answer` = valor (só para verificadores); `fmtAnswer`/`fracTypedMatches` em `04-operations.js`.

| Lv | Nome | Exemplo → resposta |
|---|---|---|
| 1 | Comparar: mesmo denominador ou numerador | `3/8 ? 3/4` |
| 2 | **Simplificar fração** | `18/24 = ?` → `3/4` |
| 3 | Comparar: multiplicação cruzada | `3/4 ? 5/6` |
| 4 | Soma/subtração (mesmo denominador, resultado inteiro) | `11/3 − 5/3` → `2` |
| 5 | **Mesmo denominador, simplificando** | `7/10 + 1/10` → `4/5` |
| 6 | **Fração de uma quantidade** | `3/4 de 48` → `36` |
| 7 | Multiplicar e dividir (resultado inteiro) | `35/3 × 3/7` → `5` |
| 8 | **Um denominador é múltiplo do outro** | `5/6 − 2/3` → `1/6` |
| 9 | Comparar quase-empates | `4/13 ? 1/2` |
| 10 | **Multiplicar e dividir, simplificando** | `3/4 × 2/9` → `1/6` |
| 11 | **Denominadores diferentes** | `1/2 + 1/3` → `5/6` |

Geradores: `fracSimplify`, `fracAddSubSimplify`, `fracOfQty`, `fracAddSubDiff(m,'multiple'|'other')`, `fracMulDivSimplify` em `06-tracks.js`. Resultados podem ser impróprios (`13/12`); não há número misto.

**Equações (10 levels)** — resposta sempre inteira. As formas novas usam `eqL`/`eqR` (listas de segmentos: texto ou fração `{n,d}`) em vez de `a,b,c,d`; tela (`UI.eqSide`), voz (`speakSegs`) e teste usam a mesma lista.

| Lv | Nome | Exemplo |
|---|---|---|
| 1–2 | `x + b = c` · `ax = c` | `x − 7 = 2` · `6x = 30` |
| 3 | **`x/a ± b = c`** | `x/3 + 8 = 15` |
| 4 | `ax + b = c` | `3x + 10 = 28` |
| 5 | **`a(x + b) = c`** | `2(x + 4) = 26` |
| 6 | `ax + b = cx + d` | `5x + 9 = 4x + 17` |
| 7 | **`(x + b)/a = c`** | `(x + 4)/3 = 7` |
| 8 | **Proporção `x/a = b/c`** | `x/4 = 9/6` → `6` |
| 9 | Com números negativos | `−5x − 20 = −90` |
| 10 | **`a(x + b) = cx + d`** | `2(x + 1) = x + 9` |

**Migração:** `LADDERS.fracoes = {v:2, map:[1,3,4,7,9]}` e `LADDERS.equacoes = {v:2, map:[1,2,4,6,9]}` (level, estrelas, subida, recordes, dicas e histórico acompanham; quem tinha concluído reabre no primeiro level novo sem estrela). Cache atual do service worker: `mental-math-v2-46`.

### Comparações, Base 10 e Unidades (3 trilhas novas)

**Comparações (9 levels)** — a resposta é sempre **`<`**, **`=`** ou **`>`** (teclado próprio, sem auto-envio). Cada lado é um operando **exato** `{texto, num, den}`: fração (`3/4` = 3/4), porcentagem (`35%` = 35/100), potência (`2⁵` = 32/1) ou "fração de uma quantidade" (`3/4 de 20` = 15/1). A relação é decidida por **multiplicação cruzada de inteiros** (`num₁ × den₂` vs `num₂ × den₁`), nunca por ponto flutuante; por isso `1/3 ? 33%` e `2¹⁰ ? 10³` são exatos.

| Lv | Nome | Exemplo |
|---|---|---|
| 1–3 | Porcentagem simples, desconto e aumento/desconto em sequência | `30% de 80 ? 25% de 100` · `20% off de 150 ? 30% off de 100` · `100 +10% −10% ? 100` |
| 4–6 | Potências: mesmo expoente, quase empates e sinais | `3⁴ ? 4⁴` · `2⁵ ? 5²` · `(−2)³ ? (−3)²` |
| 7–9 | Misto: fração × %, potência × fração de quantidade, % de potência | `3/8 ? 40%` · `2⁴ ? 3/4 de 20` · `50% de 2⁵ ? 3²` |

Itens usam `op:'comparacao'` e `left`/`right`; `isCompareItem(item)` cobre tanto essa trilha quanto a comparação antiga de frações (`fracao_comparacao`, mantida para o histórico).

**Base 10 (9 levels)** — L1–3 deslocam a vírgula com `terms`/`ops` normais (`2,35 × 100`, `47 ÷ 10`) e mostram `10`, `100`, `1000` literalmente. L4–5 usam `4 × 10³` / `5 × 10⁻²` (potência de dez de verdade). L6–9 são equações com `op:'base10'` e `mode`:

| Lv | Nome | Exemplo → resposta |
|---|---|---|
| 1–3 | Multiplicar/dividir por 10, 100 e 1000 | `47 × 100` → `4700` · `3,2 ÷ 10` → `0,32` |
| 4–5 | Notação com expoente positivo/negativo | `4 × 10³` → `4000` · `5 × 10⁻²` → `0,05` |
| 6 | Qual é o expoente? (`mode:'exp'`) | `7000 = 7 × 10^?` → `3` |
| 7 | Notação científica normalizada (`mode:'norm'`) | `0,0052 = 5,2 × 10^?` → `−3` |
| 8 | Qual é o coeficiente? (`mode:'coef'`) | `? × 10⁴ = 36000` → `3,6` |
| 9 | Produto em notação científica (`mode:'product'`) | `(3 × 10²) × (2 × 10³) = 6 × 10^?` → `5` |

Respostas podem ter **até 3 casas decimais** nessa trilha (`features.decimalPlaces`/`maxDecimals`); expoentes negativos usam a tecla **±**.

**Unidades (9 levels)** — conversões nos dois sentidos, sempre com fator exato. A tabela `UNIT_TABLES` guarda a unidade-base e o fator de cada unidade; o item leva `value`, `from`, `to`, `unitType`, `factor` e `answer`. Comprimento percorre a escada completa km · hm · dam · m · dm · cm · mm; massa usa kg↔g, capacidade L↔mL, tempo h↔min↔s (base 60: `2,5 h = 150 min`, `135 min = 2,25 h`), área/volume (`1 m² = 10000 cm²`, `1 m³ = 1000 L`, `1 cm³ = 1 mL`) e velocidade (`72 km/h = 20 m/s`, ÷/× 3,6).

### Contas de várias parcelas (Soma, Subtração, Multiplicação e Divisão)

Além das contas grandes entre **dois** números, cada operação básica tem 3 levels em que a **mesma operação se repete** em 3–4 números **menores** (ex.: `384 + 278 + 398 + 210`, `20 × 3 × 15`, `1250 − 384 − 278 − 210`, `2520 ÷ 3 ÷ 4 ÷ 5`). Nada de misturar tipos de conta aqui — isso é papel das Expressões. Eles ficam **intercalados** com os levels de dois números, para equilibrar "uma conta grande" e "várias contas pequenas":

| Trilha | Levels de várias parcelas (posição na escada) |
|---|---|
| Soma | 5 — 3 números de 2 dígitos · 8 — 3 números de 3 dígitos · 11 — 4 números de 3 dígitos |
| Subtração | 5 — a − b − c (2 dígitos) · 8 — a − b − c (3 dígitos) · 11 — a − b − c − d |
| Multiplicação | 3 — 3 fatores de 1 dígito (às vezes 4) · 6 — 3 fatores com uma dezena redonda (`20 × 3 × 15`) · 11 — 3 fatores de até 2 dígitos |
| Divisão | 3 — duas divisões na tabuada · 6 — 3 dígitos ÷ 1 dígito ÷ 1 dígito · 9 — 4 dígitos em 3 divisões |

- **Gerador** (`addChain`, `subChain`, `mulChain`, `divChain` em `06-tracks.js`): devolve `terms`/`ops` (mesmo formato das cadeias de Expressões, então tela, voz e correção já funcionavam) e `features.chain`. Somas têm parcelas "redondas" ocasionais (ex.: 210); subtrações partem do resultado (nunca ≤ 0); divisões partem do quociente (exatas em **todos** os passos); produtos têm teto (ex.: 3 fatores de 2 dígitos ≤ 3 000–9 000).
- **Meta e limite próprios:** cada level tem sua `goal` (ex.: Soma 4 números de 3 dígitos = 6,8 s), pequena/grande e meta × limite funcionam como nos demais.
- **Tela:** contas com 3+ parcelas encolhem a fonte pelo nº de caracteres (`.fit-chars`), como as expressões longas.
- **Migração de quem já treinava:** a escada antiga foi remapeada (`LADDERS` em `06-tracks.js`, `remapLadder` em `07-storage.js`): level, estrelas, subida em andamento, recordes, janela de contas, dicas vistas, histórico e marcos acompanham o level antigo para a nova posição (a forma de cada level é preservada). Os levels novos começam sem estrela e mostram a dica na primeira vez; quem tinha **concluído** a trilha volta ao primeiro level novo sem estrela (estrelas ficam). Cada trilha guarda `ladder` (versão da escada) e a migração roda uma única vez. Ao mexer nas escadas de novo, some uma versão em `LADDERS` com o mapa antigo → novo.

### Expressões grandes (levels 12–15)

Depois de dominar os levels 1–11 (estrutura, sinais, grupos), os 4 últimos levels de Expressões **mantêm o estilo misto** (`+ − × ÷`, grupos, às vezes potência) mas **aumentam os números** — ainda bem menores que nas contas de dois números das trilhas básicas. É a ponte entre "entendo a ordem" e "faço de cabeça com números de verdade".

| Lv | Nome | Estrutura | Exemplo |
|---|---|---|---|
| 12 | Misturas maiores | sem grupos; 3–4 operações; × e ÷ antes de + e −; números de 2 dígitos | `48 + 7 × 13 − 96 ÷ 8` |
| 13 | Parênteses e números maiores | 1 nível de `( )`; 3–4 operações | `(47 + 38) × 6 − 120 ÷ 8` |
| 14 | Colchetes e números maiores | `[ ( ) ]`; 4–5 operações | `[(48 + 27) × 4 − 150] ÷ 6` |
| 15 | Chaves, potências e números maiores | `{ [ ( ) ] }`; 4–6 operações; quadrados e `(a ± b)²` | `{[(8 + 4) × 5 − 36] ÷ 6 + 3²} × 2` |

- **Gerador** (`exprMix` em `06-tracks.js`): monta a árvore com divisões exatas, nenhum passo negativo, teto de valor por level (500 / 900 / 1 200 / 1 800), mínimo de 3 tipos de operação por conta e limite de caracteres (26–38) para caber no celular. Parênteses só aparecem onde a precedência exige, e a profundidade (`( )`, `[ ]`, `{ }`) é exigida por level.
- **Migração:** quem tinha concluído as Expressões (11/11) volta ao level 12 (as estrelas ficam).

Os geradores ficam em `06-tracks.js` e garantem resposta exata, resposta inteira (ou decimal de ≤ 2 casas; até 3 casas nas trilhas **Base 10** e **Unidades**), sem resposta negativa (exceto equação, comparação, Expressões e expoentes da Base 10, onde a resposta pode ser negativa — digite com a tecla ±) e forma de dígitos fixa por level.

## Como a dificuldade se ajusta

- **Zonas por conta correta:** `fast` = dentro da meta (XP extra), `ok` = acima da meta mas dentro do limite, `slow` = acima do limite (ver "Contas grandes × pequenas"). Erro nunca tem zona.
- **Passo de m:** `m ← m + 0,06 × (y − ρ*)`, com `y = 1` se acertou em zona `fast/ok`. É uma aproximação estocástica (Robbins-Monro): converge ao ponto em que a pessoa acerta ρ\* das contas. O passo por conta é minúsculo (média ≈ 0,01–0,02), sem degraus.
- **Desafio** (Ajustes): ρ\* = 0,90 *Tranquilo*, 0,82 *Equilibrado* (padrão), 0,72 *Intenso*.
- **Level nunca cai.** Errar não desconta XP nem derruba level. Se a pessoa patinar (< 55% de acerto em 12 contas com `m` no piso), o **próximo bloco** da trilha roda no level anterior (**reforço**, rende 70% do XP), `m` volta a um ponto confortável e o reforço dura um bloco só — sem aviso humilhante.
- **Lapso de digitação:** erro em < 350 ms, número invertido (45 vs 54) ou um dígito trocado (57 vs 56) é lapso motor: fica no histórico, mas não mexe em `m`, XP nem pesos (e na prova/nivelamento a conta é reposta).
- **Pesos internos por padrão** (herdado da v1): vai-um, empréstimo, grupo de %, casas decimais e caso da fração enviesam a geração para onde a pessoa erra/demora mais (sempre com piso de aleatoriedade); pesos por dígito da tabuada + "pontos cegos" (pares específicos lentos voltam até limpar); inversão rara ("? × 8 = 56"); **andaime** — dica de método após 3 erros seguidos no mesmo padrão.

## Rodadas e blocos

Uma **rodada** inclui todos os itens no tamanho escolhido: Curta 12 / Padrão 20 / Longa 32 contas. Aquecimento, nivelamento e subidas pedidas usam vagas desse total; não são acrescentados por fora. Os blocos especiais podem ocupar a rodada toda quando não sobrar espaço para treino normal. O ajuste fica em **Ajustes › Treino**.

Há dois jeitos de ordenar as contas (Ajustes › **Ordem das contas**):

- **Alternada (padrão) — prática intercalada.** A rodada sorteia até **3 trilhas** (`MIX_TRACKS`; favorece as mais fracas, há mais tempo sem treino, em reforço ou com subida pedida) e **alterna entre elas conta a conta**, dividindo as contas por igual (mínimo 3 por trilha, `MIX_MIN_PER_TRACK`). A ordem é sorteada: todas as trilhas se revezam em cada "ciclo", mas a sequência muda de ciclo para ciclo e **nunca repete a mesma trilha em seguida**, então não dá para prever a próxima conta. Cada trilha mantém o próprio level, `m`, aquecimento, reforço e XP — é um *bloco misto* (`kind:'mix'`) com um sub-bloco por trilha (`Engine.beginBlock`/`_pickMixSub`). O selo do topo troca de trilha a cada conta, e as introduções (dica do level na 1ª visita, reforço, aviso do aquecimento relâmpago) aparecem juntas, antes da primeira conta. Com menos de 2 trilhas ativas, ou rodada pequena demais para 3 contas por trilha, a rodada usa blocos.
- **Em blocos (clássico).** Uma sequência de **blocos**; cada bloco tem 6–8 contas de **uma trilha e um level**. A mistura entre trilhas acontece entre blocos (favorecendo trilhas mais fracas e há mais tempo sem treino; nunca a mesma trilha duas vezes seguidas).

Nivelamentos e subidas de level continuam como blocos próprios nos dois modos (a subida entra depois do bloco misto). **Folga pelo custo de troca.** Alternar o tipo de conta a cada conta custa uns décimos de segundo que no bloco não existem (reconhecer a operação, trocar de estratégia). Por isso, no modo alternado, cada conta ganha uma folga no **limite e na meta** (a distância entre os dois é mantida): 12% do limite, entre 0,3 s e 1,0 s (`MIX_SLACK_*`, `Engine.mixSlack`) — quase fixa nas contas rápidas, onde o custo mais pesa, e limitada nas lentas. A folga vale para zonas, XP, adaptação de `m`, prazo de abandono e o limite mostrado na introdução. Provas, subidas e nivelamentos (blocos próprios) e a aba Trilhas continuam com os tempos base. Um recorde de mediana (`bestMedian`) feito em blocos fica um pouco mais difícil de bater no alternado.

Ordem: **nivelamentos** (trilhas novas) → treino, com blocos de **subida de level** no meio quando a pessoa pediu. No primeiro bloco de cada trilha pode haver **aquecimento**: contas um level abaixo, dentro do orçamento da rodada (rendem metade do XP; com "aquecimento relâmpago" ligado — só nas 4 operações básicas — a conta borra após 1,5 s, e o app avisa uma vez por rodada, antes das primeiras contas que somem). Em **Ajustes › Treino** você escolhe se o aquecimento existe e quantas contas deseja; se o orçamento estiver apertado, a quantidade pode ser limitada para manter o total escolhido.

Não existem mais modos Ultimate/Intervalado/HIIT nem pausas automáticas por "frustração/fadiga": a rodada termina sozinha, e a pessoa pode pausar (também automático ao esconder o app) ou sair a qualquer momento (rodada parcial é salva).

## Nivelamento

Na primeira vez numa trilha, 6 contas em escada (acerto bom sobe 1 level, o resto desce 1), começando em ~40% da trilha. O resultado é a média dos últimos 4 levels, sem passar do melhor level acertado — começa um pouco abaixo da habilidade, para as primeiras contas serem vitórias. Levels abaixo recebem 1★.

## Contas grandes × pequenas, limite × meta
Metade das contas de cada level é **grande** (parte alta do level, mais tempo) e metade é **pequena** (parte baixa, rápida) — o sorteio é balanceado dentro de cada bloco. Cada conta tem:
- **Limite** (decide): pequena = 1,25 × G, grande = 2,0 × G, onde G é o tempo-base do level (ex.: Soma Nv 10: pequena 7,3 s, grande 11,6 s; Multiplicação Nv 6: 6,3 s / 10 s). Só o limite decide se o acerto valeu "no tempo" e se a subida/prova passa (mediana de *tempo ÷ limite* ≤ 1,1).
- **Meta** (bônus): o limite menos uma folga de 20% (entre 0,3 s e 2 s). Bater a meta rende XP extra e conta para as estrelas, mas **nunca bloqueia** o avanço.
Aquecimento, reforço e nivelamento usam uma medida média (1,7 × G, a antiga). Para ajustar: `LIMIT_MULT`, `BIG_SHARE` e `META_GAP_*` em `02-engine-constants.js`, e o `goal` de cada level em `06-tracks.js`. A aba Trilhas mostra, por level, a mediana recente × limite de pequenas e grandes.

## XP, barra e subida de level

- **XP por acerto:** `fast` 10, `ok` 6, `slow` 3, × (0,8 + 0,4·m). Erro = 0 (nunca negativo). **Combo:** +1 XP a cada 5 acertos seguidos (até +4); erro zera o combo.
- O mesmo XP enche a **barra do level da trilha** (120 + 40·(L−1) XP) e soma no **XP geral**.
- Barra cheia **e** `m ≥ 0,55` → a trilha ganha o selo **Recomendado** (a barra continua com o efeito visual de 100%). O app **não impõe** mais nenhuma prova: quem decide quando subir é a pessoa.
- **Subida automática:** se o app estiver *muito* seguro — barra cheia, `m ≥ 0,92` e as últimas 20 contas do level com ≥ 95% de acerto e ≥ 50% dentro da meta (com o treinador ligado: ≥ 85% dentro do limite folgado, `AUTO_UP_INLIMIT`) — ele sobe o level sozinho (1★, com aviso na conquista). Fora isso, só recomenda (`AUTO_UP_*` nas constantes).
- **Subir de level a qualquer momento:** na aba Trilhas (ou no aviso "Recomendado" da Início) toque em **Subir de level**. A partir daí, só **aquela trilha** passa a receber contas do **level seguinte** (em rodada geral, até 8 por rodada; em "Treinar só esta", todas de uma vez), e as outras trilhas seguem normais. Ao completar **12 contas** (`CLIMB_ITEMS`), o app decide: sobe com **≥ 75% de acertos** (9/12) **e** mediana de tempo ÷ limite ≤ 1,1. **★** = passou; **★★** = ≥ 5 dentro da meta; **★★★** = ≥ 11 acertos e ≥ 8 dentro da meta. Bônus de XP 40/70/100. Lapsos de digitação não contam. A pessoa pode cancelar a subida a qualquer hora.
- Passou → level seguinte (`m` recomeça em 0,15, barra zerada). Não passou → **nada se perde** (nem barra, nem estrelas, nem level): o pedido some e dá para pedir de novo. No último level, "subir" conclui a trilha (patente Mestre).
- Na aba Trilhas, toque num level já conquistado com menos de 3★ na escada para **refazer a prova** (8 contas) e melhorar as estrelas (não muda o level atual).
- Terminou o último level → trilha **concluída** e entra em **Mestre**: até 5 patentes (400 XP cada), e a meta de tempo encolhe 7% por patente — o treino de velocidade nunca acaba.

## Recompensas e retenção

- **Level geral** (XP acumulado = 100·(n−1)^1,6) com títulos (Iniciante → Calculadora Humana).
- **Meta diária** com anel de progresso, **bônus de 50 XP** e **sequência de dias** (+ faixa da semana, aviso de sequência em risco). Em Ajustes → *Metas e desafio*:
  - **Tipo de meta:** por **contas** (sugestões 20/40/80/150, ou qualquer número até 9999; padrão 40) ou por **tempo** (sugestões 5/10/20/30 min, ou qualquer valor até 600; padrão 10).
  - **Relógio do dia:** conta o tempo de treino enquanto há rodada — acertando, errando ou deixando a conta passar. **Não** conta com a rodada pausada, com o app escondido nem nas telas de introdução/aviso. Fica guardado só para o dia atual (`Store.data.dayTimer`; zera quando o dia vira) e acumula mesmo na meta por contas, então trocar de tipo no meio do dia não perde nada. Com meta por tempo, o HUD do treino mostra `⏱ tempo / meta`.
  - **Aviso de meta batida:** *Discreto* (toast, som e confete; as contas seguem) ou *Tela* (pausa as contas e mostra uma tela com **Continuar** ou **Sair**). O bônus de XP vale nos dois. A tela nunca interrompe uma conta: se a meta bate no meio de uma conta (meta por tempo), ela espera a conta terminar — respondida ou com o tempo esgotado — e entra depois do feedback, antes da próxima.
- **Fim de rodada:** 1–3 estrelas (sempre ≥ 1 ao concluir), +20 XP de conclusão, XP com contagem animada, barras das trilhas "de → para", lista de conquistas (level, estrelas, patente, recordes de mediana, prova liberada…).
- **Recordes pessoais** por level (mediana do bloco), confete, sons/vibração, balões de XP e combo no treino.

## Fluência e Mapa de habilidades

Medem a **velocidade separada do tamanho**. Só observam: nenhuma meta, XP, `m`, prova ou regra de progressão muda por causa delas, e **não existe meta nova** — a referência é a meta que cada level já tem.

- **Domínio** = as ★ (passou o level), como sempre foi.
- **Fluência** = `z`, o tempo da conta ÷ a meta do level *no tamanho daquela conta* (a meta das pequenas vale em `m_eff` 0,3, a das grandes em 0,7, interpolada entre elas). `z` = 1,0 é exatamente a meta. Estados: **fluente** (z ≤ 1,0 e acerto ≥ 70%), **a caminho** (≤ 1,3), **lento** (> 1,3), **medindo** (< 10 acertos no level).
- **Por que corrigir pelo tamanho:** `m` se adapta até ~ρ* das contas caberem no limite, então a razão bruta tempo/meta fica perto de 1 para qualquer pessoa (o lento fica em `m` baixo, o rápido em `m` alto). Simulando usuários virtuais com o motor real, a razão bruta quase não separa perfis; a ajustada acompanha a velocidade de forma monótona.
- Guardada por level em `tr.flu[level] = {n, c, z, a, t}` (média móvel de ~15–20 contas). Entram treino, prova e subida em contas pequenas/grandes, sem lapsos; aquecimento, reforço e nivelamento ficam de fora. Quem já treinava tem o histórico reconstruído do log uma única vez (`fluInit`), limitado às últimas 5.000 contas.
- **Onde aparece:** selo ●/◐/○ em cada level da escada (aba Trilhas), linha "Fluência neste level", **Mapa de habilidades** em Estatísticas (trilha × level, toque num level para detalhes; "esfriando" = 14+ dias sem treino) e uma tabela no relatório para IA.
- **Trava de realismo:** o teste `metas` compara as metas com um baseline e falha se alguma ficar mais de 10% mais apertada. Se for intencional, confira se continua humanamente possível (2 dígitos × 2 dígitos leva 5 s) e atualize o baseline.

## Treinador: Esticar, Acelerar, Manter

O app decide **o que** treinar (nunca como). Cada bloco de treino é de um de três tipos, escolhido por sorteio ponderado em `Coach.choose`:

- **Esticar** (tamanho): level atual com relógio folgado (limite × `REACH_LIMIT_MULT` = 1,6). Move `m` como o treino normal; **não entra na fluência**.
- **Acelerar** (velocidade): tamanho parado (`m` entre 0,3 e 0,6) e só o relógio se mexe. O prazo é `meta × degrau`: começa de onde a pessoa está (`z × 1,15`, entre 1,0 e 2,0) e aperta 0,03 a cada acerto no prazo, afrouxa 0,07 a cada estouro (~70% de acerto), **nunca abaixo de 1,0 × a meta** (salvo o degrau aberto, abaixo). Não mexe em `m`, barra nem pesos. Alvo: levels lentos, a caminho, ou sem medida (o Acelerar é o instrumento que mede). Retornos decrescentes (`peso / (1 + itens/60)`) fazem os levels se revezarem.
  - **Degrau aberto:** quem já é *fluente* num level (z ≤ 1,0, acerto ≥ 85%) continua no Acelerar com peso baixo e o prazo pode descer abaixo da meta, **mas só até 0,8 × meta** (`SPRINT_F_FLOOR`; a meta já é ~20% mais apertada que o limite). Chegou lá, o level sai do Acelerar. Quem não é fluente segue com piso de 1,0 × meta.
- **Manter**: level já passado, abaixo do atual, que esfriou; no máximo 6 contas, `m` fixo, só mede. **Retenção espaçada:** o intervalo é por level (`tr.keep[level].d`), começa em 14 dias e a cada 4 contas de Manter dobra se ≥ 75% foram certas e dentro de z ≤ 1,3 (teto 120 dias), ou cai pela metade se < 50% (piso 7 dias). O "esfriando" do mapa usa o mesmo intervalo.

**Foco** (Início): Auto, Tamanho (só Esticar), Velocidade (só Acelerar) ou Desligado (comportamento antigo exato, `settings.coachFocus`).

**Com o treinador ligado:** provas e subidas usam o limite folgado; a subida automática exige ≥ 85% das contas dentro do limite (as ★2/★3 ainda exigem a meta). **Dívida de fluência:** com 2 levels passados lentos (e menos de 60 itens de Acelerar neles), prova, subida automática e subida por prova ficam travadas até o Acelerar pagar a dívida; nunca exige ficar fluente, só treinar.

Log de rodadas: 13 campos, o último é o modo (`s` Esticar, `a` Acelerar, `k` Manter). Constantes na seção 10 de `02-engine-constants.js`.

## Gargalos (grafo de dependências)

`TRACK_DEPS` (seção 11 de `02-engine-constants.js`) diz de quais trilhas cada uma depende (Divisão ← Multiplicação; Expressões ← as quatro operações; Equações ← Subtração, Multiplicação, Divisão...). Para cada trilha-base ativa e nivelada, `Coach.bottlenecks()` calcula uma **gravidade 0–1** = 2 × atraso de tamanho (a base deveria estar a ≥ 80% do avanço de quem depende dela, menos 0,15 de folga) + 0,5 × fração de levels passados ainda **lentos** (só quando quem depende já avançou 25%). Efeito, só no foco Automático: a trilha-gargalo ganha até +1,2 de peso no sorteio de trilhas (`Coach.trackBoost`) e o modo certo pesa até 1,6× dentro dela (tamanho → Esticar, velocidade → Acelerar). A Início mostra "Gargalo: …" e o relatório para IA traz a tabela. Nada disso exige ficar fluente: só dá mais vez ao que está segurando o resto.

## Benchmark quinzenal

Teste curto (≈ 9 contas por trilha, até 4 trilhas) com **as mesmas contas sempre**: levels-âncora fixos (35%, 65%, 90% da escada original, só os já alcançados) × `m` fixos × semente fixa (`Math.random` trocado só durante a geração). Mede acerto e mediana de ms por âncora; `z` = ms ÷ meta do level. Compara com o anterior pela razão mediana de ms nas âncoras em comum ("12% mais rápido"). **Não mexe em XP, barra, `m`, fluência, log, meta diária nem sequência**: só grava `Store.data.bench` (últimos 40). Sair no meio não grava. A Início lembra a cada 14 dias (o primeiro, depois de 150 contas treinadas). Constantes: `BENCH_*` em `14c-benchmark.js`.

## Escada aberta (tamanho)

A escada de Soma, Subtração, Multiplicação e Divisão deixou de terminar nos 3–4 dígitos: foram **acrescentados** (no fim, sem remapear nada) levels de 5 dígitos (soma, subtração, ÷1 e ÷2 dígitos), 4 números de 4 dígitos, 4×1, 4×2 e 3×3 dígitos (metas de 7 s a 17 s, em linha com as existentes). `TIMEOUT_MAX_MS` subiu para 90 s para o relógio de abandono nunca vir antes do limite desses levels.

- Quem já tinha concluído a trilha (Mestre) volta ao 1º level novo, mantendo estrelas (`tr.nlev` guarda o nº de levels do último salvamento; `EXT_BASE` em `06-tracks.js` é o tamanho antigo). Quem estava no meio não muda.
- O nivelamento inicial continua começando no mesmo ponto (usa `EXT_BASE`).
- As metas novas entram no BASELINE do teste anti-aperto; para acrescentar mais levels, repita o padrão (ao fim da lista, sub-tipo em `TRACK_TOPICS`, meta, BASELINE).

## Modo livre

Botão **Modo livre** na tela Início (abaixo de Treinar). Treino sem pressão e sem rastro:

- **Sem tempo:** não há limite por conta, meta de tempo, pausa nem relógio do dia. Cada conta espera o quanto for preciso.
- **Sem pontuação:** não dá XP, combo, estrela, barra de level, prova/subida, meta diária nem sequência — nem para melhorar, nem para piorar. A adaptação (`m`), os pesos por padrão e o "reforço" não são tocados.
- **Nada fica salvo:** o módulo `14b-free-mode.js` **nunca** escreve em `Store.data` nem chama `Store.save()`; não entra no histórico, no log/relatório para IA nem nos marcos. A escolha (trilha, level, tamanho) e o placar "✓ acertos/contas" ficam só na memória e somem ao sair ou recarregar.
- **Você escolhe as contas:** qualquer uma das 14 trilhas (ativa ou não, com ou sem nivelamento), qualquer level da escada e o **tamanho** dentro do level — *Menores* (`m` 0–0,35), *Variadas* (0–1) ou *Maiores* (0,65–1). Durante o treino, **‹ ›** troca de level na hora e **💡** mostra a tática do level.
- **Erro:** mostra a resposta certa e espera você tocar **✓** (sem pressa). Acerto passa sozinho para a próxima. O auto-envio segue o ajuste "confirmar" dos Ajustes.
- **Como gera:** usa o contrato comum da fábrica (`06b-exercise-factory.js`) em torno do gerador do level; com `tr = null` os geradores ignoram os pesos pessoais e não mexem em nada. `Engine.itemFromGen` monta os campos da conta (compartilhado com o treino normal).
- **Teclado:** `UI.ctl()` devolve o `FreeMode` enquanto ele está ativo e a `Session` no resto, então teclado na tela e físico funcionam igual.

## Telas

Início (nível, meta, sequência, semana, botão **Treinar** ou **Começar nivelamento**, botão **Modo livre**, avisos "Recomendado: subir de level") · Trilhas (liga/desliga, level, barra, estrelas, escada de levels, **sub-tipos no treino**, dica, "treinar só esta", subir de level) · Treino (barra da rodada, chip da trilha/level, combo e XP, teclado) · Resumo da rodada · Estatísticas (precisão, % dentro da meta, contas por dia, por trilha) · Ajustes (meta, tamanho da rodada, desafio, aquecimento ligado/desligado e contas por tipo, tema, idioma PT/EN, voz/TTS, vibração, sons, modo foco, exportação CSV/JSON, aviso de exportar para a IA, apagar dados).

## Relatório para IA

Em **Ajustes > Dados > Relatório para IA** há dois botões: **Copiar** (área de transferência) e **MD ↓** (baixa `mental_math_relatorio_ia.md`). O texto em Markdown começa com instruções para a IA (como o app funciona, o que é evolução esperada, o que responder) e traz: resumo geral, estado atual por trilha, evolução por semana (geral e por trilha, com a razão mediana *tempo ÷ meta*), comparação início × fim em cada level, marcos (nivelamento, provas, levels, patentes), contas por dia, últimas rodadas e o **registro bruto das últimas 1.500 contas** em CSV. O app guarda um registro compacto de cada conta (últimas 5.000) e dos marcos (últimos 400) só para isso; tudo fica no aparelho até você copiar ou baixar.

### Aviso "hora de exportar para a IA"

Para lembrar de revisar a evolução de tempos em tempos, o app avisa quando passam **X contas** desde a última exportação para IA.

- **Onde aparece:** cartão "Hora de revisar sua evolução" na tela **Início** (logo acima do botão Treinar) e no **Resumo da rodada**, com os botões **Copiar para IA**, **MD ↓** e **Depois** (esconde o aviso só até reabrir o app).
- **Configuração:** em **Ajustes > Dados** — interruptor "Aviso para exportar à IA" (ligado por padrão) e o campo "Avisar a cada (contas)" (padrão 300; aceita de 20 a 5.000). Logo abaixo, uma linha mostra o andamento ("N de X contas desde a última exportação").
- **Contador:** `player.items − exportMark.items`. **Copiar** ou **MD ↓** do Relatório para IA (nos Ajustes ou no próprio aviso) zera o contador (`Export.markExported()`); copiar só zera se a cópia funcionou. **CSV/JSON não zeram**, porque não servem para a análise por IA. O relatório também informa quantas contas foram feitas desde a exportação anterior. Quem nunca exportou começa com contador em 0 (então o primeiro aviso vem na primeira vez que o total de contas passar de X).
- **Dados:** `settings.exportReminder`, `settings.exportEvery` e `exportMark {items, at}` (saneados em `07-storage.js`).


## Dados

`localStorage`, chave `calcrapido_db_v3`. Na primeira abertura, ajustes, histórico e melhor sequência do formato antigo (`calcrapido_db_v2`) são aproveitados; o progresso por família não tem equivalente nas trilhas, então o **nivelamento recomeça**. `skillStates` guarda estado por habilidade identificada por tópico (ex.: `soma.basic`), sem depender da trilha estar ativa. Estrelas legadas entram como evidência provisória e não confirmam fluência nem capacidade.

`attemptHistory` conserva até `ATTEMPT_HISTORY_MAX` (1.500) tentativas adaptativas com IDs, eixo, família, tags, versão do gerador, dificuldade, prazo de referência, tempos cognitivo/total/motor, resultado, timeout e revisão. Erros sem padrão reconhecido ficam como não classificados; lapsos prováveis de digitação ficam visíveis com confiança baixa e não reduzem a estimativa de fluência. Benchmarks carregam versões do protocolo, banco de itens e gerador, e só comparam versões compatíveis. Os prazos e metas atuais ainda não representam calibração populacional; isso depende de evidência de uso.

Versões atuais: contrato/gerador de exercícios `2`, protocolo de benchmark `4`, banco fixo de âncoras `1`. O benchmark oferece uma conta de fluência e duas de capacidade por âncora; rodadas interrompidas não são persistidas como resultado completo.

Na primeira exposição de uma habilidade sem perfil, o nivelamento de seis tentativas pede três itens de fluência e três de capacidade; os quatro primeiros continuam sendo prática direta. Depois, habilidades relacionadas recebem prioridade para intercalar multiplicação/divisão, frações/porcentagens, soma/subtração e decimais/base 10. A política de seleção usa pesos configuráveis no código: base 1, fraqueza 1,2, revisão vencida 0,8, lacuna de pré-requisito 0,7, foco explícito 1,5 e relação entre habilidades 0,6. Sem oito tentativas válidas, a fraqueza usa 0,5. Com alternativas e sem foco explícito, cada habilidade recebe no máximo 40% das vagas e blocos comuns limitam a sequência a duas questões; quando o limite impede preencher o tamanho escolhido, a rodada pode terminar menor.

## Estrutura do código

`assets/js/`, `<script>` comuns carregados em ordem de dependência (funciona também via `file://`):

| Arquivo | Conteúdo |
|---|---|
| `01-utils.js` | Utilitários (RNG, estatística, formatação). |
| `02-engine-constants.js` | **Todas** as constantes de ajuste (zonas, XP, prova, adaptação, rodadas, nível geral). |
| `03-i18n.js` | Textos PT/EN. |
| `04-operations.js` | Operações, comparação racional com `BigInt` e conversão exata de decimais finitos. |
| `05-expression-terms.js` | Termos (potência, raiz quadrada/cúbica), árvore de expressão com grupos `( ) [ ] { }` (avaliar, imprimir, nível de aninhamento, operações e intermediários) e contadores de vai-um/empréstimo. |
| `06-tracks.js` | Trilhas, levels (meta, forma, dica) e geradores de conta. |
| `06a-skill-catalog.js` | IDs semânticos de habilidade, pré-requisitos e ligação aos tópicos/levels existentes. |
| `06b-exercise-factory.js` | Contrato comum do item, resposta racional exata serializável, características, tags, semente e cooldown semântico. |
| `07-storage.js` | `Store`: persistência, saneamento, migração v2 → v3 e estado por habilidade. |
| `08-speed-engine.js` | `Engine`: planejamento da rodada, geração, `m`, XP, nivelamento, prova, reforço. |
| `08b-coach.js` | `Coach`: escolhe o modo (Esticar / Acelerar / Manter) e o level de cada bloco de treino, e aponta gargalos entre trilhas. |
| `08c-training-policy.js` | `TrainingPolicy`: mede fluência e capacidade por habilidade e agenda revisões espaçadas. |
| `14c-benchmark.js` | `Benchmark`: teste quinzenal com as MESMAS contas (semente fixa); só grava em `Store.data.bench`. |
| `09-feedback.js` | Fala (TTS), sons, vibração. |
| `10-progress.js` | `Progress`: XP/level geral, meta diária, sequência, semana, estrelas da rodada. |
| `11-session.js` | `Session`: percorre blocos, mede tempo, aplica XP/combo/meta, fecha a rodada. |
| `12-analytics.js` | Resumo da rodada e agregados do histórico. |
| `13-export.js` | CSV/JSON, relatório para IA e contador do aviso de exportação. |
| `14-ui.js` | Interface. |
| `14b-free-mode.js` | `FreeMode`: Modo livre (sem tempo, sem pontuação, nada salvo). |
| `15-init.js` | Inicialização e service worker (fora dos testes). |

## Testes

```sh
node run-tests.js
# equivalente: node tests/run-tests.js
```

Sem dependências (só Node.js). Cobre geradores (exatidão, forma por level), contrato da fábrica (semente, resposta racional, características e AST), fala, nivelamento, passo/convergência de `m`, XP, prova, reforço, **sub-tipos no treino**, patentes, simulação de usuários virtuais, `Progress`, saneamento/migração do `Store`, uma rodada completa do `Session` com UI "muda" e o Modo livre (`Store.data` e `localStorage` idênticos antes e depois). Layout, teclado e TTS reais não são cobertos: teste manualmente no navegador (ou com Playwright).
