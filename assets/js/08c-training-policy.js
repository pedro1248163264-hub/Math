/* =====================================================================
   Estado adaptativo por habilidade: fluência, capacidade e revisão espaçada.
   Depende de: 02-engine-constants.js, 06a-skill-catalog.js, 07-storage.js.
   ===================================================================== */
const REVIEW_INTERVAL_DAYS = [1,3,7,14,30,60];
const TRAINING_WEIGHT_CONFIG=Object.freeze({base:1,weakness:1.2,overdue:0.8,prerequisiteGap:0.7,explicitFocus:1.5,relatedSkill:0.6});
const RELATED_SKILL_GROUPS=[['multiplicacao.','divisao.'],['fracoes.','porcentagem.'],['soma.','subtracao.'],['decimais.','base10.']];
function skillPercentile(values,p){
  if(!values.length) return null;
  const a=values.slice().sort((x,y)=>x-y), i=Math.max(0,Math.ceil(p*a.length)-1);
  return a[i];
}
function skillMedian(values){ return values.length?U.median(values):null; }
function skillComplexity(features){
  const digits=features.operandDigits||[], maxDigits=digits.length?Math.max(...digits):1;
  return U.clamp(Math.max(0,maxDigits-1)+Math.max(0,(features.operationCount||0)-1)+
    (features.expressionDepth||0)+Math.max(0,(features.carryCount||0)-1)+Math.max(0,(features.borrowDepth||0)-1)+
    (features.liveIntermediates>1?1:0)+(features.negativeCount>0?1:0),0,12);
}
const TrainingPolicy = {
  intervals:REVIEW_INTERVAL_DAYS,
  state(skillId){ return Store.data.skillStates && Store.data.skillStates[skillId] || null; },
  isDue(skillId,now=Date.now()){ const s=this.state(skillId); return !!(s&&s.nextDueAt&&s.nextDueAt<=now); },
  diagnostic(skillId){
    const s=this.state(skillId); if(!s) return {axis:'fluency',items:0,active:true};
    const rows=s.accuracyWindow||[], f=Math.max(+s.fluencyAttempts||0,rows.filter(x=>x.axis==='fluency').length),
      c=Math.max(+s.capacityAttempts||0,rows.filter(x=>x.axis==='capacity').length),items=f+c;
    return {axis:f<3?'fluency':c<3?'capacity':'auto',fluency:f,capacity:c,items,active:f<3||c<3};
  },
  chooseAxis(skillId,features,requested='auto'){
    if(requested==='fluency'||requested==='capacity') return {axis:requested,isReview:false};
    const state=this.state(skillId), now=Date.now();
    if(this.isDue(skillId,now)) return {axis:'capacity',isReview:true};
    if(state && state.masterySpeed&&!state.masteryCapacity) return {axis:'capacity',isReview:false};
    if(state && state.masteryCapacity&&!state.masterySpeed) return {axis:'fluency',isReview:false};
    const maxDigits=Math.max(1,...(features.operandDigits||[1]));
    const complex=(features.operationCount||0)>1 || (features.expressionDepth||0)>0 || maxDigits>=3 ||
      (features.carryCount||0)>1 || (features.borrowDepth||0)>1 || (features.denominatorLCM||'1')!=='1' || (features.negativeCount||0)>0;
    return {axis:complex?'capacity':'fluency',isReview:false};
  },
  weight(skillId,{focused=false,now=Date.now()}={}){
    const state=this.state(skillId), skill=SKILL_BY_ID[skillId]; if(!state||!skill) return 1.6;
    const recent=(state.accuracyWindow||[]).filter(x=>!x.lapse).slice(-8);
    const accuracy=recent.length>=8?recent.filter(x=>x.correct).length/recent.length:null;
    const weakness=accuracy==null?0.5:U.clamp((0.85-accuracy)/0.25,0,1);
    const due=this.isDue(skillId,now)?1:0;
    const prereqs=skill.prerequisites||[];
    const gap=prereqs.some(id=>{const p=this.state(id);return !p||(!p.masterySpeed&&!p.masteryCapacity&&p.validAttempts<8);})?1:0;
    const w=TRAINING_WEIGHT_CONFIG;
    return Math.min(5,w.base+w.weakness*weakness+w.overdue*due+w.prerequisiteGap*gap+(focused?w.explicitFocus:0));
  },
  related(skillA,skillB){ return !!(skillA&&skillB&&RELATED_SKILL_GROUPS.some(g=>g.some(p=>skillA.startsWith(p))&&g.some(p=>skillB.startsWith(p)))); },
  trackWeight(key,level){ const skill=skillForLevel(key,level); return skill?this.weight(skill.id):1.6; },
  record(item,{correct,decisionMs,totalMs,timeout=false,lapse=false,now=Date.now()}={}){
    const exercise=item&&item.exercise, skillId=exercise&&exercise.skillIds&&exercise.skillIds[0];
    const state=skillId&&this.state(skillId); if(!state||item.kind==='free'||item.kind==='bench'||item.kind==='placement'||item.isWarmup||item.cmode==='stretch') return;
    const band=state.complexityInitialized?state.complexityBand:(exercise.features&&exercise.features.complexityBand)||skillComplexity(exercise.features||{});
    const rec={at:now,sessionId:item.sessionId||now,correct:!!correct,decisionMs:Number.isFinite(+decisionMs)?Math.max(0,+decisionMs):null,
      totalMs:Number.isFinite(+totalMs)?Math.max(0,+totalMs):null,timeout:!!timeout,lapse:!!lapse,axis:exercise.targetAxis==='capacity'?'capacity':'fluency',
      band,familyId:exercise.familyId,isReview:!!exercise.isReview};
    state.accuracyWindow.push(rec); if(state.accuracyWindow.length>64) state.accuracyWindow.shift();
    state.exposures++;
    if(!lapse) state.validAttempts++;
    if(rec.axis==='capacity'&&!state.complexityInitialized){ state.complexityBand=band; state.complexityInitialized=true; }
    if(!lapse&&rec.axis==='capacity') state.capacityAttempts=(state.capacityAttempts||0)+1;
    if(!lapse&&rec.axis==='fluency') state.fluencyAttempts=(state.fluencyAttempts||0)+1;
    state.lastSeenAt=now;
    if(rec.axis==='fluency'){
      if(state.referenceDeadline==null&&Number.isFinite(+item.goalMs)) state.referenceDeadline=+item.goalMs;
      if(state.speedDeadline==null) state.speedDeadline=state.referenceDeadline;
    }
    const valid=state.accuracyWindow.filter(x=>!x.lapse&&x.axis===rec.axis&&x.band===band);
    const correctN=valid.filter(x=>x.correct).length, accuracy=valid.length?correctN/valid.length:0;
    const decision=valid.map(x=>x.decisionMs).filter(Number.isFinite), full=valid.map(x=>x.totalMs).filter(Number.isFinite);
    state.medianDecisionMs=skillMedian(decision); state.p75DecisionMs=skillPercentile(decision,.75); state.medianFullMs=skillMedian(full);
    state.accuracyWindow=state.accuracyWindow.slice(-64);
    if(!lapse){
      if(rec.axis==='fluency'&&state.fluencyAttempts>=12&&(state.fluencyAttempts-12)%12===0){
        const window=state.accuracyWindow.filter(x=>!x.lapse&&x.axis==='fluency'&&x.band===band).slice(-12);
        if(window.length===12){
          const precision=window.filter(x=>x.correct).length/12, onTime=window.filter(x=>x.correct&&x.decisionMs!=null&&x.decisionMs<=state.speedDeadline).length/12;
          const lo=(state.referenceDeadline||state.speedDeadline)*0.5, hi=(state.referenceDeadline||state.speedDeadline)*1.5;
          if(precision>=0.8&&onTime>=0.8) state.speedDeadline=U.clamp(state.speedDeadline*0.95,lo,hi);
          else if(onTime<0.65) state.speedDeadline=U.clamp(state.speedDeadline*1.08,lo,hi);
        }
      }
      if(rec.axis==='fluency' && valid.length>=16 && new Set(valid.map(x=>x.sessionId)).size>=3 && accuracy>=0.9 && state.p75DecisionMs!=null && state.speedDeadline!=null && state.p75DecisionMs<=state.speedDeadline) state.masterySpeed=true;
      const capacity=state.accuracyWindow.filter(x=>!x.lapse&&x.axis==='capacity'&&x.band===band);
      if(rec.axis==='capacity'&&capacity.length>=12&&new Set(capacity.map(x=>x.sessionId)).size>=3&&
          new Set(capacity.map(x=>x.familyId)).size>=4&&capacity.filter(x=>x.correct).length/capacity.length>=0.85) state.masteryCapacity=true;
    }
    if(rec.axis==='capacity'){
      const window10=valid.slice(-10), window12=valid.slice(-12);
      // Evaluate only at complete, non-overlapping windows so one streak cannot
      // repeatedly ratchet complexity up or down on every new answer.
      if(window10.length===10 && state.capacityAttempts%10===0 && window10.filter(x=>x.correct).length/10<0.65)
        state.complexityBand=Math.max(0,state.complexityBand-1);
      else if(window12.length===12 && state.capacityAttempts%12===0 && window12.filter(x=>x.correct).length/12>=0.85 &&
          new Set(window12.map(x=>x.sessionId)).size>=3)
        state.complexityBand=Math.min(12,state.complexityBand+1);
    }
    if(!correct||timeout){ state.intervalIndex=0; state.reviewStreak=0; state.nextDueAt=now+REVIEW_INTERVAL_DAYS[0]*ONE_DAY; }
    else if(rec.isReview){
      state.reviewStreak=(state.reviewStreak||0)+1;
      if(state.reviewStreak>=2){ state.intervalIndex=Math.min(REVIEW_INTERVAL_DAYS.length-1,state.intervalIndex+1); state.reviewStreak=0; }
      state.nextDueAt=now+REVIEW_INTERVAL_DAYS[state.intervalIndex]*ONE_DAY;
    } else if(!state.nextDueAt){ state.intervalIndex=0; state.nextDueAt=now+REVIEW_INTERVAL_DAYS[0]*ONE_DAY; }
    state.confidence=U.clamp(state.validAttempts/16,0,1);
  }
};
