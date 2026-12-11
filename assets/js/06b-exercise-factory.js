/* =====================================================================
   Contrato comum para exercícios gerados pelas trilhas.
   Depende de: 04-operations.js, 05-expression-terms.js, 06-tracks.js,
   06a-skill-catalog.js.
   ===================================================================== */
const EXERCISE_GENERATOR_VERSION = 2;
function exerciseHash(text){ let h=2166136261; for(let i=0;i<text.length;i++){ h^=text.charCodeAt(i); h=Math.imul(h,16777619); } return (h>>>0).toString(36); }
function exerciseRng(seed){
  let s=(Number(seed)>>>0)||0x6D2B79F5;
  return ()=>{ s^=s<<13; s^=s>>>17; s^=s<<5; return (s>>>0)/4294967296; };
}
function exerciseWithSeed(seed, fn){
  const old=Math.random; Math.random=exerciseRng(seed);
  try{return fn();} finally{Math.random=old;}
}
function exerciseClone(value){
  if(value===undefined) return null;
  try{return JSON.parse(JSON.stringify(value));}catch(_){return null;}
}
function exerciseNumbers(gen){
  const out=[];
  const add=v=>{ if(typeof v==='number' && Number.isFinite(v)) out.push(v); };
  (function walk(v){
    if(typeof v==='number'){ add(v); return; }
    if(!v || typeof v!=='object') return;
    if(Array.isArray(v)){v.forEach(walk);return;}
    Object.keys(v).forEach(k=>{ if(['answer','features','text','texto','voice','exprText'].includes(k)) return; walk(v[k]); });
  })(gen);
  return out;
}
function exerciseTreeOps(node){
  if(!node || typeof node!=='object') return 0;
  if(node.t==='bin') return 1+exerciseTreeOps(node.l)+exerciseTreeOps(node.r);
  if(node.t==='pow'||node.t==='neg') return 1+exerciseTreeOps(node.base||node.e);
  if(node.t==='group') return exerciseTreeOps(node.e);
  return 0;
}
function exerciseTermValue(term){
  if(!term) return null;
  if(term.kind==='fraction' && Number.isFinite(+term.num) && Number.isFinite(+term.den) && +term.den!==0) return +term.num/+term.den;
  return Number.isFinite(+term.value)?+term.value:null;
}
function exerciseFeatures(gen){
  const f=gen.features||{}, nums=exerciseNumbers(gen), terms=Array.isArray(gen.terms)?gen.terms:[];
  const vals=terms.map(exerciseTermValue).filter(Number.isFinite);
  const digits=vals.length?vals.map(v=>String(Math.abs(Math.trunc(v))).length):nums.map(v=>String(Math.abs(Math.trunc(v))).length);
  let operationCount=Array.isArray(gen.ops)?gen.ops.length:0, depth=0, intermediates=vals.slice();
  if(gen.tree){ const st=exprNodeStats(gen.tree); operationCount=st.operationCount; depth=st.depth; intermediates=st.intermediateValues; }
  else if(gen.isEquation) operationCount=(gen.eqL||[]).length+(gen.eqR||[]).length;
  else if(!operationCount && gen.op && ['soma','subtracao','multiplicacao','divisao','potencia','radical','razao'].includes(gen.op)) operationCount=Math.max(1,+f.steps||0);
  const decimalPlaces=Math.max(+f.decimalPlaces||0,...terms.map(t=>t&&t.kind==='decimal'?(String(t.value).split('.')[1]||'').length:0));
  const dens=terms.filter(t=>t&&t.kind==='fraction'&&Number.isFinite(+t.den)).map(t=>BigInt(Math.abs(+t.den)));
  if(gen.op==='fracao_comparacao') dens.push(BigInt(Math.abs(gen.b)),BigInt(Math.abs(gen.d)));
  if(gen.op==='comparacao'&&gen.left&&gen.right) dens.push(BigInt(Math.abs(gen.left.den)),BigInt(Math.abs(gen.right.den)));
  let denominatorLCM='1';
  if(dens.length){ let l=1n; for(const d of dens){ if(!d) continue; let a=l,b=d; while(b){const r=a%b;a=b;b=r;} l=l/a*d; } denominatorLCM=l.toString(); }
  let answerGap=null;
  if(gen.left&&gen.right&&Number.isFinite(+gen.left.num)&&Number.isFinite(+gen.left.den)&&Number.isFinite(+gen.right.num)&&Number.isFinite(+gen.right.den)){
    const a=rationalReduce(gen.left.num,gen.left.den),b=rationalReduce(gen.right.num,gen.right.den);
    const delta=BigInt(a.n)*BigInt(b.d)-BigInt(b.n)*BigInt(a.d); answerGap=(delta<0n?-delta:delta).toString();
  } else if(gen.op==='fracao_comparacao'){
    const delta=BigInt(gen.a)*BigInt(gen.d)-BigInt(gen.c)*BigInt(gen.b); answerGap=(delta<0n?-delta:delta).toString();
  }
  const shortcutTags=[];
  Object.keys(f).forEach(k=>{ if(f[k]===true || (typeof f[k]==='string'&&f[k])) shortcutTags.push(k+ (typeof f[k]==='string'?':'+f[k]:'')); });
  if(gen.isReversePath) shortcutTags.push('missing-factor');
  const repKind=o=>o&&o.power?'power':o&&o.frac?'fraction':o&&o.fracOf?'fraction-quantity':o&&/%/.test(o.texto||'')?'percentage':null;
  const representationTransfer=gen.op==='comparacao'&&repKind(gen.left)&&repKind(gen.right)&&repKind(gen.left)!==repKind(gen.right);
  const complexityBand=U.clamp(Math.max(0,(digits.length?Math.max(...digits):1)-1)+Math.max(0,operationCount-1)+depth+
    Math.max(0,(+f.carries||0)-1)+Math.max(0,(+f.borrows||0)-1)+(Math.min(operationCount,depth+1)>1?1:0)+
    (nums.some(n=>n<0)?1:0),0,12);
  return {operandDigits:digits, carryCount:+f.carries||0, borrowDepth:+f.borrows||0, decimalPlaces,representationTransfer:!!representationTransfer,
    denominatorLCM, operationCount, expressionDepth:depth, intermediateMax:intermediates.length?Math.max(...intermediates.map(Math.abs)):null,
    liveIntermediates:Math.min(operationCount,depth+1), negativeCount:nums.filter(n=>n<0).length,
    answerGap, shortcutTags:Array.from(new Set(shortcutTags)).sort(),complexityBand};
}
function exerciseStrategyTags(gen, key, features){
  const out=new Set([key]);
  if(features.carryCount) out.add('carry'); if(features.borrowDepth) out.add('borrow');
  if(features.operationCount>1) out.add('multi-step'); if(gen.op==='divisao') out.add('division');
  if(gen.op==='fracao'||gen.op==='fracao_comparacao') out.add('fraction');
  if(gen.op==='porcentagem'||String(gen.op||'').startsWith('porcentagem_')) out.add('percentage');
  if(gen.op==='comparacao'||gen.op==='fracao_comparacao') out.add('comparison');
  if(gen.tree||gen.isEquation) out.add(gen.isEquation?'equation':'expression');
  if(gen.features&&gen.features.simplify) out.add('simplification');
  if(gen.features&&gen.features.chain) out.add('chain');
  if(gen.features&&gen.features.base10) out.add('place-value');
  if(features.representationTransfer) out.add('representation-transfer');
  return Array.from(out).sort();
}
function exerciseAnswerKind(gen){ return gen.answerFrac?'rational':isCompareItem(gen)?'comparison':'number'; }
function exerciseDisplay(gen,key,level){
  if(typeof gen.exprText==='string'&&gen.exprText.trim()) return gen.exprText;
  if(gen.tree) return exprToText(gen.tree);
  if(Array.isArray(gen.terms)&&gen.terms.length) return chainText(gen.terms,gen.ops||[]);
  if(gen.left&&gen.right&&gen.left.texto&&gen.right.texto) return gen.left.texto+' ? '+gen.right.texto;
  if(Number.isFinite(gen.a)&&Number.isFinite(gen.b)&&gen.op&&OPS[gen.op]) return `${gen.a} ${OPS[gen.op].symbol} ${gen.b}`;
  // A few legacy answer formats are rendered from structured fields in the UI.
  // Keep those fields intact in promptAST and retain an auditable fallback label.
  const data=Object.fromEntries(Object.entries(gen).filter(([k])=>!['features','exercise','seed'].includes(k)));
  return `${key} L${level}: ${JSON.stringify(data)}`;
}
function exerciseAst(gen){
  if(gen.tree) return {kind:'expression-tree',root:exerciseClone(gen.tree)};
  if(Array.isArray(gen.terms)) return {kind:'terms',terms:gen.terms.map(t=>({kind:t.kind,value:t.value,num:t.num,den:t.den,base:t.base,exp:t.exp})),ops:(gen.ops||[]).slice()};
  if(gen.isEquation) return {kind:'equation',left:exerciseClone(gen.eqL||gen.a),right:exerciseClone(gen.eqR||gen.b)};
  return {kind:gen.op||'arithmetic',data:exerciseClone(Object.fromEntries(Object.entries(gen).filter(([k])=>!['features','exprText','answer','exercise'].includes(k))))};
}
function exerciseFamily(gen, skill, features){
  const termKinds=(gen.terms||[]).map(t=>t.kind).join(',')||gen.op||'item';
  const ops=(gen.ops||[]).join(',')||gen.innerOp||gen.op||'none';
  const shape=[termKinds,ops,features.operationCount,features.expressionDepth,features.decimalPlaces,features.denominatorLCM!=='1'?'fractional':'integer',gen.isReversePath?'reverse':'direct'].join('|');
  return (skill?skill.id:gen.op||'exercise')+'.'+exerciseHash(shape);
}
function exerciseAuditAnswer(gen){
  const f=gen.features||{}, near=(x)=>Number.isFinite(x)&&Math.abs(x-gen.answer)<=1e-9*Math.max(1,Math.abs(x),Math.abs(gen.answer));
  if(gen.tree) return near(exprEval(gen.tree));
  if(gen.op==='fracao_comparacao'){
    const d=BigInt(gen.a)*BigInt(gen.d)-BigInt(gen.c)*BigInt(gen.b), s=d<0n?-1:d>0n?1:0;
    return gen.answer===s;
  }
  if(gen.op==='comparacao'&&gen.left&&gen.right){
    const d=BigInt(gen.left.num)*BigInt(gen.right.den)-BigInt(gen.right.num)*BigInt(gen.left.den), s=d<0n?-1:d>0n?1:0;
    return gen.answer===s;
  }
  if(gen.isReversePath) return null;
  if(f.fracOf) return near(gen.a*gen.c/gen.b);
  if(gen.op==='razao'){
    if(f.simplify) return !!gen.answerFrac && near(gen.answerFrac.n/gen.answerFrac.d);
    if(f.unitRate) return near(gen.b/gen.a);
    if(f.mapScale) return near(gen.a*gen.b/100000);
    if(f.inverseProportion) return near(gen.a*gen.b/gen.c);
    if(f.proportion) return near(gen.a*gen.c/gen.b);
  }
  if(gen.op==='potencia'||gen.op==='radical') return gen.terms&&gen.terms.length===1?near(exerciseTermValue(gen.terms[0])):null;
  if(gen.op==='fracao'||gen.op==='soma'||gen.op==='subtracao'||gen.op==='multiplicacao'||gen.op==='divisao'){
    if(Array.isArray(gen.terms)&&gen.terms.length){
      const vals=gen.terms.map(exerciseTermValue),ops=(gen.ops||[]).slice();
      if(vals.some(v=>v===null)||ops.length!==vals.length-1) return null;
      for(let i=0;i<ops.length;i++) if(ops[i]==='multiplicacao'||ops[i]==='divisao'){
        vals[i]=applyOp2(ops[i],vals[i],vals[i+1]); vals.splice(i+1,1); ops.splice(i,1); i--;
      }
      let v=vals[0]; for(let i=0;i<ops.length;i++) v=applyOp2(ops[i],v,vals[i+1]);
      return near(v);
    }
    if(!Number.isFinite(gen.a)||!Number.isFinite(gen.b)) return null;
    return near(applyOp2(gen.op,gen.a,gen.b));
  }
  if(gen.op==='expressao'&&Number.isFinite(gen.answer)){
    if(gen.midOp) return near(applyOp2(gen.midOp,applyOp2(gen.leftOp,gen.a,gen.b),applyOp2(gen.rightOp,gen.c,gen.d)));
    return near(applyOp2(gen.outerOp,applyOp2(gen.innerOp,gen.a,gen.b),gen.c));
  }
  if(gen.op==='porcentagem') return near(gen.a*gen.b/100);
  if(gen.op==='porcentagem_inversa') return near(gen.a/gen.b*100);
  if(gen.op==='porcentagem_acrescimo') return near(gen.a+gen.a*gen.b/100);
  if(gen.op==='porcentagem_desconto') return near(gen.a-gen.a*gen.b/100);
  if(gen.op==='porcentagem_original') return near(f.aumento?gen.a/(1+gen.b/100):gen.a/(1-gen.b/100));
  if(gen.op==='porcentagem_aumento') return near((gen.b-gen.a)/gen.a*100);
  if(gen.op==='porcentagem_reducao') return near((gen.a-gen.b)/gen.a*100);
  if(gen.op==='porcentagem_sucessiva') return near(gen.a*(1-gen.b/100)*(1-gen.c/100));
  if(gen.op==='unidade') return near(gen.value*gen.factor);
  if(gen.op==='base10'){
    if(gen.mode==='coef') return near(gen.value/Math.pow(10,gen.exp));
    if(gen.mode==='product') return near(gen.expA+gen.expB);
    return near(Math.round(Math.log(gen.value/gen.coef)/Math.LN10));
  }
  return null;
}
function validateExercise(gen){
  if(!gen||typeof gen!=='object') return 'generator did not return an object';
  if(!Number.isFinite(gen.answer)) return 'answer must be a finite Number';
  const op=gen.op||null;
  if(op&&!OPS[op]) return 'unknown operation: '+op;
  if(!gen.tree&&!Array.isArray(gen.terms)&&!gen.op) return 'missing exercise structure';
  if(gen.answerFrac){
    if(!Number.isInteger(gen.answerFrac.n)||!Number.isInteger(gen.answerFrac.d)||gen.answerFrac.d<=0) return 'invalid exact fraction';
    const reduced=rationalReduce(gen.answerFrac.n,gen.answerFrac.d);
    if(+reduced.n!==gen.answerFrac.n||+reduced.d!==gen.answerFrac.d) return 'fraction answer must be reduced';
    if(Math.abs(gen.answer-gen.answerFrac.n/gen.answerFrac.d)>Number.EPSILON*Math.max(1,Math.abs(gen.answer))*2) return 'fraction and numeric answers disagree';
  }
  const audit=exerciseAuditAnswer(gen);
  if(audit===false) return 'answer does not match prompt mathematics';
  return null;
}
const ExerciseFactory = {
  version:EXERCISE_GENERATOR_VERSION,
  withSeed:exerciseWithSeed,
  build(gen,{key,level,m,seed,targetAxis='auto',track=null}={}){
    if(gen&&typeof gen==='object'&&!gen.op&&TRACKS[key]&&TRACKS[key].op) gen=Object.assign({},gen,{op:TRACKS[key].op});
    const problem=validateExercise(gen); if(problem) throw new TypeError('Exercise contract: '+problem);
    const skill=skillForLevel(key,level), exactAnswer=gen.answerFrac?rationalReduce(gen.answerFrac.n,gen.answerFrac.d):rationalFromDecimal(gen.answer);
    const features=exerciseFeatures(gen), familyId=exerciseFamily(gen,skill,features), displayText=exerciseDisplay(gen,key,level);
    const axisChoice=skill&&typeof TrainingPolicy!=='undefined'?TrainingPolicy.chooseAxis(skill.id,features,targetAxis):{axis:targetAxis==='capacity'?'capacity':'fluency',isReview:false};
    const id='ex'+EXERCISE_GENERATOR_VERSION+'-'+exerciseHash([key,level,seed,displayText].join('|'));
    const referenceSolution=[{kind:'evaluate',expression:displayText,exactAnswer}];
    const exercise={id,generatorVersion:EXERCISE_GENERATOR_VERSION,skillIds:skill?[skill.id]:[],familyId,
      strategyTags:exerciseStrategyTags(gen,key,features),promptAST:exerciseAst(gen),displayText,
      answerKind:exerciseAnswerKind(gen),exactAnswer,features,referenceSolution,targetAxis:axisChoice.axis,isReview:!!axisChoice.isReview,
      semanticSignature:exerciseHash([familyId,displayText].join('|')),seed:Number(seed)>>>0};
    return Object.assign({},gen,{exercise,seed:exercise.seed});
  },
  generate(generator,{key,level,m,track=null,seed=null,targetAxis='auto',recentSignatures=[],recentPrompts=[],recentFamilies=[]}={}){
    const baseSeed=seed==null?(Math.random()*0xFFFFFFFF)>>>0:Number(seed)>>>0;
    let fallback=null;
    for(let i=0;i<3;i++){
      const candidateSeed=(baseSeed+i)>>>0;
      let raw=exerciseWithSeed(candidateSeed,()=>generator(m,track));
      try{ raw=this.build(raw,{key,level,m,seed:candidateSeed,targetAxis,track}); }
      catch(err){ if(i===2) throw new TypeError('Generator '+key+' level '+level+': '+err.message); continue; }
      if(!fallback) fallback=raw;
      const e=raw.exercise;
      const skill=e.skillIds[0], state=skill&&typeof TrainingPolicy!=='undefined'?TrainingPolicy.state(skill):null;
      if(state&&e.targetAxis==='capacity'&&state.complexityInitialized&&Math.abs(e.features.complexityBand-state.complexityBand)>1) continue;
      if(!recentSignatures.includes(e.semanticSignature)&&!recentPrompts.includes(e.displayText)&&!recentFamilies.slice(-2).includes(e.familyId)) return raw;
    }
    if(fallback) return Object.assign({},fallback,{exercise:Object.assign({},fallback.exercise,{cooldownFallback:true,complexityFallback:true})});
    throw new Error('Nenhum candidato válido para '+key+' nível '+level);
  }
};
