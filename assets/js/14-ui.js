/* =====================================================================
   assets/js/14-ui.js — camada de interface (UI): navegação, início (nível, meta,
   sequência), trilhas, treino (HUD, balões de XP, overlays), tela de recompensas
   da rodada, estatísticas e ajustes. Só apresentação: toda regra mora no Engine,
   no Progress e na Session.
   Depende de: praticamente todos os módulos anteriores.
   Usado por: 15-init.js (UI.init).
   ===================================================================== */

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const UI = {
  retake:null,           // {key, level} selecionado na escada para refazer a prova
  openTrack:null,        // trilha com o painel de detalhes aberto na aba Trilhas
  mapSel:null,           // {key, level} selecionado no Mapa de habilidades (Estatísticas)
  openTopicSections:new Set(), // trilhas com o card de sub-tipos aberto
  overlayAction:null,    // ação do botão principal do overlay visível (Enter também a dispara)
  keypadMode:null,
  pulseHistory:[],
  openSettingsSections:new Set(),
  goalMonthOffset:0,

  init(){
    applyI18N();
    this.buildAppSettings();
    this.buildKeypad();
    this.applyTheme();
    this.bindNav();
    this.bindTraining();
    this.renderHome();
    this.renderTracks();
    $('btnStart').onclick = ()=>Session.start();
    FreeMode.bind();
    SequenceMode.bind();
    Benchmark.bind();
    $('btnPause').onclick = ()=>Session.togglePause();
    $('btnResume').onclick = ()=>Session.togglePause();
    $('btnPauseExit').onclick = ()=>Session.exit();
    $('btnExitTraining').onclick = ()=>this.ctl().exit();
    $('btnAnotherRound').onclick = ()=>Session.start(Session.opts && Session.opts.onlyTrack && !Session.opts.size ? {onlyTrack:Session.opts.onlyTrack} : {});
    $('btnFinish').onclick = ()=>{ this.showScreen('home'); this.setTab('home'); this.renderHome(); };
    $('btnGoHistory').onclick = ()=>{ this.showScreen('stats'); this.renderStats(); this.setTab('stats'); };
    $('btnGoEvolution').onclick = ()=>{ this.showScreen('stats'); this.renderStats(); this.setTab('stats'); };
    $('goalMonthPrev').onclick = ()=>{ if(! $('goalMonthPrev').disabled){ this.goalMonthOffset--; this.renderGoalCalendar(); } };
    $('goalMonthNext').onclick = ()=>{ if(this.goalMonthOffset<0){ this.goalMonthOffset++; this.renderGoalCalendar(); } };
    // Ao esconder o app no meio de uma conta, pausa (o tempo não pode correr com a tela apagada).
    document.addEventListener('visibilitychange', ()=>{
      if(document.hidden && Session.active && !Session.paused && !Session.waiting && Session.current && !Session.answering) Session.togglePause();
    });
  },
  // Quem recebe o teclado: o benchmark, o Modo livre (sem registro), o Modo sequência ou a rodada normal.
  ctl(){ return Benchmark.active ? Benchmark : FreeMode.active ? FreeMode : SequenceMode.active ? SequenceMode : Session; },
  toast(msg){
    const el = $('toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(()=>el.classList.remove('show'), 2200);
  },
  tabScreens:['home','tracks','stats','settings'],
  showScreen(name){
    if(name!=='training') $('screen-training').classList.remove('free', 'seq');
    document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
    $('screen-'+name).classList.add('active');
    document.querySelector('.tabbar').style.display = this.tabScreens.includes(name) ? 'flex' : 'none';
    if(name==='training') $('screen-training').classList.toggle('focus', !!Store.data.settings.focusMode);
    if(name!=='training') this.hideOverlays();
    $('toast').classList.remove('show');
    const sc = $('screen-'+name); if(sc) sc.scrollTop = 0;
  },
  setTab(name){ document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active', x.dataset.tab===name)); },
  bindNav(){
    document.querySelectorAll('.tab').forEach(tab=>{
      tab.onclick = ()=>{
        const target = tab.dataset.tab;
        this.showScreen(target);
        if(target==='home') this.renderHome();
        if(target==='tracks') this.renderTracks();
        if(target==='stats') this.renderStats();
        if(target==='settings'){
          this.openSettingsSections.clear();
          this.buildAppSettings();
        }
        this.setTab(target);
      };
    });
  },

  /* ===================== INÍCIO ===================== */
  fmtGoal(ms){ return U.fmtNum(Math.round(ms/100)/10)+'s'; },
  anyPlaced(){ return Engine.activeKeys().some(k=>Engine.track(k).placed); },
  renderBenchCard(){
    const card = $('benchCard'); if(!card) return;
    const show = Benchmark.trackKeys().length>0 && Store.data.player.items>=30;
    card.classList.toggle('hidden', !show);
    if(!show) return;
    const d = Benchmark.daysSince(), due = Benchmark.due();
    $('benchDue').textContent = due ? (d==null ? t('bench_due_first') : tf('bench_due',{d})) : (d==null ? t('bench_next_first') : tf('bench_next',{d:Math.max(0, BENCH_DUE_DAYS-d)}));
    card.classList.toggle('due', due);
  },
  // Treinador (nos Ajustes): foco (Automático / Tamanho / Velocidade / Desligado), o que ele prioriza em cada trilha e os gargalos.
  renderCoach(){
    const chips = $('coachChips'), lines = $('coachLines'); if(!chips) return;
    const cur = Coach.focus();
    chips.innerHTML = COACH_FOCUS.map(f=>'<button type="button" class="coach-chip'+(f===cur?' on':'')+'" data-f="'+f+'">'+esc(t('coach_focus_'+f))+'</button>').join('');
    chips.querySelectorAll('.coach-chip').forEach(el=>{
      el.onclick = ()=>{ Store.data.settings.coachFocus = el.dataset.f; Store.save(); this.renderCoach(); };
    });
    const sum = Coach.summary();
    if(cur==='off'){ lines.innerHTML = '<p class="coach-note">'+esc(t('coach_off_note'))+'</p>'; return; }
    if(!sum.length){ lines.innerHTML = '<p class="coach-note">'+esc(t('coach_none'))+'</p>'; return; }
    let html = '';
    sum.forEach(x=>{
      const why = x.mode==='sprint' ? ((x.state==='slow'||x.state==='way') ? tf('coach_why_sprint',{z:this.fmtZ(x.z)}) : t('coach_why_measure'))
        : x.mode==='keep' ? tf('coach_why_keep',{d:x.days}) : t('coach_why_stretch');
      html += '<div class="coach-line"><span class="tc-sym sm" style="--c:'+TRACKS[x.key].color+'">'+esc(TRACKS[x.key].sym)+'</span><span><b class="cm cm-'+x.mode+'">'+esc(t('coach_'+x.mode))+'</b> · '+esc(trackLabel(x.key))+' '+esc(tf('track_level_short',{n:x.level}))+' — '+esc(why)+'</span></div>';
    });
    const blocked = sum.filter(x=>x.blocked);
    if(blocked.length) html += '<p class="coach-note">'+esc(tf('coach_blocked',{k:Engine.fluDebt(Engine.track(blocked[0].key))}))+' ('+esc(blocked.map(x=>trackLabel(x.key)).join(', '))+')</p>';
    Coach.bottlenecks().slice(0,2).forEach(b=>{
      html += '<p class="coach-note coach-bottle"><b>'+esc(t('coach_bottle'))+':</b> '+esc(tf(b.kind==='size' ? 'coach_bottle_size' : 'coach_bottle_speed', {p:trackLabel(b.prereq), t:b.holds.map(trackLabel).join(', ')}))+'</p>';
    });
    lines.innerHTML = html;
  },
  renderHome(){
    const s = Store.data, info = Progress.levelInfo(s.player.xp);
    this.renderBenchCard();
    SequenceMode.renderEntry();
    $('homeLevel').textContent = info.level;
    $('homeTitle').textContent = info.title;
    $('homeXpFill').style.width = Math.round(info.frac*100)+'%';
    $('homeXpText').textContent = info.into+' / '+info.need+' XP';
    // meta do dia
    const day = Progress.day(), goal = Progress.goal(), frac = Progress.goalFrac(), timeGoal = Progress.goalMode()==='time';
    const C = 2*Math.PI*44;
    $('goalRingFg').style.strokeDasharray = C.toFixed(1);
    $('goalRingFg').style.strokeDashoffset = (C*(1-frac)).toFixed(1);
    $('goalRingFg').classList.toggle('done', day.goalHit);
    if(timeGoal){
      const txt = U.fmtClock(Progress.todayMs());
      $('goalNum').textContent = txt;
      $('goalNum').style.fontSize = txt.length>5 ? '0.95rem' : txt.length>4 ? '1.1rem' : '';
      $('goalOf').textContent = tf('goal_of_min', {n:Store.data.settings.dailyGoalMinutes});
      $('goalSub').textContent = day.goalHit ? t('goal_done') : tf('goal_left_time', {t:U.fmtClock(Math.max(0, Progress.goalMs()-Progress.todayMs())+999)});
    } else {
      $('goalNum').textContent = Math.min(day.items, 9999);
      $('goalNum').style.fontSize = '';
      $('goalOf').textContent = '/ '+goal;
      $('goalSub').textContent = day.goalHit ? t('goal_done') : tf('goal_left', {n:Math.max(0, goal-day.items)});
    }
    const streak = Progress.currentStreak();
    $('streakNum').textContent = streak;
    $('streakLabel').textContent = streak===1 ? t('day_streak_one') : t('day_streak');
    $('streakBox').classList.toggle('lit', streak>0);
    $('streakNote').textContent = Progress.streakAtRisk() ? t('streak_risk') : (s.streak.best>1 ? t('streak_best')+': '+s.streak.best : '');
    // semana
    const wk = $('weekStrip'); wk.innerHTML = '';
    const week = Progress.weekStrip();
    week.forEach(d=>{
      const el = document.createElement('div');
      const state = d.hit ? t('goal_history_hit') : d.items>0 ? t('goal_history_practice') : t('goal_history_empty');
      el.className = 'wk'+(d.hit?' hit':d.items>0?' some':'')+(d.today?' today':'');
      el.setAttribute('role','listitem'); el.setAttribute('aria-label', `${d.label}: ${state}`);
      el.innerHTML = `<div class="dot">${d.hit?'🔥':d.items>0?'·':''}</div><div class="lb">${esc(d.label)}</div>`;
      wk.appendChild(el);
    });
    $('homeProgress').textContent = tf('home_progress_days',{hit:week.filter(d=>d.hit).length})+' '+this.progressMessage();
    // CTA e cartões de contexto
    const placed = this.anyPlaced();
    $('placementCard').classList.toggle('hidden', placed);
    $('btnStart').textContent = placed ? t('start_round') : t('start_placement');
    const box = $('testBanners'); box.innerHTML = '';
    Engine.activeKeys().filter(k=>Engine.track(k).placed && !Engine.track(k).done && (Engine.track(k).testReady || Engine.track(k).climb)).forEach(k=>{
      const def = TRACKS[k];
      const b = document.createElement('button');
      b.className = 'test-banner';
      b.style.setProperty('--c', def.color);
      b.innerHTML = `<span class="sym">${esc(def.sym)}</span><span class="tx"><b>${esc(tf('test_ready_banner',{track:trackLabel(k)}))}</b><small>${esc(Engine.track(k).climb ? t('climb_continue') : t('climb_ask'))}</small></span><span class="go">›</span>`;
      b.onclick = ()=>{ Engine.startClimb(k); Session.start({onlyTrack:k}); };
      box.appendChild(b);
    });
    this.renderExportNotice();
    $('homeTotal').textContent = s.player.items;
    $('homeRounds').textContent = s.player.rounds;
    $('homeCombo').textContent = s.bestStreak||0;
  },

  progressMessage(){
    const rounds = Store.data.history.filter(h=>h.completed && h.total>0);
    if(rounds.length<6) return t('progress_encouragement');
    const recent=rounds.slice(-5), prior=rounds.slice(-10,-5);
    if(recent.length<3 || prior.length<3) return t('progress_encouragement');
    const avg=(rows,key)=>{
      const weight=rows.reduce((n,r)=>n+(r.total||0),0);
      return weight ? rows.reduce((n,r)=>n+(r[key]||0)*(r.total||0),0)/weight : null;
    };
    const beforeAcc=avg(prior,'accuracy'), nowAcc=avg(recent,'accuracy');
    const beforeTime=avg(prior,'avgTime'), nowTime=avg(recent,'avgTime');
    const accGain=beforeAcc!=null&&nowAcc!=null?nowAcc-beforeAcc:0;
    const speedGain=beforeTime>0&&nowTime>0?(beforeTime-nowTime)/beforeTime:0;
    if(accGain>=0.03 && accGain*100>=speedGain*100) return tf('progress_accuracy_up',{n:Math.round(accGain*100)});
    if(speedGain>=0.08) return tf('progress_speed_up',{n:Math.round(speedGain*100)});
    return t('progress_encouragement');
  },

  renderGoalCalendar(){
    const now=new Date(), shown=new Date(now.getFullYear(),now.getMonth()+this.goalMonthOffset,1);
    const savedDays=Object.keys(Store.data.daily).sort(), earliest=savedDays.length?savedDays[0]:Progress.dayKey();
    const earliestDate=new Date(earliest+'T12:00:00'), minOffset=(earliestDate.getFullYear()-now.getFullYear())*12+earliestDate.getMonth()-now.getMonth();
    const year=shown.getFullYear(), month=shown.getMonth(), lang=Store.data.settings.appLang==='en'?'en':'pt';
    $('goalMonthTitle').textContent=shown.toLocaleDateString(lang==='en'?'en-US':'pt-BR',{month:'long',year:'numeric'});
    $('goalMonthPrev').disabled=this.goalMonthOffset<=minOffset;
    $('goalMonthNext').disabled=this.goalMonthOffset>=0;
    const weekdays=I18N[lang].days_short, week=$('goalCalendarWeek');
    week.innerHTML='';
    // Stored weekday labels start on Sunday; the calendar reads Monday to Sunday.
    [...weekdays.slice(1),weekdays[0]].forEach(label=>{
      const el=document.createElement('span'); el.textContent=label; el.setAttribute('aria-hidden','true'); week.appendChild(el);
    });
    const firstOffset=(new Date(year,month,1).getDay()+6)%7, days=new Date(year,month+1,0).getDate();
    const today=Progress.dayKey(), grid=$('goalCalendar'); grid.innerHTML='';
    for(let i=0;i<firstOffset;i++){
      const blank=document.createElement('span'); blank.className='goal-day blank'; blank.setAttribute('role','presentation'); grid.appendChild(blank);
    }
    for(let day=1;day<=days;day++){
      const key=year+'-'+Progress.pad(month+1)+'-'+Progress.pad(day), data=Store.data.daily[key], hit=!!(data&&data.goalHit), practiced=!!(data&&data.items>0);
      const cell=document.createElement('div'); cell.className='goal-day'+(hit?' hit':practiced?' practiced':'')+(key===today?' today':'');
      cell.setAttribute('role','gridcell');
      const status=hit?t('goal_history_hit'):practiced?t('goal_history_practice'):t('goal_history_empty');
      cell.setAttribute('aria-label',`${day} ${shown.toLocaleDateString(lang==='en'?'en-US':'pt-BR',{month:'long'})}: ${status}`);
      cell.innerHTML=`<span class="goal-day-number">${day}</span><span class="goal-day-mark" aria-hidden="true">${hit?'🔥':practiced?'•':''}</span>`;
      grid.appendChild(cell);
    }
    $('goalCalendarLegend').innerHTML=`<span><i class="legend-fire">🔥</i>${esc(t('goal_history_hit'))}</span><span><i class="legend-practice">•</i>${esc(t('goal_history_practice'))}</span>`;
  },

  /* Aviso "hora de exportar para a IA": aparece na Início (acima do Treinar) e no Resumo da rodada
     quando já passaram X contas desde a última exportação. "Depois" esconde até a próxima abertura do app. */
  renderExportNotice(){
    ['exportNoticeHome','exportNoticeSummary'].forEach(id=>{
      const box = $(id); if(!box) return;
      box.innerHTML = '';
      if(this.exportNoticeSnoozed || !Export.reminderDue()) return;
      const n = Export.pendingItems(), first = !Store.data.exportMark.at;
      const card = document.createElement('div'); card.className = 'export-notice'; card.setAttribute('role','status');
      card.innerHTML = `<div class="en-ic">📊</div><div class="en-tx"><b>${esc(t('export_notice_title'))}</b><small>${esc(tf(first?'export_notice_first':'export_notice_sub',{n}))}</small>
        <div class="en-btns"></div></div>`;
      const btns = card.querySelector('.en-btns');
      const bCopy = document.createElement('button'); bCopy.className = 'btn btn-primary en-copy'; bCopy.textContent = t('export_notice_copy');
      bCopy.onclick = async ()=>{ const ok = await Export.aiReportCopy(); this.toast(ok ? t('copied') : t('copy_failed')); this.renderExportNotice(); this.renderExportProgress(); };
      const bMd = document.createElement('button'); bMd.className = 'pill-btn'; bMd.textContent = 'MD ↓';
      bMd.onclick = ()=>{ Export.aiReportDownload(); this.renderExportNotice(); this.renderExportProgress(); };
      const bSkip = document.createElement('button'); bSkip.className = 'pill-btn'; bSkip.textContent = t('export_notice_skip');
      bSkip.onclick = ()=>{ this.exportNoticeSnoozed = true; this.renderExportNotice(); };
      btns.appendChild(bCopy); btns.appendChild(bMd); btns.appendChild(bSkip);
      box.appendChild(card);
    });
  },
  // Linha "N de X contas" em Ajustes (se estiver montada).
  renderExportProgress(){
    const el = $('exportProgress'); if(!el) return;
    el.textContent = tf('export_progress', {n:Export.pendingItems(), x:Store.data.settings.exportEvery});
  },

  /* ===================== FLUÊNCIA (selos e mapa) ===================== */
  // Um selo por estado — a forma carrega o significado (a cor só reforça): cheio = fluente, metade = a caminho,
  // anel = lento, reticências = ainda medindo, nada = sem contas. Desenhado em CSS (glifos como ◐ saem tortos em várias fontes).
  fluGlyph(state){
    return state==='measuring' ? '…' : (state==='fluent'||state==='way'||state==='slow') ? '<span class="dot d-'+state+'"></span>' : '';
  },
  fluLegend(withStar){
    const d = s=>this.fluGlyph(s)+' '+esc(t('flu_'+s));
    return (withStar ? '★ '+esc(t('dom_word').toLowerCase())+' · '+esc(t('flu_word').toLowerCase())+': ' : '')+d('fluent')+' · '+d('way')+' · '+d('slow')+' · … '+esc(t('flu_measuring'));
  },
  fmtZ(z){ return z.toFixed(2).replace('.', U.decimalSep()); },
  // Texto da fluência de um level: "1,12× a meta · a caminho", "medindo — 6 de 10 acertos" ou "ainda sem contas…".
  fluText(lv){
    if(lv.state==='none') return t('flu_none_line');
    if(lv.state==='measuring') return tf('flu_measuring_line', {c:lv.c, need:FLU_MIN_N});
    return tf('flu_value', {z:this.fmtZ(lv.z)})+' · '+t('flu_'+lv.state);
  },
  renderMap(){
    const root = $('skillMap'); if(!root) return;
    const det = $('mapDetail'), legend = $('mapLegend');
    root.innerHTML = '';
    const keys = TRACK_ORDER.filter(k=>Engine.track(k).placed);
    if(!keys.length){
      root.innerHTML = `<p>${esc(t('map_empty'))}</p>`; det.classList.add('hidden'); legend.classList.add('hidden'); return;
    }
    det.classList.remove('hidden'); legend.classList.remove('hidden');
    legend.innerHTML = this.fluLegend(false);
    keys.forEach(key=>{
      const def = TRACKS[key], fv = Analytics.fluView(key);
      const row = document.createElement('div'); row.className = 'map-track'; row.style.setProperty('--c', def.color);
      const sub = fv.measuredCount ? tf('map_row_flu', {k:fv.fluentCount, n:fv.measuredCount}) : t('map_row_measuring');
      let cells = '';
      fv.levels.forEach(lv=>{
        const cls = ['map-cell', 'f-'+lv.state, lv.current?'cur':'', !lv.reached?'unr':'', !lv.enabled?'dis':'', (lv.reached && lv.cooling)?'cool':'',
          (this.mapSel && this.mapSel.key===key && this.mapSel.level===lv.level)?'sel':''].filter(Boolean).join(' ');
        const glyph = lv.reached ? this.fluGlyph(lv.state) : '';
        cells += `<button type="button" class="${cls}" data-k="${key}" data-l="${lv.level}" aria-label="${esc(trackLabel(key)+' · '+tf('track_level_short',{n:lv.level})+' · '+(lv.reached ? this.fluText(lv) : t('map_unreached')))}"><b>${lv.level}</b><i>${glyph}</i></button>`;
      });
      row.innerHTML = `<div class="map-head"><span class="tc-sym sm">${esc(def.sym)}</span><b>${esc(trackLabel(key))}</b><span class="sub">${esc(sub)}</span></div><div class="map-cells">${cells}</div>`;
      row.querySelectorAll('.map-cell').forEach(el=>{
        el.onclick = ()=>{ this.mapSel = {key, level:+el.dataset.l}; this.renderMap(); };
      });
      root.appendChild(row);
      const skills=SKILL_CATALOG.filter(s=>s.track===key);
      if(skills.length){
        const sr=document.createElement('div'); sr.className='map-skill-list';
        sr.innerHTML=skills.map(skill=>{
          const st=TrainingPolicy.state(skill.id), label=skill.name[Store.data.settings.appLang==='en'?1:0]||skill.name[0];
          const recentFlu=st?(st.accuracyWindow||[]).filter(x=>x.axis==='fluency'&&!x.lapse).slice(-8):[], fluAcc=recentFlu.length?recentFlu.filter(x=>x.correct).length/recentFlu.length:null;
          const flu=st&&st.masterySpeed ? (Store.data.settings.appLang==='en'?'fluency confirmed':'fluência confirmada') :
            st&&st.fluencyAttempts>=8&&fluAcc!=null&&fluAcc>=0.8 ? (Store.data.settings.appLang==='en'?'needs more speed':'precisa ganhar velocidade') :
            (Store.data.settings.appLang==='en'?'fluency in progress':'fluência em construção');
          const cap=st&&st.masteryCapacity ? (Store.data.settings.appLang==='en'?'capacity confirmed':'capacidade confirmada') :
            (Store.data.settings.appLang==='en'?'capacity not confirmed':'capacidade não confirmada');
          const due=st&&st.nextDueAt ? (st.nextDueAt<=Date.now() ? (Store.data.settings.appLang==='en'?'review due':'revisão vencida') :
            `${Store.data.settings.appLang==='en'?'next review':'próxima revisão'} ${new Date(st.nextDueAt).toLocaleDateString()}`) : '';
          const complexity=st?(st.complexityInitialized?`${Store.data.settings.appLang==='en'?'complexity band':'faixa de complexidade'} ${st.complexityBand}`:(Store.data.settings.appLang==='en'?'complexity unmeasured':'complexidade não medida')):'';
          const error=st&&st.errorTags&&st.errorTags.length?({ 'carry-omitted':Store.data.settings.appLang==='en'?'carry omitted':'transporte omitido', 'incomplete-simplification':Store.data.settings.appLang==='en'?'incomplete simplification':'simplificação incompleta'}[st.errorTags[st.errorTags.length-1]]||'') : '';
          return `<div class="map-skill"><b>${esc(label)}</b><span>${esc(flu)} · ${esc(cap)}${due?' · '+esc(due):''}${complexity?' · '+esc(complexity):''}${error?' · '+esc(error):''}</span></div>`;
        }).join('');
        root.appendChild(sr);
      }
    });
    this.renderMapDetail();
  },
  renderMapDetail(){
    const det = $('mapDetail'); if(!det) return;
    const sel = this.mapSel;
    if(!sel || !Engine.track(sel.key).placed){ det.textContent = t('map_pick'); return; }
    const lv = Analytics.fluView(sel.key).levels[sel.level-1];
    let html = `<div class="md-title"><b>${esc(trackLabel(sel.key))}</b> · ${esc(tf('track_level_short',{n:lv.level}))} — ${esc(lv.name)}</div>`;
    if(!lv.reached) html += `<div>${esc(t('map_unreached'))}</div>`;
    else {
      html += `<div>${esc(t('dom_word'))}: <b>${lv.stars ? '★'.repeat(lv.stars) : esc(t('dom_none'))}</b></div>`+
        `<div>${esc(t('flu_word'))}: <b>${esc(this.fluText(lv))}</b></div>`;
      if(lv.n>0){
        const when = lv.days==null ? '' : lv.days===0 ? t('map_today') : tf('map_days',{d:lv.days});
        html += `<div class="md-sub">${esc(tf('map_meta_line',{acc:U.fmtPct(lv.acc), n:lv.n}))}${when?' · '+esc(when):''}${lv.cooling?' · '+esc(t('map_cooling')):''}</div>`;
      }
    }
    det.innerHTML = html;
  },

  /* ===================== TRILHAS ===================== */
  starsText(n, of){ return '★'.repeat(n)+'☆'.repeat(Math.max(0, of-n)); },
  renderTracks(){
    const root = $('trackList'); root.innerHTML = '';
    TRACK_ORDER.forEach(key=>{
      const def = TRACKS[key], v = Analytics.trackView(key), open = this.openTrack===key;
      const card = document.createElement('div');
      card.className = 'track-card'+(open?' open':'')+(v.active?'':' off');
      card.style.setProperty('--c', def.color);
      let status;
      if(!v.placed) status = t('track_placing');
      else if(v.done) status = v.rank>0 ? tf('track_master',{n:v.rank}) : t('track_done');
      else status = tf('track_level_of',{n:v.level,x:v.n});
      const cl = v.tr.climb;
      const badge = !v.placed || v.done ? '' : cl ? `<span class="badge">⬆ ${cl.results.length}/${cl.need}</span>` : v.testReady ? `<span class="badge">${esc(t('test_waiting'))}</span>` : '';
      const topicsBadge = v.enabledTopics<v.topicCount ? ` · 📚 ${tf('subtopics_badge',{k:v.enabledTopics,n:v.topicCount})}` : '';
      card.innerHTML = `<div class="tc-head"><div class="tc-sym">${esc(def.sym)}</div>
        <div class="tc-main"><div class="tc-name">${esc(trackLabel(key))}${badge}</div>
        <div class="tc-sub">${esc(status)}${v.placed?' · ★ '+v.stars+'/'+v.starsMax:''}${esc(topicsBadge)}</div></div>
        <label class="switch"><input type="checkbox" ${v.active?'checked':''}><span class="track"><span class="thumb"></span></span></label></div>
        <div class="tc-bar"><i style="width:${v.placed?Math.round(v.bar*100):0}%"></i></div>`;
      const head = card.querySelector('.tc-head');
      const sw = card.querySelector('.switch');
      sw.onclick = e=>e.stopPropagation();
      card.querySelector('input').onchange = ev=>{
        const cur = Store.data.settings.activeTracks;
        if(!ev.target.checked){
          if(cur.length<=1){ ev.target.checked = true; this.toast(t('keep_one_track')); return; }
          Store.data.settings.activeTracks = cur.filter(k=>k!==key);
        } else Store.data.settings.activeTracks = TRACK_ORDER.filter(k=>cur.includes(k)||k===key);
        Store.save(); this.renderTracks(); this.renderHome();
      };
      head.onclick = ()=>{ this.openTrack = open ? null : key; this.renderTracks(); };
      if(open) card.appendChild(this.trackDetail(key, v));
      root.appendChild(card);
    });
  },
  trackDetail(key, v){
    const def = TRACKS[key], tr = v.tr, box = document.createElement('div');
    box.className = 'tc-detail';
    const fv = Analytics.fluView(key);
    let html = '';
    if(v.placed){
      const topLevel = Engine.topEnabledLevel(tr), shownLevel = v.done ? topLevel : v.level;
      const lvlName = levelName(key, shownLevel);
      const nextLevel = v.done ? null : Engine.nextEnabledLevel(tr, v.level);
      const nextLine = v.done
        ? t('all_levels_done')
        : nextLevel!=null ? tf('next_level',{n:nextLevel, name:levelName(key, nextLevel)}) : t('last_level_hint');
      html += `<div class="tc-level-hero"><div class="tc-level-num"><span>${esc(t('level_word'))}</span><b>${shownLevel}</b><span>${esc(tf('of_total',{n:v.n}))}</span></div>`+
        `<div class="tc-level-copy"><div class="tc-level-name">${esc(lvlName)}</div><div class="tc-level-next">${esc(nextLine)}</div>`+
        `<div class="tc-level-tags"><span>${esc(tf('subtopics_badge',{k:v.enabledTopics,n:v.topicCount}))}</span>${v.done?`<span>${esc(t('track_done'))}</span>`:''}</div></div></div>`;
      const g = x=>x==null?'—':this.fmtGoal(x);
      html += `<div class="tc-stats"><span>${esc(t('size_small'))} <b>${g(v.medSmall)}</b> / ${esc(t('limit_label'))} ${g(v.limitSmall)} · ${esc(t('goal_label'))} ${g(v.goalMs)}</span>`+
        `<span>${esc(t('size_big'))} <b>${g(v.medBig)}</b> / ${esc(t('limit_label'))} ${g(v.limitBig)} · ${esc(t('goal_label'))} ${g(v.metaBig)}</span>`+
        `<span>${esc(t('recent_acc'))} <b>${v.accuracy==null?'—':U.fmtPct(v.accuracy)}</b></span>`+
        `<span>${esc(t('tc_flu_line'))} <b>${esc(this.fluText(fv.levels[shownLevel-1]))}</b></span></div>`+
        `<div class="tc-tip" style="margin-top:8px">${esc(t('limits_explain'))}</div>`;
      if(!v.done) html += `<div class="tc-xp">${v.xp}/${v.need} XP${v.bar>=1&&!v.testReady?' · '+esc(t('bar_full_wait')):''}</div>`;
      let lad = '';
      for(let l=1;l<=v.n;l++){
        const st = tr.stars[l]||0, cur = !v.done && l===v.level, on = Engine.isLevelEnabled(tr, l), fl = fv.levels[l-1];
        const seal = fl.reached ? this.fluGlyph(fl.state) : '';
        lad += `<div data-l="${l}" class="lad${cur?' cur':''}${st?' got':''}${(!on)?' dis':''}${(on&&st&&st<3&&(v.done||l<v.level))?' tap':''}${(!on||(!st&&!cur&&l>v.level&&!v.done))?' lock':''}"><b>${l}</b><span>${st?'★'.repeat(st):'·'}</span><i class="flu f-${fl.state}">${seal}</i></div>`;
      }
      html += `<div class="ladder">${lad}</div><div class="lad-legend">${this.fluLegend(true)} <span class="lad-note">· ${esc(t('ladder_legend_note'))}</span></div>`;
      const tipLevel = v.done ? topLevel : v.level;
      html += `<div class="tc-tip"><b>${esc(t('level_tip_title'))}</b><br>${esc(levelTip(key, tipLevel))}</div>`;
    } else {
      html += `<p>${esc(t('placement_card_sub'))}</p>`;
    }
    // Sub-tipos (grupos de levels): card recolhido, no mesmo padrão dos cards de Ajustes.
    if(v.topicCount>1){
      const topicsOpen = this.openTopicSections.has(key);
      html += `<section class="settings-accordion card tc-topics${topicsOpen?' open':''}">`+
        `<button type="button" class="settings-accordion-trigger" aria-expanded="${topicsOpen}" aria-controls="track-topics-${key}">`+
        `<span>${esc(t('subtopics_title'))}</span>`+
        `<span class="tc-topics-side"><span class="tc-topics-count">${esc(tf('subtopics_badge',{k:v.enabledTopics,n:v.topicCount}))}</span>`+
        `<svg class="settings-accordion-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span></button>`+
        `<div id="track-topics-${key}" class="settings-accordion-panel"><div class="settings-accordion-content">`+
        `<div class="tc-tip">${esc(t('subtopics_sub'))}</div><div class="topic-list">`;
      v.topics.forEach(tp=>{
        html += `<label class="topic-row${tp.enabled?'':' off'}"><span class="topic-main"><span class="topic-name">${esc(tp.name)}</span>`+
          `<span class="topic-meta">${tp.passed}/${tp.levels.length} · ★ ${tp.stars}/${tp.starsMax}</span></span>`+
          `<span class="switch"><input type="checkbox" data-topic="${esc(tp.id)}" ${tp.enabled?'checked':''}><span class="track"><span class="thumb"></span></span></span></label>`;
      });
      html += `</div>${v.enabledTopics<v.topicCount?`<button class="btn btn-ghost small" data-all-topics>${esc(t('subtopics_all_on'))}</button>`:''}`+
        `</div></div></section>`;
    }
    box.innerHTML = html;
    box.querySelectorAll('.lad.tap').forEach(el=>{
      el.onclick = ()=>{ this.retake = (this.retake && this.retake.key===key && this.retake.level===+el.dataset.l) ? null : {key, level:+el.dataset.l}; this.renderTracks(); };
      if(this.retake && this.retake.key===key && this.retake.level===+el.dataset.l) el.classList.add('sel');
    });
    const topicCard = box.querySelector('.tc-topics');
    if(topicCard){
      const trigger = topicCard.querySelector('.settings-accordion-trigger');
      trigger.onclick = ()=>{
        const open = topicCard.classList.toggle('open');
        trigger.setAttribute('aria-expanded', String(open));
        if(open) this.openTopicSections.add(key); else this.openTopicSections.delete(key);
      };
    }
    box.querySelectorAll('input[data-topic]').forEach(inp=>{
      inp.onchange = ev=>{
        const id = ev.target.dataset.topic;
        const off = (tr.offTopics||[]).filter(x=>x!==id);
        if(!ev.target.checked) off.push(id);
        if(!Engine.setOffTopics(key, off)){ ev.target.checked = true; this.toast(t('subtopics_keep_one')); return; }
        if(this.retake && this.retake.key===key && !Engine.isLevelEnabled(Engine.track(key), this.retake.level)) this.retake = null;
        this.renderTracks(); this.renderHome();
      };
    });
    const allTopics = box.querySelector('[data-all-topics]');
    if(allTopics) allTopics.onclick = ()=>{ Engine.setOffTopics(key, []); this.retake = null; this.renderTracks(); this.renderHome(); };
    const row = document.createElement('div'); row.className = 'btn-row'; row.style.marginTop = '12px';
    const only = document.createElement('button'); only.className = 'btn btn-ghost small'; only.textContent = t('train_only');
    only.onclick = ()=>Session.start({onlyTrack:key});
    row.appendChild(only);
    if(v.placed && !v.done){
      const cl = tr.climb;
      const up = document.createElement('button');
      up.className = 'btn small '+(v.testReady||cl ? 'btn-primary' : 'btn-ghost');
      up.textContent = cl ? tf('climb_continue_n',{k:cl.results.length, n:cl.need}) : '⬆ '+t('climb_ask')+(v.testReady ? ' · '+t('test_waiting') : '');
      up.onclick = ()=>{ if(!cl) Engine.startClimb(key); Session.start({onlyTrack:key}); };
      row.appendChild(up);
    }
    box.appendChild(row);
    if(v.placed && !v.done){
      const note = document.createElement('div'); note.className = 'tc-tip'; note.style.marginTop = '10px';
      if(tr.climb){
        note.innerHTML = esc(tf('climb_info_on',{l:tr.climb.level, k:tr.climb.results.length, n:tr.climb.need}));
        const cx = document.createElement('button'); cx.className = 'btn btn-ghost small'; cx.style.marginTop = '8px'; cx.textContent = t('climb_cancel');
        cx.onclick = ()=>{ Engine.cancelClimb(key); this.renderTracks(); this.renderHome(); };
        note.appendChild(document.createElement('br')); note.appendChild(cx);
      } else note.textContent = tf('climb_info_off',{n:CLIMB_ITEMS, k:Engine.climbPassNeed(CLIMB_ITEMS)});
      box.appendChild(note);
    }
    if(this.retake && this.retake.key===key){
      const rt = document.createElement('button'); rt.className = 'btn btn-ghost small'; rt.style.marginTop = '10px';
      rt.textContent = t('retake_test')+' · '+tf('track_level_short',{n:this.retake.level});
      rt.onclick = ()=>{ const r = this.retake; this.retake = null; Session.start({retake:r}); };
      box.appendChild(rt);
    }
    return box;
  },

  /* ===================== TREINO ===================== */
  resetTraining(total){
    this.pulseHistory = [];
    $('pulseStrip').innerHTML = '';
    $('hudBarFill').style.width = '0%';
    $('hudCombo').classList.remove('on'); $('hudCombo').textContent = '';
    $('hudXp').textContent = '+0 XP';
    this.hideOverlays();
    this.setPaused(false);
    this.updateHudTime();
    $('screen-training').classList.toggle('focus', !!Store.data.settings.focusMode);
    this.clearAnswerFeedback();
    this.updateAnswerDisplay('');
  },
  setBlockChip(spec){
    const def = TRACKS[spec.track];
    $('chipSym').textContent = def.sym;
    $('chipName').textContent = trackLabel(spec.track);
    $('hudChip').style.setProperty('--c', def.color);
    $('hudChip').dataset.kind = spec.kind;
    $('chipLevel').textContent = spec.kind==='placement' ? '' : tf('track_level_short',{n:spec.level});
    $('chipTag').textContent = this.kindLabel(spec.kind, spec);
  },
  kindLabel(kind, o){
    if(kind==='test') return t('block_test');
    if(kind==='climb') return t('block_climb');
    if(kind==='placement') return t('block_placement');
    if(kind==='free') return t('block_free');
    if(kind==='bench') return t('bench_chip');
    if(o && o.reinforce) return t('block_reinforce');
    return t('block_practice');
  },
  setItemChip(item){
    $('chipLevel').textContent = item.kind==='placement' ? '' : tf('track_level_short',{n:item.level});
    $('chipTag').textContent = item.isWarmup ? t('block_warmup') : (item.kind==='practice' && item.cmode) ? t('coach_'+item.cmode) : this.kindLabel(item.kind, {reinforce:item.isReinforce});
    $('hudChip').dataset.kind = item.isWarmup ? 'warmup' : item.kind;
  },
  updateHud(session){
    const st = session.stats, frac = session.plannedTotal ? U.clamp(st.itemsDone/session.plannedTotal, 0, 1) : 0;
    $('hudBarFill').style.width = Math.round(frac*100)+'%';
    const c = $('hudCombo');
    if(session.combo>=3){ c.textContent = '🔥 '+session.combo; c.classList.add('on'); } else c.classList.remove('on');
    $('hudXp').textContent = '+'+st.xp+' XP';
  },
  // Contador do dia no HUD (só com meta por tempo): tempo treinado hoje / meta.
  updateHudTime(){
    const el = $('hudTime'); if(!el) return;
    if(FreeMode.active || SequenceMode.active || Benchmark.active || Progress.goalMode()!=='time'){ el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.textContent = '⏱ '+U.fmtClock(Progress.todayMs())+' / '+U.fmtClock(Progress.goalMs());
    el.classList.toggle('done', !!Progress.day().goalHit);
  },
  // Tela "meta batida" (aviso em tela): as contas ficam paradas até escolher continuar ou sair.
  showGoalReached(info, onContinue, onExit){
    const ov = $('overlayGoal');
    $('goalOvTitle').textContent = t('goal_done');
    $('goalOvLine').textContent = info.mode==='time' ? tf('goal_ov_time', {t:U.fmtClock(info.ms)}) : tf('goal_ov_count', {n:info.items});
    $('goalOvXp').textContent = '+'+info.xp+' XP';
    $('goalOvStreak').textContent = info.streak>0 ? '🔥 '+info.streak+' '+t(info.streak===1 ? 'day_streak_one' : 'day_streak') : '';
    $('goalOvGo').textContent = t('goal_ov_continue');
    $('goalOvExit').textContent = t('exit_training');
    const close = ()=>{ ov.classList.add('hidden'); this.overlayAction = null; };
    const go = ()=>{ close(); onContinue(); };
    $('goalOvGo').onclick = go;
    $('goalOvExit').onclick = ()=>{ close(); onExit(); };
    this.overlayAction = go;
    ov.classList.remove('hidden');
    this.celebrate('goal');
    setTimeout(()=>{ try{ $('goalOvGo').focus(); }catch(e){} }, 30);
  },
  popXp(gained, comboBonus, correct){
    if(!correct || !gained) return;
    const el = document.createElement('div');
    el.className = 'xp-pop'+(comboBonus?' combo':'');
    el.textContent = '+'+gained+(comboBonus?' 🔥':'');
    $('xpPop').appendChild(el);
    setTimeout(()=>el.remove(), 950);
  },
  setPaused(on){
    $('overlayPause').classList.toggle('hidden', !on);
    $('btnPause').textContent = on ? '▶' : '⏸';
    if(on) this.overlayAction = ()=>Session.togglePause();
    else if($('overlayIntro').classList.contains('hidden') && $('overlayResult').classList.contains('hidden') && $('overlayGoal').classList.contains('hidden')) this.overlayAction = null;
  },
  hideOverlays(){
    ['overlayIntro','overlayResult','overlayGoal','overlayPause'].forEach(id=>{ const el=$(id); if(el) el.classList.add('hidden'); });
    this.overlayAction = null;
  },
  showBlockIntro(info, onGo){
    const spec = info.spec, def = TRACKS[spec.track];
    const ov = $('overlayIntro');
    ov.style.setProperty('--c', def.color);
    $('ovSym').textContent = def.sym;
    $('ovKind').textContent = spec.kind==='test' ? t('block_test') : spec.kind==='climb' ? t('block_climb') : spec.kind==='placement' ? t('block_placement') : spec.reinforce ? t('block_reinforce') : trackLabel(spec.track);
    $('ovTitle').textContent = spec.kind==='placement' ? t('placement_card_title') : trackLabel(spec.track)+' · '+tf('track_level_short',{n:spec.level});
    let sub = ''; const tr0 = Engine.track(spec.track);
    if(spec.kind==='test') sub = tf('test_intro',{n:TEST_ITEMS, k:TEST_PASS_CORRECT});
    else if(spec.kind==='climb'){ const cl = tr0.climb; sub = tf('climb_intro',{n:cl?cl.need:CLIMB_ITEMS, k:Engine.climbPassNeed(cl?cl.need:CLIMB_ITEMS), left:spec.count}); }
    else if(spec.kind==='placement') sub = tf('placement_intro',{n:PLACEMENT_ITEMS});
    else if(spec.reinforce) sub = t('reinforce_intro');
    else sub = levelName(spec.track, spec.level);
    $('ovSub').textContent = sub;
    const tr = Engine.track(spec.track);
    // no modo alternado o limite mostrado já inclui a folga pelo custo de troca de conta
    const lim = size=>{ const l = levelTimes(spec.track, spec.level, size, tr.done?tr.rank:0).limit; return l + (spec.mix ? Engine.mixSlack(l) : 0); };
    $('ovGoal').textContent = spec.kind==='placement' ? '' :
      (t('size_small')+' '+t('limit_label')+' '+this.fmtGoal(lim('small'))+' · '+t('size_big')+' '+t('limit_label')+' '+this.fmtGoal(lim('big'))+' · '+t('goal_label')+' = '+t('bonus_word'));
    const tip = $('ovTip');
    if(spec.kind!=='placement' && (info.firstVisit || spec.kind==='test' || spec.kind==='climb')){
      tip.innerHTML = `<b>${esc(t('tip_title'))}</b><br>${esc(levelTip(spec.track, spec.level))}`;
      tip.classList.remove('hidden');
    } else tip.classList.add('hidden');
    const fl = $('ovFlash');
    if(info.flashNotice){ fl.textContent = tf('flash_notice',{n:Engine.warmupItems(), s:U.fmtNum(MASTERY_FLASH_MS/1000)}); fl.classList.remove('hidden'); } else fl.classList.add('hidden');
    $('ovGo').textContent = t('go');
    const go = ()=>{ ov.classList.add('hidden'); this.overlayAction = null; if(onGo) onGo(); };
    $('ovGo').onclick = go;
    this.overlayAction = go;
    ov.classList.remove('hidden');
    $('equationText').replaceChildren();
    setTimeout(()=>{ try{ $('ovGo').focus(); }catch(e){} }, 30);
  },
  showTestResult(res, onContinue){
    const r = res.test, def = TRACKS[res.key], ov = $('overlayResult');
    ov.style.setProperty('--c', def.color);
    ov.classList.toggle('pass', !!r.pass);
    $('resSym').textContent = def.sym;
    $('resTitle').textContent = r.pass ? t('test_result_pass') : t('test_result_fail');
    $('resStars').innerHTML = r.pass ? [1,2,3].map(i=>`<span class="${i<=r.stars?'on':''}" style="animation-delay:${0.25+i*0.22}s">★</span>`).join('') : '';
    $('resLine').textContent = tf('test_result_line', {c:r.correct, total:res.total, h:r.hits, med:r.medianMs==null?'—':U.fmtSec(r.medianMs)});
    let note = '';
    if(res.climb && r.pass && r.leveledUp) note = tf('ev_level_up',{track:trackLabel(res.key), n:res.level})+' → '+tf('track_level_short',{n:r.newLevel})+' · '+levelName(res.key, r.newLevel);
    else if(r.pass && r.leveledUp) note = tf('ev_level_up',{track:trackLabel(res.key), n:res.level})+' → '+tf('track_level_short',{n:r.newLevel})+' · '+levelName(res.key, r.newLevel);
    else if(r.pass && r.finished) note = tf('ev_level_finish',{track:trackLabel(res.key)});
    else if(r.pass) note = tf('ev_stars_up',{track:trackLabel(res.key), n:res.level, s:r.stars});
    else note = res.climb ? tf('ev_climb_failed',{track:trackLabel(res.key), c:r.correct, total:res.total, n:res.level}) : tf('ev_test_failed',{track:trackLabel(res.key), c:r.correct, total:res.total});
    $('resNote').textContent = note;
    $('resXp').textContent = res.bonus ? '+'+res.bonus+' XP' : '';
    $('resGo').textContent = t('continue_btn');
    const go = ()=>{ ov.classList.add('hidden'); this.overlayAction = null; if(onContinue) onContinue(); };
    $('resGo').onclick = go; this.overlayAction = go;
    ov.classList.remove('hidden');
    if(r.pass) this.celebrate('test');
    setTimeout(()=>{ try{ $('resGo').focus(); }catch(e){} }, 30);
  },

  /* ----- teclado ----- */
  // 'click' só dispara quando o dedo sai do botão (e alguns navegadores esperam um possível
  // duplo toque): o teclado é a peça mais sensível do app, então registra no 'pointerdown'.
  pressKey(btn, handler){
    if(window.PointerEvent) btn.addEventListener('pointerdown', e=>{ e.preventDefault(); handler(); });
    else btn.addEventListener('click', handler);
  },
  keypadModeFor(item){ return item.answerFrac ? 'fraction' : isCompareItem(item) ? 'comparison' : 'numeric'; },
  setKeypadMode(mode){
    if(this.keypadMode===mode) return;
    this.keypadMode = mode;
    this.buildKeypad();
  },
  buildKeypad(){
    const grid = $('keypad'); if(!grid) return;
    grid.innerHTML = '';
    if(this.keypadMode==='comparison'){
      ['<','=','>'].forEach(k=>{
        const btn = document.createElement('button');
        btn.className = 'key func'; btn.dataset.compare = k; btn.textContent = k;
        this.pressKey(btn, ()=>this.ctl().submitComparison(k));
        grid.appendChild(btn);
      });
      const okBtn = document.createElement('button');
      okBtn.className = 'key func wide3'; okBtn.dataset.ok = '1'; okBtn.textContent = '✓';
      this.pressKey(okBtn, ()=>this.ctl().evaluate(false));
      grid.appendChild(okBtn);
      return;
    }
    const fracMode = this.keypadMode==='fraction';   // resposta em fração: "/" no lugar de ±, sem vírgula
    ['1','2','3','4','5','6','7','8','9',fracMode?'/':'±','0','←'].forEach(k=>{
      const btn = document.createElement('button');
      btn.className = 'key'+(k==='←'||k==='±'||k==='/' ? ' func':'');
      btn.textContent = k;
      this.pressKey(btn, ()=>{
        if(k==='←') this.ctl().submitDigit('back');
        else if(k==='±') this.ctl().submitDigit('sign');
        else if(k==='/') this.ctl().submitDigit('slash');
        else this.ctl().submitDigit(k);
      });
      grid.appendChild(btn);
    });
    if(fracMode){
      const ok3 = document.createElement('button');
      ok3.className = 'key func wide3'; ok3.dataset.ok = '1'; ok3.textContent = '✓';
      this.pressKey(ok3, ()=>this.ctl().evaluate(false));
      grid.appendChild(ok3);
      return;
    }
    const decBtn = document.createElement('button');
    decBtn.className = 'key func'; decBtn.textContent = U.decimalSep();
    this.pressKey(decBtn, ()=>this.ctl().submitDigit('dec'));
    grid.appendChild(decBtn);
    const okBtn = document.createElement('button');
    okBtn.className = 'key func wide2'; okBtn.dataset.ok = '1'; okBtn.textContent = '✓';
    this.pressKey(okBtn, ()=>this.ctl().evaluate(false));
    grid.appendChild(okBtn);
  },
  bindTraining(){
    document.addEventListener('keydown', e=>{
      const c = this.ctl();
      if(!c.active || !$('screen-training').classList.contains('active')) return;
      if(this.overlayAction){
        if(e.key==='Enter' || e.key===' '){ e.preventDefault(); const a = this.overlayAction; a(); }
        return;
      }
      if(/^[0-9]$/.test(e.key)) c.submitDigit(e.key);
      else if(e.key==='Backspace') c.submitDigit('back');
      else if(e.key==='/'){ e.preventDefault(); c.submitDigit('slash'); }
      else if(e.key==='-') c.submitDigit('sign');
      else if(e.key==='.' || e.key===',') c.submitDigit('dec');
      else if(e.key==='<') c.submitComparison('<');
      else if(e.key==='>') c.submitComparison('>');
      else if(e.key==='=') c.submitComparison('=');
      else if(e.key==='Enter') c.evaluate(false);
    });
  },

  /* ----- renderização da conta ----- */
  mathSpan(text, className=''){
    const node = document.createElement('span');
    if(className) node.className = className;
    node.textContent = text;
    return node;
  },
  mathOperator(op){
    const symbols = {soma:'+', subtracao:'−', multiplicacao:'×', divisao:'÷'};
    return this.mathSpan(symbols[op] || (OPS[op] && OPS[op].symbol) || op, 'math-operator');
  },
  mathFraction(numerator, denominator){
    const fraction = document.createElement('span');
    fraction.className = 'math-fraction';
    const top = document.createElement('span'), bottom = document.createElement('span');
    top.append(numerator); bottom.append(denominator);
    fraction.append(top, bottom);
    return fraction;
  },
  mathTerm(term){
    if(term.kind==='fraction') return this.mathFraction(this.mathSpan(String(term.num)), this.mathSpan(String(term.den)));
    if(term.kind==='decimal') return this.mathSpan(U.fmtNum(term.value));
    if(term.kind==='radical'){
      const root = document.createElement('span');
      root.className = 'math-radical';
      root.append(this.mathSpan(term.index===3 ? '∛' : '√', 'radical-sign'), this.mathSpan(String(term.radicand), 'radicand'));
      return root;
    }
    if(term.kind==='power'){
      const power = document.createElement('span');
      power.className = 'math-power';
      const base = term.base<0 ? `(−${Math.abs(term.base)})` : String(term.base);
      const exponent = document.createElement('sup');
      exponent.textContent = term.exp<0 ? `−${Math.abs(term.exp)}` : String(term.exp);
      power.append(this.mathSpan(base), exponent);
      return power;
    }
    return this.mathSpan(term.value<0 ? `(−${Math.abs(term.value)})` : String(term.value));
  },
  // "10ⁿ" com expoente em sobrescrito (Base 10 / notação científica).
  mathPowerTen(exp){
    const wrap = document.createElement('span');
    wrap.className = 'math-power';
    const sup = document.createElement('sup');
    sup.textContent = typeof exp==='number' && exp<0 ? `−${Math.abs(exp)}` : String(exp);
    wrap.append(this.mathSpan('10'), sup);
    return wrap;
  },
  // Operando de uma comparação: fração vertical, potência ou texto pronto (ex.: "30% de 80").
  cmpOperand(op){
    const frag = document.createDocumentFragment();
    if(op.frac) frag.append(this.mathFraction(this.mathSpan(String(op.frac.n)), this.mathSpan(String(op.frac.d))));
    else if(op.power) frag.append(this.mathTerm({kind:'power', base:op.power.base, exp:op.power.exp}));
    else if(op.fracOf){
      frag.append(this.mathFraction(this.mathSpan(String(op.fracOf.n)), this.mathSpan(String(op.fracOf.d))),
        this.mathSpan(' '+t('frac_of')+' '), this.mathSpan(String(op.fracOf.total)));
    }
    else frag.append(this.mathSpan(op.texto));
    return frag;
  },
  // Expressão com grupos: o formato do símbolo ( ) [ ] { } vem do nível de aninhamento (groupKind).
  // Mesma cor/peso para os três — são o mesmo símbolo, só muda o formato.
  mathExpr(n){
    const wrap = document.createElement('span');
    wrap.className = 'math-expr';
    if(n.t==='num') wrap.append(this.mathSpan(String(n.v)));
    else if(n.t==='group'){
      const [o,c] = BRACKET_PAIRS[groupKind(n)];
      wrap.classList.add('math-group');
      wrap.append(this.mathSpan(o,'math-bracket'), this.mathExpr(n.e), this.mathSpan(c,'math-bracket'));
    }
    else if(n.t==='neg') wrap.append(this.mathSpan('−','math-operator'), this.mathExpr(n.e));
    else if(n.t==='pow'){
      const sup = document.createElement('sup');
      sup.textContent = String(n.exp);
      wrap.classList.add('math-power');
      wrap.append(this.mathExpr(n.base), sup);
    }
    else wrap.append(this.mathExpr(n.l), this.mathOperator(n.op), this.mathExpr(n.r));
    return wrap;
  },
  eqSide(segs){
    return segs.map(sg=>typeof sg==='string' ? this.mathSpan(sg) : this.mathFraction(this.mathSpan(sg.n), this.mathSpan(sg.d)));
  },
  linearEquationPart(coef, constant){
    const fragment = document.createDocumentFragment();
    if(coef!==0){
      if(coef===-1) fragment.append(this.mathSpan('−x'));
      else if(coef===1) fragment.append(this.mathSpan('x'));
      else fragment.append(this.mathSpan(`${coef}x`));
      if(constant!==0) fragment.append(this.mathSpan(constant>0 ? ' + ' : ' − '), this.mathSpan(String(Math.abs(constant))));
    } else fragment.append(this.mathSpan(String(constant)));
    return fragment;
  },
  renderMathQuestion(item, eqEl){
    eqEl.replaceChildren();
    // Contas com grupos podem ser longas: a fonte encolhe pelo nº de caracteres (ver .fit-chars no CSS).
    const longChain = !!(item.terms && item.ops && item.ops.length>=2 && item.exprText);   // 3+ parcelas (ex.: 384 + 278 + 398 + 210)
    eqEl.classList.toggle('fit-chars', !!item.tree || longChain);
    if(item.tree || longChain) eqEl.style.setProperty('--chars', String(item.exprText.length));
    if(item.eqL){
      const line = document.createElement('div');
      line.className = 'math-equation-line';
      line.append(...this.eqSide(item.eqL), this.mathSpan(' = ', 'math-operator'), ...this.eqSide(item.eqR));
      eqEl.append(this.mathSpan('x = ?', 'math-equation-prompt'), line);
      return;
    }
    if(item.isEquation){
      const prompt = this.mathSpan('x = ?', 'math-equation-prompt');
      const line = document.createElement('div');
      line.className = 'math-equation-line';
      line.append(this.linearEquationPart(item.a, item.b), this.mathSpan(' = ', 'math-operator'), this.linearEquationPart(item.c, item.d));
      eqEl.append(prompt, line);
      return;
    }
    if(item.features && item.features.fracOf){
      const row = document.createElement('div');
      row.className = 'math-row';
      row.append(this.mathFraction(this.mathSpan(String(item.a)), this.mathSpan(String(item.b))), this.mathSpan(t('frac_of'), 'math-operator'), this.mathSpan(String(item.c)));
      eqEl.append(row);
      return;
    }
    if(item.op==='porcentagem_original'){
      const line = document.createElement('div');
      line.className = 'math-equation-line';
      line.append(this.mathSpan('x'), this.mathSpan(item.features&&item.features.aumento?' + ':' − ', 'math-operator'),
        this.mathSpan(`${U.fmtNum(item.b)}%`), this.mathSpan(' = ', 'math-operator'), this.mathSpan(U.fmtNum(item.a)));
      eqEl.append(line, this.mathSpan('x = ?', 'math-equation-prompt below'));
      return;
    }
    if(item.op==='fracao_comparacao'){
      const row = document.createElement('div');
      row.className = 'math-row math-compare';
      row.append(this.mathFraction(this.mathSpan(String(item.a)), this.mathSpan(String(item.b))), this.mathSpan('?', 'math-compare-gap'),
        this.mathFraction(this.mathSpan(String(item.c)), this.mathSpan(String(item.d))));
      eqEl.append(row);
      return;
    }
    if(item.op==='comparacao'){
      const row = document.createElement('div');
      row.className = 'math-row math-compare';
      row.append(this.cmpOperand(item.left), this.mathSpan('?', 'math-compare-gap'), this.cmpOperand(item.right));
      eqEl.append(row);
      return;
    }
    if(item.op==='base10'){
      const line = document.createElement('div');
      line.className = 'math-equation-line';
      const times = this.mathSpan(' × ', 'math-operator'), eq = this.mathSpan(' = ', 'math-operator');
      if(item.mode==='coef'){
        line.append(this.mathSpan('?'), times, this.mathPowerTen(item.exp), eq, this.mathSpan(U.fmtNum(item.value)));
      } else if(item.mode==='product'){
        line.append(this.mathSpan('('), this.mathSpan(String(item.coefA)), times, this.mathPowerTen(item.expA), this.mathSpan(')'),
          times, this.mathSpan('('), this.mathSpan(String(item.coefB)), times, this.mathPowerTen(item.expB), this.mathSpan(')'),
          eq, this.mathSpan(String(item.coef)), times, this.mathPowerTen('?'));
      } else {
        line.append(this.mathSpan(U.fmtNum(item.value)), eq, this.mathSpan(U.fmtNum(item.coef)), times, this.mathPowerTen('?'));
      }
      eqEl.append(line);
      return;
    }
    if(item.op==='unidade'){
      const row = document.createElement('div');
      row.className = 'math-row';
      row.append(this.mathSpan(`${U.fmtNum(item.value)} ${item.from}`), this.mathSpan(' = ', 'math-operator'), this.mathSpan(`? ${item.to}`));
      eqEl.append(row);
      return;
    }
    const row = document.createElement('div');
    row.className = 'math-row';
    if(item.tree){
      row.append(this.mathExpr(item.tree));
    } else if(item.terms && item.ops){
      const isFractionDivision = item.ops.length===1 && item.ops[0]==='divisao' && item.terms.every(term=>term.kind==='fraction');
      if(isFractionDivision){
        const complex = document.createElement('span');
        complex.className = 'math-complex-fraction';
        const top = document.createElement('span'), bottom = document.createElement('span');
        top.append(this.mathTerm(item.terms[0])); bottom.append(this.mathTerm(item.terms[1]));
        complex.append(top, bottom);
        row.append(complex);
      } else {
        row.append(this.mathTerm(item.terms[0]));
        item.ops.forEach((op, i)=>row.append(this.mathOperator(op), this.mathTerm(item.terms[i+1])));
      }
    } else {
      let text;
      if(item.op==='porcentagem_inversa') text = `${item.a} ${t('pct_is_what_pct_of')} ${item.b}?`;
      else if(item.op==='porcentagem_acrescimo' || item.op==='porcentagem_desconto') text = `${U.fmtNum(item.a)} ${item.op==='porcentagem_acrescimo'?'+':'−'} ${U.fmtNum(item.b)}%`;
      else if(item.op==='porcentagem_aumento') text = `${U.fmtNum(item.a)} → ${U.fmtNum(item.b)} = +?%`;
      else if(item.op==='porcentagem_reducao') text = `${U.fmtNum(item.a)} → ${U.fmtNum(item.b)} = −?%`;
      else if(item.op==='porcentagem_sucessiva') text = `${U.fmtNum(item.a)} − ${U.fmtNum(item.b)}% − ${U.fmtNum(item.c)}%`;
      else text = item.exprText ? item.exprText
        : item.op==='porcentagem' ? `${item.a}% ${t('pct_of')} ${item.b}`
        : `${U.fmtNum(item.a)} ${item.symbol} ${U.fmtNum(item.b)}`;
      row.textContent = text;
    }
    if(item.features && item.features.simplify){
      const pure = !item.ops || !item.ops.length;
      if(pure) row.append(this.mathSpan('=', 'math-operator'), this.mathSpan('?'));
      eqEl.append(row, this.mathSpan(t(pure ? 'frac_prompt_simplify' : 'frac_prompt_calc'), 'math-equation-prompt below'));
      return;
    }
    eqEl.append(row);
  },
  renderQuestion(item, onReady){
    const eqEl = $('equationText');
    this.setItemChip(item);
    this.renderMathQuestion(item, eqEl);
    this.updateAnswerDisplay('');
    $('feedbackAnswer').textContent = '';
    $('feedbackHint').textContent = '';
    const s = Store.data.settings;
    if(s.tts && TTS.supported()){
      const spoken = spokenPhrase(item, s.voiceLang);
      if(s.hideDuringTts) eqEl.classList.add('hidden-eq');
      TTS.speak(spoken, ()=>{
        if(!s.hideDuringTts) eqEl.classList.remove('hidden-eq');
        if(onReady) onReady();
      });
    } else {
      eqEl.classList.remove('hidden-eq');
      if(onReady) onReady();
    }
  },
  updateAnswerDisplay(val){
    const el = $('answerDisplay');
    el.textContent = val.length ? val : ' ';
    el.classList.remove('correct','wrong');
  },
  flashAnswer(correct){ $('answerDisplay').classList.add(correct?'correct':'wrong'); },
  clearAnswerFeedback(){
    $('answerDisplay').classList.remove('correct','wrong');
    $('feedbackAnswer').textContent = '';
    $('feedbackHint').textContent = '';
  },
  showCorrectAnswer(item){
    const isCmp = isCompareItem(item);
    const value = isCmp ? compareSymbolOf(item.answer) : fmtAnswer(item);
    $('feedbackAnswer').textContent = t('answer_label')+': '+value;
  },
  showHint(text){ $('feedbackHint').textContent = text; },
  setMasteryBlur(active){ const el = $('equationText'); if(el) el.classList.toggle('mastery-blur', !!active); },
  pushPulse(cls){
    this.pulseHistory.push(cls); if(this.pulseHistory.length>16) this.pulseHistory.shift();
    const strip = $('pulseStrip');
    const heights = {target:34, slow:15, err:8};
    while(strip.children.length<this.pulseHistory.length){ const bar = document.createElement('div'); bar.className = 'pulse-bar'; strip.appendChild(bar); }
    while(strip.children.length>this.pulseHistory.length) strip.removeChild(strip.lastChild);
    for(let i=0;i<this.pulseHistory.length;i++){
      const c = this.pulseHistory[i], bar = strip.children[i];
      if(bar.className!=='pulse-bar '+c){ bar.className = 'pulse-bar '+c; bar.style.height = heights[c]+'px'; }
    }
  },

  /* ===================== RESUMO / RECOMPENSAS ===================== */
  countUp(el, to, ms, prefix='', suffix=''){
    const start = performance.now();
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduce || to<=0){ el.textContent = prefix+to+suffix; return; }
    const step = now=>{
      const k = Math.min(1, (now-start)/ms), e = 1-Math.pow(1-k, 3);
      el.textContent = prefix+Math.round(to*e)+suffix;
      if(k<1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
  eventLine(e){
    const tl = e.key ? trackLabel(e.key) : '';
    switch(e.type){
      case 'playerLevel': return {ic:'🏆', cls:'big', tx:tf('ev_player_level',{n:e.level, title:e.title})};
      case 'levelUp': return {ic:'⬆️', cls:'big', tx:(e.finished ? tf('ev_level_finish',{track:tl}) : tf('ev_level_up',{track:tl, n:e.level}))+' '+'★'.repeat(e.stars||0)};
      case 'starsUp': return {ic:'⭐', cls:'', tx:tf('ev_stars_up',{track:tl, n:e.level, s:e.stars})};
      case 'rankUp': return {ic:'🎖️', cls:'big', tx:tf('ev_rank_up',{track:tl, n:e.rank})};
      case 'record': return {ic:'⚡', cls:'', tx:tf('ev_record',{track:tl, n:e.level, cur:U.fmtSec(e.ms), prev:U.fmtSec(e.prev)})};
      case 'placed': return {ic:'📍', cls:'', tx:tf('ev_placed',{track:tl, n:e.level})};
      case 'testReady': return {ic:'🎯', cls:'big', tx:tf('ev_test_ready',{track:tl})};
      case 'goal': return {ic:'🔥', cls:'big', tx:tf('ev_goal',{n:e.xp})};
      case 'testFailed': return {ic:'💪', cls:'', tx:tf('ev_test_failed',{track:tl, c:e.correct, total:TEST_ITEMS})};
      case 'climbFailed': return {ic:'💪', cls:'', tx:tf('ev_climb_failed',{track:tl, c:e.correct, total:e.total, n:e.level-0})};
      case 'reinforce': return {ic:'🧱', cls:'', tx:tf('ev_reinforce',{track:tl, n:e.level})};
    }
    return null;
  },
  renderSummary(sum){
    const rec = sum.record;
    this.renderExportNotice();
    $('sumKicker').textContent = sum.completed ? t('round_done') : t('round_partial');
    $('sumStars').innerHTML = sum.completed ? [1,2,3].map(i=>`<span class="${i<=sum.stars?'on':''}" style="animation-delay:${0.2+i*0.25}s">★</span>`).join('') : '';
    $('sumStars').classList.toggle('hidden', !sum.completed);
    this.countUp($('sumXp'), sum.xp, 900, '+', ' XP');
    $('sumXpSub').textContent = sum.roundBonus ? tf('sum_bonus',{n:sum.roundBonus}) : '';
    // jogador
    const pi = sum.player.info;
    $('sumPlayerLevel').textContent = t('level_word')+' '+pi.level;
    $('sumPlayerTitle').textContent = pi.title;
    $('sumPlayerUp').classList.toggle('hidden', pi.level<=sum.player.before);
    $('sumPlayerFill').style.width = '0%';
    setTimeout(()=>{ $('sumPlayerFill').style.width = Math.round(pi.frac*100)+'%'; }, 150);
    $('sumPlayerText').textContent = pi.into+' / '+pi.need+' XP';
    // meta do dia
    const g = sum.goal;
    const gTime = g.mode==='time', gFrac = gTime ? g.ms/g.goalMs : g.items/g.goal;
    $('sumGoalText').textContent = g.hit ? t('goal_done') : gTime ? tf('goal_left_time',{t:U.fmtClock(Math.max(0, g.goalMs-g.ms)+999)}) : tf('goal_left',{n:Math.max(0, g.goal-g.items)});
    $('sumGoalCount').textContent = gTime ? U.fmtClock(g.ms)+' / '+U.fmtClock(g.goalMs) : Math.min(g.items, 9999)+' / '+g.goal;
    $('sumGoalFill').style.width = '0%';
    $('sumGoalFill').classList.toggle('done', g.hit);
    setTimeout(()=>{ $('sumGoalFill').style.width = Math.round(U.clamp(gFrac,0,1)*100)+'%'; }, 150);
    $('sumStreak').textContent = '🔥 '+sum.streak;
    // métricas
    $('sumAcc').textContent = U.fmtPct(sum.accuracy);
    $('sumTarget').textContent = U.fmtPct(sum.targetRate);
    $('sumCombo').textContent = sum.bestCombo;
    $('sumTotal').textContent = sum.total;
    const axisFmt=a=>a&&a.n?`${U.fmtPct(a.accuracy)} · ${a.cognitiveMedian==null?'—':U.fmtSec(a.cognitiveMedian)} cogn. / ${a.totalMedian==null?'—':U.fmtSec(a.totalMedian)} total / ${a.motorMedian==null?'—':U.fmtSec(a.motorMedian)} motor · n=${a.n}`:'—';
    const en=Store.data.settings.appLang==='en', axes=sum.byAxis||{};
    $('sumAxisStats').textContent=`${en?'Fluency':'Fluência'}: ${axisFmt(axes.fluency)}   ·   ${en?'Capacity':'Capacidade'}: ${axisFmt(axes.capacity)}   ·   ${en?'Reviews':'Revisões'}: ${sum.reviewCount||0}   ·   ${en?'Transfer':'Transferência'}: ${sum.transferCount||0}`;
    // trilhas: barra "de → para"
    const bars = $('sumTracks'); bars.innerHTML = '';
    const touched = (rec.tracks||[]).filter(k=>sum.snap && sum.snap[k] && sum.snap[k].placed && TRACKS[k]);
    touched.forEach(k=>{
      const before = sum.snap[k], tr = Engine.track(k), def = TRACKS[k];
      const leveled = tr.level>before.level || (tr.done && !before.done);
      const toFrac = leveled ? 1 : Engine.barFrac(tr);
      const lv = leveled ? tf('track_level_short',{n:before.level})+' → '+(tr.done&&!before.done ? '🏁' : tf('track_level_short',{n:tr.level})) : tf('track_level_short',{n:tr.level});
      const row = document.createElement('div');
      row.className = 'sum-track'; row.style.setProperty('--c', def.color);
      row.innerHTML = `<div class="tc-sym sm">${esc(def.sym)}</div><div class="st-main"><div class="st-top"><b>${esc(trackLabel(k))}</b><span>${esc(lv)}${tr.testReady&&!tr.done?' · 🎯':''}</span></div><div class="tc-bar"><i style="width:${Math.round(before.frac*100)}%"></i></div></div>`;
      bars.appendChild(row);
      const fill = row.querySelector('i');
      setTimeout(()=>{ fill.style.width = Math.round(toFrac*100)+'%'; }, 250);
    });
    $('sumTracksCard').classList.toggle('hidden', !touched.length);
    // conquistas
    const order = ['playerLevel','levelUp','rankUp','testReady','goal','starsUp','record','placed','testFailed','climbFailed','reinforce'];
    const evs = (sum.events||[]).filter(e=>order.includes(e.type)).sort((a,b)=>order.indexOf(a.type)-order.indexOf(b.type));
    const list = $('sumRewards'); list.innerHTML = '';
    const lines = evs.map(e=>this.eventLine(e)).filter(Boolean);
    if(!lines.length) list.innerHTML = `<p>${esc(t('nothing_new'))}</p>`;
    lines.forEach((l,i)=>{
      const li = document.createElement('div');
      li.className = 'reward '+l.cls; li.style.animationDelay = (0.3+i*0.12)+'s';
      li.innerHTML = `<span class="ic">${l.ic}</span><span>${esc(l.tx)}</span>`;
      list.appendChild(li);
    });
    // evolução e ponto de atenção
    const ev = $('sumEvolution'), bn = $('sumBottleneck');
    ev.textContent = sum.evolution ? tf('summary_evolution_line',{op:trackLabel(sum.evolution.key), prev:U.fmtSec(sum.evolution.prev), cur:U.fmtSec(sum.evolution.cur)}) : t('no_evolution');
    bn.textContent = sum.focus ? `${trackLabel(sum.focus.key)} — ${U.fmtPct(sum.focus.accuracy)} ${t('accuracy_cap').toLowerCase()} · ${U.fmtPct(sum.focus.targetRate)} ${t('target_rate').toLowerCase()}` : '—';
    $('btnAnotherRound').textContent = t('another_round');
    $('btnFinish').textContent = t('finish');
  },

  /* ===================== ESTATÍSTICAS ===================== */
  renderStats(){
    this.renderGoalCalendar();
    const hist = Store.data.history;
    const ov = Analytics.overall(30);
    $('statAcc').textContent = ov.accuracy==null ? '—' : U.fmtPct(ov.accuracy);
    $('statAccSub').textContent = hist.length ? (ov.recent ? t('last_30_days') : t('overall')) : t('no_data');
    $('statTarget').textContent = ov.targetRate==null ? '—' : U.fmtPct(ov.targetRate);
    $('statTargetSub').textContent = hist.length ? (ov.recent ? t('last_30_days') : t('overall')) : t('no_data');
    const last = hist.slice(-30);
    this.drawChart('chartAcc', last.map(h=>h.accuracy*100), true);
    this.drawChart('chartTarget', last.map(h=>(h.targetRate||0)*100), true);
    this.drawBars('chartDaily', Analytics.dailySeries(14));
    const en=Store.data.settings.appLang==='en', tl=Analytics.axisTimeline();
    $('skillAxisTitle').textContent=en?'Fluency and capacity over time':'Fluência e capacidade ao longo do tempo';
    const fmt=a=>a.n||a.motorLapses?`${a.n?U.fmtPct(a.accuracy):'—'} · ${a.cognitiveMedian==null?'—':U.fmtSec(a.cognitiveMedian)} / ${a.totalMedian==null?'—':U.fmtSec(a.totalMedian)} / ${a.motorMedian==null?'—':U.fmtSec(a.motorMedian)} · n=${a.n}${a.motorLapses?' · '+(en?'motor lapses ':'lapsos motores ')+a.motorLapses:''}`:'—';
    $('skillAxisTimeline').innerHTML=`<div class="skill-axis-head"><span>${en?'Week':'Semana'}</span><b>${en?'Fluency (accuracy · cognitive/total)':'Fluência (precisão · cognitivo/total)'}</b><b>${en?'Capacity (accuracy · cognitive/total)':'Capacidade (precisão · cognitivo/total)'}</b></div>`+
      tl.map(w=>`<div class="skill-axis-row"><span>${new Date(w.from).toLocaleDateString()}</span><span>${esc(fmt(w.axes.fluency))}</span><span>${esc(fmt(w.axes.capacity))}</span></div>`).join('');
    $('skillAxisCard').classList.toggle('hidden',!(Store.data.attemptHistory||[]).length);
    $('histItems').textContent = Store.data.player.items;
    $('histRounds').textContent = Store.data.player.rounds;
    $('histXp').textContent = Store.data.player.xp;
    $('histCombo').textContent = Store.data.bestStreak||0;
    $('histStreakBest').textContent = Store.data.streak.best||0;
    $('histStars').textContent = Object.keys(TRACKS).reduce((a,k)=>a+Engine.starsTotal(Engine.track(k)),0);
    this.renderMap();
    const box = $('statTracks'); box.innerHTML = '';
    TRACK_ORDER.forEach(k=>{
      const v = Analytics.trackView(k); if(!v.placed) return;
      const def = TRACKS[k], row = document.createElement('div');
      row.className = 'stat-track'; row.style.setProperty('--c', def.color);
      const g2 = x=>x==null?'—':this.fmtGoal(x);
      row.innerHTML = `<div class="tc-sym sm">${esc(def.sym)}</div><div class="st-main"><div class="st-top"><b>${esc(trackLabel(k))}</b><span>${esc(v.done ? t('track_done') : tf('track_level_short',{n:v.level})+'/'+v.n)} · ★ ${v.stars}/${v.starsMax}</span></div>
        <div class="st-sub">${esc(t('size_small'))} ${g2(v.medSmall)}/${g2(v.limitSmall)} · ${esc(t('size_big'))} ${g2(v.medBig)}/${g2(v.limitBig)} · ${v.accuracy==null?'—':U.fmtPct(v.accuracy)}</div></div>`;
      box.appendChild(row);
    });
    $('statTracksCard').classList.toggle('hidden', !box.children.length);
  },
  drawChart(id, values, percent){
    const svg = $(id);
    const w = 300, h = 110, pad = 8;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = '';
    if(values.length<2){
      svg.innerHTML = `<text x="${w/2}" y="${h/2}" fill="var(--muted)" font-size="12" text-anchor="middle">${esc(t('not_enough_data'))}</text>`;
      return;
    }
    const max = percent ? 100 : Math.max(...values), min = percent ? 0 : Math.min(...values), range = (max-min)||1;
    const ns = 'http://www.w3.org/2000/svg';
    [0.5].forEach(f=>{ const l = document.createElementNS(ns,'line'); const y = h-pad-f*(h-2*pad);
      l.setAttribute('x1',pad); l.setAttribute('x2',w-pad); l.setAttribute('y1',y); l.setAttribute('y2',y); l.setAttribute('stroke','var(--border)'); l.setAttribute('stroke-dasharray','3 4'); svg.appendChild(l); });
    const pts = values.map((v,i)=>[pad+(i/(values.length-1))*(w-2*pad), h-pad-((v-min)/range)*(h-2*pad)]);
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d', pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' '));
    path.setAttribute('fill','none'); path.setAttribute('stroke','var(--accent)'); path.setAttribute('stroke-width','2.5');
    path.setAttribute('stroke-linecap','round'); path.setAttribute('stroke-linejoin','round');
    svg.appendChild(path);
    pts.forEach(p=>{ const c = document.createElementNS(ns,'circle'); c.setAttribute('cx',p[0]); c.setAttribute('cy',p[1]); c.setAttribute('r',2.8); c.setAttribute('fill','var(--accent)'); svg.appendChild(c); });
  },
  drawBars(id, series){
    const svg = $(id), w = 300, h = 110, pad = 8, ns = 'http://www.w3.org/2000/svg';
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = '';
    const goal = Progress.goalMode()==='time' ? 0 : Progress.goal(), max = Math.max(goal, ...series.map(s=>s.items), 1);   // meta por tempo: sem linha (barras verdes marcam os dias batidos)
    const bw = (w-2*pad)/series.length;
    if(goal>0){
      const gy = h-pad-(goal/max)*(h-2*pad-6);
      const gl = document.createElementNS(ns,'line');
      gl.setAttribute('x1',pad); gl.setAttribute('x2',w-pad); gl.setAttribute('y1',gy); gl.setAttribute('y2',gy);
      gl.setAttribute('stroke','var(--muted)'); gl.setAttribute('stroke-dasharray','3 4'); gl.setAttribute('opacity','0.6'); svg.appendChild(gl);
    }
    series.forEach((s,i)=>{
      const bh = Math.max(s.items>0?3:1, (s.items/max)*(h-2*pad-6));
      const r = document.createElementNS(ns,'rect');
      r.setAttribute('x', pad+i*bw+bw*0.15); r.setAttribute('width', bw*0.7); r.setAttribute('y', h-pad-bh); r.setAttribute('height', bh); r.setAttribute('rx', 3);
      r.setAttribute('fill', s.hit ? 'var(--good)' : s.items>0 ? 'var(--accent)' : 'var(--border)');
      svg.appendChild(r);
    });
  },

  /* ===================== AJUSTES ===================== */
  makeSwitchRow(box, key, label, sub, onChange){
    const s = Store.data.settings;
    const row = document.createElement('div'); row.className = 'row';
    row.innerHTML = `<div><div class="label">${label}</div>${sub?`<div class="sub">${sub}</div>`:''}</div>`;
    const lab = document.createElement('label'); lab.className = 'switch';
    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!s[key];
    inp.onchange = ()=>{ s[key] = inp.checked; Store.save(); if(onChange) onChange(inp.checked); };
    const track = document.createElement('span'); track.className = 'track';
    const thumb = document.createElement('span'); thumb.className = 'thumb';
    track.appendChild(thumb); lab.appendChild(inp); lab.appendChild(track); row.appendChild(lab); box.appendChild(row);
  },
  buildAppSettings(){
    const root = $('appSettingsList'), s = Store.data.settings;
    root.innerHTML = '';
    let box;
    const section = (key, title)=>{
      const card = document.createElement('section');
      const isOpen = this.openSettingsSections.has(key);
      card.className = 'settings-accordion card'+(isOpen?' open':'');

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'settings-accordion-trigger';
      trigger.setAttribute('aria-expanded', String(isOpen));
      trigger.setAttribute('aria-controls', 'settings-panel-'+key);
      trigger.innerHTML = `<span>${esc(title)}</span><svg class="settings-accordion-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;

      const panel = document.createElement('div');
      panel.id = 'settings-panel-'+key;
      panel.className = 'settings-accordion-panel';
      const content = document.createElement('div');
      content.className = 'settings-accordion-content';
      panel.appendChild(content);

      trigger.onclick = ()=>{
        const open = card.classList.toggle('open');
        trigger.setAttribute('aria-expanded', String(open));
        if(open) this.openSettingsSections.add(key);
        else this.openSettingsSections.delete(key);
      };

      card.appendChild(trigger);
      card.appendChild(panel);
      root.appendChild(card);
      box = content;
    };
    const addSwitch = (label, sub, key, onChange)=>this.makeSwitchRow(box, key, label, sub, onChange);
    const addRange = (label, sub, key, min, max, step, fmt)=>{
      const row = document.createElement('div'); row.className = 'row'; row.style.flexDirection = 'column'; row.style.alignItems = 'stretch';
      const top = document.createElement('div'); top.style.display = 'flex'; top.style.justifyContent = 'space-between'; top.style.marginBottom = '8px';
      top.innerHTML = `<div><div class="label">${label}</div>${sub?`<div class="sub">${sub}</div>`:''}</div><div class="sub" id="val_${key}" style="color:var(--accent); font-weight:700; font-family:var(--font-num);">${fmt(s[key])}</div>`;
      const inp = document.createElement('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = s[key];
      inp.oninput = ()=>{ s[key] = +inp.value; $('val_'+key).textContent = fmt(s[key]); Store.save(); };
      row.appendChild(top); row.appendChild(inp); box.appendChild(row);
    };
    const addSelect = (label, key, options, onChange)=>{
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<div class="label">${label}</div>`;
      const sel = document.createElement('select');
      options.forEach(o=>{ const opt = document.createElement('option'); opt.value = o.v; opt.textContent = o.l; if(String(s[key])===String(o.v)) opt.selected = true; sel.appendChild(opt); });
      sel.onchange = ()=>{ s[key] = sel.value; Store.save(); if(onChange) onChange(sel.value); };
      row.appendChild(sel); box.appendChild(row);
    };
    const addSeg = (label, sub, key, options, onChange, numeric)=>{
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<div><div class="label">${label}</div>${sub?`<div class="sub">${sub}</div>`:''}</div>`;
      const seg = document.createElement('div'); seg.className = 'seg';
      options.forEach(o=>{
        const b = document.createElement('button');
        b.textContent = o.l; b.className = String(s[key])===String(o.v) ? 'active' : '';
        b.onclick = ()=>{ s[key] = numeric ? +o.v : o.v; Store.save();
          seg.querySelectorAll('button').forEach(x=>x.classList.remove('active')); b.classList.add('active'); if(onChange) onChange(o.v); };
        seg.appendChild(b);
      });
      row.appendChild(seg); box.appendChild(row);
    };

    // Treinador: retângulo próprio e expansível, o primeiro dos Ajustes (foco + o que ele prioriza + gargalos).
    section('coach', t('coach_title'));
    box.innerHTML = '<p class="map-sub">'+esc(t('coach_sub'))+'</p><div class="coach-chips" id="coachChips"></div><div id="coachLines"></div>';
    this.renderCoach();
    section('goals', t('section_goals'));
    addSeg(t('daily_goal'), t('daily_goal_sub'), 'goalMode', [{v:'count',l:t('goal_mode_count')},{v:'time',l:t('goal_mode_time')}], ()=>{ this.buildAppSettings(); this.renderHome(); });
    {
      // Valor da meta: atalhos sugeridos + campo livre (qualquer número).
      const time = s.goalMode==='time';
      const key = time ? 'dailyGoalMinutes' : 'dailyGoal', sugg = time ? DAILY_GOAL_MINUTES : DAILY_GOALS, max = time ? DAILY_GOAL_MINUTES_MAX : DAILY_GOAL_MAX;
      const row = document.createElement('div'); row.className = 'row'; row.style.flexDirection = 'column'; row.style.alignItems = 'stretch';
      row.innerHTML = `<div><div class="label">${t(time?'daily_goal_time':'daily_goal_count')}</div><div class="sub">${t(time?'daily_goal_time_sub':'daily_goal_count_sub')}</div></div>`;
      const ctl = document.createElement('div'); ctl.className = 'goal-input-row';
      const seg = document.createElement('div'); seg.className = 'seg';
      const num = document.createElement('input'); num.type = 'number'; num.inputMode = 'numeric'; num.min = 1; num.max = max; num.step = 1; num.value = s[key];
      const unit = document.createElement('span'); unit.className = 'unit'; unit.textContent = time ? t('goal_unit_min') : t('items_word');
      const btns = sugg.map(n=>{
        const b = document.createElement('button'); b.textContent = time ? n+' '+t('goal_unit_min') : String(n);
        b.onclick = ()=>{ s[key] = n; Store.save(); num.value = n; sync(); this.renderHome(); };
        seg.appendChild(b); return [n, b];
      });
      const sync = ()=>btns.forEach(([n,b])=>b.classList.toggle('active', s[key]===n));
      const apply = ()=>{ const v = Math.round(+num.value); if(num.value!=='' && Number.isFinite(v) && v>=1){ s[key] = Math.min(max, v); Store.save(); sync(); this.renderHome(); } };
      num.oninput = apply;
      num.onchange = ()=>{ apply(); num.value = s[key]; };
      sync();
      ctl.appendChild(seg); ctl.appendChild(num); ctl.appendChild(unit);
      row.appendChild(ctl); box.appendChild(row);
    }
    addSeg(t('goal_alert'), t('goal_alert_sub'), 'goalAlert', [{v:'discreet',l:t('goal_alert_discreet')},{v:'screen',l:t('goal_alert_screen')}]);
    addSeg(t('round_size'), '', 'roundSize', [{v:'short',l:t('round_short')},{v:'normal',l:t('round_normal')},{v:'long',l:t('round_long')}]);
    addSeg(t('order_mode'), t('order_mode_sub'), 'orderMode', [{v:'mixed',l:t('order_mixed')},{v:'block',l:t('order_block')}]);
    addSeg(t('challenge'), t('challenge_sub'), 'challenge', [{v:'gentle',l:t('challenge_gentle')},{v:'balanced',l:t('challenge_balanced')},{v:'intense',l:t('challenge_intense')}]);

    section('appearance', t('section_appearance'));
    addSeg(t('visual_theme'), '', 'visualTheme', [{v:'classic',l:t('visual_theme_classic')},{v:'minimal',l:t('visual_theme_minimal')}], ()=>this.applyTheme());
    addSeg(t('app_language'), '', 'appLang', [{v:'pt',l:'PT'},{v:'en',l:'EN'}], ()=>{
      applyI18N(); this.buildKeypad(); this.buildAppSettings(); this.renderHome(); this.renderTracks(); this.renderStats();
    });
    addSelect(t('theme'), 'theme', [{v:'dark',l:t('theme_dark')},{v:'light',l:t('theme_light')},{v:'auto',l:t('theme_auto')}], ()=>this.applyTheme());
    addSeg(t('font_size'), '', 'fontScale', [{v:'0.9',l:'P'},{v:'1',l:'M'},{v:'1.15',l:'G'}], v=>{ document.documentElement.style.setProperty('--font-scale', v); s.fontScale = +v; });

    section('audio', t('section_audio'));
    addSwitch(t('vibration'), Haptics.supported()?t('vibration_sub'):t('vibration_unsupported'), 'vibration');
    addSwitch(t('sounds'), t('sounds_sub'), 'sounds');
    addSwitch(t('tts_label'), TTS.supported()?t('tts_sub'):t('tts_unsupported'), 'tts');
    if(TTS.supported()){
      const testRow = document.createElement('div'); testRow.className = 'row';
      testRow.innerHTML = `<div><div class="label">${t('test_voice')}</div><div class="sub">${t('test_voice_sub')}</div></div>`;
      const testBtn = document.createElement('button'); testBtn.className = 'pill-btn'; testBtn.textContent = t('listen');
      testBtn.onclick = ()=>{
        testBtn.textContent = '…'; testBtn.disabled = true;
        TTS.speak(spokenPhrase({op:'multiplicacao', a:7, b:8}, s.voiceLang), ()=>{ testBtn.textContent = t('listen'); testBtn.disabled = false; });
      };
      testRow.appendChild(testBtn); box.appendChild(testRow);
    }
    addSwitch(t('hide_during_tts'), t('hide_during_tts_sub'), 'hideDuringTts');
    addRange(t('voice_speed'), t('voice_speed_sub'), 'voiceRate', 0.5, 2.0, 0.1, v=>(+v).toFixed(1)+'x');
    addSelect(t('voice_lang'), 'voiceLang', [{v:'pt-BR',l:'Português (BR)'},{v:'en-US',l:'English (US)'}]);

    section('training', t('section_training'));
    addSwitch(t('confirm_before_accept'), t('confirm_before_accept_sub'), 'confirmBeforeAccept');
    addSwitch(t('stop_clock'), t('stop_clock_sub'), 'stopClockOnFirstKey');
    addSwitch(t('warmup'), t('warmup_sub'), 'warmupEnabled', ()=>this.buildAppSettings());
    if(s.warmupEnabled){
      addRange(t('warmup_count'), t('warmup_count_sub'), 'warmupItems', WARMUP_ITEMS_MIN, WARMUP_ITEMS_MAX, 1, v=>v+' '+t('items_word'));
    }
    addSwitch(t('mastery_flash'), t('mastery_flash_sub'), 'masteryFlash', ()=>this.buildAppSettings());
    if(s.masteryFlash){
      const fr = document.createElement('div'); fr.className = 'row'; fr.style.flexDirection = 'column'; fr.style.alignItems = 'stretch';
      fr.innerHTML = `<div><div class="label">${t('flash_tracks')}</div><div class="sub">${t('flash_tracks_sub')}</div></div>`;
      const chips = document.createElement('div'); chips.className = 'flash-chips';
      FLASH_TRACKS.forEach(k=>{
        const b = document.createElement('button'); b.className = 'fchip'+(s.flashTracks.includes(k)?' active':'');
        b.style.setProperty('--c', TRACKS[k].color);
        b.innerHTML = `<span>${esc(TRACKS[k].sym)}</span>${esc(trackLabel(k))}`;
        b.onclick = ()=>{
          s.flashTracks = s.flashTracks.includes(k) ? s.flashTracks.filter(x=>x!==k) : FLASH_TRACKS.filter(x=>s.flashTracks.includes(x)||x===k);
          Store.save(); b.classList.toggle('active', s.flashTracks.includes(k));
        };
        chips.appendChild(b);
      });
      fr.appendChild(chips); box.appendChild(fr);
    }
    addSwitch(t('focus_mode'), t('focus_mode_sub'), 'focusMode');
    addRange(t('gap_time'), t('gap_time_sub'), 'gapMs', 100, 1200, 50, v=>v+' ms');
    addRange(t('correct_show'), t('correct_show_sub'), 'correctAnswerShowMs', 500, 2000, 50, v=>v+' ms');

    section('data', t('section_data'));
    addSwitch(t('export_reminder'), t('export_reminder_sub'), 'exportReminder', ()=>{ this.buildAppSettings(); this.renderExportNotice(); });
    if(s.exportReminder){
      const re = document.createElement('div'); re.className = 'row'; re.style.flexDirection = 'column'; re.style.alignItems = 'stretch';
      const top = document.createElement('div'); top.style.display = 'flex'; top.style.justifyContent = 'space-between'; top.style.alignItems = 'center'; top.style.gap = '10px';
      top.innerHTML = `<div class="label">${t('export_every')}</div>`;
      const num = document.createElement('input'); num.type = 'number'; num.inputMode = 'numeric'; num.min = EXPORT_EVERY_MIN; num.max = EXPORT_EVERY_MAX; num.step = 10; num.value = s.exportEvery; num.style.width = '92px';
      const apply = ()=>{ const v = Math.round(+num.value); if(Number.isFinite(v) && v>=EXPORT_EVERY_MIN){ s.exportEvery = Math.min(EXPORT_EVERY_MAX, v); Store.save(); this.renderExportProgress(); this.renderExportNotice(); } };
      num.oninput = apply;
      num.onchange = ()=>{ apply(); num.value = s.exportEvery; };
      top.appendChild(num);
      const prog = document.createElement('div'); prog.className = 'sub'; prog.id = 'exportProgress'; prog.style.marginTop = '6px';
      re.appendChild(top); re.appendChild(prog); box.appendChild(re);
      this.renderExportProgress();
    }
    const rowExp = document.createElement('div'); rowExp.className = 'row';
    rowExp.innerHTML = `<div><div class="label">${t('export_data')}</div><div class="sub">${t('export_data_sub')}</div></div>`;
    const btnGroup = document.createElement('div'); btnGroup.style.display = 'flex'; btnGroup.style.gap = '6px';
    const bCsv = document.createElement('button'); bCsv.className = 'pill-btn'; bCsv.textContent = 'CSV ↓'; bCsv.onclick = ()=>Export.csv();
    const bJson = document.createElement('button'); bJson.className = 'pill-btn'; bJson.textContent = 'JSON ↓'; bJson.onclick = ()=>Export.json();
    btnGroup.appendChild(bCsv); btnGroup.appendChild(bJson); rowExp.appendChild(btnGroup); box.appendChild(rowExp);
    const rowAi = document.createElement('div'); rowAi.className = 'row';
    rowAi.innerHTML = `<div><div class="label">${t('ai_report')}</div><div class="sub">${t('ai_report_sub')}</div></div>`;
    const aiGroup = document.createElement('div'); aiGroup.style.display = 'flex'; aiGroup.style.gap = '6px';
    const bCopy = document.createElement('button'); bCopy.className = 'pill-btn'; bCopy.textContent = t('copy');
    bCopy.onclick = async ()=>{ const ok = await Export.aiReportCopy(); this.toast(ok ? t('copied') : t('copy_failed')); this.renderExportProgress(); this.renderExportNotice(); };
    const bMd = document.createElement('button'); bMd.className = 'pill-btn'; bMd.textContent = 'MD ↓'; bMd.onclick = ()=>{ Export.aiReportDownload(); this.renderExportProgress(); this.renderExportNotice(); };
    aiGroup.appendChild(bCopy); aiGroup.appendChild(bMd); rowAi.appendChild(aiGroup); box.appendChild(rowAi);
    const rowReset = document.createElement('div'); rowReset.style.padding = '14px 0';
    const bReset = document.createElement('button'); bReset.className = 'btn btn-danger'; bReset.textContent = t('erase_all');
    bReset.onclick = ()=>{
      if(confirm(t('confirm_reset'))){
        Store.reset(); this.openTrack = null; this.exportNoticeSnoozed = false; applyI18N(); this.applyTheme(); this.buildAppSettings();
        this.toast(t('data_erased')); this.renderHome(); this.renderTracks(); this.renderStats();
      }
    };
    rowReset.appendChild(bReset); box.appendChild(rowReset);
    document.documentElement.style.setProperty('--font-scale', s.fontScale);
  },
  applyTheme(){
    const s = Store.data.settings;
    const visualTheme = s.visualTheme==='minimal' ? 'minimal' : 'classic';
    let theme = visualTheme==='minimal' ? 'dark' : s.theme;
    if(theme==='auto') theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-visual-theme', visualTheme);
    document.querySelector('meta[name=theme-color]').setAttribute('content', visualTheme==='minimal' ? '#101013' : theme==='dark' ? '#0F172A' : '#F4F6FB');
  },

  /* ===================== CONFETE ===================== */
  celebrate(kind){
    try{
      if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const cv = $('confetti'); if(!cv) return;
      const W = cv.width = window.innerWidth, H = cv.height = window.innerHeight;
      const ctx = cv.getContext('2d'); if(!ctx) return;
      const colors = ['#4F46E5','#22C55E','#F59E0B','#EC4899','#06B6D4','#EAB308'];
      const n = kind==='goal' || kind==='player' ? 50 : 90;
      const ps = [];
      for(let i=0;i<n;i++) ps.push({x:W/2+(Math.random()-0.5)*W*0.4, y:H*0.35, vx:(Math.random()-0.5)*9, vy:-Math.random()*9-3,
        r:3+Math.random()*4, c:colors[i%colors.length], rot:Math.random()*6, vr:(Math.random()-0.5)*0.4});
      const t0 = performance.now();
      cv.classList.add('on');
      const step = now=>{
        const age = now-t0;
        ctx.clearRect(0,0,W,H);
        ps.forEach(p=>{ p.vy += 0.32; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
          ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.max(0, 1-age/1900);
          ctx.fillStyle = p.c; ctx.fillRect(-p.r,-p.r/2,p.r*2,p.r); ctx.restore(); });
        if(age<1900) requestAnimationFrame(step); else { ctx.clearRect(0,0,W,H); cv.classList.remove('on'); }
      };
      requestAnimationFrame(step);
    }catch(e){}
  }
};
