/* =====================================================================
   assets/js/02-engine-constants.js — constantes do motor de progressão
   (trilhas, levels, XP, zonas de tempo, adaptação contínua, rodadas).
   Depende de: nada.
   Usado por: 06-tracks.js, 07-storage.js, 08-speed-engine.js, 10-progress.js,
   11-session.js e 14-ui.js.

   Todas as constantes são "pontos de partida razoáveis", nomeadas de propósito
   para serem ajustadas aqui, sem caçar números mágicos pelo código.
   ===================================================================== */

const ONE_HOUR = 3600*1000;
const ONE_DAY = 24*ONE_HOUR;

/* ---------- 1. ZONAS DE TEMPO ----------
   Cada level tem uma META DE TEMPO absoluta (goalMs, em 06-tracks.js). O que a pessoa
   fez em relação a ela define a "zona" da resposta (razão = tempo cognitivo / meta):
     fast  ≤ ZONE_FAST         → dentro da meta
     ok    ≤ ZONE_OK           → bom, ainda a caminho da meta
     slow  > ZONE_OK           → correta, porém lenta
   Erro nunca tem zona. */
const ZONE_FAST = 1.0;
const ZONE_OK = 1.7;   // (só como padrão de Engine.zone quando não se informa o limite do item)

/* ---------- 1b. CONTA PEQUENA × GRANDE: LIMITE × META ----------
   Metade das contas de cada level é GRANDE (parte alta do level, mais tempo) e metade é
   PEQUENA (parte baixa, rápida). Cada conta tem um LIMITE de tempo (só ele decide acerto
   "no tempo" e a prova) e uma META um pouco abaixo dele (só rende XP extra, nunca bloqueia).
   Com G = goal do level (06-tracks.js):  limite pequena = 1,25·G · limite grande = 2,0·G
   (ex.: Soma Nv8, G=5,8 s → pequena 7,3 s, grande 11,6 s). Meta = limite − folga, com
   folga = 20% do limite, entre 0,3 s e 2 s. 'mid' (1,7·G) é a medida antiga, usada no
   aquecimento, reforço e nivelamento. */
const LIMIT_MULT = {small:1.25, mid:1.7, big:2.0};
const BIG_SHARE = 0.5;
const META_GAP_FRAC = 0.2, META_GAP_MIN_MS = 300, META_GAP_MAX_MS = 2000;
const IMPULSE_FLOOR = 350; // ms — erro abaixo disso é lapso motor, não erro de cálculo

/* ---------- 2. XP ----------
   XP por conta correta, conforme a zona. O mesmo valor enche a barra do level da trilha
   e soma no XP geral do jogador. Erro vale 0 (nunca negativo: errar não tira nada). */
const XP_BY_ZONE = {fast:10, ok:6, slow:3};
const XP_M_BASE = 0.8, XP_M_SPAN = 0.4;  // multiplicador por m: 0.8 (fácil do level) … 1.2 (difícil do level)
const WARMUP_XP_MULT = 0.5;              // aquecimento/reforço rende metade
const COMBO_STEP = 5, COMBO_MAX_BONUS = 4; // +1 XP a cada 5 acertos seguidos, até +4
const ROUND_COMPLETE_XP = 20;            // bônus por concluir uma rodada
const DAILY_GOAL_XP = 50;                // bônus único por bater a meta do dia
const TEST_PASS_XP = {1:40, 2:70, 3:100};// bônus ao passar na prova de nível, por estrelas
const PLACEMENT_XP_MULT = 0.5;
const REINFORCE_XP_MULT = 0.7;           // bloco de reforço (um level abaixo)

// XP necessário para encher a barra do level L: BASE + STEP*(L-1)
const TRACK_XP_BASE = 120, TRACK_XP_STEP = 40;
// Depois do último level, a trilha entra em "Mestre": cada patente custa RANK_XP e a meta
// de tempo encolhe RANK_GOAL_DECAY por patente — o treino de velocidade nunca acaba.
const RANK_XP = 400, RANK_MAX = 5, RANK_GOAL_DECAY = 0.93;

/* ---------- 3. PROVA DE NÍVEL ----------
   Barra cheia → prova de TEST_ITEMS contas no level. Passa com ≥ TEST_PASS_CORRECT acertos
   e mediana dos acertos ≤ TEST_PASS_MEDIAN_RATIO × meta. Estrelas: 1 = passou;
   2 = passou com ≥ TEST_STAR2_HITS dentro da meta; 3 = TEST_ITEMS acertos e ≥ TEST_STAR3_HITS
   dentro da meta. Reprovar nunca derruba o level: só devolve a barra a TEST_FAIL_XP_KEEP. */
