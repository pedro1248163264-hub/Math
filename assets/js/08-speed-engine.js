/* =====================================================================
   assets/js/08-speed-engine.js — motor adaptativo (Engine): planejamento da
   rodada em blocos, geração de conta, adaptação contínua (m), XP, nivelamento,
   prova de nível, reforço suave e recordes.
   Depende de: 01-utils.js, 02-engine-constants.js, 03-i18n.js, 04, 05,
   06-tracks.js, 07-storage.js.
   Usado por: 10-progress.js, 11-session.js, 13-export.js e 14-ui.js.
   ===================================================================== */

/* ---------- 6. MOTOR ----------
   Modelo mental:
   • Cada TRILHA (soma, multiplicação...) tem um level de trabalho L e uma posição contínua m
     dentro dele. As contas de um bloco saem sempre do level L (forma fixa de operandos).
   • m sobe/desce um pouquinho a cada conta, mirando a taxa de acerto desejada (ρ*).
   • O XP de cada conta enche a barra do level; barra cheia → prova de nível; passou → L+1.
   • Nunca existe "descer de level": se a pessoa patina, m cai e, no limite, um bloco de
     reforço roda no level anterior — sem perder nada. */
function diagnoseMathError(item, typed){
  const raw=String(typed==null?'':typed).replace(/\s/g,'').replace(',','.');
  if(item.answerFrac&&/^[-+]?\d+\/\d+$/.test(raw)){
    const [n,d]=raw.split('/').map(BigInt);
    if(d!==0n){const exact=rationalReduce(n,d),want=rationalReduce(item.answerFrac.n,item.answerFrac.d);
      if(exact.n===want.n&&exact.d===want.d&&(n!==BigInt(want.n)||d!==BigInt(want.d))) return {type:'incomplete-simplification',confidence:'high'};}
  }
  if(item.op==='soma'&&Number.isInteger(item.a)&&Number.isInteger(item.b)&&item.features&&item.features.carries>0&&/^\d+$/.test(raw)){
    let a=item.a,b=item.b,p=1,result=0;
    while(a||b){result+=(((a%10)+(b%10))%10)*p;a=Math.floor(a/10);b=Math.floor(b/10);p*=10;}
    if(+raw===result) return {type:'carry-omitted',confidence:'high'};
  }
  return {type:'unclassified',confidence:null};
}
const Engine = {
  block:null,           // bloco em andamento ({kind,key,level,count,...})
  newTrack(key){
    return {key, ladder:ladderVersion(key), level:1, xp:0, m:M_START, rank:0, placed:false, testReady:false, done:false,
      stars:{}, climb:null, offTopics:[], strength:0.6, window:[], items:0, lastPracticeAt:0, reinforce:0, recentPairs:[], recentExerciseSignatures:[], recentFamilies:[],
      patternWeights:{}, digitWeights:{}, patternErrorStreak:{}, hotPairs:{}, bestMedian:{},
      flu:{}, fluInit:true, sprint:{}, keep:{}, nlev:TRACKS[key].levels.length};   // fluência por level (ver 9 em 02-engine-constants.js); fluInit=false → ainda falta reconstruir do log
  },
  track(key){
    const ts = Store.data.tracks || (Store.data.tracks={});
    if(!ts[key]) ts[key] = this.newTrack(key);
    return ts[key];
  },
  activeKeys(){
    const keys = (Store.data.settings.activeTracks||[]).filter(k=>TRACKS[k]);
    return keys.length ? keys : [...DEFAULT_ACTIVE_TRACKS];
  },
  rho(){ return CHALLENGE_LEVELS[Store.data.settings.challenge] || CHALLENGE_LEVELS.balanced; },
  // Meta (bônus) das contas pequenas do level; limiteMs = o que bloqueia (pequena/grande).
  goalMs(tr, level, size='small'){ return levelTimes(tr.key, level||tr.level, size, tr.done ? tr.rank : 0).meta; },
  limitMs(tr, level, size='small'){ return levelTimes(tr.key, level||tr.level, size, tr.done ? tr.rank : 0).limit; },
  // meta ≤ ms → 'fast' (XP extra); ≤ limite → 'ok'; acima → 'slow' (correta, fora do tempo)
  zone(ms, goal, limit){ const lim = limit || goal*ZONE_OK; return ms<=goal*ZONE_FAST ? 'fast' : ms<=lim ? 'ok' : 'slow'; },
  xpNeed(tr){ return tr.done ? RANK_XP : TRACK_XP_BASE + TRACK_XP_STEP*(tr.level-1); },
  levelCount(key){ return TRACKS[key].levels.length; },

  /* ----- filtro de sub-tipos (grupos de levels) ----- */
  topicIds(key){ return trackTopics(key).map(tp=>tp.id); },
  // Lista saneada de grupos DESLIGADOS. Se todos aparecerem desligados, volta para [] (todos ligados):
  // o app nunca fica sem nenhum sub-tipo para treinar.
  normalizeOffTopics(key, off){
    const ids = this.topicIds(key);
    const valid = Array.isArray(off) ? [...new Set(off.filter(id=>ids.includes(id)))] : [];
    return valid.length>=ids.length ? [] : valid;
  },
  isLevelEnabled(tr, level){
    const tp = topicOfLevel(tr.key, level);
    return !tp || !(tr.offTopics||[]).includes(tp.id);
  },
  enabledLevels(tr){
    const off = tr.offTopics||[];
    return trackTopics(tr.key).filter(tp=>!off.includes(tp.id))
      .reduce((a,tp)=>a.concat(tp.levels),[]).sort((a,b)=>a-b);
  },
  topEnabledLevel(tr){
    const e = this.enabledLevels(tr);
    return e.length ? e[e.length-1] : 1;
  },
  nextEnabledLevel(tr, level){
    const l = Math.round(+level)||0;
    return this.enabledLevels(tr).find(x=>x>l) || null;
  },
  prevEnabledLevel(tr, level){
    const l = Number.isFinite(+level) ? +level : Infinity;
    const e = this.enabledLevels(tr).filter(x=>x<l);
    return e.length ? e[e.length-1] : null;
  },
  // Level atual que deve estar ativo: o próprio, se ligado; senão o próximo ligado; senão o último
  // ligado abaixo dele (só acontece quando a pessoa desliga o sub-tipo do level atual no topo).
  resolveLevel(tr, level){
    const n = this.levelCount(tr.key), l = U.clamp(Math.round(+level)||1, 1, n);
    if(this.isLevelEnabled(tr, l)) return l;
    return this.nextEnabledLevel(tr, l) || this.prevEnabledLevel(tr, l) || this.topEnabledLevel(tr);
  },
  firstMissingLevel(tr){
    return this.enabledLevels(tr).find(l=>!(tr.stars[l]>=1)) || null;
  },
  // Reajusta a trilha depois de ligar/desligar um sub-tipo (também usado ao carregar o storage):
  // • level atual desligado → vai para o sub-tipo ligado mais próximo e recomeça barra/m;
  // • subida em andamento para um level desligado → cancela a subida;
  // • trilha "concluída" que ganhou um sub-tipo com levels sem estrela → reabre no 1º deles;
  // • trilha concluída → level exibido passa a ser o último sub-tipo ligado.
  reconcileTrack(tr){
    tr.offTopics = this.normalizeOffTopics(tr.key, tr.offTopics);
    if(tr.climb && !this.isLevelEnabled(tr, tr.climb.level)) tr.climb = null;
    if(tr.reinforce && !tr.placed) tr.reinforce = 0;
    if(tr.reinforce && this.prevEnabledLevel(tr, tr.level)==null) tr.reinforce = 0;
    if(!tr.placed){ tr.level = this.resolveLevel(tr, tr.level); return tr; }
    if(tr.done){
      const missing = this.firstMissingLevel(tr);
      if(missing!=null){
        tr.done = false; tr.rank = 0; tr.testReady = false; tr.xp = 0; tr.m = M_START; tr.climb = null; tr.reinforce = 0;
        tr.level = missing;
      } else tr.level = this.topEnabledLevel(tr);
      return tr;
    }
    const next = this.resolveLevel(tr, tr.level);
    if(next!==tr.level){
      tr.level = next; tr.xp = 0; tr.m = M_START; tr.testReady = false; tr.climb = null; tr.reinforce = 0;
    }
    return tr;
  },
  setOffTopics(key, offTopics){
    const tr = this.track(key), ids = this.topicIds(key);
    const raw = Array.isArray(offTopics) ? [...new Set(offTopics.filter(id=>ids.includes(id)))] : [];
    if(raw.length>=ids.length) return false;   // não deixa desligar o último sub-tipo
    const before = tr.offTopics||[];
    const enabledNow = before.filter(id=>!raw.includes(id));
    // Religar um grupo com level pendente ABAIXO do atual faz a trilha voltar para o primeiro deles
    // (é o caso de quem concluiu o resto e tinha desligado esse grupo). Se o pendente está à frente,
    // a progressão normal chega nele.
    let reopen = null;
    if(tr.placed && !tr.done && enabledNow.length){
      reopen = trackTopics(key).filter(tp=>enabledNow.includes(tp.id))
        .reduce((a,tp)=>a.concat(tp.levels),[]).filter(l=>!(tr.stars[l]>=1) && l<tr.level)
        .sort((a,b)=>a-b)[0];
      if(reopen===undefined) reopen = null;
    }
    tr.offTopics = raw;
    this.reconcileTrack(tr);
    if(reopen!=null){
      tr.level = reopen; tr.xp = 0; tr.m = M_START; tr.testReady = false; tr.climb = null; tr.reinforce = 0;
    }
    Store.save();
    return true;
  },

  // 0..1: quão cheia está a barra do level (ou da patente, na trilha concluída)
  barFrac(tr){ return U.clamp(tr.xp / this.xpNeed(tr), 0, 1); },
  startLevel(key){ return this.resolveLevel(this.track(key), Math.max(1, Math.round((EXT_BASE[key]||this.levelCount(key))*PLACEMENT_START_FRAC))); },

  /* ----- subida de level pedida pela pessoa ----- */
  canClimb(tr){ return !!tr.placed && !tr.done && !tr.climb && !this.debtBlocked(tr); },
  // Nível-alvo: o próximo level ligado; no último, "subir" = concluir a trilha provando o próprio level.
  climbTarget(tr){ return this.nextEnabledLevel(tr, tr.level) || tr.level; },
  startClimb(key){
    const tr = this.track(key);
    if(!this.canClimb(tr)) return false;
    tr.climb = {level:this.climbTarget(tr), need:CLIMB_ITEMS, results:[], askedAt:Date.now()};
    Store.save();
    return true;
  },
  cancelClimb(key){ const tr = this.track(key); tr.climb = null; Store.save(); },
  climbLeft(tr){ return tr.climb ? Math.max(0, tr.climb.need - tr.climb.results.length) : 0; },
  climbPassNeed(need){ return Math.ceil(need*CLIMB_PASS_FRAC); },

  /* ----- estatística curta de uma trilha (para a UI) ----- */
  recent(tr, n=20){ return (tr.window||[]).filter(w=>!w.lapse && w.kind==='practice' && !w.old && (!w.cm || w.cm==='stretch')).slice(-n); },
  recentAccuracy(tr){ const w=this.recent(tr); return w.length ? U.mean(w.map(x=>x.correct?1:0)) : null; },
  // mediana recente dos acertos de um tipo de conta ('small' | 'big'); só contas de treino com esse tamanho
  recentMedianSize(tr, size){ const c = this.recent(tr, 60).filter(x=>x.correct && x.size===size).map(x=>x.ms); return c.length>=3 ? U.median(c) : null; },
  recentMedian(tr){ const c=this.recent(tr).filter(x=>x.correct).map(x=>x.ms); return c.length ? U.median(c) : null; },
  starsTotal(tr){ return Object.values(tr.stars||{}).reduce((a,b)=>a+b,0); },
  starsMax(key){ return this.levelCount(key)*3; },
  levelsPassed(tr){ return this.enabledLevels(tr).filter(l=>tr.stars[l]>=1).length; },

  /* ----- fluência: a velocidade da pessoa, separada do tamanho da conta -----
     Não altera zonas, XP, m, provas nem metas — só observa. Ver 9 em 02-engine-constants.js. */
  // Meta de referência (ms) de um level numa conta de tamanho m_eff: interpola a meta das pequenas e a das grandes.
  fluRef(key, level, mEff){
    const s = levelTimes(key, level, 'small').meta, b = levelTimes(key, level, 'big').meta;
    const x = U.clamp(((+mEff)||0) - FLU_REF_LO, 0, FLU_REF_HI-FLU_REF_LO) / (FLU_REF_HI-FLU_REF_LO);
    return s + (b-s)*x;
  },
  // z de uma conta: tempo ÷ meta no tamanho dela (1,0 = na meta). null para o que não entra na medida
  // (contas de tamanho "médio": aquecimento, reforço e nivelamento).
  // goalMs é a meta realmente usada na conta (inclui folga do modo alternado e patente Mestre): a razão entre ela e
  // a meta-base do level escala a referência, para o z continuar medindo "contra o que foi pedido".
  fluZ(key, level, size, mEff, ms, goalMs){
    if(size!=='small' && size!=='big') return null;
    if(!(ms>0) || !(goalMs>0)) return null;
    const scale = goalMs / levelTimes(key, level, size).meta;
    return U.clamp(ms / (this.fluRef(key, level, mEff) * scale), FLU_Z_MIN, FLU_Z_MAX);
  },
  fluUpdate(tr, level, z, correct, now, sprint){
    const f = tr.flu || (tr.flu = {});
    const r = f[level] || (f[level] = {n:0, c:0, z:null, a:null, t:0, s:0});
    if(sprint) r.s = Math.min((r.s||0)+1, 99999);
    const y = correct ? 1 : 0;
    r.n = Math.min(r.n+1, 99999);
    r.a = r.a==null ? y : r.a + FLU_ALPHA*(y - r.a);
    if(correct && z!=null){
      r.c = Math.min(r.c+1, 99999);
      r.z = r.z==null ? z : r.z + FLU_ALPHA*(z - r.z);
    }
    r.t = now;
  },
  // Estado de fluência de um level: 'none' | 'measuring' | 'slow' | 'way' | 'fluent' (+ números para a UI).
  fluState(tr, level, now){
    const r = tr.flu && tr.flu[level];
    if(!r || !(r.n>0)) return {state:'none', n:0, c:0, z:null, acc:null, days:null, cooling:false};
    const t0 = now==null ? Date.now() : now;
    const days = r.t ? Math.max(0, Math.floor((t0 - r.t)/ONE_DAY)) : null;
    const out = {state:'measuring', n:r.n, c:r.c, z:r.z, acc:r.a, s:r.s||0, days, interval:this.keepInterval(tr, level), cooling: days!=null && days>=this.keepInterval(tr, level)};
    if(r.c<FLU_MIN_N || r.z==null) return out;
    out.state = r.z<=FLU_FLUENT ? 'fluent' : r.z<=FLU_ON_WAY ? 'way' : 'slow';
    if(out.state==='fluent' && r.a<FLU_MIN_ACC) out.state = 'way';
    return out;
  },
  // Reconstrói tr.flu a partir do log por conta (formato de Session._logItem), com as MESMAS regras do registro ao vivo:
  // só treino/prova/subida em contas pequenas ou grandes, sem lapso de digitação.
  backfillFlu(tr, log){
    const idx = TRACK_ORDER.indexOf(tr.key), n = this.levelCount(tr.key);
    tr.flu = {};
    (log||[]).forEach(e=>{
      if(!Array.isArray(e) || e[1]!==idx || e[9]) return;
      const kind = e[8], size = e[10]==='g' ? 'big' : e[10]==='p' ? 'small' : null, cm = e[12];
      const level = Math.round(+e[2]);
      if(!size || (kind!=='p' && kind!=='t' && kind!=='c') || !(level>=1 && level<=n) || cm==='s') return;   // Esticar (relógio folgado) não mede velocidade
      const z = this.fluZ(tr.key, level, size, +e[3], +e[4], +e[5]);
      if(z!=null) this.fluUpdate(tr, level, z, !!e[6], +e[0]||0, cm==='a');
    });
    return tr.flu;
  },

  /* ----- treinador: alcance × velocidade (ver 10 em 02-engine-constants.js e 08b-coach.js) ----- */
  coachOn(){ return Store.data.settings.coachFocus!=='off'; },
  // Dívida de fluência: levels já passados em que a pessoa segue lenta e o Acelerar ainda não "pagou" (SPRINT_ESCAPE_ITEMS).
  fluDebtLevels(tr, now){
    return this.enabledLevels(tr).filter(l=>{
      if(!(tr.stars[l]>=1)) return false;
      const f = this.fluState(tr, l, now);
      return f.state==='slow' && f.s<SPRINT_ESCAPE_ITEMS;
    });
  },
  fluDebt(tr, now){ return this.fluDebtLevels(tr, now).length; },
  debtBlocked(tr){ return this.coachOn() && this.fluDebt(tr)>=DEBT_MAX; },
  // Escada do prazo do Acelerar por level: multiplica a meta (1,0 = a própria meta; nunca abaixo dela).
  // Piso do prazo: 1,0 × meta; quem já é fluente com folga de acerto desce até SPRINT_F_FLOOR (degrau aberto, com teto).
  sprintMin(tr, level){
    const f = this.fluState(tr, level);
    return (f.state==='fluent' && f.acc!=null && f.acc>=SPRINT_PRO_ACC) ? SPRINT_F_FLOOR : SPRINT_F_MIN;
  },
  sprintF(tr, level){
    const f = tr.sprint && tr.sprint[level], lo = this.sprintMin(tr, level);
    if(Number.isFinite(f)) return U.clamp(f, lo, SPRINT_F_MAX);
    const z = this.fluState(tr, level).z;   // primeira vez neste level: parte de onde a pessoa está
    return z!=null ? U.clamp(z*SPRINT_F_FROM_Z, lo, SPRINT_F_MAX) : SPRINT_F_START;
  },
  keepInterval(tr, level){ const k = tr.keep && tr.keep[level]; return k && k.d>=KEEP_D_MIN ? k.d : FLU_COOL_DAYS; },
  // Manter: a cada KEEP_EVAL_N contas, acertou bem → intervalo dobra; foi mal → metade. Só mexe no intervalo, nada mais.
  _keepStep(tr, level, hit){
    const ks = tr.keep || (tr.keep = {});
    const k = ks[level] || (ks[level] = {d:FLU_COOL_DAYS, n:0, h:0});
    k.n++; if(hit) k.h++;
    if(k.n>=KEEP_EVAL_N){
      const rate = k.h/k.n;
      if(rate>=KEEP_UP_RATE) k.d = Math.min(KEEP_D_MAX, Math.round(k.d*2));
      else if(rate<KEEP_DOWN_RATE) k.d = Math.max(KEEP_D_MIN, Math.round(k.d/2));
      k.n = 0; k.h = 0;
    }
  },
  _sprintStep(tr, item, ms, correct){
    const hit = !!correct && ms<=item.limitMs, f = this.sprintF(tr, item.level);
    (tr.sprint || (tr.sprint = {}))[item.level] = Math.round(U.clamp(f + (hit ? -SPRINT_STEP_DOWN : SPRINT_STEP_UP), this.sprintMin(tr, item.level), SPRINT_F_MAX)*1000)/1000;
  },

  /* ----- pesos por padrão / dígito / par (herdados do motor anterior) ----- */
  patternAttrs:{ soma:['carries'], subtracao:['borrows'], porcentagem:['pct'], decimais:['decimalPlaces'], fracoes:['case'] },
  directBucketAttrs:['pct','decimalPlaces','case'],
  bucketFromCount(attr, count){ return count<=0 ? 'sem' : count===1 ? 'um' : 'varios'; },
  // Sorteio ponderado: cada opção sempre tem alguma chance (PATTERN_WEIGHT_MIN) — nunca 100% previsível.
  weightedBucket(tr, attr, options){
    const weights = (tr && tr.patternWeights) || {};
    const arr = options.map(o=>({o, w: weights[attr+':'+String(o)]!=null ? weights[attr+':'+String(o)] : 1}));
    const total = arr.reduce((s,x)=>s+x.w,0);
    let r = Math.random()*total;
    for(const x of arr){ if(r<x.w) return x.o; r-=x.w; }
    return arr[arr.length-1].o;
  },
  nudgePatternWeight(tr, item, correct, good){
    const attrs = this.patternAttrs[item.key];
    if(!attrs || !item.features) return null;
    tr.patternWeights = tr.patternWeights || {};
    tr.patternErrorStreak = tr.patternErrorStreak || {};
    let hint = null;
    attrs.forEach(attr=>{
      const raw = item.features[attr];
      if(raw===undefined) return;
      const bucket = this.directBucketAttrs.includes(attr) ? String(raw) : this.bucketFromCount(attr, raw);
      const wKey = attr+':'+bucket;
      const cur = tr.patternWeights[wKey]!=null ? tr.patternWeights[wKey] : 1;
      tr.patternWeights[wKey] = U.clamp(good ? cur-PATTERN_WEIGHT_NUDGE : cur+PATTERN_WEIGHT_NUDGE, PATTERN_WEIGHT_MIN, PATTERN_WEIGHT_MAX);
      // Andaime: conta erros SEGUIDOS no mesmo padrão; ao bater PATTERN_HINT_STREAK monta a dica.
      if(correct){ tr.patternErrorStreak[wKey] = 0; }
      else {
        tr.patternErrorStreak[wKey] = (tr.patternErrorStreak[wKey]||0) + 1;
        if(tr.patternErrorStreak[wKey] >= PATTERN_HINT_STREAK){
          const built = this.buildPatternHint(attr, item);
          if(built){ hint = built; tr.patternErrorStreak[wKey] = 0; }
        }
      }
    });
    return hint;
  },
  // Compensação por 10 (vai-um e empréstimo): 52−18 → "Tente 52 − 20 + 2"; 47+38 → "Tente 47 + 40 − 2".
  buildPatternHint(attr, item){
    if(attr==='borrows' || attr==='carries'){
      const a=item.a, b=item.b;
      if(!Number.isInteger(a) || !Number.isInteger(b)) return null;
      const bRound=Math.ceil(b/10)*10, diff=bRound-b;
      if(diff<=0 || diff>=10) return null;
      return tf(attr==='borrows' ? 'hint_borrow' : 'hint_carry', {a, bRound, diff});
    }
    if(attr==='pct') return this.pctHintFor(item);
    if(attr==='decimalPlaces') return t('hint_decimal');
    return null;
  },
  pctHint(pct, base){
    const ten = base/10;
    if(pct===10) return tf('hint_pct_ten', {base, ten});
    if(pct===50) return tf('hint_pct_half', {base});
    if(pct===25) return tf('hint_pct_quarter', {base});
    if(pct===75) return tf('hint_pct_three_quarter', {base});
    if(pct===5) return tf('hint_pct_five', {base, ten, half:ten/2});
    if(pct%10===0) return tf('hint_pct_tens', {pct, base, ten, mult:pct/10});
    return tf('hint_pct_generic', {pct, base, ten});
  },
  pctHintFor(item){
    const f = item.features || {};
    switch(item.op){
      case 'porcentagem_inversa': return this.pctHint(f.pct, item.b);
      case 'porcentagem_acrescimo': case 'porcentagem_desconto': return this.pctHint(f.pct, item.a);
      case 'porcentagem_original': return tf('hint_pct_original', {final:item.a, fator: f.aumento ? 100+f.pct : 100-f.pct});
      case 'porcentagem_aumento': return tf('hint_pct_variacao', {inicial:item.a, delta:item.b-item.a});
      case 'porcentagem_reducao': return tf('hint_pct_variacao', {inicial:item.a, delta:item.a-item.b});
      case 'porcentagem_sucessiva': {
        const meio = item.a - item.a*f.pct/100;
        return tf('hint_pct_sucessivo', {base:item.a, p1:f.pct, meio, p2:item.c});
      }
      default: return this.pctHint(item.a, item.b);
    }
  },
  // Peso por dígito/linha da tabuada: onde a pessoa erra/demora mais com um dígito, a próxima
  // geração fica enviesada para ele (mede "lidar com o 7", não decorar 7×8).
  pickRow(tr, key, min, max){
    const weights = (tr && tr.digitWeights) || {};
    const arr=[];
    for(let d=min; d<=max; d++) arr.push({d, w: weights[key+':d'+d]!=null ? weights[key+':d'+d] : 1});
    const total=arr.reduce((s,x)=>s+x.w,0);
    let r=Math.random()*total;
    for(const x of arr){ if(r<x.w) return x.d; r-=x.w; }
    return arr[arr.length-1].d;
  },
  nudgeDigits(tr, key, digits, good){
    if(!key || !digits || !digits.length) return;
    tr.digitWeights = tr.digitWeights || {};
    digits.forEach(d=>{
      if(d==null) return;
      const wKey = key+':d'+d, cur = tr.digitWeights[wKey]!=null ? tr.digitWeights[wKey] : 1;
      tr.digitWeights[wKey] = U.clamp(good ? cur-PATTERN_WEIGHT_NUDGE : cur+PATTERN_WEIGHT_NUDGE, PATTERN_WEIGHT_MIN, PATTERN_WEIGHT_MAX);
    });
  },
  // Pontos cegos dentro do dígito: pares específicos lentos voltam com mais frequência até limpar.
  registerPairRt(tr, item, ms, correct, fast){
    if(!item.pairKind || item.isReversePath || !item.pair) return;
    const lo = Math.min(...item.pair), hi = Math.max(...item.pair);
    const pairKey = item.pairKind+':'+lo+'_'+hi;
    tr.hotPairs = tr.hotPairs || {};
    if(!correct) return;
    const entry = tr.hotPairs[pairKey];
    const prev = entry ? entry.rtEwma : ms;
    const rtEwma = prev + HOTPAIR_EWMA_ALPHA*(ms-prev);
    const n = (entry ? entry.n : 0) + 1;
    const streakGood = fast ? (entry ? entry.streakGood : 0)+1 : 0;
    if(entry){
      entry.rtEwma = rtEwma; entry.n = n; entry.streakGood = streakGood;
      if(streakGood >= HOTPAIR_CLEAR_STREAK) delete tr.hotPairs[pairKey];
    } else if(n >= HOTPAIR_MIN_SAMPLES && rtEwma > item.goalMs*HOTPAIR_RT_RATIO){
      tr.hotPairs[pairKey] = {rtEwma, n, streakGood};
    } else if(!entry){
      // ainda sem amostras suficientes: guarda contagem leve em memória de curto prazo
      tr._pairN = tr._pairN || {}; tr._pairN[pairKey] = n;
    }
  },
  pickHotPartner(tr, kind, d, lo, hi){
    const hp = (tr && tr.hotPairs) || {};
    let best=null, bestScore=-Infinity;
    Object.keys(hp).forEach(pairKey=>{
      if(!pairKey.startsWith(kind+':')) return;
      const [x,y] = pairKey.slice(kind.length+1).split('_').map(Number);
      const partner = x===d ? y : y===d ? x : null;
      if(partner==null || partner<lo || partner>hi) return;
      if(hp[pairKey].rtEwma>bestScore){ bestScore=hp[pairKey].rtEwma; best=partner; }
    });
    return best;
  },
  // Filtro de typos: o INVERSO da resposta (45 vs 54) ou 1 dígito trocado na mesma posição
  // (57 vs 56) é lapso motor, não erro de cálculo — fica no histórico mas não pune nada.
  isTypoLapse(typedRaw, answer){
    if(typedRaw==null) return false;
    const typedNorm = String(typedRaw).replace(',', '.');
    if(!typedNorm.length) return false;
    const typedNum = +typedNorm;
    if(!Number.isFinite(typedNum)) return false;
    const digitsOf = v => String(Math.abs(v)).replace('.', '').replace(/^0+(?=\d)/, '');
    const a = digitsOf(answer), b = digitsOf(typedNum);
    if(a.length < 2 || a.length !== b.length) return false;
    if(b === a.split('').reverse().join('')) return true;
    let diff = 0;
    for(let i=0; i<a.length; i++) if(a[i]!==b[i]) diff++;
    return diff===1;
  },

  /* ----- planejamento da rodada ----- */
  roundSize(){ return ROUND_SIZES[Store.data.settings.roundSize] || ROUND_SIZES.normal; },
  orderMode(){ return ORDER_MODES.includes(Store.data.settings.orderMode) ? Store.data.settings.orderMode : 'mixed'; },
  // Aquecimento: quantas contas fáceis (um level abaixo) abrem o 1º bloco de cada trilha na rodada.
  // 0 = desligado. Vale por trilha/tipo, então N tipos ativos na rodada somam N × este valor.
  warmupItems(){
    const s = Store.data.settings;
    if(!s.warmupEnabled) return 0;
    const n = Math.round(+s.warmupItems);
    return Number.isFinite(n) ? U.clamp(n, WARMUP_ITEMS_MIN, WARMUP_ITEMS_MAX) : WARMUP_ITEMS;
  },
  // Escolha ponderada da próxima trilha (entre BLOCOS): favorece trilhas mais fracas e há mais
  // tempo sem treino; nunca repete a anterior (se houver outra) e desestimula repetir na rodada.
  pickTrack(keys, prev, used){
    let pool = keys.filter(k=>k!==prev);
    if(!pool.length) pool = keys;
    const now = Date.now();
    const prevSkill=prev?skillForLevel(prev,this.track(prev).level):null;
    const weights = pool.map(k=>{
      const tr = this.track(k);
      const candidateSkill=skillForLevel(k,tr.level);
      const recency = tr.lastPracticeAt ? U.clamp((now-tr.lastPracticeAt)/(3*ONE_DAY),0,1) : 1;
      const related=prevSkill&&candidateSkill&&TrainingPolicy.related(prevSkill.id,candidateSkill.id)?TRAINING_WEIGHT_CONFIG.relatedSkill:0;
      return Math.max(0.1, TrainingPolicy.trackWeight(k,tr.level) + related + (1-tr.strength)*1.2 + recency + (tr.reinforce?0.8:0) + (tr.climb?1.2:0) + Coach.trackBoost(k) - 0.7*(used[k]||0));
    });
    const total = weights.reduce((a,b)=>a+b,0);
    let r = Math.random()*total;
    for(let i=0;i<pool.length;i++){ if(r<weights[i]) return pool[i]; r-=weights[i]; }
    return pool[pool.length-1];
  },
  // Rodada = lista de blocos: nivelamentos → treino (com blocos de "subida" pedidos pela pessoa no meio).
  planRound(opts={}){
    const size = opts.size || this.roundSize();
    // Refazer a prova de um level já conquistado (para melhorar as estrelas): rodada de um bloco só.
    if(opts.retake && TRACKS[opts.retake.key]){
      const rk = opts.retake.key, tr = this.track(rk);
      if(tr.placed && opts.retake.level>=1 && this.isLevelEnabled(tr, opts.retake.level) && (tr.done || opts.retake.level<tr.level))
        return [{kind:'test', track:rk, level:opts.retake.level, count:TEST_ITEMS, warmup:0}];
    }
    const keys = opts.onlyTrack && TRACKS[opts.onlyTrack] ? [opts.onlyTrack] : this.activeKeys();
    const blocks = []; let total = 0;
    const unplaced = keys.filter(k=>!this.track(k).placed);
    const placementCap = Math.min(MAX_PLACEMENTS_PER_ROUND, Math.floor(size/PLACEMENT_ITEMS));
    unplaced.slice(0,placementCap).forEach(k=>{
      blocks.push({kind:'placement', track:k, level:this.startLevel(k), count:PLACEMENT_ITEMS, warmup:0});
      total += PLACEMENT_ITEMS;
    });
    const placed = keys.filter(k=>this.track(k).placed);
    const skillCap=Math.max(1,Math.floor(size*0.4));
    const dueTracks=placed.filter(k=>{const skill=skillForLevel(k,this.track(k).level);return skill&&TrainingPolicy.isDue(skill.id);})
      .sort((a,b)=>{const sa=TrainingPolicy.state(skillForLevel(a,this.track(a).level).id),sb=TrainingPolicy.state(skillForLevel(b,this.track(b).level).id);return (sa.nextDueAt||0)-(sb.nextDueAt||0);});
    const dueTrack=dueTracks[0]||null;
    // Subidas e nivelamentos ocupam vagas do orçamento fechado da sessão.
    const climbKeys = placed.filter(k=>{ const tr=this.track(k); return tr.climb && this.isLevelEnabled(tr, tr.climb.level) && this.climbLeft(tr)>0; }).slice(0,CLIMB_MAX_PER_ROUND);
    let prev = null; const used = {};
    // Reserve at least one remaining slot for overdue review before climbs.
    const climbs=[]; let climbBudget=Math.max(0,size-total-(dueTrack?1:0));
    climbKeys.forEach(k=>{
      if(climbBudget<=0) return;
      const left=this.climbLeft(this.track(k));
      const sk=skillForLevel(k,this.track(k).climb.level),skillRoom=(!opts.onlyTrack&&placed.length>1&&sk)?Math.max(0,skillCap-(used[sk.id]||0)):Infinity;
      const count=Math.min(left,opts.onlyTrack?left:CLIMB_BLOCK_MAX,climbBudget,skillRoom);
      if(count>0){ climbs.push({key:k,count}); climbBudget-=count; total+=count; if(sk) used[sk.id]=(used[sk.id]||0)+count; }
    });
    // Modo alternado: um único bloco "misto" com até MIX_TRACKS trilhas sorteadas; as contas alternam entre elas.
    const mixN = Math.min(MIX_TRACKS, placed.length, Math.floor((size-total)/MIX_MIN_PER_TRACK));
    if(this.orderMode()==='mixed' && mixN>=2){
      const remaining = size-total, pool = placed.slice(), chosen = [];
      const warmN = this.warmupItems();
      dueTracks.slice(0,mixN).forEach(k=>{chosen.push(k);pool.splice(pool.indexOf(k),1);});
      while(chosen.length<mixN){ const k = this.pickTrack(pool, chosen.length?chosen[chosen.length-1]:null, {}); chosen.push(k); pool.splice(pool.indexOf(k), 1); }
      const parts = chosen.map((key, i)=>{
        const tr = this.track(key), prevLevel = this.prevEnabledLevel(tr, tr.level);
        const review=dueTracks.includes(key);
        const reinforce = !!tr.reinforce && prevLevel!=null && !tr.climb;
        const pick = reinforce||review ? null : Coach.choose(key);
        const level = review ? tr.level : reinforce ? prevLevel : pick ? pick.level : tr.level;
        const skill=skillForLevel(key,level), already=skill&&used[skill.id]||0;
        let count = Math.floor(remaining/mixN) + (i<remaining%mixN ? 1 : 0);
        if(!opts.onlyTrack&&placed.length>1) count=Math.min(count,Math.max(0,skillCap-already));
        if(pick && pick.mode==='keep') count = Math.min(count, KEEP_LEN);
        const warmup = (!review&&!reinforce && !pick && prevLevel!=null) ? Math.min(warmN,Math.max(0,count-1)) : 0;
        if(skill) used[skill.id]=(used[skill.id]||0)+count;
        return {track:key, level, count, warmup, reinforce, cmode:pick ? pick.mode : null, review};
      });
      const viableParts=parts.filter(p=>p.count>0);
      if(viableParts.length>=2){
        blocks.push({kind:'mix', track:viableParts[0].track, level:viableParts[0].level, parts:viableParts, count:viableParts.reduce((a,p)=>a+p.count, 0), warmup:0});
        total += viableParts.reduce((a,p)=>a+p.count,0);
      }
    }
    while(total<size && placed.length){
      const eligible=!opts.onlyTrack&&placed.length>1?placed.filter(k=>{const sk=skillForLevel(k,this.track(k).level);return sk&&(used[sk.id]||0)<skillCap;}):placed;
      if(!eligible.length) break;
      if(!opts.onlyTrack&&placed.length>1&&eligible.length===1&&eligible[0]===prev) break;
      const dueEligible=dueTracks.find(k=>eligible.includes(k)&&(!used[k]||used[k]<skillCap));
      const key = dueEligible&&dueEligible!==prev ? dueEligible : this.pickTrack(eligible, prev, used), tr = this.track(key);
      const remaining = size-total;
      let len = remaining<=BLOCK_MAX+2 ? remaining : rr(BLOCK_MIN, BLOCK_MAX);
      if(!opts.onlyTrack&&placed.length>1) len=Math.min(len,2);
      const prevLevel = this.prevEnabledLevel(tr, tr.level);
      const skill=skillForLevel(key,tr.level), review=!!(skill&&TrainingPolicy.isDue(skill.id));
      if(!opts.onlyTrack&&placed.length>1&&skill) len=Math.min(len,Math.max(0,skillCap-(used[skill.id]||0)));
      if(len<=0){ if(skill) used[skill.id]=skillCap; continue; }
      const reinforce = !!tr.reinforce && prevLevel!=null && !tr.climb;
      const pick = reinforce||review ? null : Coach.choose(key);
      if(pick && pick.mode==='keep') len = Math.min(len, KEEP_LEN);
      const level = reinforce ? prevLevel : pick ? pick.level : tr.level;
      const warmup = (!review&&!used[key] && !reinforce && !pick && prevLevel!=null) ? Math.min(this.warmupItems(),len) : 0;
      blocks.push({kind:'practice', track:key, level, count:len, warmup, reinforce, cmode:pick ? pick.mode : null, review});
      total += len; prev = key; used[key] = (used[key]||0)+len; if(skill) used[skill.id]=(used[skill.id]||0)+len;
    }
    // As subidas entram DEPOIS do primeiro bloco de treino (já aquecido), sem repetir a trilha do vizinho.
    const at = Math.min(blocks.filter(b=>b.kind==='placement').length+1, blocks.length);
    climbs.forEach((climb,i)=>{
      const tr = this.track(climb.key);
      blocks.splice(Math.min(at+i*2, blocks.length), 0, {kind:'climb', track:climb.key, level:tr.climb.level, count:climb.count, warmup:0});
    });
    return blocks;
  },

  /* ----- blocos e contas ----- */
  // Folga (ms) do modo alternado para o custo de trocar de tipo de conta; ver MIX_SLACK_*.
  mixSlack(limitMs){ return U.clamp(Math.round(limitMs*MIX_SLACK_FRAC), MIX_SLACK_MIN_MS, MIX_SLACK_MAX_MS); },
  _newBlock(spec){
    return {mix:!!spec.mix, kind:spec.kind, key:spec.track, level:spec.level, count:spec.count, warmup:spec.warmup||0,
      reinforce:!!spec.reinforce, cmode:spec.cmode||null, idx:0, done:0, extra:0, results:[], visited:[], bestSuccess:0,
      lvl: spec.kind==='placement' ? spec.level : null, startedAt:Date.now()};
  },
  // Bloco misto (kind 'mix'): guarda um sub-bloco de treino por trilha (cada um com o próprio level,
  // aquecimento e contagem) e serve as contas alternando entre eles. Todo o resto do motor enxerga cada
  // conta como de um bloco comum da trilha dela.
  beginBlock(spec){
    if(spec.kind==='mix'){
      const subs = spec.parts.map(p=>this._newBlock(Object.assign({}, p, {kind:'practice', mix:true})));
      this.block = {kind:'mix', key:null, count:subs.reduce((a,s)=>a+s.count, 0), idx:0, done:0, subs, cycle:[], lastKey:null,
        results:[], startedAt:Date.now()};
    } else this.block = this._newBlock(spec);
    return this.block;
  },
  // Próxima trilha do bloco misto. Regras: (1) nunca a mesma trilha duas vezes seguidas, enquanto houver como
  // evitar (uma ordem assim existe se nenhuma trilha tiver mais que metade das contas restantes — a conta
  // "obrigatória" é escolhida na hora certa); (2) entre as válidas, sorteia entre as que ainda não saíram
  // neste ciclo (todas se revezam, mas a ordem muda a cada ciclo — não dá para prever a próxima).
  _pickMixSub(b){
    const open = b.subs.filter(s=>s.idx<s.count);
    if(!open.length) return null;
    const rem = s=>s.count-s.idx, total = open.reduce((a,s)=>a+rem(s), 0);
    const feasible = x=>open.every(s=>rem(s)-(s===x?1:0) <= (s===x ? Math.floor((total-1)/2) : Math.ceil((total-1)/2)));
    const notLast = open.length>1 ? open.filter(x=>x.key!==b.lastKey) : open;
    let valid = notLast.filter(feasible);
    if(!valid.length) valid = notLast;
    let pool = valid.filter(s=>b.cycle.includes(s));
    if(!pool.length){ b.cycle = open.slice(); pool = valid; }
    const sub = pool[U.rint(0, pool.length-1)];
    b.cycle = b.cycle.filter(s=>s!==sub);
    b.lastKey = sub.key;
    return sub;
  },
  // Próxima conta do bloco (ou null quando já foram servidas todas).
  nextItem(){
    let b = this.block;
    if(b && b.kind==='mix'){
      const sub = this._pickMixSub(b);
      if(!sub) return null;
      b.idx++;
      b = sub;
    }
    return this._nextFromBlock(b);
  },
  _nextFromBlock(b){
    if(!b || b.idx>=b.count) return null;
    const tr = this.track(b.key);
    let level=b.level, m=tr.m, kind='practice', isWarmup=false, isReinforce=false, size='mid';
    if(b.kind==='placement'){ level=b.lvl; m=PLACEMENT_M; kind='placement'; }
    else if(b.reinforce){ m=0.6; isReinforce=true; }
    else if(b.kind!=='test' && b.kind!=='climb' && b.idx<b.warmup){ level=this.prevEnabledLevel(tr,b.level)||b.level; m=WARMUP_M; isWarmup=true; }
    else {
      // contas de verdade: metade grande (metade de cima do level), metade pequena (metade de baixo)
      if(b.kind==='test'){ m=Math.max(tr.m, TEST_MIN_M); kind='test'; }
      else if(b.kind==='climb'){ m=CLIMB_M; kind='climb'; }
      else if(b.cmode==='sprint') m = U.clamp(tr.m, SPRINT_M_LO, SPRINT_M_HI);   // Acelerar: tamanho parado, só o relógio se mexe
      else if(b.cmode==='keep') m = KEEP_M;
      b.bigN = b.bigN||0; b.smallN = b.smallN||0;
      const diff = b.bigN-b.smallN;
      const big = diff<=-2 ? true : diff>=2 ? false : Math.random()<BIG_SHARE;
      size = big ? 'big' : 'small';
      if(big){ b.bigN++; m = 0.4+0.6*m; } else { b.smallN++; m = 0.6*m; }
    }
    b.idx++;
    return this.generateItem(b.key, level, m, {kind, isWarmup, isReinforce, size, mix:b.mix, cmode:b.cmode});
  },
  // Campos da conta a partir do que o gerador devolveu (sem tempos). Compartilhado com o Modo livre
  // (14b-free-mode.js), que não usa a trilha da pessoa — assim a conta tem sempre o mesmo formato.
  itemFromGen(gen, key, level, m){
    const op = gen.op || TRACKS[key].op, opDef = OPS[op];
    return {key, level, m, op,
      a:gen.a, b:gen.b, c:gen.c, d:gen.d, answer:gen.answer, features:gen.features||{}, exprText:gen.exprText,
      exercise:gen.exercise||null, exerciseId:gen.exercise&&gen.exercise.id||null,
      targetAxis:gen.exercise&&gen.exercise.targetAxis||'fluency', isReview:!!(gen.exercise&&gen.exercise.isReview),
      sessionId:typeof Session!=='undefined'&&Session.stats?Session.stats.startedAt:null,
      speech:gen.speech||null,
      tree:gen.tree, terms:gen.terms, ops:gen.ops, innerOp:gen.innerOp, outerOp:gen.outerOp, leftOp:gen.leftOp, rightOp:gen.rightOp,
      midOp:gen.midOp, isEquation:!!gen.isEquation, eqL:gen.eqL, eqR:gen.eqR, answerFrac:gen.answerFrac, isReversePath:!!gen.isReversePath,
      pairKind:gen.pairKind, pair:gen.pair, digitKey:gen.digitKey, digits:gen.digits,
      left:gen.left, right:gen.right, compareKind:gen.compareKind,
      mode:gen.mode, coef:gen.coef, exp:gen.exp, value:gen.value, expA:gen.expA, expB:gen.expB, coefA:gen.coefA, coefB:gen.coefB,
      from:gen.from, to:gen.to, unitType:gen.unitType, factor:gen.factor,
      symbol:opDef.symbol, label:opDef.label, kcLabel:trackLabel(key)};
  },
  generateItem(key, level, m, ctx={}){
    const tr = this.track(key), def = levelDef(key, level);
    let gen, pairKey;
    tr.recentPairs = tr.recentPairs || [];
    tr.recentExerciseSignatures = tr.recentExerciseSignatures || [];
    tr.recentFamilies = tr.recentFamilies || [];
    const skill=skillForLevel(key,level), diagnostic=skill&&TrainingPolicy.diagnostic(skill.id);
    const firstExposure=!!(diagnostic&&diagnostic.active&&diagnostic.items<6&&ctx.kind==='practice'&&!TrainingPolicy.isDue(skill.id));
    const diagnosticAxis=firstExposure?diagnostic.axis:'auto';
    gen = ExerciseFactory.generate(def.gen,{key,level,m,track:tr,seed:ctx.seed,targetAxis:diagnosticAxis,recentPrompts:tr.recentPairs,
      recentSignatures:tr.recentExerciseSignatures,recentFamilies:tr.recentFamilies});
    if(firstExposure&&gen.exercise) gen.exercise=Object.assign({},gen.exercise,{firstExposure:true});
    pairKey = gen.exprText || (gen.a+'_'+gen.b);
    tr.recentPairs.push(pairKey); if(tr.recentPairs.length>24) tr.recentPairs.shift();
    tr.recentExerciseSignatures.push(gen.exercise.semanticSignature); if(tr.recentExerciseSignatures.length>30) tr.recentExerciseSignatures.shift();
    tr.recentFamilies.push(gen.exercise.familyId); if(tr.recentFamilies.length>6) tr.recentFamilies.shift();
    const size = ctx.size || 'mid';
    const times = levelTimes(key, level, size, tr.done && level===tr.level ? tr.rank : 0);
    const slack = ctx.mix ? this.mixSlack(times.limit) : 0;   // modo alternado: folga pelo custo de troca de conta
    const goal = times.meta + slack;
    let limit = times.limit + slack;
    const cmode = ctx.cmode || null, kind = ctx.kind || 'practice';
    if(cmode==='stretch') limit = limit*REACH_LIMIT_MULT;                                   // Esticar: relógio folgado
    else if(cmode==='sprint') limit = goal*this.sprintF(tr, level);                              // Acelerar: prazo que aperta aos poucos, nunca abaixo da meta
    else if((kind==='test' || kind==='climb') && this.coachOn()) limit = limit*REACH_LIMIT_MULT;   // provas e subidas pedem alcance
    return Object.assign(this.itemFromGen(gen, key, level, m), {mixSlackMs:slack, kind, cmode, isWarmup:!!ctx.isWarmup, isReinforce:!!ctx.isReinforce,
      size, goalMs:goal, targetMs:goal, limitMs:limit, timeoutMs:U.clamp(limit*TIMEOUT_MULT, TIMEOUT_MIN_MS, TIMEOUT_MAX_MS),
      isFirstExposure:!!(gen.exercise&&gen.exercise.firstExposure),isMasteredFlash: this.flashApplies(key) && !!ctx.isWarmup});
  },
  // Aquecimento relâmpago (conta que borra após MASTERY_FLASH_MS): só nas 4 operações básicas.
  flashApplies(key){ const st = Store.data.settings; return !!st.masteryFlash && FLASH_TRACKS.includes(key) && (st.flashTracks||[]).includes(key); },
  xpFor(item, zone){
    const base = XP_BY_ZONE[zone];
    let mult;
    if(item.kind==='placement') mult = PLACEMENT_XP_MULT;
    else if(item.kind==='test' || item.kind==='climb') mult = 1;
    else if(item.isWarmup) mult = WARMUP_XP_MULT;
    else if(item.isReinforce) mult = REINFORCE_XP_MULT;
    else mult = XP_M_BASE + XP_M_SPAN*item.m;
    return Math.max(1, Math.round(base*mult));
  },

  /* ----- resultado de uma conta ----- */
  // Devolve {etype, zone, targetHit, xp, lapse, hint, events[], blockDone, blockResult}.
  registerResult(item, ms, correct, timedOut, typedRaw){
    const tr = this.track(item.key), now = Date.now();
    let b = this.block;
    if(b && b.kind==='mix') b = b.subs.find(s=>s.key===item.key) || null;   // bloco misto: a conta pertence ao sub-bloco da trilha dela
    const out = {zone:null, xp:0, lapse:false, hint:null, events:[], blockDone:false, blockResult:null};
    out.lapse = !correct && !timedOut && (ms<IMPULSE_FLOOR || (!item.answerFrac && this.isTypoLapse(typedRaw, item.answer)));
    out.diagnosis=!correct&&!timedOut&&!out.lapse?diagnoseMathError(item,typedRaw):out.lapse?{type:'motor-lapse',confidence:'low'}:null;
    out.zone = correct ? this.zone(ms, item.goalMs, item.limitMs) : null;
    out.targetHit = out.zone==='fast';
    out.etype = timedOut ? 'abandono' : !correct ? 'erro' : out.zone==='fast' ? 'meta' : out.zone==='ok' ? 'bom' : 'lento_correto';
    const good = correct && out.zone!=='slow';
    const ex=item.exercise||{}, timing=item.responseTiming||{};
    if(!['free','bench'].includes(item.kind)){
      const attempts=Store.data.attemptHistory||(Store.data.attemptHistory=[]);
      attempts.push({at:now,exerciseId:ex.id||item.exerciseId||'',skillIds:ex.skillIds||[],axis:ex.targetAxis||'fluency',familyId:ex.familyId||'',
        strategyTags:ex.strategyTags||[],generatorVersion:ex.generatorVersion||0,difficulty:ex.features&&ex.features.complexityBand||0,
        referenceDeadlineMs:item.goalMs||null,cognitiveMs:timing.decisionMs==null?ms:timing.decisionMs,totalMs:timing.totalMs==null?ms:timing.totalMs,
        motorMs:timing.motorMs==null?null:timing.motorMs,correct:!!correct,timeout:!!timedOut,review:!!(ex.isReview||item.isReview),
        errorType:out.diagnosis&&out.diagnosis.type||null,errorConfidence:out.diagnosis&&out.diagnosis.confidence||null});
      if(attempts.length>ATTEMPT_HISTORY_MAX) attempts.splice(0,attempts.length-ATTEMPT_HISTORY_MAX);
    }
    TrainingPolicy.record(item,{correct:!!correct,decisionMs:ms,totalMs:item.responseTiming&&item.responseTiming.totalMs,timeout:!!timedOut,lapse:out.lapse,now});
    tr.window.push({ms, correct:!!correct, zone:out.zone, lapse:out.lapse, level:item.level, kind:item.kind, size:item.size, at:now, cm:item.cmode||undefined});
    if(tr.window.length>WINDOW_SIZE) tr.window.shift();
    tr.lastPracticeAt = now; tr.items++;
    if(correct) out.xp = this.xpFor(item, out.zone);

    // Fluência (só observa): treino, prova e subida em contas pequenas/grandes; aquecimento e nivelamento ficam de fora.
    if(!out.lapse && item.kind!=='placement' && !item.isWarmup && item.cmode!=='stretch'){
      const z = this.fluZ(item.key, item.level, item.size, item.m, ms, item.goalMs);
      if(z!=null) this.fluUpdate(tr, item.level, z, !!correct, now, item.cmode==='sprint');
      if(item.cmode==='keep' && z!=null) this._keepStep(tr, item.level, !!correct && z<=FLU_ON_WAY);
    }

    if(!out.lapse){
      if(item.kind==='practice' && !item.isWarmup && item.cmode==='sprint'){
        this._sprintStep(tr, item, ms, correct);                       // Acelerar: só move o prazo (e a força); m, barra e pesos ficam
        tr.strength += STRENGTH_ALPHA*((correct ? (out.zone==='fast' ? 1 : out.zone==='ok' ? 0.8 : 0.45) : 0) - tr.strength);
      } else if(item.kind==='practice' && !item.isWarmup && item.cmode==='keep'){
        // Manter: só mede (fluência) e dá XP global
      } else if(item.kind==='practice' && !item.isWarmup){
        this._practiceUpdate(tr, item, ms, correct, good, out);
      } else if(item.kind==='practice' && item.isWarmup){
        // aquecimento: só XP (global) — não mexe em m, barra nem pesos
      }
    }
    if(!correct){
      const state=ex.skillIds&&ex.skillIds[0]&&Store.data.skillStates[ex.skillIds[0]];
      const repeated=!!(state&&out.diagnosis&&state.errorTags.slice(-6).filter(x=>x===out.diagnosis.type).length>0);
      out.explanation=this.explainError(item,out.diagnosis,typedRaw,repeated);
      if(out.diagnosis&&['carry-omitted','incomplete-simplification'].includes(out.diagnosis.type)){
        if(state){state.errorTags.push(out.diagnosis.type);if(state.errorTags.length>24)state.errorTags.shift();}
      }
    }
    if(b && b.key===item.key){
      if(item.kind==='test' || item.kind==='placement' || item.kind==='climb'){
        if(out.lapse && b.extra<2){ b.extra++; b.count++; }       // lapso não conta: repõe a conta
        else {
          b.results.push({correct:!!correct, zone:out.zone, ms, level:item.level, r:ms/item.limitMs});
          if(item.kind==='climb' && tr.climb && !out.lapse) tr.climb.results.push({c:correct?1:0, ms:Math.round(ms), f:out.zone==='fast'?1:0, r:Math.round(ms/item.limitMs*1000)/1000});
        }
        if(item.kind==='placement' && !out.lapse) this._placementStep(b, item, good);
      }
      b.done++;
      if(b.done>=b.count) this._finishBlock(b, tr, out);
    }
    Store.save();
    return out;
  },
  explainError(item,diagnosis,typed,repeated){
    const en=Store.data.settings.appLang==='en';
    if(diagnosis&&diagnosis.type==='incomplete-simplification'){
      let detail=''; const m=String(typed||'').replace(/\s/g,'').match(/^(-?\d+)\/(\d+)$/);
      if(repeated&&m){let a=BigInt(m[1])<0n?-BigInt(m[1]):BigInt(m[1]),b=BigInt(m[2]);while(b){const r=a%b;a=b;b=r;} detail=en?` Here, divide both parts of ${m[1]}/${m[2]} by ${a} to get ${item.answerFrac.n}/${item.answerFrac.d}.`:` Aqui, divida os dois termos de ${m[1]}/${m[2]} por ${a} para obter ${item.answerFrac.n}/${item.answerFrac.d}.`; }
      return (en?'The value is equivalent, but not reduced. Divide numerator and denominator by their greatest common divisor.':'O valor equivale, mas não está simplificado. Divida numerador e denominador pelo máximo divisor comum.')+detail;
    }
    if(diagnosis&&diagnosis.type==='carry-omitted') return (en?'Add each place value and carry every group of ten into the next place.':'Some cada ordem e transporte cada grupo de dez para a casa seguinte.')+(repeated?` ${item.a} + ${item.b} = ${item.answer}.`:'');
    if(item.answerFrac) return en?'Use a common denominator, perform the operation on the numerators, then reduce the fraction.':'Use um denominador comum, faça a operação nos numeradores e simplifique a fração.';
    if(isCompareItem(item)) return en?'Write both values as equivalent fractions and compare by cross multiplication.':'Escreva os valores como frações equivalentes e compare pela multiplicação cruzada.';
    if(item.isEquation) return en?'Apply the same inverse operation to both sides to isolate x.':'Aplique a mesma operação inversa nos dois lados para isolar x.';
    if(item.op==='soma') return en?'Add by place value and carry each group of ten to the next place.':'Some por ordem e transporte cada grupo de dez para a casa seguinte.';
    if(item.op==='subtracao') return en?'Subtract by place value; regroup one ten when the upper digit is too small.':'Subtraia por ordem e reagruppe uma dezena quando faltar unidade.';
    if(item.op==='multiplicacao') return en?'Break one factor into place values, multiply each part, then add the partial products.':'Decomponha um fator pelas casas, multiplique cada parte e some os produtos parciais.';
    if(item.op==='divisao') return en?'Divide in steps and check by multiplying the quotient by the divisor.':'Divida em etapas e confira multiplicando o quociente pelo divisor.';
    return en?'Follow the order of operations and check each intermediate step.':'Siga a ordem das operações e confira cada resultado intermediário.';
  },
  _practiceUpdate(tr, item, ms, correct, good, out){
    const reinforce = item.isReinforce;
    if(!reinforce){
      tr.m = U.clamp(tr.m + M_ETA*((good?1:0) - this.rho()), 0, 1);
    }
    const s = correct ? (out.zone==='fast' ? 1 : out.zone==='ok' ? 0.8 : 0.45) : 0;
    tr.strength += STRENGTH_ALPHA*(s - tr.strength);
    // barra do level (ou da patente "Mestre")
    if(correct && out.xp>0 && !tr.testReady){
      tr.xp += out.xp;
      if(tr.done){
        if(tr.xp>=RANK_XP){
          if(tr.rank<RANK_MAX){ tr.rank++; tr.xp -= RANK_XP; out.events.push({type:'rankUp', key:tr.key, rank:tr.rank}); }
          else tr.xp = RANK_XP;
        }
      } else if(tr.xp>=this.xpNeed(tr)) tr.xp = this.xpNeed(tr);
    }
    // Barra cheia + m na metade de cima do level → prova liberada.
    if(!tr.done && !tr.testReady && tr.xp>=this.xpNeed(tr) && tr.m>=TEST_READY_M && !this.debtBlocked(tr)){
      tr.testReady = true;
      out.events.push({type:'testReady', key:tr.key, level:tr.level});
    }
    if(!tr.done && tr.testReady && !tr.climb && !reinforce) this._maybeAutoLevelUp(tr, out);
    this.nudgeDigits(tr, item.digitKey, item.digits, good);
    out.hint = this.nudgePatternWeight(tr, item, correct, good);
    this.registerPairRt(tr, item, ms, correct, out.zone==='fast');
    // Reforço suave: patinando mesmo com m no mínimo → o próximo bloco roda um sub-tipo abaixo.
    const prev = this.prevEnabledLevel(tr, tr.level);
    if(!reinforce && prev!=null && !tr.reinforce){
      const rec = this.recent(tr, REINFORCE_MIN_ITEMS).filter(w=>w.level===tr.level);
      if(rec.length>=REINFORCE_MIN_ITEMS && U.mean(rec.map(w=>w.correct?1:0))<REINFORCE_ACC && tr.m<=REINFORCE_M){
        tr.reinforce = 1; tr.m = REINFORCE_M_RESET;
        tr.window.forEach(w=>{ if(w.level===tr.level) w.old = true; });
        out.events.push({type:'reinforce', key:tr.key, level:prev});
      }
    }
  },
  // O app sobe sozinho só com evidência forte e recente no level atual (ver AUTO_UP_*).
  _maybeAutoLevelUp(tr, out){
    if(tr.m<AUTO_UP_M || this.debtBlocked(tr)) return;
    const rec = tr.window.filter(w=>w.kind==='practice' && w.level===tr.level && !w.lapse && !w.old && (!w.cm || w.cm==='stretch')).slice(-AUTO_UP_ITEMS);
    if(rec.length<AUTO_UP_ITEMS) return;
    const acc = rec.filter(w=>w.correct).length/rec.length, fast = rec.filter(w=>w.zone==='fast').length/rec.length;
    if(acc<AUTO_UP_ACC) return;
    // Com o treinador a subida pede ALCANCE (contas dentro do limite); sem ele, o critério antigo (≥ metade dentro da meta).
    if(this.coachOn()){ if(rec.filter(w=>w.correct && w.zone!=='slow').length/rec.length < AUTO_UP_INLIMIT) return; }
    else if(fast<AUTO_UP_FAST) return;
    const from = tr.level, r = {};
    tr.stars[from] = Math.max(tr.stars[from]||0, 1);
    tr.testReady = false; tr.xp = 0;
    const next = this.nextEnabledLevel(tr, from);
    if(next!=null){ tr.level = next; tr.m = M_AFTER_LEVELUP; r.newLevel = next; }
    else { tr.done = true; tr.rank = 0; tr.level = this.topEnabledLevel(tr); r.finished = true; }
    tr.strength = Math.max(tr.strength, 0.7);
    tr.window.forEach(w=>{ w.old = true; });
    out.events.push({type:'levelUp', key:tr.key, level:from, newLevel:r.newLevel||null, stars:1, finished:!!r.finished, auto:true});
  },
  _placementStep(b, item, good){
    b.visited.push(item.level);
    if(good) b.bestSuccess = Math.max(b.bestSuccess, item.level);
    const tr = this.track(b.key);
    const step = good ? this.nextEnabledLevel(tr, item.level) : this.prevEnabledLevel(tr, item.level);
    b.lvl = step!=null ? step : item.level;
  },
  _finishBlock(b, tr, out){
    out.blockDone = true;
    const rs = b.results.filter(r=>r);
    const correctMs = rs.filter(r=>r.correct).map(r=>r.ms);
    const res = {kind:b.kind, key:b.key, level:b.level, total:rs.length, correct:rs.filter(r=>r.correct).length,
      hits:rs.filter(r=>r.zone==='fast').length, medianMs:correctMs.length ? U.median(correctMs) : null,
      medianRatio:rs.some(r=>r.correct) ? U.median(rs.filter(r=>r.correct).map(r=>r.r)) : null};
    if(b.kind==='test') res.test = this._finishTest(b, tr, res, out);
    else if(b.kind==='climb') res.test = tr.climb ? this._finishClimb(b, tr, res, out) : null;
    else if(b.kind==='placement') res.placed = this._finishPlacement(b, tr, rs, out);
    else {
      if(b.reinforce) tr.reinforce = 0;
      // recorde pessoal do level (mediana do bloco, sem aquecimento)
      const own = (tr.window||[]).slice(-b.count).filter(w=>w.kind==='practice' && w.level===b.level && w.correct && !w.lapse).map(w=>w.ms);
      if(!b.reinforce && own.length>=4){
        const med = U.median(own), prevBest = tr.bestMedian[b.level];
        if(prevBest==null){ tr.bestMedian[b.level] = med; }
        else if(med < prevBest*0.97){ tr.bestMedian[b.level] = med; out.events.push({type:'record', key:b.key, level:b.level, ms:med, prev:prevBest}); }
      }
    }
    const mix = this.block && this.block.kind==='mix' ? this.block : null;
    if(mix){
      // fim de um sub-bloco: o bloco misto só termina quando todos os sub-blocos terminarem
      mix.results.push(res);
      if(mix.subs.every(s=>s.done>=s.count)){ this.block = null; out.blockResult = {kind:'mix', key:null, parts:mix.results}; }
      else out.blockDone = false;
    } else {
      this.block = null;
      out.blockResult = res;
    }
  },
  _finishTest(b, tr, res, out){
    const goal = this.goalMs(tr, b.level);
    const c = res.correct, h = res.hits, med = res.medianMs;
    const pass = c>=TEST_PASS_CORRECT && res.medianRatio!=null && res.medianRatio<=TEST_PASS_MEDIAN_RATIO;
    const stars = !pass ? 0 : (c>=TEST_ITEMS && h>=TEST_STAR3_HITS) ? 3 : h>=TEST_STAR2_HITS ? 2 : 1;
    const isCurrent = b.level===tr.level && !tr.done;
    const prevStars = tr.stars[b.level]||0;
    const r = {pass, stars, correct:c, hits:h, medianMs:med, goalMs:goal, retake:!isCurrent, improved:false, leveledUp:false, finished:false};
    if(pass){
      if(stars>prevStars){ tr.stars[b.level] = stars; r.improved = isCurrent ? true : stars>prevStars; }
      if(isCurrent){
        tr.testReady = false; tr.xp = 0;
        const next = this.nextEnabledLevel(tr, b.level);
        if(next!=null){ tr.level = next; tr.m = M_AFTER_LEVELUP; r.leveledUp = true; r.newLevel = next; }
        else { tr.done = true; tr.rank = 0; tr.level = this.topEnabledLevel(tr); r.finished = true; }
        tr.strength = Math.max(tr.strength, 0.7);
        out.events.push({type:'levelUp', key:tr.key, level:b.level, newLevel:r.newLevel||null, stars, finished:r.finished});
      } else {
        out.events.push({type:'starsUp', key:tr.key, level:b.level, stars});
      }
    } else if(isCurrent){
      tr.testReady = false;
      tr.xp = Math.round(this.xpNeed(tr)*TEST_FAIL_XP_KEEP);
      tr.m = Math.max(REINFORCE_M, tr.m - 0.1);
      out.events.push({type:'testFailed', key:tr.key, level:b.level, correct:c});
    }
    return r;
  },
  // Decide a subida depois das CLIMB_ITEMS contas (que podem ter vindo de várias rodadas).
  // Devolve null enquanto faltarem contas. Mesmo formato do resultado da prova, para a UI reaproveitar.
  _finishClimb(b, tr, res, out){
    const cl = tr.climb, rs = cl.results, N = cl.need;
    if(rs.length<N) return null;
    const goal = this.goalMs(tr, cl.level);
    const c = rs.filter(x=>x.c).length, h = rs.filter(x=>x.c && x.f).length;
    const ms = rs.filter(x=>x.c).map(x=>x.ms), med = ms.length ? U.median(ms) : null;
    const ratios = rs.filter(x=>x.c && x.r!=null).map(x=>x.r), medR = ratios.length ? U.median(ratios) : null;
    const pass = c>=this.climbPassNeed(N) && medR!=null && medR<=TEST_PASS_MEDIAN_RATIO;
    const stars = !pass ? 0 : (c>=Math.ceil(N*0.9) && h>=Math.ceil(N*0.6)) ? 3 : h>=Math.ceil(N*0.4) ? 2 : 1;
    const from = tr.level;
    const r = {pass, stars, correct:c, hits:h, medianMs:med, goalMs:goal, total:N, retake:false, improved:false, leveledUp:false, finished:false};
    tr.climb = null;
    if(pass){
      tr.stars[from] = Math.max(tr.stars[from]||0, stars); r.improved = true;
      tr.testReady = false; tr.xp = 0;
      const next = this.nextEnabledLevel(tr, from);
      if(next!=null){ tr.level = next; tr.m = M_AFTER_LEVELUP; r.leveledUp = true; r.newLevel = next; }
      else { tr.done = true; tr.rank = 0; tr.level = this.topEnabledLevel(tr); r.finished = true; }
      tr.strength = Math.max(tr.strength, 0.7);
      out.events.push({type:'levelUp', key:tr.key, level:from, newLevel:r.newLevel||null, stars, finished:r.finished});
    } else {
      out.events.push({type:'climbFailed', key:tr.key, level:cl.level, correct:c, total:N});
    }
    res.level = from; res.total = N; res.correct = c; res.hits = h; res.medianMs = med;
    return r;
  },
  _finishPlacement(b, tr, rs, out){
    const n = this.levelCount(b.key);
    const tail = b.visited.slice(-PLACEMENT_TAIL);
    const est = tail.length ? Math.floor(U.mean(tail)) : 1;
    const placed = this.resolveLevel(tr, U.clamp(Math.min(est, Math.max(1,b.bestSuccess)), 1, n));
    tr.level = placed; tr.placed = true; tr.xp = 0; tr.m = M_START; tr.testReady = false; tr.done = false; tr.rank = 0;
    this.enabledLevels(tr).forEach(l=>{ if(l<placed) tr.stars[l] = Math.max(tr.stars[l]||0, 1); });
    const good = rs.filter(r=>r.correct && r.zone!=='slow').length;
    tr.strength = U.clamp(rs.length ? good/rs.length : 0.6, 0.3, 0.9);
    out.events.push({type:'placed', key:b.key, level:placed});
    return placed;
  },
  // Ao abandonar no meio de um bloco, descarta o estado dele (nada fica pela metade).
  abortBlock(){ this.block = null; }
};
