/* =====================================================================
   assets/js/08b-coach.js — Treinador (Coach): decide O QUE treinar em cada bloco
   (Esticar / Acelerar / Manter), nunca COMO resolver a conta.
   Usado por: 08-speed-engine.js (planRound) e 14-ui.js (card "Treinador" na Início).
   Depende de: 02-engine-constants.js (seção 10), 08-speed-engine.js (Engine.fluState etc).
   Ver a explicação dos três tipos e do foco em 02-engine-constants.js, seção 10.
   O treinador só ESCOLHE modo e level; as regras de cada modo (relógio, m, XP) estão no Engine.
   ===================================================================== */

const Coach = {
  focus(){ const f = Store.data.settings.coachFocus; return COACH_FOCUS.includes(f) ? f : 'auto'; },
  active(){ return this.focus()!=='off'; },

  // Contas de treino já feitas no level atual (janela recente): o level novo só vira candidato a medir velocidade depois de algumas.
  _practiced(tr, level){ return (tr.window||[]).filter(w=>w.level===level && !w.old && !w.lapse && w.kind==='practice').length; },

  // Candidatos de uma trilha: o melhor level para cada modo e o peso de cada um.
  // Pesos (modo auto): Esticar 1,0 (0 se a dívida de fluência travou a subida) · Acelerar 0,6–1,2 conforme o quanto o level
  // está lento (+0,5 se travou a subida) · Manter 0,5–0,8 se há level passado esfriando.
  analyze(key, now){
    const tr = Engine.track(key), t0 = now==null ? Date.now() : now;
    const debtLevels = Engine.fluDebtLevels(tr, t0), blocked = Engine.debtBlocked(tr);
    let sprint = null, keep = null;
    Engine.enabledLevels(tr).forEach(l=>{
      const passed = tr.stars[l]>=1, current = !tr.done && l===tr.level;
      if(!passed && !current) return;
      if(!tr.done && l>tr.level) return;
      const f = Engine.fluState(tr, l, t0);
      // Acelerar: level que se acerta mas está lento (ou ainda sem medida: aqui o Acelerar é o instrumento que mede)
      let w = f.state==='slow' ? 1.2 : f.state==='way' ? 0.8 : ((f.state==='measuring' || f.state==='none') && (passed || this._practiced(tr, l)>=15)) ? 0.6
        : (f.state==='fluent' && f.acc>=SPRINT_PRO_ACC && f.z>SPRINT_F_FLOOR+0.02) ? SPRINT_PRO_W : 0;   // degrau aberto: fluente ainda pode ir até 0,8 × meta
      w = w/(1 + (f.s||0)/SPRINT_ESCAPE_ITEMS);   // retornos decrescentes: quanto mais Acelerar já houve neste level, menos ele é escolhido (revezam)
      if(w>0 && (!sprint || w>sprint.w || (w===sprint.w && (f.z||0)>(sprint.z||0)))) sprint = {level:l, w, state:f.state, z:f.z};
      // Manter: level passado (abaixo do atual) que esfriou
      if(passed && !current && f.n>0 && f.cooling){
        const kw = 0.5 + Math.min(0.3, (f.days-f.interval)/100);
        if(!keep || f.days>keep.days) keep = {level:l, w:kw, days:f.days};
      }
    });
    if(sprint && blocked) sprint.w += 0.5;
    return {tr, debt:debtLevels.length, debtLevels, blocked, sprint, keep,
      stretchW: blocked ? 0 : 1};
  },

  // Pesos efetivos por modo, respeitando o foco. Sempre sobra pelo menos um modo com peso.
  weights(key, now){
    const a = this.analyze(key, now), focus = this.focus(), tr = a.tr;
    let w = {stretch:a.stretchW, sprint:a.sprint ? a.sprint.w : 0, keep:a.keep ? a.keep.w : 0};
    let sprint = a.sprint;
    if(focus==='size') w = {stretch:1, sprint:0, keep:0};
    else if(focus==='speed'){
      if(!sprint){   // nada lento nem a medir: acelera o level atual (ou o mais alto já passado)
        const lv = tr.done ? Engine.topEnabledLevel(tr) : tr.level;
        sprint = {level:lv, w:0.6, state:Engine.fluState(tr, lv).state, z:Engine.fluState(tr, lv).z};
      }
      w = {stretch:0, sprint:Math.max(0.6, sprint.w), keep:a.keep ? a.keep.w*0.5 : 0};
    }
    if(focus==='auto'){
      const bn = this.bottleneckOf(key, now);
      if(bn){
        const mult = 1 + (BOTTLE_MODE_MULT-1)*Math.min(1, bn.severity);
        if(bn.kind==='size') w.stretch *= mult; else w.sprint *= mult;
      }
    }
    if(w.stretch+w.sprint+w.keep<=0) w.stretch = 1;
    return {w, a, sprint, keep:a.keep};
  },

  // Escolhe o modo e o level do próximo bloco de treino da trilha (sorteio ponderado).
  // Devolve null quando o treinador não manda: desligado, nivelamento pendente, trilha concluída (patentes Mestre).
  choose(key){
    if(!this.active()) return null;
    const tr = Engine.track(key);
    if(!tr.placed || tr.done) return null;
    const {w, sprint, keep} = this.weights(key);
    const total = w.stretch+w.sprint+w.keep;
    let r = Math.random()*total, mode = 'stretch';
    if(r<w.stretch) mode = 'stretch'; else { r -= w.stretch; if(r<w.sprint) mode = 'sprint'; else mode = 'keep'; }
    if(mode==='sprint' && !sprint) mode = 'stretch';
    if(mode==='keep' && !keep) mode = 'stretch';
    return {mode, level: mode==='sprint' ? sprint.level : mode==='keep' ? keep.level : tr.level};
  },

  /* ----- gargalos ----- */
  // Avanço de uma trilha na escada: 0..1 (concluída = 1).
  progressOf(tr){ const n = trackLevels(tr.key); return tr.done ? 1 : U.clamp((tr.level-1)/Math.max(1, n-1), 0, 1); },
  // Fração dos levels passados e medidos de uma trilha que seguem LENTOS (z > FLU_ON_WAY).
  slowFrac(tr, now){
    let m = 0, s = 0;
    Engine.enabledLevels(tr).forEach(l=>{ if(!(tr.stars[l]>=1)) return; const f = Engine.fluState(tr, l, now); if(f.state==='none' || f.state==='measuring') return; m++; if(f.state==='slow') s++; });
    return m ? s/m : 0;
  },
  // Trilhas-base que seguram outras. Gravidade 0..1: 2 × atraso de tamanho + 0,5 × fração lenta (só se quem depende já avançou).
  bottlenecks(now){
    if(!this.active()) return [];
    const keys = Engine.activeKeys().filter(k=>Engine.track(k).placed), t0 = now==null ? Date.now() : now, by = {};
    keys.forEach(T=>{
      const trT = Engine.track(T), uT = this.progressOf(trT);
      (TRACK_DEPS[T]||[]).forEach(P=>{
        if(!keys.includes(P)) return;
        const trP = Engine.track(P), uP = this.progressOf(trP);
        const size = Math.max(0, BOTTLE_NEED*uT - BOTTLE_SLACK - uP);
        const speed = uT>=BOTTLE_FLU_START && uT>=uP ? this.slowFrac(trP, t0) : 0;
        const sev = U.clamp(2*size + 0.5*speed, 0, 1);
        if(sev<BOTTLE_MIN) return;
        const b = by[P] || (by[P] = {prereq:P, holds:[], size:0, speed:0, severity:0});
        b.holds.push(T); b.size = Math.max(b.size, size); b.speed = Math.max(b.speed, speed); b.severity = Math.max(b.severity, sev);
      });
    });
    return Object.keys(by).map(k=>{ const b = by[k]; b.kind = 2*b.size >= 0.5*b.speed ? 'size' : 'speed'; return b; }).sort((a,b)=>b.severity-a.severity);
  },
  bottleneckOf(key, now){ return this.bottlenecks(now).find(b=>b.prereq===key) || null; },
  // Peso extra no sorteio de trilha (entre blocos): trilha-gargalo ganha vez.
  trackBoost(key){ const b = this.active() ? this.bottleneckOf(key) : null; return b ? Math.min(1, b.severity)*BOTTLE_BOOST : 0; },

  // Resumo para a Início: para cada trilha ativa e nivelada, o modo dominante (o de maior peso) e o motivo.
  // Não é o plano exato da rodada (o sorteio varia), é o que o treinador prioriza.
  summary(now){
    if(!this.active()) return [];
    return Engine.activeKeys().filter(k=>{ const tr = Engine.track(k); return tr.placed && !tr.done; }).map(key=>{
      const {w, a, sprint, keep} = this.weights(key, now), tr = a.tr;
      const mode = ['stretch','sprint','keep'].reduce((best, m)=>w[m]>w[best] ? m : best, 'stretch');
      const level = mode==='sprint' ? sprint.level : mode==='keep' ? keep.level : tr.level;
      const f = Engine.fluState(tr, level, now);
      return {key, mode, level, state:f.state, z:f.z, days:mode==='keep' ? keep.days : f.days, debt:a.debt, blocked:a.blocked};
    });
  }
};