const TEST_ITEMS = 8;
const TEST_PASS_CORRECT = 7;
const TEST_PASS_MEDIAN_RATIO = 1.1;   // mediana de (tempo ÷ LIMITE da própria conta) — não da meta
const TEST_STAR2_HITS = 5, TEST_STAR3_HITS = 7;
const TEST_FAIL_XP_KEEP = 0.55;
const TEST_READY_M = 0.55; // barra cheia só libera a prova quando m já está na metade de cima do level
const TEST_MIN_M = 0.6;    // a prova mira o topo do level

/* ---------- 3b. SUBIDA DE LEVEL PEDIDA PELA PESSOA ----------
   A qualquer momento a pessoa pede para subir de level numa trilha. O app passa a misturar,
   nas rodadas, CLIMB_ITEMS contas do level seguinte DAQUELA trilha (blocos "subida") e, ao
   fim, decide: sobe com ≥ CLIMB_PASS_FRAC de acertos E mediana de (tempo ÷ limite da conta) ≤ TEST_PASS_MEDIAN_RATIO
   do level novo. Se não passar, nada se perde (o pedido some e dá para pedir de novo).
   A barra cheia (+ m alto) só passa a RECOMENDAR o pedido — não há mais prova automática. */
/* Subida AUTOMÁTICA: só quando o app está "100% seguro" — barra cheia, m no topo do level e
   AUTO_UP_ITEMS contas recentes do level com ≥ AUTO_UP_ACC de acerto e ≥ AUTO_UP_FAST dentro da meta. */
const AUTO_UP_M = 0.92, AUTO_UP_ITEMS = 20, AUTO_UP_ACC = 0.95, AUTO_UP_FAST = 0.5;
const CLIMB_ITEMS = 12;
const CLIMB_PASS_FRAC = 0.75;
const CLIMB_M = 0.4;            // posição fixa dentro do level novo (parte mais fácil dele)
const CLIMB_BLOCK_MAX = 8;      // por rodada geral, no máx. 8 contas de subida seguidas (o resto vem na próxima)
const CLIMB_MAX_PER_ROUND = 2;  // trilhas com subida em andamento tratadas por rodada

/* ---------- 4. NIVELAMENTO (primeira vez numa trilha) ----------
   Escada simples: acerto "bom" sobe um level, o resto desce um. O resultado é a média dos
   levels das últimas PLACEMENT_TAIL contas (arredondada para baixo, sem passar do melhor
   level acertado) — começa um pouco abaixo da habilidade, para as primeiras contas
   serem vitórias. */
const PLACEMENT_ITEMS = 6;
const PLACEMENT_TAIL = 4;
const PLACEMENT_M = 0.5;
const PLACEMENT_START_FRAC = 0.4; // começa em ~40% da escada da trilha

/* ---------- 5. ADAPTAÇÃO CONTÍNUA DENTRO DO LEVEL ----------
   m ∈ [0,1] é a "posição" dentro do level: m=0 ≈ o fim do level anterior, m=1 ≈ o começo do
   próximo. Os geradores só variam coisas SUAVES com m (tamanho dos números dentro da mesma
   quantidade de dígitos, presença de vai-um...) — nunca o nº de dígitos. A cada conta:
       m ← m + M_ETA × (y − ρ*)        y = acerto dentro da zona "ok" ou melhor (1/0)
   (aproximação estocástica de Robbins-Monro): converge para o ponto onde a taxa de sucesso
   é ρ*. Passo de subida pequeno, de descida maior, mas ambos MINÚSCULOS por conta. */
const M_START = 0.3;
const M_AFTER_LEVELUP = 0.15;
const M_ETA = 0.06;
const CHALLENGE_LEVELS = { gentle:0.90, balanced:0.82, intense:0.72 }; // ρ* por "Desafio"
const STRENGTH_ALPHA = 0.15;   // suavização da "força" (0..1) usada para escolher trilhas
const WINDOW_SIZE = 30;

