/* =====================================================================
   assets/js/14c-benchmark.js — BENCHMARK QUINZENAL (Benchmark): o mesmo teste, com as MESMAS contas,
   a cada ~14 dias, para medir evolução de verdade (as contas do treino mudam de dificuldade conforme
   o app se adapta; estas não).

   • Contas fixas: levels-âncora por trilha (35%, 65% e 90% da escada ORIGINAL) × m fixos × semente fixa →
     a mesma conta sempre. Só entram âncoras que a pessoa já alcançou.
   • Não mexe em XP, barra, m, pesos, fluência, meta diária, sequência nem no log: só grava a própria
     medição em Store.data.bench (no máximo BENCH_KEEP). Usa o mesmo teclado/tela de treino do Modo livre.
   • Resultado por âncora: acertos e mediana de ms (só acertos). z = ms ÷ meta do level (1,0 = a meta).
   • Comparação com o anterior: razão mediana de ms nas âncoras em comum (robusta a levels novos).

   Depende de: 01, 02, 03, 06 (TRACKS, levelDef, levelTimes), 08 (Engine.itemFromGen), 09, 11 (answerMatches),
   14-ui.js, 14b-free-mode.js (reaproveita a entrada de dígitos). Usado por: 14-ui.js, 12/13 (relatório).
   ===================================================================== */

const BENCH_FRACS = [0.35, 0.65, 0.9];     // âncoras na escada original (EXT_BASE)
const BENCH_MS = [0.25, 0.6, 0.85];        // m fixos de cada conta da âncora (≥ 0,5 conta como "grande")
const BENCH_MAX_TRACKS = 4;
const BENCH_KEEP = 40;
const BENCH_DUE_DAYS = 14;
const BENCH_MIN_ITEMS = 150;               // só lembra do 1º benchmark depois de treinar um pouco

