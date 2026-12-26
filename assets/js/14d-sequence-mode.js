/* =====================================================================
   assets/js/14d-sequence-mode.js — MODO SEQUÊNCIA (SequenceMode): tela da trilha de níveis
   e a rodada (números que piscam um a um, ou lidos em voz alta, e a pessoa digita o total).

   A lógica (níveis, gerador, estrelas, desbloqueio, estado salvo) mora em 06c-sequence-engine.js
   (SeqCore); aqui só há apresentação e o fluxo da rodada.

   REGRA DE OURO: o progresso do modo vive só em Store.data.seq (SeqCore.record/setAudio).
   O TEMPO de rodada conta para o relógio do dia (Progress.addTime) e, com meta por tempo, pode
   bater a meta (sequência de dias + bônus DAILY_GOAL_XP). Não usa Engine/Coach/Session: as
   sequências não contam como contas, não entram no histórico/log nem no sorteio das trilhas.
   Rodada abandonada (✕) não grava progresso no modo, mas o tempo treinado continua valendo.

   A rodada reaproveita a tela de treino (teclado, campo de resposta, barra, overlays) como o
   Modo livre faz: o teclado é entregue a este módulo por UI.ctl() enquanto `active`.

   Depende de: 03 (t/tf), 06c (SeqCore, SEQ_*), 07 (Store), 09 (Sound/Haptics/TTS),
   14-ui.js (UI, $, esc). Usado por: 14-ui.js (UI.init/ctl/renderHome) e 15-init.js.
   ===================================================================== */

const SEQ_AUDIO_GAP_MS = 250;   // respiro entre um número falado e o seguinte
const SEQ_IDLE_MS = 60000;      // sem tocar em nada por isso tudo, o relógio do dia para de contar
const SEQ_MAX_TYPED = 7;        // a maior resposta tem 5 dígitos; sobra folga para erros de digitação