// Reforço suave (substitui a "cascata" e a pausa por frustração): se a pessoa seguir
// acertando pouco mesmo com m no mínimo, o PRÓXIMO bloco da trilha roda no level anterior
// (sem perder level, sem aviso humilhante) e o m volta a um ponto confortável.
const REINFORCE_MIN_ITEMS = 12;
const REINFORCE_ACC = 0.55;
const REINFORCE_M = 0.12;
const REINFORCE_M_RESET = 0.4;

/* ---------- 6. RODADAS E BLOCOS ----------
   Uma rodada é uma sequência de BLOCOS; cada bloco tem contas de UMA trilha e UM level
   (é isso que acaba com "conta de 4 dígitos, depois de 2"). A mistura entre trilhas
   acontece entre blocos, não entre contas. */
const BLOCK_MIN = 6, BLOCK_MAX = 8;
const WARMUP_ITEMS = 3;          // padrão: primeiras contas do 1º bloco da trilha, um level abaixo
const WARMUP_ITEMS_MIN = 1, WARMUP_ITEMS_MAX = 8;   // faixa do ajuste "contas de aquecimento por tipo"
const WARMUP_M = 0.7;
const ROUND_SIZES = { short:12, normal:20, long:32 };
const MAX_TESTS_PER_ROUND = 2;
const MAX_PLACEMENTS_PER_ROUND = 6;
/* Ordem das contas (ajuste orderMode): 'block' = blocos de 6–8 contas de uma trilha (o jeito clássico);
   'mixed' = prática intercalada: a rodada sorteia até MIX_TRACKS trilhas e alterna entre elas conta a conta,
   numa ordem que muda a cada ciclo (não dá para prever a próxima). Cada trilha ganha no mínimo
   MIX_MIN_PER_TRACK contas; abaixo disso a rodada volta a usar blocos. */
const ORDER_MODES = ['mixed', 'block'];
const MIX_TRACKS = 3, MIX_MIN_PER_TRACK = 3;
/* Custo de troca de tarefa: alternar o tipo de conta a cada conta custa uns décimos de segundo (reconhecer a
   operação, trocar de estratégia) que no bloco não existem. Para ser justo, as contas do modo alternado ganham
   essa folga no limite E na meta (a distância entre os dois é mantida): 12% do limite, entre 0,3 s e 1,0 s —
   quase fixa nas contas rápidas (onde o custo pesa mais), limitada nas lentas. */
const MIX_SLACK_FRAC = 0.12, MIX_SLACK_MIN_MS = 300, MIX_SLACK_MAX_MS = 1000;
const TIMEOUT_MULT = 2.4, TIMEOUT_MIN_MS = 6000, TIMEOUT_MAX_MS = 90000;   // 90 s: os levels maiores (3×3 dígitos, 5 dígitos) têm limite de ~35 s (≈55 s no Esticar)

/* ---------- 7. JOGADOR (level geral) ---------- */
const PLAYER_LEVEL_EXP = 1.6, PLAYER_LEVEL_SCALE = 100; // XP acumulado p/ nível n = SCALE*(n-1)^EXP
// Meta diária: por QUANTIDADE de contas ou por TEMPO treinado no dia. As listas são só sugestões
// (atalhos na tela de Ajustes); a pessoa pode digitar qualquer valor dentro dos máximos.
const DAILY_GOALS = [20, 40, 80, 150];
const DEFAULT_DAILY_GOAL = 40;
const DAILY_GOAL_MAX = 9999;
const DAILY_GOAL_MINUTES = [5, 10, 20, 30];
const DEFAULT_DAILY_GOAL_MINUTES = 10;
const DAILY_GOAL_MINUTES_MAX = 600;
const GOAL_MODES = ['count', 'time'];
const GOAL_ALERTS = ['discreet', 'screen'];     // discreto (toast) · tela que pausa e pergunta continuar/sair
const CLOCK_TICK_MS = 250, CLOCK_MAX_GAP_MS = 2000;   // relógio do dia: passo e teto por passo (suspensão do aparelho não conta)
const DAILY_KEEP_DAYS = 400;
const EXPORT_EVERY_MIN = 20, EXPORT_EVERY_MAX = 5000, EXPORT_EVERY_DEFAULT = 300;   // aviso de exportar p/ IA (a cada X contas)
const LOG_MAX = 5000, EVENTS_MAX = 400;   // registro por conta / eventos (para o relatório de IA)
const HISTORY_MAX = 500;          // rodadas guardadas no histórico

