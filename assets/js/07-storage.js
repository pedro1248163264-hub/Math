/* =====================================================================
   assets/js/07-storage.js — persistência local (localStorage): defaults,
   migração (inclusive do formato antigo "v2") e o objeto Store usado por
   todo o app para ler/gravar estado.
   Depende de: 01-utils.js, 02-engine-constants.js, 06-tracks.js, 06a-skill-catalog.js, 06c-sequence-engine.js (só SEQ_LEVELS/SEQ_ROUND_SIZE no saneamento do Modo sequência).
   Usado por: todos os módulos que leem configurações, trilhas, XP ou
   histórico (Engine, Progress, Session, Analytics, Export, UI).
   ===================================================================== */

/* ---------- 5. STORAGE LOCAL (localStorage, tudo offline) ---------- */
const DB_KEY = 'calcrapido_db_v3';
const OLD_DB_KEY = 'calcrapido_db_v2';   // formato anterior (famílias de cálculo) — só migramos histórico e ajustes
const SETTINGS_VERSION = 7;
const SKILL_SCHEMA_VERSION = 1;
const ATTEMPT_HISTORY_MAX = 1500;
// Ajustes do formato antigo que continuam valendo no novo.
const CARRIED_SETTINGS = ['appLang','theme','fontScale','tts','hideDuringTts','voiceRate','voiceLang',
  'vibration','sounds','gapMs','correctAnswerShowMs','confirmBeforeAccept','stopClockOnFirstKey','focusMode','masteryFlash'];

