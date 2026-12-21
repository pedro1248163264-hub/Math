/* =====================================================================
   assets/js/06c-sequence-engine.js — MODO SEQUÊNCIA (lógica pura, sem DOM).

   O que é: os números aparecem UM DE CADA VEZ e somem (ou são lidos em voz alta); no
   fim a pessoa digita o total. É o treino de "somar de cabeça enquanto a conta passa"
   (estilo flash anzan), que as trilhas normais — contas escritas inteiras na tela — não
   cobram: aqui a capacidade é MANTER E ATUALIZAR um total, e a velocidade é imposta pelo ritmo.

   Progressão própria (uma trilha de SEQ_LEVELS.length níveis):
     • Uma rodada = SEQ_ROUND_SIZE sequências. Passa com SEQ_PASS acertos ou mais.
     • Estrelas: 7–8 acertos = 1★, 9 = 2★, 10 = 3★ (guarda-se a melhor).
     • O nível N+1 só abre quando o nível N tem pelo menos 1★. Errar nunca tira nada.
     • Cada nível mexe em até três coisas: quantos números (n), quantos dígitos cada um (d)
       e quanto tempo cada número fica na tela (ms); a partir de certo ponto entram subtrações.

   REGRA DE OURO: este módulo é INDEPENDENTE das trilhas adaptativas. Nada aqui escreve em
   Store.data.tracks, XP, meta do dia, histórico, log, marcos ou pesos, e nada daqui entra no
   sorteador de contas (Engine/Coach). O único estado salvo é Store.data.seq.

   Depende de: 01 (U); 07-storage.js (Store, só em tempo de execução). Usado por:
   07-storage.js (saneamento), 13-export.js, 14d-sequence-mode.js.
   ===================================================================== */

const SEQ_ROUND_SIZE = 10;   // sequências por rodada
const SEQ_PASS = 7;          // acertos para passar do nível
const SEQ_COLOR = '#06B6D4';
const SEQ_READY_MS = 650;    // pausa de "prepare-se" antes de cada sequência
const SEQ_SUB_CHANCE = 0.4;  // chance de um número (a partir do 2º) ser subtraído, nos níveis com subtração

// n = quantidade de números · d = dígitos de cada número · ms = tempo de cada número na tela
// sub = há subtrações · tip = grupo da dica (seq_tip_<tip> em 03-i18n.js)
const SEQ_LEVELS = [
  {n:3,  d:1, ms:1600, sub:false, tip:1},
  {n:4,  d:1, ms:1400, sub:false, tip:1},
  {n:5,  d:1, ms:1200, sub:false, tip:1},
  {n:3,  d:2, ms:2200, sub:false, tip:2},
  {n:4,  d:2, ms:2000, sub:false, tip:2},
  {n:5,  d:2, ms:1800, sub:false, tip:2},
  {n:6,  d:2, ms:1600, sub:false, tip:2},
  {n:5,  d:2, ms:1600, sub:true,  tip:3},
  {n:7,  d:2, ms:1400, sub:true,  tip:3},
  {n:4,  d:3, ms:2400, sub:false, tip:4},
  {n:5,  d:3, ms:2200, sub:false, tip:4},
  {n:6,  d:3, ms:2000, sub:true,  tip:4},
  {n:8,  d:2, ms:1100, sub:true,  tip:5},
  {n:8,  d:3, ms:1800, sub:true,  tip:4},
  {n:10, d:2, ms:900,  sub:true,  tip:5},
  {n:10, d:3, ms:1600, sub:true,  tip:4},
  {n:12, d:3, ms:1400, sub:true,  tip:5},
  {n:12, d:2, ms:700,  sub:true,  tip:5},
  {n:15, d:3, ms:1200, sub:true,  tip:5},
  {n:15, d:3, ms:900,  sub:true,  tip:5}
];