/* ---------- 8. PADRÕES DENTRO DO LEVEL (herdado do motor anterior) ---------- */
// Peso por padrão (vai-um, empréstimo, % usada, casas decimais, caso da fração): nunca repete
// uma conta específica — só inclina a geração para onde a pessoa erra/demora mais.
const PATTERN_WEIGHT_NUDGE = 0.06, PATTERN_WEIGHT_MIN = 0.2, PATTERN_WEIGHT_MAX = 3;
// Andaime: dica de método só depois de PATTERN_HINT_STREAK erros SEGUIDOS no mesmo padrão.
const PATTERN_HINT_STREAK = 3;
// Pontos cegos dentro do dígito da tabuada (pares específicos lentos entram de volta).
const HOTPAIR_MIN_SAMPLES = 3;
const HOTPAIR_RT_RATIO = 1.45;
const HOTPAIR_INJECT_CHANCE = 0.25;
const HOTPAIR_CLEAR_STREAK = 2;
const HOTPAIR_EWMA_ALPHA = 0.3;
// Inversão de baixa frequência: "? × 8 = 56" / "? ÷ 8 = 7" na tabuada.
const REVERSE_PATH_RATE = 0.08;
// Ocultação progressiva: no aquecimento (level já conquistado) a conta borra após este tempo.
const MASTERY_FLASH_MS = 1500;
const FLASH_TRACKS = ['soma','subtracao','multiplicacao','divisao']; // trilhas onde o aquecimento relâmpago vale

/* ---------- 9. FLUÊNCIA (velocidade medida à parte do tamanho) ----------
   Só MEDE: nenhuma meta de tempo nova e nenhuma regra de progressão muda. A referência é a META que o level
   já tem (a mesma das zonas, do XP extra e das estrelas), nunca um tempo mais apertado.
   Por quê "corrigida pelo tamanho": o motor adapta m até ~ρ* das contas caberem no limite, então a razão bruta
   tempo/meta fica perto de 1 para qualquer pessoa no equilíbrio (quem é lento fica em m baixo, quem é rápido em
   m alto). Para a razão revelar a velocidade, o tempo é dividido pela meta NO TAMANHO daquela conta: a meta das
   pequenas vale em m_eff = FLU_REF_LO, a das grandes em m_eff = FLU_REF_HI, e entre elas interpola-se
   (fora do intervalo, fica constante). z = tempo ÷ essa referência: 1,0 = exatamente na meta.
   Guardado por level em tr.flu[level] = {n, c, z, a, t} (tentativas, acertos, média móvel de z, de acerto, último treino). */
const FLU_ALPHA = 0.12;          // média móvel: pesa as últimas ~15–20 contas
const FLU_MIN_N = 10;            // acertos mínimos no level para classificar (antes disso: "medindo")
const FLU_FLUENT = 1.0;          // z ≤ 1,0  → fluente (na meta ou melhor)
const FLU_ON_WAY = 1.3;          // z ≤ 1,3  → a caminho; acima → lento
const FLU_MIN_ACC = 0.70;        // fluente exige acerto ≥ 70% (a taxa-alvo mais dura, "Intenso", é 72%)
const FLU_REF_LO = 0.3, FLU_REF_HI = 0.7;
const FLU_Z_MIN = 0.2, FLU_Z_MAX = 4;
const FLU_COOL_DAYS = 14;        // sem treino neste level há tanto tempo → "esfriando" (só um aviso, nada muda)

/* ---------- 10. TREINADOR (decide O QUE treinar: tamanho ou velocidade; nunca COMO) ----------
   Três tipos de bloco de treino, escolhidos por trilha (08b-coach.js):
   • Esticar  — level atual (a fronteira), relógio folgado (REACH_LIMIT_MULT × o limite). Mexe em m (tamanho).
                Não alimenta a fluência (com relógio folgado o tempo não mede velocidade).
   • Acelerar — um level que já se acerta mas está lento (ou ainda sem medida), m fixo e confortável, relógio apertado que
                MEXE: o prazo começa um pouco acima de onde a pessoa está (z atual × SPRINT_F_FROM_Z) e aperta aos poucos até 1,0 × meta —
                nunca abaixo da meta que o level já tem, e sem exigir de quem está lento um prazo que ele erraria quase sempre.
   • Manter   — level já passado que esfriou (FLU_COOL_DAYS), poucas contas, relógio normal; só mede.
   Foco (settings.coachFocus): 'auto' | 'size' (só Esticar) | 'speed' (só Acelerar) | 'off' (comportamento antigo, sem treinador).
   Com o treinador ligado a subida de level passa a exigir ALCANCE (provas/subidas com o relógio folgado; subida automática
   por contas dentro do limite). A velocidade não some: as ★ 2–3 continuam pedindo a meta, e a "dívida de fluência" — levels
   já passados em que a pessoa segue lenta (z > FLU_ON_WAY) — trava a subida quando chega a DEBT_MAX, até o Acelerar pagar. */