const SequenceMode = {
  active:false,
  sel:1,                 // nível escolhido na tela (só em memória)
  round:null,            // {level, audio, idx, hits}
  cur:null,              // sequência atual {level, terms, answer}
  typed:'', answering:false, awaitingNext:false, inputLocked:true,
  phase:'idle',          // idle | ready | showing | answering | feedback | result
  timers:[], playToken:0, restartPending:false,
  clockHandle:null, clockLast:0, clockSaved:0, lastActivity:0, goalPending:false,

  /* ----- relógio do dia ----- */
  _clockStart(){
    this._clockStop();
    this.clockLast = this.clockSaved = this.lastActivity = U.now();
    this.clockHandle = setInterval(()=>this._clockTick(), CLOCK_TICK_MS);
    if(this.clockHandle && this.clockHandle.unref) this.clockHandle.unref();
  },
  _clockStop(){ if(this.clockHandle){ clearInterval(this.clockHandle); this.clockHandle = null; } },
  _clockTick(now){
    now = now==null ? U.now() : now;
    const dt = now - this.clockLast; this.clockLast = now;
    if(!this.active || (typeof document!=='undefined' && document.hidden)) return;
    if(this.phase==='idle' || this.phase==='result' || this.phase==='goal' || (this.phase==='ready' && !this.cur)) return;
    if(this.phase!=='showing' && now-this.lastActivity>SEQ_IDLE_MS) return;
    const r = Progress.addTime(Math.min(dt, CLOCK_MAX_GAP_MS));
    UI.updateHudTime();
    if(r.goalJustHit){
      Progress.addXp(DAILY_GOAL_XP);
      this.goalPending = true;           // o aviso espera a sequência atual terminar
      Store.save();
    } else if(now-this.clockSaved>5000){ this.clockSaved = now; Store.save(); }
  },
  // Aviso de meta batida, entre uma sequência e outra (nunca durante os números).
  _announceGoal(onContinue){
    this.goalPending = false;
    Sound.levelUp(); Haptics.celebrate();
    if(Store.data.settings.goalAlert!=='screen'){
      UI.toast(tf('ev_goal', {n:DAILY_GOAL_XP})); UI.celebrate('goal'); onContinue(); return;
    }
    this.phase = 'goal'; this.inputLocked = true;
    UI.showGoalReached({mode:Progress.goalMode(), items:Progress.day().items, goal:Progress.goal(), ms:Progress.todayMs(), goalMs:Progress.goalMs(),
      xp:DAILY_GOAL_XP, streak:Progress.currentStreak()}, ()=>{ if(this.active) onContinue(); }, ()=>this.exit());
  },

  /* ----- textos ----- */
  describe(level){
    const d = SeqCore.def(level);
    return tf('seq_level_desc', {c:d.n, d:d.d, dig:t(d.d===1 ? 'seq_digit_one' : 'seq_digit_many'), s:U.fmtNum(d.ms/1000)})
      + (d.sub ? ' · '+t('seq_with_sub') : '');
  },
  starText(n){ return '★'.repeat(n)+'☆'.repeat(3-n); },

  /* ----- botão na tela inicial ----- */
  renderEntry(){
    const el = $('seqEntryNote'); if(!el) return;
    el.textContent = SeqCore.hasPlayed()
      ? tf('seq_entry_note', {l:SeqCore.unlockedUpTo(), s:SeqCore.totalStars(), m:SeqCore.count()*3})
      : t('seq_entry_new');
  },

  /* ----- tela da trilha de níveis ----- */
  open(){
    this.sel = SeqCore.unlockedUpTo();   // abre no nível em que a pessoa está trabalhando
    this.renderSetup();
    UI.showScreen('seq');
  },
  renderSetup(){
    const N = SeqCore.count(), top = SeqCore.unlockedUpTo(), L = this.sel, unlocked = L<=top;
    $('seqIntro').textContent = tf('seq_intro', {n:SEQ_ROUND_SIZE, k:SEQ_PASS});
    $('seqProgress').textContent = tf('seq_progress', {l:top, s:SeqCore.totalStars(), m:N*3}) + (SeqCore.completed() ? ' · '+t('seq_done_all') : '');

    const lv = $('seqLevels'); lv.innerHTML = '';
    for(let l=1; l<=N; l++){
      const open = l<=top, stars = SeqCore.stars(l), b = document.createElement('button');
      b.type = 'button';
      b.className = 'lad seq-lad'+(l===L ? ' cur' : '')+(open ? '' : ' lock');
      b.style.setProperty('--c', SEQ_COLOR);
      b.setAttribute('aria-label', tf('seq_level_title',{n:l})+' — '+(open ? stars+'/3' : t('seq_start_locked')));
      b.innerHTML = '<b>'+l+'</b><span>'+(open ? this.starText(stars) : '🔒')+'</span>';
      b.onclick = ()=>{ this.sel = l; this.renderSetup(); };
      lv.appendChild(b);
    }

    const def = SeqCore.def(L), inf = SeqCore.info(L);
    $('seqLevelName').textContent = tf('seq_level_title', {n:L});
    $('seqLevelDesc').textContent = this.describe(L);
    $('seqLevelTip').textContent = t('seq_tip_'+def.tip);
    $('seqRecord').textContent = !unlocked ? tf('seq_locked', {l:L-1})
      : inf.plays ? tf('seq_record', {b:inf.best, n:SEQ_ROUND_SIZE, w:inf.passes, p:inf.plays})
      : t('seq_record_none');

    const canHear = TTS.supported(), audio = canHear && SeqCore.state().audio;
    const sg = $('seqModes'); sg.innerHTML = '';
    [[false,'seq_how_see'], [true,'seq_how_hear']].forEach(([val, key])=>{
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = t(key);
      b.className = audio===val ? 'active' : '';
      b.disabled = val && !canHear;
      b.onclick = ()=>{ SeqCore.setAudio(val); this.renderSetup(); };
      sg.appendChild(b);
    });
    $('seqModeNote').textContent = canHear ? '' : t('seq_hear_unavailable');

    const st = $('seqStart');
    st.disabled = !unlocked;
    st.textContent = unlocked ? t('seq_start') : t('seq_start_locked');
  },

  /* ----- rodada ----- */
  start(){
    const level = this.sel;
    if(!SeqCore.isUnlocked(level)) return;
    this._clearTimers();
    this.round = {level, audio:TTS.supported() && SeqCore.state().audio, idx:0, hits:0};
    this.active = true; this.cur = null; this.typed = '';
    this.answering = false; this.awaitingNext = false; this.inputLocked = true; this.phase = 'ready'; this.restartPending = false;
    UI.resetTraining(0);
    $('screen-training').classList.add('seq');
    UI.showScreen('training');
    this.setChip(); this.renderBar(); UI.updateHudTime();
    this.goalPending = false; this._clockStart();
    $('equationText').replaceChildren();
    this.showIntro(()=>this.nextSequence());
  },
  setChip(){
    $('chipSym').textContent = 'Σ';
    $('chipName').textContent = t('seq_chip');
    $('hudChip').style.setProperty('--c', SEQ_COLOR);
    $('hudChip').dataset.kind = 'free';
    $('chipLevel').textContent = tf('track_level_short', {n:this.round.level});
  },
  renderBar(){
    const r = this.round; if(!r) return;
    $('hudBarFill').style.width = Math.round(r.idx/SEQ_ROUND_SIZE*100)+'%';
    $('hudXp').textContent = '✓ '+r.hits+'/'+r.idx;
    $('chipTag').textContent = Math.min(r.idx+1, SEQ_ROUND_SIZE)+'/'+SEQ_ROUND_SIZE;
  },
  showIntro(onGo){
    const r = this.round, def = SeqCore.def(r.level), ov = $('overlayIntro');
    ov.style.setProperty('--c', SEQ_COLOR);
    $('ovSym').textContent = 'Σ';
    $('ovKind').textContent = t('seq_chip');
    $('ovTitle').textContent = tf('seq_level_title', {n:r.level});
    $('ovSub').textContent = this.describe(r.level);
    $('ovGoal').textContent = tf('seq_goal', {n:SEQ_ROUND_SIZE, k:SEQ_PASS});
    const tip = $('ovTip');
    tip.innerHTML = '<b>'+esc(t('tip_title'))+'</b><br>'+esc(t('seq_tip_'+def.tip));
    tip.classList.remove('hidden');
    $('ovFlash').classList.add('hidden');
    $('ovGo').textContent = t('go');
    const go = ()=>{ ov.classList.add('hidden'); UI.overlayAction = null; onGo(); };
    $('ovGo').onclick = go; UI.overlayAction = go;
    ov.classList.remove('hidden');
    setTimeout(()=>{ try{ $('ovGo').focus(); }catch(e){} }, 30);
  },

  // Temporizadores da rodada ficam todos aqui, para sair/trocar de app cancelar tudo de uma vez.
  later(ms, fn){
    const h = setTimeout(()=>{ this.timers = this.timers.filter(x=>x!==h); fn(); }, ms);
    this.timers.push(h);
    return h;
  },
  _clearTimers(){
    this.timers.forEach(clearTimeout); this.timers = [];
    this.playToken++;   // invalida callbacks de voz que ainda estejam a caminho
    try{ if(typeof speechSynthesis!=='undefined' && speechSynthesis.cancel) speechSynthesis.cancel(); }catch(e){}
  },

  nextSequence(){
    if(!this.active) return;
    this._clearTimers();
    if(this.goalPending){ this._announceGoal(()=>this.nextSequence()); return; }
    if(this.round.idx>=SEQ_ROUND_SIZE){ this.finish(); return; }
    this.cur = SeqCore.generate(this.round.level);
    this.prepare();
  },
  // "Prepare-se" e depois os números. Também é usado para repetir a MESMA sequência (voltou de outro app).
  prepare(){
    this.typed = ''; this.answering = false; this.awaitingNext = false; this.inputLocked = true; this.phase = 'ready';
    UI.clearAnswerFeedback(); UI.updateAnswerDisplay(''); UI.setKeypadMode('numeric');
    this.renderBar();
    this.renderText('seq-ready', t('seq_ready'));
    this.later(SEQ_READY_MS, ()=>this.play());
  },

  /* ----- o que aparece no cartão da conta ----- */
  renderText(cls, text){
    const el = $('equationText');
    UI.setMasteryBlur(false); el.classList.remove('hidden-eq');
    const sp = document.createElement('span');
    sp.className = cls; sp.textContent = text;
    el.replaceChildren(sp);
  },
  renderNumber(term){
    const el = $('equationText');
    UI.setMasteryBlur(false); el.classList.remove('hidden-eq');
    const wrap = document.createElement('span');
    wrap.className = 'seq-num'+(term.s<0 ? ' minus' : '');
    if(term.s<0){ const sg = document.createElement('span'); sg.className = 'sg'; sg.textContent = '−'; wrap.appendChild(sg); }
    wrap.appendChild(document.createTextNode(String(term.v)));
    el.replaceChildren(wrap);
  },
  renderDots(done, total){
    const el = $('equationText');
    UI.setMasteryBlur(false); el.classList.remove('hidden-eq');
    const wrap = document.createElement('span');
    wrap.className = 'seq-dots'; wrap.setAttribute('aria-label', t('seq_listening'));
    wrap.textContent = '●'.repeat(done)+'○'.repeat(Math.max(0, total-done));
    el.replaceChildren(wrap);
  },

  /* ----- os números passando ----- */
  play(){
    if(!this.active || !this.cur) return;
    this.lastActivity = U.now();
    const seq = this.cur, r = this.round, plan = SeqCore.flashPlan(r.level), token = ++this.playToken;
    this.phase = 'showing';
    let i = 0;
    const alive = ()=>this.active && this.cur===seq && this.phase==='showing' && token===this.playToken;
    const step = ()=>{
      if(!alive()) return;
      if(i>=seq.terms.length){ this.askAnswer(); return; }
      const term = seq.terms[i], first = i===0;
      i++;
      if(r.audio){
        this.renderDots(i, seq.terms.length);
        TTS.speak(SeqCore.spoken(term, first, Store.data.settings.voiceLang), ()=>{
          if(alive()) this.later(SEQ_AUDIO_GAP_MS, step);
        });
      } else {
        this.renderNumber(term);
        this.later(plan.showMs, ()=>{
          if(!alive()) return;
          $('equationText').replaceChildren();
          this.later(plan.gapMs, step);
        });
      }
    };
    step();
  },
  askAnswer(){
    if(!this.active) return;
    this.lastActivity = U.now();
    this.phase = 'answering'; this.answering = false; this.inputLocked = false;
    const el = $('equationText');
    const q = document.createElement('span'); q.className = 'seq-q'; q.textContent = '?';
    const pr = document.createElement('span'); pr.className = 'math-equation-prompt below'; pr.textContent = t('seq_prompt');
    el.replaceChildren(q, pr);
  },

  /* ----- entrada de resposta (mesma interface do Session/FreeMode, usada pelo teclado) ----- */
  submitDigit(d){
    if(!this.active || !this.cur || this.phase!=='answering' || this.answering || this.awaitingNext || this.inputLocked) return;
    this.lastActivity = U.now();
    if(d==='back'){ this.typed = this.typed.slice(0,-1); UI.updateAnswerDisplay(this.typed); return; }
    if(d==='sign' || d==='dec' || d==='slash') return;     // a resposta é sempre um inteiro positivo
    if(this.typed.length>=SEQ_MAX_TYPED) return;
    this.typed += d;
    UI.updateAnswerDisplay(this.typed);
    if(Store.data.settings.confirmBeforeAccept) return;
    if(this.typed.length>=String(this.cur.answer).length) this.evaluate();
  },
  submitComparison(){},     // não há comparações nesta tela; existe só para o teclado do treino
  // ✓ / Enter: confere; depois de um erro, o mesmo botão segue para a próxima sequência.
  evaluate(){
    if(!this.active || !this.cur) return;
    if(this.awaitingNext){ this.awaitingNext = false; UI.clearAnswerFeedback(); this.nextSequence(); return; }
    if(this.answering || this.inputLocked || this.phase!=='answering') return;
    if(!this.typed.length){ UI.toast(t('answer_required')); return; }
    this.lastActivity = U.now();
    this.answering = true;
    const seq = this.cur, r = this.round, correct = (+this.typed)===seq.answer;
    r.idx++; if(correct) r.hits++;
    this.phase = 'feedback';
    UI.flashAnswer(correct);
    UI.pushPulse(correct ? 'target' : 'err');
    this.renderBar();
    if(correct){
      Sound.correct(); Haptics.correct();
      this.later(Store.data.settings.gapMs, ()=>{ UI.clearAnswerFeedback(); this.nextSequence(); });
    } else {
      Sound.wrong(); Haptics.wrong();
      this.renderText('seq-recap', SeqCore.text(seq.terms));        // mostra a sequência inteira para conferir onde errou
      $('feedbackAnswer').textContent = t('answer_label')+': '+seq.answer;
      UI.showHint(t('free_continue_hint'));
      this.awaitingNext = true;                                      // sem pressa: espera a pessoa tocar ✓
    }
  },

  /* ----- fim da rodada ----- */
  finish(){
    const r = this.round;
    this._clearTimers(); this._clockTick(); this._clockStop();   // SeqCore.record grava tudo junto
    this.phase = 'result'; this.answering = true; this.inputLocked = true;   // teclado travado atrás do resultado
    const res = SeqCore.record(r.level, r.hits) || {level:r.level, correct:r.hits, stars:SeqCore.starsFor(r.hits), pass:false, bestStars:0, missing:Math.max(0, SEQ_PASS-r.hits), unlocked:0};
    this.showResult(res);
  },
  showResult(res){
    const ov = $('overlayResult');
    ov.style.setProperty('--c', SEQ_COLOR);
    ov.classList.toggle('pass', !!res.pass);
    $('resSym').textContent = 'Σ';
    $('resTitle').textContent = t(res.pass ? 'seq_result_pass' : 'seq_result_fail');
    $('resStars').innerHTML = res.pass ? [1,2,3].map(i=>'<span class="'+(i<=res.stars ? 'on' : '')+'" style="animation-delay:'+(0.25+i*0.22)+'s">★</span>').join('') : '';
    $('resLine').textContent = tf('seq_result_line', {c:res.correct, n:SEQ_ROUND_SIZE});
    let note;
    if(res.finished) note = t('seq_note_finish');
    else if(res.unlocked) note = tf('seq_note_unlock', {l:res.unlocked});
    else if(!res.pass) note = tf('seq_note_missing', {m:res.missing});
    else if(res.newBest) note = t('seq_note_record');
    else note = tf('seq_note_stars', {s:res.bestStars});
    $('resNote').textContent = note;
    $('resXp').textContent = '';
    $('resGo').textContent = t('continue_btn');
    const go = ()=>{ ov.classList.add('hidden'); UI.overlayAction = null; this.leave(res.unlocked || res.level); };
    $('resGo').onclick = go; UI.overlayAction = go;
    ov.classList.remove('hidden');
    if(res.pass) UI.celebrate('test');
    setTimeout(()=>{ try{ $('resGo').focus(); }catch(e){} }, 30);
  },

  /* ----- saída: volta para a trilha de níveis ----- */
  leave(selLevel){
    this._clearTimers();
    if(this.clockHandle){ this._clockTick(); this._clockStop(); Store.save(); }   // guarda o tempo de uma rodada abandonada
    this.goalPending = false;
    this.active = false; this.cur = null; this.round = null; this.phase = 'idle';
    this.answering = false; this.awaitingNext = false; this.inputLocked = true; this.restartPending = false;
    $('screen-training').classList.remove('seq');
    UI.hideOverlays();
    if(selLevel) this.sel = SeqCore.clampLevel(selLevel);
    this.renderSetup();
    UI.showScreen('seq');
  },
  // ✕: abandona a rodada. Nada foi gravado (só rodada completa grava) — exceto se o resultado já estava na tela.
  exit(){
    if(!this.active) return;
    const saved = this.phase==='result', started = this.round && this.round.idx>0;
    this.leave();
    if(!saved && started) UI.toast(t('seq_exit_toast'));
  },

  /* ----- ligações (chamado por UI.init) ----- */
  bind(){
    $('btnSeq').onclick = ()=>this.open();
    $('seqBack').onclick = ()=>{ UI.showScreen('home'); UI.setTab('home'); UI.renderHome(); };
    $('seqStart').onclick = ()=>this.start();
    // Os números não podem passar com a tela apagada: ao esconder o app no meio da exibição, a sequência
    // é cancelada e recomeça (a mesma) quando a pessoa volta.
    document.addEventListener('visibilitychange', ()=>{
      if(!this.active) return;
      if(document.hidden){
        if(this.phase==='ready' || this.phase==='showing'){ this._clearTimers(); this.restartPending = true; }
      } else if(this.restartPending){
        this.restartPending = false;
        if(this.cur && (this.phase==='ready' || this.phase==='showing')){ UI.toast(t('seq_replay_toast')); this.prepare(); }
      }
    });
  }
};
