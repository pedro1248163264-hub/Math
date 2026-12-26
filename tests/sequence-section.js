/* ---------- 12. MODO SEQUÊNCIA: números que passam um a um, trilha própria, nada vaza para as trilhas ---------- */
// (Este arquivo é injetado por run-tests.js dentro do mesmo escopo da suíte: usa ok, sleep, freshStore etc.)
{
  freshStore();
  const N = SeqCore.count();

  // 12a. a escada em si
  ok(N===SEQ_LEVELS.length && N>=15, 'sequência: escada com vários níveis ('+N+')');
  let tableBad = 0;
  SEQ_LEVELS.forEach((L, i)=>{
    if(!(L.n>=3 && L.n<=15 && L.d>=1 && L.d<=3 && L.ms>=500 && L.ms<=3000)) tableBad++;
    if(!I18N.pt['seq_tip_'+L.tip] || !I18N.en['seq_tip_'+L.tip]) tableBad++;
    if(i>0){ const P = SEQ_LEVELS[i-1]; if(L.n===P.n && L.d===P.d && L.ms===P.ms && L.sub===P.sub) tableBad++; }   // nenhum nível repete o anterior
  });
  ok(tableBad===0, 'sequência: todo nível tem parâmetros plausíveis, dica nos dois idiomas e difere do anterior ('+tableBad+' problemas)');
  ok(SEQ_LEVELS[0].n<=SEQ_LEVELS[N-1].n && SEQ_LEVELS[0].d<=SEQ_LEVELS[N-1].d && SEQ_LEVELS[0].ms>SEQ_LEVELS[N-1].ms, 'sequência: o último nível tem mais números, mais dígitos e menos tempo que o primeiro');
  ok(SeqCore.clampLevel(0)===1 && SeqCore.clampLevel(999)===N && SeqCore.clampLevel('x')===1, 'sequência: nível fora da escada é limitado');
  for(const L of [1, N]){ const fp = SeqCore.flashPlan(L); ok(fp.showMs===SEQ_LEVELS[L-1].ms && fp.gapMs>=60 && fp.gapMs<=140, 'sequência: ritmo do nível '+L+' (mostra '+fp.showMs+' ms, respiro '+fp.gapMs+' ms)'); }

  // 12b. gerador: toda sequência de todo nível obedece às regras
  let genBad = 0; const genSamples = [];
  for(let L=1; L<=N; L++){
    const def = SEQ_LEVELS[L-1], lo = def.d===1 ? 1 : Math.pow(10, def.d-1), hi = Math.pow(10, def.d)-1;
    let withSub = 0;
    for(let i=0; i<500; i++){
      const q = SeqCore.generate(L), tag = 'L'+L+' '+SeqCore.text(q.terms), bad = msg=>{ genBad++; if(genSamples.length<6) genSamples.push(tag+': '+msg); };
      if(q.terms.length!==def.n) bad('quantidade '+q.terms.length);
      let run = 0, subs = 0;
      q.terms.forEach((x, j)=>{
        if(x.v<lo || x.v>hi || !Number.isInteger(x.v)) bad('número fora de '+def.d+' dígito(s): '+x.v);
        if(j===0 && x.s!==1) bad('1º número subtraído');
        if(x.s!==1 && x.s!==-1) bad('sinal inválido');
        if(j>0 && x.v===q.terms[j-1].v) bad('números iguais em seguida');
        run += x.s*x.v; if(run<0) bad('total corrente negativo'); if(x.s<0) subs++;
      });
      if(run!==q.answer || SeqCore.sum(q.terms)!==q.answer) bad('resposta '+q.answer+' ≠ soma '+run);
      if(!(q.answer>0)) bad('resposta não positiva');
      if(!def.sub && subs>0) bad('subtração em nível só de soma');
      if(def.sub && subs===0) bad('nível com subtração sem nenhuma');
      if(subs>0) withSub++;
    }
    if(def.sub && withSub!==500) genBad++;
  }
  ok(genBad===0, 'sequência: gerador respeita dígitos, sinais, total nunca negativo e resposta exata ('+genBad+' problemas) '+genSamples.join(' | '));
  // variedade e reprodutibilidade com um sorteador injetado
  { const set = new Set(); for(let i=0;i<200;i++) set.add(SeqCore.generate(10).terms.map(x=>x.v).join(',')); ok(set.size>=190, 'sequência: variedade ('+set.size+' distintas em 200)'); }
  { const mk = seed=>()=>{ seed = (seed*1664525+1013904223)>>>0; return seed/4294967296; };
    ok(JSON.stringify(SeqCore.generate(12, mk(7)))===JSON.stringify(SeqCore.generate(12, mk(7))), 'sequência: mesmo sorteador injetado, mesma sequência'); }
  { const q = {terms:[{v:47,s:1},{v:23,s:1},{v:18,s:-1}]};
    ok(SeqCore.text(q.terms)==='47 + 23 − 18' && SeqCore.sum(q.terms)===52, 'sequência: texto da revisão e soma');
    ok(SeqCore.spoken({v:47,s:1}, true, 'pt-BR')==='47' && SeqCore.spoken({v:18,s:-1}, false, 'pt-BR')==='menos 18' && SeqCore.spoken({v:18,s:-1}, false, 'en-US')==='minus 18' && SeqCore.spoken({v:23,s:1}, false, 'pt-BR')==='23', 'sequência: fala (soma só diz o número; subtração diz menos/minus)'); }

  // 12c. estrelas, desbloqueio e registro
  ok(SeqCore.starsFor(6)===0 && SeqCore.starsFor(SEQ_PASS)===1 && SeqCore.starsFor(SEQ_ROUND_SIZE-2)===1 && SeqCore.starsFor(SEQ_ROUND_SIZE-1)===2 && SeqCore.starsFor(SEQ_ROUND_SIZE)===3 && SeqCore.starsFor(0)===0, 'sequência: 7–8 acertos = 1★, 9 = 2★, 10 = 3★, menos de 7 = reprovado');
  freshStore(); let saves = 0; Store.save = ()=>{ saves++; };
  ok(SeqCore.unlockedUpTo()===1 && SeqCore.isUnlocked(1) && !SeqCore.isUnlocked(2) && SeqCore.totalStars()===0 && !SeqCore.hasPlayed() && !SeqCore.completed(), 'sequência: começa só com o nível 1 aberto');
  ok(SeqCore.record(2, 10)===null && SeqCore.state().rounds===0, 'sequência: nível bloqueado não registra');
  let r = SeqCore.record(1, 6);
  ok(r && !r.pass && r.stars===0 && r.missing===1 && r.unlocked===0 && !r.newBest && !r.firstPass && SeqCore.unlockedUpTo()===1, 'sequência: 6 de 10 não passa, não abre nada e diz quanto faltou');
  ok(SeqCore.info(1).plays===1 && SeqCore.info(1).passes===0 && SeqCore.info(1).best===6 && SeqCore.state().rounds===1, 'sequência: rodada reprovada conta como tentativa e guarda o melhor');
  r = SeqCore.record(1, 7);
  ok(r.pass && r.stars===1 && r.firstPass && r.unlocked===2 && r.newBest && SeqCore.unlockedUpTo()===2 && SeqCore.isUnlocked(2), 'sequência: 7 de 10 passa, dá 1★ e abre o nível 2');
  r = SeqCore.record(1, 5);
  ok(SeqCore.stars(1)===1 && SeqCore.info(1).best===7 && !r.pass && SeqCore.unlockedUpTo()===2, 'sequência: rodada pior nunca tira estrela, recorde nem nível aberto');
  r = SeqCore.record(1, 10);
  ok(SeqCore.stars(1)===3 && r.stars===3 && r.newBest && !r.firstPass && r.unlocked===0, 'sequência: refazer melhora para 3★ sem "abrir" de novo');
  r = SeqCore.record(1, 10);
  ok(!r.newBest && SeqCore.info(1).plays===5 && SeqCore.info(1).passes===3, 'sequência: repetir o recorde não é novo recorde; contadores certos');
  ok(saves===5, 'sequência: salva a cada rodada registrada ('+saves+')');
  // desbloqueio é sequencial: estrela solta mais à frente não abre nada
  freshStore(); Store.save = ()=>{};
  Store.data.seq.levels[5] = {s:3, b:10, p:1, w:1, t:1};
  ok(SeqCore.unlockedUpTo()===1, 'sequência: estrela num nível alto não pula os anteriores');
  for(let l=1; l<=N; l++){ Store.data.seq.levels[l] = {s:1, b:7, p:1, w:1, t:1}; }
  ok(SeqCore.unlockedUpTo()===N && SeqCore.completed() && SeqCore.totalStars()===N, 'sequência: todos com 1★ = trilha concluída, tudo aberto');
  freshStore(); Store.save = ()=>{};
  for(let l=1; l<N; l++) Store.data.seq.levels[l] = {s:1, b:7, p:1, w:1, t:1};
  ok(SeqCore.unlockedUpTo()===N, 'sequência: passar o penúltimo abre o último');
  r = SeqCore.record(N, 8);
  ok(r.finished && r.pass && SeqCore.completed() && r.unlocked===0, 'sequência: passar o último nível conclui a trilha (sem nível novo)');
  r = SeqCore.record(N, 9); ok(!r.finished, 'sequência: "concluiu" só na primeira aprovação do último nível');

  // 12d. armazenamento: padrão, saneamento, ida e volta
  ok(JSON.stringify(Store.normalize({}).seq)===JSON.stringify({levels:{}, rounds:0, audio:false}), 'armazenamento: sem dados de sequência = padrão');
  { const z = Store.normalize({seq:{levels:{'1':{s:9,b:99,p:3,w:50,t:'zz'}, '0':{s:1}, '999':{s:1}, 'x':{s:1}, '2':null, '3':'x', '4':{s:-3,b:-1,p:-2,w:2,t:-5}, '5':{s:2.4,b:6.6,p:4,w:2,t:123}}, rounds:-8, audio:'sim'}}).seq;
    ok(z.levels[1].s===3 && z.levels[1].b===SEQ_ROUND_SIZE && z.levels[1].w===3 && z.levels[1].t===0, 'armazenamento: estrelas ≤ 3, melhor ≤ '+SEQ_ROUND_SIZE+', aprovações ≤ rodadas, data inválida vira 0');
    ok(!z.levels[0] && !z.levels[999] && !z.levels.x && !z.levels[2] && !z.levels[3], 'armazenamento: níveis inexistentes e lixo são descartados');
    ok(z.levels[4].s===0 && z.levels[4].b===0 && z.levels[4].p===0 && z.levels[4].w===0 && z.levels[4].t===0, 'armazenamento: números negativos viram 0');
    ok(z.levels[5].s===2 && z.levels[5].b===7 && z.levels[5].p===4 && z.levels[5].w===2 && z.levels[5].t===123, 'armazenamento: fracionários arredondam, valores bons ficam');
    ok(z.rounds===0 && z.audio===true, 'armazenamento: rodadas nunca negativas; audio vira booleano'); }
  ok(JSON.stringify(Store.normalize({seq:'lixo'}).seq)===JSON.stringify(Store.normalize({}).seq) && JSON.stringify(Store.normalize({seq:[1,2]}).seq.levels)==='{}', 'armazenamento: seq que não é objeto volta ao padrão');
  { freshStore(); Store.save = ()=>{}; SeqCore.record(1, 9); SeqCore.setAudio(true);
    const again = Store.normalize(JSON.parse(JSON.stringify(Store.data)));
    ok(JSON.stringify(again.seq)===JSON.stringify(Store.data.seq) && again.seq.levels[1].s===2 && again.seq.audio===true, 'armazenamento: salvar e carregar mantém o progresso do modo sequência');
  }
  { // recarregar via Store.load: dados antigos (sem seq) continuam abrindo
    localStorage._data = {}; localStorage.setItem(DB_KEY, JSON.stringify({settings:{appLang:'pt'}, player:{xp:5}}));
    Store.load(); ok(Store.data.seq && Store.data.seq.rounds===0 && Store.data.player.xp===5, 'armazenamento: banco salvo antes do modo sequência carrega normalmente'); }

  // 12e. relatório para IA: só aparece depois de jogar e nunca traz NaN/undefined
  freshStore(); Store.save = ()=>{};
  ok(Export.aiReport().indexOf('Modo sequência')<0, 'relatório para IA: sem jogar, a seção do modo sequência não aparece');
  SeqCore.record(1, 8); SeqCore.record(2, 9);
  { const rep = Export.aiReport();
    ok(rep.indexOf('## Modo sequência')>=0 && rep.indexOf('Liberado até o nível 3')>=0 && /\| 1 \| 3 × 1 \| 1600 \| não \| 1 \| 8\/10 \| 1\/1 \|/.test(rep), 'relatório para IA: traz progresso e tabela por nível');
    ok(!rep.includes('NaN') && !rep.includes('undefined') && !rep.includes('Infinity'), 'relatório para IA com sequência: sem NaN/undefined'); }

  // 12f. independência: registrar rodadas não toca em nada das trilhas
  freshStore(); Store.save = ()=>{}; placeAll(3, 0.5);
  Store.data.player.xp = 321; Store.data.player.items = 99;
  { const strip = d=>{ const c = JSON.parse(JSON.stringify(d)); delete c.seq; return JSON.stringify(c); };
    const before = strip(Store.data), tracksBefore = JSON.stringify(Store.data.tracks);
    SeqCore.record(1, 10); SeqCore.record(2, 7); SeqCore.record(3, 3); SeqCore.setAudio(true);
    ok(strip(Store.data)===before && JSON.stringify(Store.data.tracks)===tracksBefore, 'sequência: registrar rodadas só muda Store.data.seq (XP, trilhas, histórico, log, meta, sequência de dias intactos)');
    ok(Progress.day().items===0 && Progress.todayMs()===0, 'sequência: registrar rodada não soma contas nem tempo');
    { Store.data.settings.goalMode = 'time'; Store.data.settings.dailyGoalMinutes = 1;
      const xp = Store.data.player.xp;
      SequenceMode.active = true; SequenceMode.phase = 'showing'; SequenceMode.clockLast = 0;
      for(let n=1;n<=30;n++) SequenceMode._clockTick(n*2000);
      ok(Progress.todayMs()===60000 && Progress.day().goalHit && Store.data.player.xp===xp+DAILY_GOAL_XP && SequenceMode.goalPending, 'sequência: o tempo conta para a meta diária, com bônus único');
      SequenceMode.phase = 'answering'; SequenceMode.lastActivity = 0; SequenceMode._clockTick(SEQ_IDLE_MS*3);
      ok(Progress.todayMs()===60000, 'sequência: parado há muito tempo não conta');
      SequenceMode.active = false; SequenceMode.phase = 'idle'; SequenceMode.goalPending = false; }
    // e o sorteador de trilhas não conhece o modo
    ok(!TRACK_ORDER.includes('sequencia') && !Engine.activeKeys().includes('sequencia') && Object.keys(TRACKS).every(k=>k!=='sequencia'), 'sequência: não é uma trilha — não entra no sorteador'); }

  // 12g. a rodada de verdade (com a interface "muda" e fake DOM com registro dos elementos)
  {
    freshStore({settings:{activeTracks:['soma']}}); Store.data.settings.gapMs = 0; Store.data.settings.confirmBeforeAccept = true; Store.data.settings.tts = false;
    let saveCount = 0; Store.save = ()=>{ saveCount++; };
    const els = {};
    const mkFake = ()=>({classList:{_s:new Set(), add(...c){ c.forEach(x=>this._s.add(x)); }, remove(...c){ c.forEach(x=>this._s.delete(x)); }, toggle(c, on){ (on===undefined ? !this._s.has(c) : on) ? this._s.add(c) : this._s.delete(c); }, contains(c){ return this._s.has(c); }},
      style:{setProperty(){}}, dataset:{}, textContent:'', innerHTML:'', onclick:null, disabled:false, className:'', appendChild(){}, append(){}, replaceChildren(){}, setAttribute(){}, focus(){}});
    const realGet = document.getElementById, realAll = document.querySelectorAll, realAdd = document.addEventListener;
    document.getElementById = id=>els[id] || (els[id] = mkFake());
    document.querySelectorAll = ()=>[];
    const handlers = {}; document.addEventListener = (ev, fn)=>{ handlers[ev] = fn; };
    const uiBackup = Object.assign({}, UI), smBackup = {later:SequenceMode.later, renderNumber:SequenceMode.renderNumber, renderText:SequenceMode.renderText, renderDots:SequenceMode.renderDots, askAnswer:SequenceMode.askAnswer};
    const noop = ()=>{}; const shown = [], toasts = [], flashed = [], delays = []; let curShown = [], allShown = [], recaps = [], celebrated = 0;
    Object.assign(UI, {resetTraining:noop, showScreen:n=>shown.push(n), clearAnswerFeedback:noop, showHint:noop, updateAnswerDisplay:noop, setKeypadMode:noop, setMasteryBlur:noop,
      pushPulse:noop, flashAnswer:c=>flashed.push(c), toast:m=>toasts.push(m), celebrate:()=>{ celebrated++; }, hideOverlays:()=>{ UI.overlayAction = null; }, setTab:noop, renderHome:noop});
    // o tempo é simulado: cada espera vira um setTimeout(0) e o valor pedido fica registrado
    SequenceMode.later = function(ms, fn){ delays.push(ms); return setTimeout(fn, 0); };
    SequenceMode.renderNumber = function(term){ curShown.push(term); };
    SequenceMode.renderText = function(cls, text){ if(cls==='seq-recap') recaps.push(text); };
    const waitPhase = async (ph, max=400)=>{ for(let g=0; g<max && SequenceMode.phase!==ph; g++) await sleep(1); return SequenceMode.phase===ph; };
    const typeAnswer = txt=>{ String(txt).split('').forEach(ch=>SequenceMode.submitDigit(ch)); };
    const snapAll = ()=>{ const c = JSON.parse(JSON.stringify(Store.data)); delete c.seq; delete c.dayTimer; return JSON.stringify(c); };
    const snap0 = snapAll();

    // tela de escolha
    SequenceMode.open();
    ok(shown[shown.length-1]==='seq' && SequenceMode.sel===1, 'sequência: abre a tela da trilha no nível em que a pessoa está');
    ok(els.seqStart.disabled===false && els.seqStart.textContent===t('seq_start'), 'sequência: nível 1 pode começar');
    SequenceMode.sel = 5; SequenceMode.renderSetup();
    ok(els.seqStart.disabled===true && els.seqStart.textContent===t('seq_start_locked') && els.seqRecord.textContent===tf('seq_locked',{l:4}), 'sequência: nível bloqueado não começa e diz qual nível passar antes');
    SequenceMode.sel = 1; SequenceMode.start();   // nível bloqueado/aberto: este está aberto
    SequenceMode.exit();
    SequenceMode.sel = 5; const act0 = SequenceMode.active; SequenceMode.start(); ok(SequenceMode.active===act0 && !SequenceMode.active, 'sequência: tentar começar nível bloqueado não faz nada');
    for(const lang of ['pt','en']){
      Store.data.settings.appLang = lang;
      let bad = 0;
      for(let l=1; l<=N; l++){ SequenceMode.sel = l; SequenceMode.renderSetup(); ['seqIntro','seqProgress','seqLevelName','seqLevelDesc','seqLevelTip','seqRecord'].forEach(id=>{ const x = els[id].textContent; if(!x || /undefined|NaN|\{|\}/.test(x)) bad++; }); }
      ok(bad===0, 'sequência: textos da tela de escolha completos em '+lang+' ('+bad+' ruins)');
    }
    Store.data.settings.appLang = 'pt';
    SequenceMode.renderEntry(); ok(els.seqEntryNote.textContent===t('seq_entry_new'), 'sequência: botão da tela inicial convida a começar no nível 1');

    // rodada completa no nível 1: 8 acertos e 2 erros → 1★ e abre o nível 2
    SequenceMode.sel = 1; delays.length = 0; shown.length = 0; Store.data.seq.audio = false;
    SequenceMode.start();
    ok(SequenceMode.active && UI.ctl()===SequenceMode && !Session.active && !FreeMode.active && shown.includes('training'), 'sequência: rodada ativa e o teclado vai para ela');
    ok(typeof UI.overlayAction==='function', 'sequência: começa com a introdução do nível (Vamos!)');
    curShown = [];
    UI.overlayAction();     // "Vamos!"
    const results = []; let order = true, timing = true, ansBad = 0;
    for(let i=0; i<SEQ_ROUND_SIZE; i++){
      const got = await waitPhase('answering');
      if(!got){ ansBad++; break; }
      const q = SequenceMode.cur;
      if(JSON.stringify(curShown)!==JSON.stringify(q.terms)) order = false;           // todos os números, na ordem, um de cada vez
      // enquanto os números passam, o teclado não aceita nada; agora aceita
      const win = (i!==3 && i!==7);
      typeAnswer(win ? q.answer : q.answer+1);
      if(SequenceMode.typed.length===0) ansBad++;
      SequenceMode.evaluate();
      results.push(win);
      if(!win){
        if(!SequenceMode.awaitingNext) ansBad++;
        typeAnswer('1'); if(SequenceMode.typed.length>String(q.answer+1).length) ansBad++;   // ignora dígitos enquanto espera
        if(recaps[recaps.length-1]!==SeqCore.text(q.terms)) ansBad++;                       // mostra a sequência inteira para conferir
        SequenceMode.evaluate();            // ✓ depois do erro leva à próxima
      }
      curShown = [];                        // a próxima sequência (se houver) começa a ser registrada do zero
      await sleep(2);
    }
    allShown = curShown;
    ok(order && ansBad===0, 'sequência: cada sequência mostra os números na ordem e a resposta é conferida ('+ansBad+' problemas)');
    ok(flashed.filter(Boolean).length===8 && flashed.filter(x=>!x).length===2, 'sequência: 8 acertos e 2 erros sinalizados');
    ok(SequenceMode.phase==='result' && !!UI.overlayAction, 'sequência: ao fim das 10 aparece o resultado');
    ok(els.resTitle.textContent===t('seq_result_pass') && els.resLine.textContent===tf('seq_result_line',{c:8, n:SEQ_ROUND_SIZE}) && els.resNote.textContent===tf('seq_note_unlock',{l:2}), 'sequência: resultado mostra aprovação, 8 de 10 e "nível 2 liberado" ("'+els.resTitle.textContent+' / '+els.resNote.textContent+'")');
    ok(Store.data.seq.levels[1] && Store.data.seq.levels[1].s===1 && Store.data.seq.levels[1].b===8 && Store.data.seq.rounds===1 && SeqCore.unlockedUpTo()===2, 'sequência: rodada gravada (1★, melhor 8, nível 2 aberto)');
    ok(saveCount>=1, 'sequência: gravou o progresso (e o relógio do dia) ('+saveCount+')');
    ok(celebrated===1, 'sequência: comemora a aprovação');
    // ritmo: o tempo de cada número é o do nível, com o respiro do plano
    const plan = SeqCore.flashPlan(1);
    ok(delays.includes(plan.showMs) && delays.includes(plan.gapMs) && delays.includes(SEQ_READY_MS), 'sequência: usa os tempos do nível ('+plan.showMs+' ms mostrando, '+plan.gapMs+' ms de respiro, '+SEQ_READY_MS+' ms de "prepare-se")');
    ok(delays.filter(d=>d===plan.showMs).length===SEQ_ROUND_SIZE*SEQ_LEVELS[0].n, 'sequência: cada número fica na tela uma vez ('+delays.filter(d=>d===plan.showMs).length+' exibições)');
    UI.overlayAction();     // "Continuar" no resultado
    ok(!SequenceMode.active && UI.ctl()===Session && shown[shown.length-1]==='seq' && SequenceMode.sel===2, 'sequência: continuar volta à trilha já no nível recém-aberto');
    ok(snapAll()===snap0, 'sequência: a rodada inteira não alterou nada fora de Store.data.seq (XP, trilhas, histórico, log, meta)');
    ok(Progress.day().items===0 && SequenceMode.clockHandle===null && Session.clockHandle===null && Session.itemTimeoutHandle===null, 'sequência: sem contar contas, relógio parado no fim e sem tempo limite de resposta');

    // sair no meio não grava
    { const rounds0 = Store.data.seq.rounds, json0 = JSON.stringify(Store.data.seq); saveCount = 0; toasts.length = 0;
      SequenceMode.sel = 2; SequenceMode.start(); UI.overlayAction();
      await waitPhase('answering'); typeAnswer(SequenceMode.cur.answer); SequenceMode.evaluate(); await sleep(3);
      SequenceMode.exit();
      ok(!SequenceMode.active && Store.data.seq.rounds===rounds0 && JSON.stringify(Store.data.seq)===json0 && saveCount===1, 'sequência: sair no meio não grava progresso, só o tempo treinado');
      ok(toasts.includes(t('seq_exit_toast')) && UI.ctl()===Session, 'sequência: avisa que nada foi salvo e devolve o teclado');
      await sleep(15); ok(SequenceMode.phase==='idle' && SequenceMode.timers.length===0, 'sequência: sair cancela os temporizadores'); }

    // trocar de app no meio da exibição: a sequência recomeça (a mesma), sem contar nada
    { SequenceMode.bind();
      const timerStub = SequenceMode.later;
      SequenceMode.later = function(ms, fn){ delays.push(ms); return 0; };      // congela a rodada em "prepare-se" (determinístico)
      SequenceMode.sel = 2; SequenceMode.start(); UI.overlayAction();
      const same = SequenceMode.cur, idx0 = SequenceMode.round.idx; toasts.length = 0;
      ok(SequenceMode.phase==='ready' && !!same, 'sequência: (preparo do teste) rodada parada em "prepare-se"');
      document.hidden = true; handlers.visibilitychange(); document.hidden = false;
      ok(SequenceMode.restartPending===true, 'sequência: esconder o app durante a exibição cancela a sequência');
      handlers.visibilitychange();
      ok(toasts.includes(t('seq_replay_toast')) && SequenceMode.cur===same && SequenceMode.round.idx===idx0 && SequenceMode.phase==='ready', 'sequência: ao voltar, repete a MESMA sequência sem gastar tentativa');
      SequenceMode.later = timerStub; curShown = []; SequenceMode.prepare();
      await waitPhase('answering'); ok(JSON.stringify(curShown)===JSON.stringify(same.terms), 'sequência: a repetição mostra todos os números de novo, na ordem');
      // esconder o app durante a PERGUNTA não cancela nada
      document.hidden = true; handlers.visibilitychange(); document.hidden = false; handlers.visibilitychange();
      ok(SequenceMode.phase==='answering' && SequenceMode.restartPending===false, 'sequência: esconder o app durante a pergunta não mexe na rodada');
      SequenceMode.exit(); }

    // modo áudio: os números são falados (nada na tela) e a subtração diz "menos"
    { const ttsBackup = {supported:TTS.supported, speak:TTS.speak}; const spoken = [];
      TTS.supported = ()=>true; TTS.speak = (text, cb)=>{ spoken.push(text); setTimeout(cb, 0); };
      for(let l=1; l<=8; l++) Store.data.seq.levels[l] = Store.data.seq.levels[l] || {s:1, b:7, p:1, w:1, t:1};
      Store.data.seq.audio = true; SequenceMode.sel = 9; delays.length = 0; curShown = [];
      let dots = 0; SequenceMode.renderDots = ()=>{ dots++; };
      SequenceMode.start(); UI.overlayAction();
      ok(SequenceMode.round.audio===true, 'sequência: rodada em modo áudio');
      await waitPhase('answering');
      const q = SequenceMode.cur, lang = Store.data.settings.voiceLang;
      ok(JSON.stringify(spoken)===JSON.stringify(q.terms.map((x, i)=>SeqCore.spoken(x, i===0, lang))), 'sequência: no áudio cada número é falado uma vez, na ordem ('+spoken.join(' | ')+')');
      ok(curShown.length===0 && dots===q.terms.length, 'sequência: no áudio os números não aparecem na tela (só os pontos de progresso)');
      ok(!delays.includes(SEQ_LEVELS[8].ms), 'sequência: no áudio o ritmo é o da voz, não o tempo em tela');
      SequenceMode.exit();
      TTS.supported = ()=>false; Store.data.seq.audio = true; SequenceMode.sel = 1; SequenceMode.start();
      ok(SequenceMode.round.audio===false, 'sequência: sem voz no aparelho, cai para o modo visual');
      SequenceMode.exit(); TTS.supported = ttsBackup.supported; TTS.speak = ttsBackup.speak; }

    // o que a rodada deixa na tela de treino: sinal de menos nos números subtraídos
    { let wrapCls = '', child = null; const realCreate = document.createElement, realText = document.createTextNode;
      document.createElement = ()=>{ const el = mkFake(); el.appendChild = c=>{ el.kids = (el.kids||[]).concat([c]); }; return el; };
      document.createTextNode = s=>({text:String(s)});
      SequenceMode.renderNumber = smBackup.renderNumber;
      els.equationText = mkFake(); let captured = null; els.equationText.replaceChildren = (...k)=>{ captured = k; };
      SequenceMode.renderNumber({v:47, s:1});
      ok(captured && captured[0].className==='seq-num' && captured[0].kids.length===1 && captured[0].kids[0].text==='47', 'sequência: número somado aparece sozinho');
      SequenceMode.renderNumber({v:18, s:-1});
      ok(captured[0].className==='seq-num minus' && captured[0].kids.length===2 && captured[0].kids[0].textContent==='−' && captured[0].kids[1].text==='18', 'sequência: número subtraído aparece com o sinal de menos');
      document.createElement = realCreate; if(realText) document.createTextNode = realText; else delete document.createTextNode; }

    // limpeza
    Object.keys(uiBackup).forEach(k=>{ UI[k] = uiBackup[k]; });
    Object.keys(smBackup).forEach(k=>{ SequenceMode[k] = smBackup[k]; });
    document.getElementById = realGet; document.querySelectorAll = realAll; document.addEventListener = realAdd; delete document.hidden;
  }
}