const COACH_FOCUS = ['auto', 'size', 'speed', 'off'];
const REACH_LIMIT_MULT = 1.6;
const DEBT_MAX = 2;
const SPRINT_F_START = 1.3, SPRINT_F_MIN = 1.0, SPRINT_F_MAX = 2.0, SPRINT_STEP_DOWN = 0.03, SPRINT_STEP_UP = 0.07;  // acerta ~70% no prazo
const SPRINT_F_FROM_Z = 1.15;     // 1º prazo de um level = o z atual × isto (começa de onde a pessoa está, nunca abaixo da meta) — sem isso, quem está lento erraria quase tudo
// Degrau aberto: quem já é FLUENTE no level (z ≤ 1,0, acerto ≥ SPRINT_PRO_ACC) pode seguir abaixo da meta, mas só até 0,8 × meta
// (a meta já é ~20% mais apertada que o limite; abaixo disso vira frustração, não treino). Teto fixo, não infinito.
const SPRINT_F_FLOOR = 0.8, SPRINT_PRO_ACC = 0.85, SPRINT_PRO_W = 0.3;
const SPRINT_M_LO = 0.3, SPRINT_M_HI = 0.6;
const SPRINT_ESCAPE_ITEMS = 60;    // depois de tantas contas de Acelerar num level, ele deixa de contar como dívida
// Retenção espaçada: o intervalo do Manter por level começa em FLU_COOL_DAYS e dobra a cada Manter bem-sucedido (até KEEP_D_MAX),
// encolhe pela metade quando falha (até KEEP_D_MIN). Um "Manter" é avaliado a cada KEEP_EVAL_N contas; acerto = certo e dentro de z ≤ FLU_ON_WAY.
const KEEP_D_MIN = 7, KEEP_D_MAX = 120, KEEP_EVAL_N = 4, KEEP_UP_RATE = 0.75, KEEP_DOWN_RATE = 0.5;
const KEEP_LEN = 6, KEEP_M = 0.5;
const AUTO_UP_INLIMIT = 0.85;      // subida automática com o treinador: fração das contas recentes dentro do limite

/* ---------- 11. Gargalos (grafo de dependências entre trilhas) ----------
   Uma trilha depende de outras (Divisão de Multiplicação, Expressões das quatro operações...). Se uma trilha-base fica MUITO
   para trás do que a que depende dela já exige — ou está lenta nos levels já passados —, ela é um GARGALO: o treinador
   dá a ela mais vez nos sorteios de trilha e reforça o modo certo (tamanho → Esticar, velocidade → Acelerar).
   Só considera trilhas ativas e niveladas dos dois lados. O app só decide O QUE treinar, nunca como. */
const TRACK_DEPS = {
  subtracao:['soma'], multiplicacao:['soma'], divisao:['multiplicacao'],
  porcentagem:['multiplicacao','divisao'], decimais:['soma','subtracao'], fracoes:['multiplicacao','divisao'],
  expressoes:['soma','subtracao','multiplicacao','divisao'], equacoes:['subtracao','multiplicacao','divisao'],
  base10:['multiplicacao','divisao'], unidades:['multiplicacao','divisao'],
  potencias:['multiplicacao'], razoes:['multiplicacao','divisao']
};
const BOTTLE_NEED = 0.8;      // a base deveria estar a pelo menos 80% do avanço (fração da escada) de quem depende dela...
const BOTTLE_SLACK = 0.15;    // ...menos esta folga
const BOTTLE_FLU_START = 0.25;// velocidade só conta como gargalo quando quem depende já avançou este tanto
const BOTTLE_MIN = 0.05;      // gravidade mínima para aparecer
const BOTTLE_BOOST = 1.2;     // + no peso de sorteio da trilha-gargalo (× gravidade, máx 1)
const BOTTLE_MODE_MULT = 1.6; // reforço do modo certo dentro da trilha-gargalo (× gravidade)