function _benchHash(str){ let h = 2166136261>>>0; for(let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619)>>>0; } return h>>>0; }
function _benchRng(seed){ let a = seed>>>0; return ()=>{ a = (a+0x6D2B79F5)|0; let t = Math.imul(a^(a>>>15), 1|a); t = (t+Math.imul(t^(t>>>7), 61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; }; }
function _benchMedian(a){ if(!a.length) return null; const s = a.slice().sort((x,y)=>x-y), k = s.length>>1; return s.length%2 ? s[k] : (s[k-1]+s[k])/2; }

const Benchmark = {
  active:false, plan:[], idx:0, results:[], current:null, typed:'', answering:false, awaitingNext:false, inputLocked:true,
  nextHandle:null, capHandle:null, t0:0, tipOpen:false, done:0, hits:0,
  submitDigit: FreeMode.submitDigit, submitComparison: FreeMode.submitComparison,   // mesma entrada de resposta

  /* ----- plano: contas fixas ----- */
  anchors(key){
    const base = EXT_BASE[key] || trackLevels(key), tr = Engine.track(key);
    const reach = tr.done ? trackLevels(key) : tr.level;
    const all = []; BENCH_FRACS.forEach(f=>{ const l = Math.max(1, Math.round(base*f)); if(!all.includes(l)) all.push(l); });
    const ok = all.filter(l=>l<=reach);
    return ok.length ? ok : [Math.max(1, Math.min(reach, all[0]))];
  },
  trackKeys(){ return Engine.activeKeys().filter(k=>Engine.track(k).placed).slice(0, BENCH_MAX_TRACKS); },
  // Conta fixa: mesma semente → mesma conta (Math.random trocado só durante a geração).
  makeItem(key, level, j){
    const m = BENCH_MS[j], old = Math.random; Math.random = _benchRng(_benchHash('bench1|'+key+'|'+level+'|'+j));
    let gen; try{ gen = levelDef(key, level).gen(m, null); } finally { Math.random = old; }
    const size = m>=0.5 ? 'big' : 'small';
    const it = Object.assign(Engine.itemFromGen(gen, key, level, m), {kind:'bench', size});
    const tm = levelTimes(key, level, size, 0);
    it.goalMs = tm.meta; it.limitMs = tm.limit; it.timeoutMs = U.clamp(tm.limit*TIMEOUT_MULT, TIMEOUT_MIN_MS, TIMEOUT_MAX_MS);
    return it;
  },
  buildPlan(){
    const per = this.trackKeys().map(key=>{ const list = []; this.anchors(key).forEach(l=>BENCH_MS.forEach((_,j)=>list.push({key, level:l, j}))); return list; });
    const plan = []; for(let i=0; per.some(p=>i<p.length); i++) per.forEach(p=>{ if(i<p.length) plan.push(p[i]); });   // intercala as trilhas
    return plan;
  },

  /* ----- resultado ----- */
  compute(records){
    const out = {t:Date.now(), v:1, n:records.length, c:0, tracks:{}};
    const zs = [];
    records.forEach(r=>{
      const tk = out.tracks[r.key] || (out.tracks[r.key] = {n:0, c:0, a:{}});
      const an = tk.a[r.level] || (tk.a[r.level] = {n:0, c:0, ms:[], z:[]});
      tk.n++; an.n++; if(r.ok){ tk.c++; an.c++; out.c++; an.ms.push(r.ms); an.z.push(r.z); zs.push(r.z); }
    });
    Object.keys(out.tracks).forEach(key=>{
      const tk = out.tracks[key]; let tz = [];
      Object.keys(tk.a).forEach(l=>{ const a = tk.a[l]; tz = tz.concat(a.z); tk.a[l] = {n:a.n, c:a.c, ms:a.ms.length ? Math.round(_benchMedian(a.ms)) : null, z:a.z.length ? +_benchMedian(a.z).toFixed(3) : null}; });
      tk.z = tz.length ? +_benchMedian(tz).toFixed(3) : null; tk.acc = tk.n ? +(tk.c/tk.n).toFixed(3) : 0;
    });
    out.z = zs.length ? +_benchMedian(zs).toFixed(3) : null; out.acc = out.n ? +(out.c/out.n).toFixed(3) : 0;
    return out;
  },
  // Razão mediana de ms (atual ÷ anterior) nas âncoras em comum: < 1 = mais rápido. null se não houver base.
  compare(cur, prev){
    if(!prev) return null;
    const ratios = [], byTrack = {};
    Object.keys(cur.tracks).forEach(k=>{
      const pt = prev.tracks && prev.tracks[k]; if(!pt) return;
      Object.keys(cur.tracks[k].a).forEach(l=>{
        const a = cur.tracks[k].a[l], b = pt.a && pt.a[l];
        if(a && b && a.ms>0 && b.ms>0){ const r = a.ms/b.ms; ratios.push(r); (byTrack[k] = byTrack[k]||[]).push(r); }
      });
    });
    if(!ratios.length) return null;
    const tr = {}; Object.keys(byTrack).forEach(k=>tr[k] = _benchMedian(byTrack[k]));
    return {ratio:_benchMedian(ratios), tracks:tr, anchors:ratios.length, accDelta:cur.acc-(prev.acc||0)};
  },
  last(){ const b = Store.data.bench; return b && b.length ? b[b.length-1] : null; },
  daysSince(now){ const l = this.last(); return l ? Math.floor(((now==null?Date.now():now)-l.t)/ONE_DAY) : null; },
  // Lembrete na Início: nunca fez e já treinou o bastante, ou passou o prazo.
  due(now){
    if(!this.trackKeys().length) return false;
    const d = this.daysSince(now);
    return d==null ? Store.data.player.items>=BENCH_MIN_ITEMS : d>=BENCH_DUE_DAYS;
  },
  save(res){ const b = Store.data.bench || (Store.data.bench = []); b.push(res); while(b.length>BENCH_KEEP) b.shift(); Store.save(); },

  /* ----- telas ----- */
  open(){ this.renderHome(); UI.showScreen('bench'); },
  fmtDelta(ratio){ const p = Math.round((ratio-1)*100); return p===0 ? t('bench_same') : tf(p<0 ? 'bench_faster' : 'bench_slower', {p:Math.abs(p)}); },
  renderHome(result, cmp){
    const box = $('benchBody'), keys = this.trackKeys(), plan = this.buildPlan(), last = this.last();
    let h = '';
    if(result){
      h += `<div class="card bench-sum"><div class="bench-big">${result.z==null ? '—' : UI.fmtZ(result.z)}</div><div class="bench-lbl">${esc(t('bench_z_lbl'))}</div>`
        + `<div class="bench-row"><span>${esc(t('bench_acc'))}</span><b>${result.c}/${result.n}</b></div>`
        + (cmp ? `<div class="bench-row"><span>${esc(t('bench_vs_prev'))}</span><b class="${cmp.ratio<=1 ? 'bench-good' : 'bench-bad'}">${esc(this.fmtDelta(cmp.ratio))}</b></div><div class="map-sub">${esc(tf('bench_cmp_note',{n:cmp.anchors}))}</div>`
              : `<div class="map-sub">${esc(t('bench_first'))}</div>`) + `</div>`;
      Object.keys(result.tracks).forEach(k=>{
        const tk = result.tracks[k], d = TRACKS[k];
        h += `<div class="card bench-track" style="--c:${d.color}"><div class="bench-th"><span class="sym">${esc(d.sym)}</span><b>${esc(trackLabel(k))}</b><span class="bench-z">${tk.z==null ? '—' : UI.fmtZ(tk.z)}</span></div>`;
        Object.keys(tk.a).sort((x,y)=>x-y).forEach(l=>{ const a = tk.a[l];
          h += `<div class="bench-row"><span>${esc(tf('track_level_short',{n:l}))} · ${esc(levelName(k,+l))}</span><b>${a.ms==null ? '—' : (a.ms/1000).toFixed(1).replace('.',U.decimalSep())+' s'} · ${a.c}/${a.n}</b></div>`; });
        if(cmp && cmp.tracks[k]!=null) h += `<div class="map-sub">${esc(this.fmtDelta(cmp.tracks[k]))}</div>`;
        h += `</div>`;
      });
    } else {
      h += `<p class="free-intro">${esc(t('bench_intro'))}</p>`;
      h += keys.length ? `<div class="card"><div class="bench-row"><span>${esc(t('bench_plan'))}</span><b>${esc(tf('bench_plan_val',{n:plan.length, m:Math.max(1, Math.round(plan.length*7/60))}))}</b></div>`
          + `<div class="bench-row"><span>${esc(t('bench_last'))}</span><b>${last ? esc(tf('bench_days_ago',{d:this.daysSince()})) : esc(t('bench_never'))}</b></div></div>`
        : `<div class="card map-sub">${esc(t('bench_need_track'))}</div>`;
    }
    const hist = (Store.data.bench||[]).slice(-6).reverse();
    if(hist.length){ h += `<div class="card"><div class="section-title"><h2>${esc(t('bench_history'))}</h2></div>` + hist.map(e=>`<div class="bench-row"><span>${esc(new Date(e.t).toLocaleDateString())}</span><b>${e.z==null ? '—' : UI.fmtZ(e.z)} · ${e.c}/${e.n}</b></div>`).join('') + `</div>`; }
    box.innerHTML = h;
    $('benchStart').classList.toggle('hidden', !keys.length || !!result);
  },

  /* ----- execução ----- */
  start(){
    this.plan = this.buildPlan(); if(!this.plan.length) return;
    this._clear(); this.active = true; this.idx = 0; this.results = []; this.current = null; this.typed = '';
    this.answering = false; this.awaitingNext = false; this.inputLocked = true; this.tipOpen = false; this.done = 0; this.hits = 0;
    UI.resetTraining(0);
    $('screen-training').classList.add('free', 'bench');
    UI.showScreen('training');
    $('screen-training').classList.add('free', 'bench');
    this.next();
  },
  _clear(){ clearTimeout(this.nextHandle); clearTimeout(this.capHandle); this.nextHandle = this.capHandle = null; try{ if(typeof speechSynthesis!=='undefined' && speechSynthesis.cancel) speechSynthesis.cancel(); }catch(e){} },
  next(){
    if(!this.active) return;
    this._clear(); this.answering = false; this.awaitingNext = false; this.typed = ''; this.inputLocked = true;
    if(this.idx>=this.plan.length){ this.finish(); return; }
    const p = this.plan[this.idx++], item = this.makeItem(p.key, p.level, p.j);
    this.current = item;
    const ft = document.querySelector('#screen-training .free-title'); if(ft) ft.textContent = tf('bench_title_bar', {i:this.idx, n:this.plan.length});
    $('hudXp').textContent = '';
    UI.setBlockChip({track:item.key, kind:'bench', level:item.level});
    UI.setKeypadMode(UI.keypadModeFor(item));
    UI.clearAnswerFeedback();
    UI.renderQuestion(item, ()=>{
      if(!this.active || this.current!==item) return;
      this.inputLocked = false; this.t0 = performance.now();
      this.capHandle = setTimeout(()=>this.timeout(item), item.timeoutMs);
    });
  },
  _record(item, ms, ok){ this.results.push({key:item.key, level:item.level, ok, ms:Math.round(ms), z:ok ? ms/item.goalMs : null}); this.done++; if(ok) this.hits++; },
  timeout(item){
    if(!this.active || this.current!==item || this.answering) return;
    this.answering = true; clearTimeout(this.capHandle);
    this._record(item, item.timeoutMs, false);
    UI.flashAnswer(false); Sound.wrong(); UI.showCorrectAnswer(item); UI.showHint(t('free_continue_hint'));
    this.awaitingNext = true;
  },
  evaluate(){
    if(!this.active || !this.current) return;
    if(this.awaitingNext){ this.next(); return; }
    if(this.answering || this.inputLocked) return;
    if(!this.typed.length){ UI.toast(t('answer_required')); return; }
    this.answering = true; clearTimeout(this.capHandle);
    const ms = performance.now()-this.t0, item = this.current, ok = answerMatches(this.typed, item);
    this._record(item, ms, ok);
    UI.flashAnswer(ok); UI.pushPulse(ok ? 'target' : 'err');
    if(ok){ Sound.correct(); Haptics.correct(); this.nextHandle = setTimeout(()=>{ UI.clearAnswerFeedback(); this.next(); }, Store.data.settings.gapMs); }
    else { Sound.wrong(); Haptics.wrong(); UI.showCorrectAnswer(item); UI.showHint(t('free_continue_hint')); this.awaitingNext = true; }
  },
  finish(){
    const res = this.compute(this.results), cmp = this.compare(res, this.last());
    this._leave();
    this.save(res);
    this.renderHome(res, cmp); UI.showScreen('bench');
  },
  _leave(){ this.active = false; this.current = null; this._clear(); $('screen-training').classList.remove('free', 'bench'); UI.hideOverlays(); },
  // Sair no meio: nada é salvo (um teste incompleto não vale como medida).
  exit(){
    if(!this.active) return;
    this._leave(); this.renderHome(); UI.showScreen('bench'); UI.toast(t('bench_aborted'));
  },
  bind(){
    $('btnBench').onclick = ()=>this.open();
    $('benchBack').onclick = ()=>{ UI.showScreen('home'); UI.setTab('home'); UI.renderHome(); };
    $('benchStart').onclick = ()=>this.start();
  }
};