const SeqCore = {
  /* ----- escada ----- */
  count(){ return SEQ_LEVELS.length; },
  clampLevel(l){ return U.clamp(Math.round(+l)||1, 1, SEQ_LEVELS.length); },
  def(level){ return SEQ_LEVELS[this.clampLevel(level)-1]; },
  // Tempo de cada número na tela e o "respiro" em branco entre dois números (separa números iguais em sequência).
  flashPlan(level){
    const ms = this.def(level).ms;
    return {showMs:ms, gapMs:U.clamp(Math.round(ms*0.14), 60, 140)};
  },

  /* ----- geração ----- */
  _num(d, rnd){
    const lo = d===1 ? 1 : Math.pow(10, d-1), hi = Math.pow(10, d)-1;
    return lo + Math.floor(rnd()*(hi-lo+1));
  },
  // Devolve {level, terms:[{v, s}], answer}. s = +1 soma, −1 subtrai (nunca no 1º número).
  // Garantias: o total corrente nunca fica negativo, a resposta é > 0, dois números seguidos nunca são iguais
  // e, nos níveis com subtração, há pelo menos uma.
  generate(level, rnd){
    rnd = rnd || Math.random;
    const lv = this.clampLevel(level), L = SEQ_LEVELS[lv-1];
    for(let attempt=0; attempt<80; attempt++){
      const terms = []; let total = 0, prev = 0, subs = 0;
      for(let i=0; i<L.n; i++){
        let v = this._num(L.d, rnd), guard = 0;
        while(v===prev && guard++<20) v = this._num(L.d, rnd);
        let s = 1;
        if(i>0 && L.sub && rnd()<SEQ_SUB_CHANCE && total-v>=0) s = -1;
        if(s<0) subs++;
        total += s*v; prev = v;
        terms.push({v, s});
      }
      if(total>0 && (!L.sub || subs>0)) return {level:lv, terms, answer:total};
    }
    // Plano B (praticamente inalcançável): só somas.
    const terms = []; let total = 0, prev = 0;
    for(let i=0; i<L.n; i++){
      let v = this._num(L.d, rnd), guard = 0;
      while(v===prev && guard++<20) v = this._num(L.d, rnd);
      total += v; prev = v; terms.push({v, s:1});
    }
    return {level:lv, terms, answer:total};
  },
  sum(terms){ return terms.reduce((a, x)=>a+x.s*x.v, 0); },
  // "47 + 23 − 18" — usado na revisão depois de um erro.
  text(terms){ return terms.map((x, i)=>i===0 ? String(x.v) : (x.s<0 ? '− ' : '+ ')+x.v).join(' '); },
  // Frase para a voz: só o número; subtração diz "menos" (a soma é o padrão, como no ditado de anzan).
  spoken(term, first, lang){
    if(first || term.s>0) return String(term.v);
    return ((lang||'pt-BR').slice(0,2)==='en' ? 'minus ' : 'menos ')+term.v;
  },

  /* ----- estrelas e progresso (estado em Store.data.seq) ----- */
  starsFor(correct){
    if(correct<SEQ_PASS) return 0;
    if(correct>=SEQ_ROUND_SIZE) return 3;
    return correct>=SEQ_ROUND_SIZE-1 ? 2 : 1;
  },
  state(){
    const d = Store.data;
    if(!d.seq) d.seq = {levels:{}, rounds:0, audio:false};
    return d.seq;
  },
  info(level){
    const e = this.state().levels[this.clampLevel(level)] || {};
    return {stars:e.s||0, best:e.b||0, plays:e.p||0, passes:e.w||0, at:e.t||0};
  },
  stars(level){ return this.info(level).stars; },
  // Maior nível liberado: o 1º sempre; cada um abre quando o anterior tem ≥ 1★ (sem pular lacunas).
  unlockedUpTo(){
    let top = 1;
    for(let l=1; l<=this.count(); l++){
      if(this.stars(l)>=1) top = Math.min(this.count(), l+1); else break;
    }
    return top;
  },
  isUnlocked(level){ return this.clampLevel(level)<=this.unlockedUpTo(); },
  totalStars(){ let s = 0; for(let l=1; l<=this.count(); l++) s += this.stars(l); return s; },
  completed(){ return this.stars(this.count())>=1; },
  hasPlayed(){ return this.state().rounds>0; },

  // Registra uma rodada COMPLETA (rodada abandonada não chama isto). Nunca diminui estrelas nem recorde.
  record(level, correct){
    level = this.clampLevel(level);
    if(!this.isUnlocked(level)) return null;
    correct = U.clamp(Math.round(+correct)||0, 0, SEQ_ROUND_SIZE);
    const st = this.state(), e = st.levels[level] || (st.levels[level] = {s:0, b:0, p:0, w:0, t:0});
    const before = {unlocked:this.unlockedUpTo(), stars:e.s, best:e.b, plays:e.p};
    const stars = this.starsFor(correct), pass = stars>=1;
    e.p++; if(pass) e.w++;
    e.b = Math.max(e.b, correct); e.s = Math.max(e.s, stars); e.t = Date.now();
    st.rounds++;
    const after = this.unlockedUpTo();
    Store.save();
    return {
      level, correct, stars, pass, bestStars:e.s,
      newBest: before.plays>0 && correct>before.best,
      firstPass: pass && before.stars===0,
      unlocked: after>before.unlocked ? after : 0,           // nível recém-liberado (0 = nenhum)
      finished: pass && before.stars===0 && level===this.count(),
      missing: pass ? 0 : SEQ_PASS-correct
    };
  },
  setAudio(on){ this.state().audio = !!on; Store.save(); }
};