const Store = {
  data: null,
  defaults(){
    return {
      settings:{
        appLang:'pt', theme:'dark', visualTheme:'minimal', fontScale:1,
        tts:false, hideDuringTts:false, voiceRate:1.0, voiceLang:'pt-BR',
        vibration:true, sounds:true,
        gapMs:400, correctAnswerShowMs:900,
        confirmBeforeAccept:true, stopClockOnFirstKey:true,
        focusMode:false, masteryFlash:true,
        flashTracks:[...FLASH_TRACKS],  // trilhas onde o aquecimento relâmpago pode esconder a conta
        warmupEnabled:true,             // aquecimento: contas fáceis (um level abaixo) no início da trilha
        warmupItems:WARMUP_ITEMS,       // quantas contas de aquecimento por trilha/tipo
        goalMode:'count',               // count (por contas) | time (por tempo treinado no dia)
        dailyGoal:DEFAULT_DAILY_GOAL,   // meta em contas por dia (qualquer inteiro 1..DAILY_GOAL_MAX)
        dailyGoalMinutes:DEFAULT_DAILY_GOAL_MINUTES,   // meta em minutos por dia
        goalAlert:'discreet',           // discreet | screen (pausa e mostra tela com continuar/sair)
        coachFocus:'auto',              // treinador: auto | size | speed | off (ver 10 em 02-engine-constants.js)
        roundSize:'normal',             // short | normal | long
        orderMode:'mixed',              // mixed (alterna entre 3 trilhas conta a conta) | block (blocos de 6–8)
        challenge:'balanced',           // gentle | balanced | intense  (taxa de acerto desejada)
        activeTracks:[...DEFAULT_ACTIVE_TRACKS],
        exportReminder:true,            // avisar quando for hora de exportar para a IA
        exportEvery:EXPORT_EVERY_DEFAULT // ...a cada X contas feitas desde a última exportação
      },
      settingsVersion:SETTINGS_VERSION,
      tracks:{},                        // estado de cada trilha (ver Engine.newTrack)
      skillStates:{},                   // estado de habilidades estables (independente de trilha ativa)
      attemptHistory:[],                // registro analítico compacto e limitado de tentativas adaptativas
      skillSchemaVersion:SKILL_SCHEMA_VERSION,
      player:{xp:0, rounds:0, items:0, createdAt:Date.now()},
      daily:{},                         // 'AAAA-MM-DD' → {items, correct, xp, goalHit}
      dayTimer:{day:'', ms:0},          // tempo treinado NO DIA (só o dia atual; vira zero quando o dia muda)
      streak:{current:0, best:0, lastGoalDay:''},
      seenTips:{},                      // 'trilha:level' → true (dica do level já mostrada)
      onboarded:false,
      history:[],
      log:[],                           // uma linha por conta: [t,trilha,level,m,ms,meta,acerto,zona,tipo,lapso,tamanho,limite,modo(s=Esticar,a=Acelerar,k=Manter)]
      events:[],                        // marcos: nivelamento, prova, level, patente, reforço
      bestStreak:0,                     // melhor sequência de acertos (dentro de uma rodada)
      bench:[],
      benchmarkPartial:null,
      exportMark:{items:0, at:0},       // player.items e data da última exportação p/ IA (zera o contador do aviso)
      seq:{levels:{}, rounds:0, audio:false}   // Modo sequência (06c): {nível → {s:estrelas, b:melhor, p:rodadas, w:aprovações, t:última}}; independe das trilhas
    };
  },
  // Mescla um objeto salvo sobre os defaults e saneia cada campo (nunca confia no que veio).
  normalize(raw){
    const d = this.defaults(), base = this.defaults().settings;
    const out = d;
    const src = (raw && typeof raw==='object') ? raw : {};
    out.settings = Object.assign({}, d.settings, src.settings||{});
    const s = out.settings;
    if(!['pt','en'].includes(s.appLang)) s.appLang = 'pt';
    if(!['dark','light','auto'].includes(s.theme)) s.theme = 'dark';
    if(!['classic','minimal'].includes(s.visualTheme)) s.visualTheme = 'minimal';
    if(!['pt-BR','en-US'].includes(s.voiceLang)) s.voiceLang = 'pt-BR';
    s.fontScale = [0.9,1,1.15].includes(+s.fontScale) ? +s.fontScale : 1;
    if(!GOAL_MODES.includes(s.goalMode)) s.goalMode = 'count';
    if(!GOAL_ALERTS.includes(s.goalAlert)) s.goalAlert = 'discreet';
    // Meta livre: qualquer inteiro ≥ 1 (valor ausente/inválido volta ao padrão; absurdo é limitado ao máximo).
    const goalN = Math.round(+s.dailyGoal), goalM = Math.round(+s.dailyGoalMinutes);
    s.dailyGoal = goalN>=1 ? Math.min(DAILY_GOAL_MAX, goalN) : DEFAULT_DAILY_GOAL;
    s.dailyGoalMinutes = goalM>=1 ? Math.min(DAILY_GOAL_MINUTES_MAX, goalM) : DEFAULT_DAILY_GOAL_MINUTES;
    if(!ROUND_SIZES[s.roundSize]) s.roundSize = 'normal';
    if(!ORDER_MODES.includes(s.orderMode)) s.orderMode = 'mixed';
    if(!COACH_FOCUS.includes(s.coachFocus)) s.coachFocus = 'auto';
    if(!CHALLENGE_LEVELS[s.challenge]) s.challenge = 'balanced';
    s.activeTracks = Array.isArray(s.activeTracks) ? s.activeTracks.filter(k=>TRACKS[k]) : [];
    if(!s.activeTracks.length) s.activeTracks = [...DEFAULT_ACTIVE_TRACKS];
    ['tts','hideDuringTts','vibration','sounds','confirmBeforeAccept','stopClockOnFirstKey','focusMode','masteryFlash','exportReminder','warmupEnabled']
      .forEach(k=>{ s[k] = !!s[k]; });
    s.flashTracks = Array.isArray(s.flashTracks) ? s.flashTracks.filter(k=>FLASH_TRACKS.includes(k)) : [...FLASH_TRACKS];
    const wu = Math.round(+s.warmupItems);
    s.warmupItems = Number.isFinite(wu) ? U.clamp(wu, WARMUP_ITEMS_MIN, WARMUP_ITEMS_MAX) : WARMUP_ITEMS;
    s.gapMs = U.clamp(Math.round(+s.gapMs)||base.gapMs, 100, 1200);
    s.correctAnswerShowMs = U.clamp(Math.round(+s.correctAnswerShowMs)||base.correctAnswerShowMs, 500, 2000);
    s.voiceRate = U.clamp(+s.voiceRate||1, 0.5, 2);
    s.exportEvery = U.clamp(Math.round(+s.exportEvery)||EXPORT_EVERY_DEFAULT, EXPORT_EVERY_MIN, EXPORT_EVERY_MAX);

    out.tracks = {};
    const rawTracks = (src.tracks && typeof src.tracks==='object') ? src.tracks : {};
    const migrated = [];   // trilhas cuja escada de levels mudou desde o que estava salvo
    Object.keys(rawTracks).forEach(key=>{
      if(!TRACKS[key]) return;
      let t = rawTracks[key] || {};
      const n = TRACKS[key].levels.length;
      if(LADDERS[key] && (Math.round(+t.ladder)||1) < ladderVersion(key)){ t = this.remapLadder(key, t); migrated.push(key); }
      const tr = Engine.newTrack(key);
      tr.ladder = ladderVersion(key);
      tr.level = U.clamp(Math.round(+t.level)||1, 1, n);
      tr.xp = Math.max(0, +t.xp||0);
      tr.m = U.clamp(Number.isFinite(+t.m) ? +t.m : M_START, 0, 1);
      tr.rank = U.clamp(Math.round(+t.rank)||0, 0, RANK_MAX);
      tr.placed = !!t.placed; tr.testReady = !!t.testReady; tr.done = !!t.done;
      // Escada aberta: levels acrescentados desde o último salvamento. Quem já tinha concluído (Mestre) volta ao primeiro level novo.
      const savedN = Math.round(+t.nlev) || EXT_BASE[key] || n;
      if(tr.done && savedN < n && !migrated.includes(key)){ tr.done = false; tr.rank = 0; tr.level = Math.min(n, savedN+1); tr.xp = 0; tr.m = M_START; tr.testReady = false; tr.reinforce = 0; tr.extOpened = savedN+1; }
      tr.nlev = n;
      tr.reinforce = t.reinforce ? 1 : 0;
      tr.offTopics = Engine.normalizeOffTopics(key, t.offTopics);
      tr.stars = {};
      if(t.stars && typeof t.stars==='object') Object.keys(t.stars).forEach(l=>{ const v=+t.stars[l]; if(+l>=1 && +l<=n && v>=1) tr.stars[l] = Math.min(3, Math.round(v)); });
      if(t.climb && typeof t.climb==='object'){
        const cl = t.climb, need = U.clamp(Math.round(+cl.need)||CLIMB_ITEMS, 4, 40);
        const res = Array.isArray(cl.results) ? cl.results.filter(x=>x && Number.isFinite(+x.ms)).slice(0,need).map(x=>({c:x.c?1:0, ms:Math.round(+x.ms), f:x.f?1:0, r:Number.isFinite(+x.r)?+x.r:null})) : [];
        if(!tr.done && Math.round(+cl.level)>=1 && Math.round(+cl.level)<=n && res.length<need) tr.climb = {level:Math.round(+cl.level), need, results:res, askedAt:Number.isFinite(+cl.askedAt)?+cl.askedAt:Date.now()};
      }
      tr.strength = U.clamp(Number.isFinite(+t.strength) ? +t.strength : 0.6, 0, 1);
      tr.window = Array.isArray(t.window) ? t.window.filter(w=>w && Number.isFinite(w.ms)).slice(-WINDOW_SIZE) : [];
      tr.items = Math.max(0, Math.round(+t.items)||0);
      tr.lastPracticeAt = Number.isFinite(+t.lastPracticeAt) ? +t.lastPracticeAt : 0;
      tr.recentPairs = Array.isArray(t.recentPairs) ? t.recentPairs.filter(x=>typeof x==='string').slice(-24) : [];
      tr.recentExerciseSignatures = Array.isArray(t.recentExerciseSignatures) ? t.recentExerciseSignatures.filter(x=>typeof x==='string').slice(-30) : [];
      tr.recentFamilies = Array.isArray(t.recentFamilies) ? t.recentFamilies.filter(x=>typeof x==='string').slice(-6) : [];
      ['patternWeights','digitWeights','patternErrorStreak','hotPairs','bestMedian'].forEach(f=>{
        tr[f] = (t[f] && typeof t[f]==='object') ? t[f] : {};
      });
      tr.flu = this.sanitizeFlu(t.flu, n);
      tr.sprint = {};
      if(t.sprint && typeof t.sprint==='object') Object.keys(t.sprint).forEach(l=>{ const lv = Math.round(+l), f = +t.sprint[l]; if(lv>=1 && lv<=n && Number.isFinite(f)) tr.sprint[lv] = U.clamp(f, SPRINT_F_FLOOR, SPRINT_F_MAX); });
      tr.keep = {};
      if(t.keep && typeof t.keep==='object') Object.keys(t.keep).forEach(l=>{ const lv = Math.round(+l), k = t.keep[l]; if(!(lv>=1 && lv<=n) || !k || typeof k!=='object') return;
        const nn = U.clamp(Math.round(+k.n)||0, 0, KEEP_EVAL_N-1); tr.keep[lv] = {d:U.clamp(Math.round(+k.d)||FLU_COOL_DAYS, KEEP_D_MIN, KEEP_D_MAX), n:nn, h:U.clamp(Math.round(+k.h)||0, 0, nn)}; });
      tr.fluInit = !!t.fluInit;   // dados de antes da fluência: reconstruídos do log logo abaixo (uma única vez)
      // Filtro de sub-tipos + levels novos: reabre quem "terminou" sem passar algum level ligado,
      // move o level atual para o sub-tipo ligado mais próximo e cancela subida de level desligado.
      Engine.reconcileTrack(tr);
      out.tracks[key] = tr;
    });

    out.seenTips = (src.seenTips && typeof src.seenTips==='object') ? src.seenTips : {};
    out.log = Array.isArray(src.log) ? src.log.filter(e=>Array.isArray(e) && e.length>=10).slice(-LOG_MAX) : [];
    out.attemptHistory = Array.isArray(src.attemptHistory) ? src.attemptHistory.filter(x=>x&&typeof x==='object'&&Number.isFinite(+x.at)).slice(-ATTEMPT_HISTORY_MAX).map(x=>({
      at:Math.max(0,+x.at),exerciseId:String(x.exerciseId||''),skillIds:Array.isArray(x.skillIds)?x.skillIds.filter(v=>typeof v==='string').slice(0,4):[],axis:x.axis==='capacity'?'capacity':'fluency',
      familyId:String(x.familyId||''),strategyTags:Array.isArray(x.strategyTags)?x.strategyTags.filter(v=>typeof v==='string').slice(0,24):[],generatorVersion:Math.max(0,Math.round(+x.generatorVersion)||0),
      difficulty:U.clamp(Math.round(+x.difficulty)||0,0,12),referenceDeadlineMs:Number.isFinite(+x.referenceDeadlineMs)?Math.max(0,+x.referenceDeadlineMs):null,
      cognitiveMs:Number.isFinite(+x.cognitiveMs)?Math.max(0,+x.cognitiveMs):null,totalMs:Number.isFinite(+x.totalMs)?Math.max(0,+x.totalMs):null,motorMs:Number.isFinite(+x.motorMs)?Math.max(0,+x.motorMs):null,
      correct:!!x.correct,timeout:!!x.timeout,review:!!x.review,errorType:['motor-lapse','unclassified'].includes(x.errorType)?x.errorType:null,errorConfidence:x.errorConfidence==='low'?'low':null
    })) : [];
    out.events = Array.isArray(src.events) ? src.events.filter(e=>e && typeof e==='object' && e.type).slice(-EVENTS_MAX) : [];
    migrated.forEach(key=>this.remapLadderHistory(key, out));
    // Fluência: quem treinava antes dela existir ganha o histórico reconstruído do log (já na escada atual). Roda uma vez por trilha.
    Object.keys(out.tracks).forEach(key=>{
      const tr = out.tracks[key];
      if(!tr.fluInit){ Engine.backfillFlu(tr, out.log); tr.fluInit = true; }
    });

    // Toda habilidade catalogada conserva estado, mesmo quando sua trilha está desligada.
    // Estrelas antigas são só evidência provisória: não confirmam fluência nem capacidade.
    const rawSkillStates = src.skillStates && typeof src.skillStates==='object' ? src.skillStates : {};
    out.skillStates = {};
    SKILL_CATALOG.forEach(skill=>{
      const old = rawSkillStates[skill.id] && typeof rawSkillStates[skill.id]==='object' ? rawSkillStates[skill.id] : {};
      const prior = old.legacy && typeof old.legacy==='object' ? old.legacy : {};
      const tr = out.tracks[skill.track];
      const starLevels = tr ? skill.levelRefs.filter(level=>tr.stars[level]).map(level=>({level, stars:tr.stars[level]})) : [];
      const priorStars = Array.isArray(prior.starLevels) ? prior.starLevels.filter(x=>x && Number.isInteger(+x.level) && +x.level>0 && Number.isInteger(+x.stars) && +x.stars>=1).map(x=>({level:+x.level,stars:U.clamp(+x.stars,1,3)})) : [];
      const mergedStars = new Map();
      priorStars.concat(starLevels).forEach(x=>mergedStars.set(x.level,Math.max(mergedStars.get(x.level)||0,x.stars)));
      const legacy = prior.status==='provisional' ? {
        status:'provisional', highestLevel:Math.max(0, Math.round(+prior.highestLevel)||0, ...(tr ? skill.levelRefs.filter(level=>level<=tr.level) : [])),
        starLevels:Array.from(mergedStars,([level,stars])=>({level,stars})).sort((a,b)=>a.level-b.level)
      } : {status:starLevels.length ? 'provisional' : 'unassessed', highestLevel:tr ? Math.max(0, ...skill.levelRefs.filter(level=>level<=tr.level)) : 0, starLevels};
      const nullableNum = v=>Number.isFinite(+v) && v!==null ? Math.max(0,+v) : null;
      out.skillStates[skill.id] = {
        complexityBand:U.clamp(Math.round(+old.complexityBand)||0,0,12), complexityInitialized:!!old.complexityInitialized,
        speedDeadline:nullableNum(old.speedDeadline), referenceDeadline:nullableNum(old.referenceDeadline),
        fluencyAttempts:Math.max(0,Math.round(+old.fluencyAttempts)||0),
        capacityAttempts:Math.max(0,Math.round(+old.capacityAttempts)||0),
        accuracyWindow:Array.isArray(old.accuracyWindow)?old.accuracyWindow.filter(x=>x&&typeof x==='object'&&Number.isFinite(+x.at)&&['fluency','capacity'].includes(x.axis)).slice(-64).map(x=>({
          at:Math.max(0,+x.at),sessionId:Number.isFinite(+x.sessionId)?+x.sessionId:0,correct:!!x.correct,
          decisionMs:Number.isFinite(+x.decisionMs)?Math.max(0,+x.decisionMs):null,totalMs:Number.isFinite(+x.totalMs)?Math.max(0,+x.totalMs):null,
          timeout:!!x.timeout,lapse:!!x.lapse,axis:x.axis,band:U.clamp(Math.round(+x.band)||0,0,12),familyId:typeof x.familyId==='string'?x.familyId:'',isReview:!!x.isReview
        })):[],
        medianDecisionMs:nullableNum(old.medianDecisionMs), p75DecisionMs:nullableNum(old.p75DecisionMs), medianFullMs:nullableNum(old.medianFullMs),
        exposures:Math.max(0,Math.round(+old.exposures)||0), validAttempts:Math.max(0,Math.round(+old.validAttempts)||0),
        lastSeenAt:Number.isFinite(+old.lastSeenAt)?Math.max(0,+old.lastSeenAt):0,
        nextDueAt:Number.isFinite(+old.nextDueAt)?Math.max(0,+old.nextDueAt):0,
        intervalIndex:U.clamp(Math.round(+old.intervalIndex)||0,0,5), reviewStreak:U.clamp(Math.round(+old.reviewStreak)||0,0,1), masterySpeed:!!old.masterySpeed, masteryCapacity:!!old.masteryCapacity,
        errorTags:Array.isArray(old.errorTags)?Array.from(new Set(old.errorTags.filter(x=>typeof x==='string'))).slice(-24):[],
        confidence:U.clamp(Number.isFinite(+old.confidence)?+old.confidence:0,0,1), legacy
      };
    });

    const p = (src.player && typeof src.player==='object') ? src.player : {};
    out.player = {xp:Math.max(0,Math.round(+p.xp)||0), rounds:Math.max(0,Math.round(+p.rounds)||0),
      items:Math.max(0,Math.round(+p.items)||0), createdAt:Number.isFinite(+p.createdAt)?+p.createdAt:Date.now()};
    out.daily = (src.daily && typeof src.daily==='object') ? src.daily : {};
    Object.keys(out.daily).forEach(k=>{
      const e = out.daily[k];
      if(!/^\d{4}-\d{2}-\d{2}$/.test(k) || !e || typeof e!=='object'){ delete out.daily[k]; return; }
      out.daily[k] = {items:Math.max(0,+e.items||0), correct:Math.max(0,+e.correct||0), xp:Math.max(0,+e.xp||0), goalHit:!!e.goalHit};
    });
    const dt = (src.dayTimer && typeof src.dayTimer==='object') ? src.dayTimer : {};
    out.dayTimer = {day:/^\d{4}-\d{2}-\d{2}$/.test(dt.day||'') ? dt.day : '', ms:Number.isFinite(+dt.ms) ? Math.max(0, Math.round(+dt.ms)) : 0};
    const st = (src.streak && typeof src.streak==='object') ? src.streak : {};
    out.streak = {current:Math.max(0,Math.round(+st.current)||0), best:Math.max(0,Math.round(+st.best)||0),
      lastGoalDay:/^\d{4}-\d{2}-\d{2}$/.test(st.lastGoalDay||'') ? st.lastGoalDay : ''};
    out.onboarded = !!src.onboarded;
    out.history = Array.isArray(src.history) ? src.history.filter(h=>h && typeof h==='object') : [];
    out.bestStreak = Math.max(0, Math.round(+src.bestStreak)||0);
    out.bench = this.sanitizeBench(src.bench);
    out.benchmarkPartial = this.sanitizeBench(src.benchmarkPartial?[src.benchmarkPartial]:[])[0]||null;
    const em = (src.exportMark && typeof src.exportMark==='object') ? src.exportMark : {};
    out.exportMark = {items:Math.min(out.player.items, Math.max(0, Math.round(+em.items)||0)), at:Number.isFinite(+em.at) ? +em.at : 0};
    out.seq = this.sanitizeSeq(src.seq);
    out.settingsVersion = SETTINGS_VERSION;
    out.skillSchemaVersion = SKILL_SCHEMA_VERSION;
    return out;
  },
  // Modo sequência: só níveis existentes, estrelas 0–3, melhor ≤ tamanho da rodada, aprovações ≤ rodadas.
  sanitizeSeq(raw){
    const out = {levels:{}, rounds:0, audio:false};
    if(!raw || typeof raw!=='object') return out;
    const n = SEQ_LEVELS.length, lv = (raw.levels && typeof raw.levels==='object') ? raw.levels : {};
    Object.keys(lv).forEach(k=>{
      const l = Math.round(+k), e = lv[k];
      if(!(l>=1 && l<=n) || !e || typeof e!=='object') return;
      const p = Math.max(0, Math.round(+e.p)||0);
      out.levels[l] = {s:U.clamp(Math.round(+e.s)||0, 0, 3), b:U.clamp(Math.round(+e.b)||0, 0, SEQ_ROUND_SIZE), p, w:U.clamp(Math.round(+e.w)||0, 0, p), t:Number.isFinite(+e.t) ? Math.max(0, +e.t) : 0};
    });
    out.rounds = Math.max(0, Math.round(+raw.rounds)||0);
    out.audio = !!raw.audio;
    return out;
  },
  // Benchmarks salvos: números finitos e dentro de faixas plausíveis; trilhas/levels inválidos descartados.
  sanitizeBench(raw){
    if(!Array.isArray(raw)) return [];
    const num = (v, lo, hi)=>Number.isFinite(+v) && v!==null ? U.clamp(+v, lo, hi) : null;
    const out = [];
    raw.forEach(e=>{
      if(!e || typeof e!=='object' || !(+e.t>0)) return;
      const tracks = {};
      Object.keys(e.tracks && typeof e.tracks==='object' ? e.tracks : {}).forEach(k=>{
        const tk = e.tracks[k]; if(!TRACKS[k] || !tk || typeof tk!=='object') return;
        const a = {}, nl = trackLevels(k);
        Object.keys(tk.a && typeof tk.a==='object' ? tk.a : {}).forEach(l=>{
          const lv = Math.round(+l), x = tk.a[l]; if(!(lv>=1 && lv<=nl) || !x || typeof x!=='object') return;
          const n = U.clamp(Math.round(+x.n)||0, 0, 99);
          a[lv] = {n, c:U.clamp(Math.round(+x.c)||0, 0, n), ms:num(x.ms, 0, 600000), z:num(x.z, 0, 50)};
        });
        const n = U.clamp(Math.round(+tk.n)||0, 0, 999);
        tracks[k] = {n, c:U.clamp(Math.round(+tk.c)||0, 0, n), a, z:num(tk.z, 0, 50), acc:num(tk.acc, 0, 1)||0};
      });
      const n = U.clamp(Math.round(+e.n)||0, 0, 999);
      const items=Array.isArray(e.items)?e.items.slice(0,500).filter(x=>x&&typeof x==='object'&&TRACKS[x.key]&&Number.isFinite(+x.level)).map(x=>({
        key:x.key,level:U.clamp(Math.round(+x.level),1,trackLevels(x.key)),exerciseId:String(x.exerciseId||''),skillIds:Array.isArray(x.skillIds)?x.skillIds.filter(v=>typeof v==='string').slice(0,4):[],
        axis:x.axis==='capacity'?'capacity':'fluency',familyId:String(x.familyId||''),strategyTags:Array.isArray(x.strategyTags)?x.strategyTags.filter(v=>typeof v==='string').slice(0,24):[],
        generatorVersion:Math.max(0,Math.round(+x.generatorVersion)||0),seed:Number.isInteger(+x.seed)?(+x.seed>>>0):null,ok:!!x.ok,timeout:!!x.timeout,
        decisionMs:num(x.decisionMs,0,600000)??num(x.ms,0,600000),totalMs:num(x.totalMs,0,600000)??num(x.ms,0,600000),goalMs:num(x.goalMs,0,600000),z:num(x.z,0,50)
      })):[];
      out.push({t:+e.t, v:U.clamp(Math.round(+e.v)||1,1,4), itemBankVersion:Math.max(0,Math.round(+e.itemBankVersion)||0),generatorVersion:Math.max(0,Math.round(+e.generatorVersion)||0),complete:e.complete!==false,items,n,c:U.clamp(Math.round(+e.c)||0, 0, n), tracks, z:num(e.z, 0, 50), acc:num(e.acc, 0, 1)||0});
    });
    out.sort((x,y)=>x.t-y.t);
    return out.slice(-BENCH_KEEP);
  },
  // Fluência salva: só levels válidos, números finitos e dentro dos limites; o resto é descartado.
  sanitizeFlu(raw, n){
    const out = {};
    if(!raw || typeof raw!=='object') return out;
    Object.keys(raw).forEach(l=>{
      const lv = Math.round(+l), r = raw[l];
      if(!(lv>=1 && lv<=n) || !r || typeof r!=='object') return;
      const cnt = Math.max(0, Math.round(+r.n)||0);
      if(!cnt) return;
      const z = Number.isFinite(+r.z) && r.z!==null ? U.clamp(+r.z, FLU_Z_MIN, FLU_Z_MAX) : null;
      const a = Number.isFinite(+r.a) && r.a!==null ? U.clamp(+r.a, 0, 1) : null;
      out[lv] = {n:Math.min(cnt,99999), c:Math.min(Math.max(0, Math.round(+r.c)||0), cnt), z, a, t:Number.isFinite(+r.t) ? Math.max(0, +r.t) : 0, s:Math.min(Math.max(0, Math.round(+r.s)||0), cnt)};
    });
    return out;
  },
  // Remapeia uma trilha salva na escada antiga para a nova (ver LADDERS em 06-tracks.js).
  remapLadder(key, t){
    const mp = l=>ladderMapLevel(key, l), c = Object.assign({}, t);
    c.level = mp(t.level);
    if(t.stars && typeof t.stars==='object'){ c.stars = {}; Object.keys(t.stars).forEach(l=>{ if(+l>=1) c.stars[mp(l)] = t.stars[l]; }); }
    if(t.climb && typeof t.climb==='object') c.climb = Object.assign({}, t.climb, {level:mp(t.climb.level)});
    if(t.bestMedian && typeof t.bestMedian==='object'){ c.bestMedian = {}; Object.keys(t.bestMedian).forEach(l=>{ if(+l>=1) c.bestMedian[mp(l)] = t.bestMedian[l]; }); }
    if(t.sprint && typeof t.sprint==='object'){ c.sprint = {}; Object.keys(t.sprint).forEach(l=>{ if(+l>=1) c.sprint[mp(l)] = t.sprint[l]; }); }
    if(t.keep && typeof t.keep==='object'){ c.keep = {}; Object.keys(t.keep).forEach(l=>{ if(+l>=1) c.keep[mp(l)] = t.keep[l]; }); }
    if(t.flu && typeof t.flu==='object'){ c.flu = {}; Object.keys(t.flu).forEach(l=>{ if(+l>=1) c.flu[mp(l)] = t.flu[l]; }); }
    if(Array.isArray(t.window)) c.window = t.window.map(w=>(w && Number.isFinite(+w.level)) ? Object.assign({}, w, {level:mp(w.level)}) : w);
    return c;
  },
  // Dicas já vistas, histórico de contas e marcos referem-se a levels pelo número: acompanha a migração.
  remapLadderHistory(key, out){
    const mp = l=>ladderMapLevel(key, l), idx = TRACK_ORDER.indexOf(key);
    const tips = {};
    Object.keys(out.seenTips).forEach(k=>{
      const m = /^([^:]+):(\d+)$/.exec(k);
      tips[(m && m[1]===key) ? key+':'+mp(+m[2]) : k] = out.seenTips[k];
    });
    out.seenTips = tips;
    out.log = out.log.map(e=>e.slice()); out.events = out.events.map(e=>Object.assign({}, e));   // não altera o que veio de fora
    out.log.forEach(e=>{ if(e[1]===idx && Number.isFinite(+e[2])) e[2] = mp(e[2]); });
    out.events.forEach(e=>{
      if(e.key!==key) return;
      if(Number.isFinite(+e.level)) e.level = mp(e.level);
      if(Number.isFinite(+e.newLevel)) e.newLevel = mp(e.newLevel);
    });
  },
  load(){
    try{
      const raw = localStorage.getItem(DB_KEY);
      if(raw){
        this.data = this.normalize(JSON.parse(raw));
      } else {
        // Primeira abertura com o formato novo: aproveita ajustes e histórico do formato antigo
        // (as famílias antigas não têm equivalente 1:1 nas trilhas — recomeça pelo nivelamento).
        const oldRaw = localStorage.getItem(OLD_DB_KEY);
        if(oldRaw){
          const old = JSON.parse(oldRaw) || {};
          const carried = {};
          CARRIED_SETTINGS.forEach(k=>{ if(old.settings && old.settings[k]!==undefined) carried[k] = old.settings[k]; });
          this.data = this.normalize({settings:carried, history:old.history, bestStreak:old.bestStreak});
          this.data.onboarded = false;
          this._persist();
        } else {
          this.data = this.normalize({});
        }
      }
    }catch(e){ this.data = this.normalize({}); }
    return this.data;
  },
  // Persistência não-bloqueante: gravar no localStorage é síncrono e acontece a cada resposta.
  // save() adia e consolida: chamadas seguidas geram UMA escrita, fora do caminho do toque.
  // Um flush final acontece em visibilitychange/pagehide para não perder dados.
  save(){
    if(this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(()=>{ this._saveTimer=null; this._persist(); }, 200);
    this._bindFlush();
  },
  _persist(){
    try{ localStorage.setItem(DB_KEY, JSON.stringify(this.data)); }
    catch(e){ console.warn('Falha ao salvar localmente', e); }
  },
  _bindFlush(){
    if(this._flushBound) return;
    this._flushBound = true;
    const flush = ()=>{
      if(this._saveTimer){ clearTimeout(this._saveTimer); this._saveTimer=null; this._persist(); }
    };
    if(typeof document!=='undefined' && document.addEventListener){
      document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='hidden') flush(); });
    }
    if(typeof window!=='undefined' && typeof window.addEventListener==='function'){
      window.addEventListener('pagehide', flush);
    }
  },
  reset(){ this.data = this.normalize({}); this._persist(); }
};
