/* =====================================================================
   assets/js/12-analytics.js — resumo de cada rodada e estatísticas agregadas
   do histórico (telas de resumo e de estatísticas).
   Depende de: 01-utils.js, 06-tracks.js, 07-storage.js, 08-speed-engine.js, 10-progress.js.
   Usado por: 11-session.js e 14-ui.js.
   ===================================================================== */

const Analytics = {
  axisTimeline(now=Date.now()){
    const all=Store.data.attemptHistory||[],out=[];
    for(let i=3;i>=0;i--){
      const from=now-(i+1)*7*ONE_DAY,to=now-i*7*ONE_DAY,rows=all.filter(x=>x.at>=from&&x.at<to),axes={};
      ['fluency','capacity'].forEach(axis=>{const axisRows=rows.filter(x=>x.axis===axis),valid=axisRows.filter(x=>x.errorType!=='motor-lapse');
        axes[axis]={n:valid.length,accuracy:valid.length?valid.filter(x=>x.correct).length/valid.length:null,
          cognitiveMedian:valid.length?U.median(valid.map(x=>x.cognitiveMs).filter(Number.isFinite)):null,
          totalMedian:valid.length?U.median(valid.map(x=>x.totalMs).filter(Number.isFinite)):null,
          motorMedian:axisRows.some(x=>Number.isFinite(x.motorMs))?U.median(axisRows.map(x=>x.motorMs).filter(Number.isFinite)):null,
          motorLapses:axisRows.filter(x=>x.errorType==='motor-lapse').length};
      });
      out.push({from,to,axes});
    }
    return out;
  },
  // Estatística de um conjunto de contas (lapsos de digitação não contam como erro).
  stats(recs){
    const valid = recs.filter(r=>!r.lapse);
    const correct = valid.filter(r=>r.correct);
    const times = correct.map(r=>r.ms);
    return {n:valid.length, correct:correct.length, accuracy:valid.length ? correct.length/valid.length : 0,
      targetRate:valid.length ? valid.filter(r=>r.zone==='fast').length/valid.length : 0,
      median:times.length ? U.median(times) : null, p90:times.length ? U.percentile(times,90) : null,
      avg:times.length ? U.mean(times) : null};
  },
  // Monta o resumo da rodada: {record (vai para o histórico), ...dados de exibição}.
  buildRoundSummary(records, ctx){
    // Aquecimento é fácil de propósito: não entra nas métricas da rodada (a não ser que seja tudo que existe).
    const core = records.filter(r=>!r.warm);
    const base = core.length ? core : records;
    const s = this.stats(base);
    const byAxis={};
    ['fluency','capacity'].forEach(axis=>{
      const rs=base.filter(r=>r.axis===axis), valid=rs.filter(r=>!r.lapse), correct=valid.filter(r=>r.correct);
      byAxis[axis]={n:valid.length,correct:correct.length,accuracy:valid.length?correct.length/valid.length:null,
        cognitiveMedian:correct.length?U.median(correct.map(r=>r.ms)):null,totalMedian:correct.some(r=>Number.isFinite(r.totalMs))?U.median(correct.map(r=>r.totalMs).filter(Number.isFinite)):null,
        motorMedian:correct.some(r=>Number.isFinite(r.motorMs))?U.median(correct.map(r=>r.motorMs).filter(Number.isFinite)):null};
    });
    const reviewCount=base.filter(r=>r.review&&!r.lapse).length, transferCount=base.filter(r=>r.transfer&&!r.lapse).length;
    const byTrack = {};
    [...new Set(base.map(r=>r.key))].forEach(k=>{
      const ts = this.stats(base.filter(r=>r.key===k));
      byTrack[k] = {n:ts.n, correct:ts.correct, accuracy:ts.accuracy, median:ts.median, targetRate:ts.targetRate};
    });
    // Lapsos de digitação ficam fora da conta; se sobrar pouca amostra, não dá 2–3★ (sobra 1★ por concluir).
    const enough = s.n >= Math.ceil(base.length*0.5);
    const stars = ctx.completed ? (enough ? Progress.roundStars(s.accuracy, s.targetRate) : 1) : 0;
    const motor = records.filter(r=>r.motorMs>0).map(r=>r.motorMs);
    const record = {id:U.uid(), date:Date.now(), completed:!!ctx.completed, total:records.length,
      accuracy:s.accuracy, avgTime:s.avg||0, median:s.median||0, p90:s.p90||0, motorAvg:motor.length?U.mean(motor):0,
      targetRate:s.targetRate, xp:ctx.xp, stars, bestCombo:ctx.bestCombo, tracks:ctx.tracks, byTrack,byAxis,reviewCount,transferCount};
    const player = Progress.levelInfo(Store.data.player.xp);
    // maior evolução: trilha cuja mediana desta rodada ficou mais abaixo da média histórica dela
    let evolution = null;
    Object.keys(byTrack).forEach(k=>{
      const cur = byTrack[k].median; if(!cur || byTrack[k].n<4) return;
      const prev = this.historicalMedian(k);
      if(prev && prev>cur){ const d = (prev-cur)/prev; if(!evolution || d>evolution.frac) evolution = {key:k, prev, cur, frac:d}; }
    });
    // ponto de atenção: trilha com menor taxa "dentro da meta" (mín. 4 contas)
    let focus = null;
    Object.keys(byTrack).forEach(k=>{
      const b = byTrack[k]; if(b.n<4) return;
      const score = b.accuracy*0.6 + b.targetRate*0.4;
      if(!focus || score<focus.score) focus = {key:k, score, median:b.median, accuracy:b.accuracy, targetRate:b.targetRate};
    });
    const day = Progress.day();
    return {record, completed:!!ctx.completed, total:records.length, correct:s.correct, accuracy:s.accuracy, targetRate:s.targetRate,
      median:s.median, stars, xp:ctx.xp, roundBonus:ctx.roundBonus, bestCombo:ctx.bestCombo, events:ctx.events||[], tests:ctx.tests||[],byAxis,reviewCount,transferCount,
      placements:ctx.placements||[], byTrack, evolution, focus,
      player:{before:ctx.playerLevelBefore, now:player.level, info:player},
      goal:{mode:Progress.goalMode(), items:day.items, goal:Progress.goal(), ms:Progress.todayMs(), goalMs:Progress.goalMs(), hit:day.goalHit, justHit:!!ctx.goalJustHit},
      streak:Progress.currentStreak()};
  },
  historicalMedian(key){
    const v = Store.data.history.filter(h=>h.byTrack && h.byTrack[key] && h.byTrack[key].median && h.byTrack[key].n>=4).slice(-10).map(h=>h.byTrack[key].median);
    return v.length ? U.mean(v) : null;
  },
  // Agregados dos últimos N dias (ou de tudo se não houver nada no período).
  overall(days){
    const hist = Store.data.history;
    const from = Date.now() - (days||30)*ONE_DAY;
    const recent = hist.filter(h=>h.date>=from);
    const src = recent.length ? recent : hist;
    const w = src.reduce((a,h)=>a+(h.total||0), 0) || 1;
    // médias ponderadas pelo nº de contas de cada rodada
    const wavg = f => src.length ? src.reduce((a,h)=>a+(f(h)||0)*(h.total||0), 0)/w : null;
    return {rounds:src.length, recent:recent.length>0, accuracy:wavg(h=>h.accuracy), targetRate:wavg(h=>h.targetRate), avgTime:wavg(h=>h.avgTime)};
  },
  // Últimos N dias (do mais antigo ao mais novo) de contas por dia, para o gráfico de barras.
  dailySeries(n){
    const today = Progress.dayKey(), out = [];
    for(let i=n-1;i>=0;i--){
      const k = Progress.addDays(today, -i), e = Store.data.daily[k];
      out.push({key:k, items:e?e.items:0, xp:e?e.xp:0, hit:!!(e&&e.goalHit)});
    }
    return out;
  },
  // Mapa de habilidades de uma trilha: um item por level com os dois selos.
  //   Domínio  = estrelas (passou o level, como sempre foi).
  //   Fluência = Engine.fluState (velocidade corrigida pelo tamanho; 1,0 = na meta do level).
  // `reached` = level já conquistado ou em andamento (os de cima ainda não existem para a pessoa).
  fluView(key, now){
    const tr = Engine.track(key), n = Engine.levelCount(key);
    const levels = [];
    for(let l=1;l<=n;l++){
      const stars = tr.stars[l]||0, enabled = Engine.isLevelEnabled(tr, l);
      const current = tr.placed && !tr.done && l===tr.level;
      const reached = tr.placed && (stars>=1 || current || tr.done);
      const f = Engine.fluState(tr, l, now);
      levels.push({level:l, name:levelName(key,l), stars, enabled, current, reached, state:f.state, z:f.z, acc:f.acc, n:f.n, c:f.c,
        days:f.days, cooling:f.cooling});
    }
    const measured = levels.filter(x=>x.reached && x.enabled && ['fluent','way','slow'].includes(x.state));
    return {key, levels, reachedCount:levels.filter(x=>x.reached && x.enabled).length,
      measuredCount:measured.length, fluentCount:measured.filter(x=>x.state==='fluent').length};
  },
  // Visão de uma trilha para a UI (level, barra, estrelas, meta x mediana recente).
  trackView(key){
    const tr = Engine.track(key), n = Engine.levelCount(key);
    const off = tr.offTopics||[];
    const topics = trackTopics(key).map(tp=>({id:tp.id, name:pickLang(tp.name), levels:tp.levels.slice(),
      enabled:!off.includes(tp.id), stars:tp.levels.reduce((a,l)=>a+(tr.stars[l]||0),0),
      starsMax:tp.levels.length*3, passed:tp.levels.filter(l=>tr.stars[l]>=1).length}));
    const enabled = Engine.enabledLevels(tr);
    return {key, tr, n, level:tr.level, placed:tr.placed, done:tr.done, rank:tr.rank,
      bar:Engine.barFrac(tr), xp:Math.round(tr.xp), need:Engine.xpNeed(tr), testReady:tr.testReady,
      stars:Engine.starsTotal(tr), starsMax:Engine.starsMax(key), levelsPassed:Engine.levelsPassed(tr), enabledLevels:enabled,
      topics, enabledTopics:topics.filter(tp=>tp.enabled).length, topicCount:topics.length, offTopics:off.slice(),
      goalMs:Engine.goalMs(tr), limitSmall:Engine.limitMs(tr, tr.level, 'small'), limitBig:Engine.limitMs(tr, tr.level, 'big'),
      metaBig:Engine.goalMs(tr, tr.level, 'big'), medSmall:Engine.recentMedianSize(tr,'small'), medBig:Engine.recentMedianSize(tr,'big'), median:Engine.recentMedian(tr), accuracy:Engine.recentAccuracy(tr),
      active:Engine.activeKeys().includes(key)};
  }
};
