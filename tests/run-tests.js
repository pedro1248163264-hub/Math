/* =====================================================================
   tests/run-tests.js — suíte automatizada do motor (sem DOM, só Node.js).

   O QUE COBRE
     1. Geradores: toda trilha × level × posição m produz conta EXATA, de resposta
        inteira (ou decimal com ≤ 2 casas; até 3 nas trilhas Base 10 e Unidades), nunca
        negativa (exceto equação/comparação/Expressões e expoentes da Base 10) e com a
        FORMA de dígitos fixa do level (acaba com "4 dígitos e depois 2").
     2. spokenPhrase() não quebra para nenhum item, em pt-BR e en-US.
     3. Engine: nivelamento, passo de m pequeno e na direção certa, XP, barra, prova de
        nível (aprova/reprova), reforço suave, patente Mestre, filtro de lapso, blocos.
     4. Progress: curva de nível, meta diária, sequência de dias, estrelas da rodada.
     5. Storage: saneamento de dados corrompidos e migração do formato v2.
     6. Session: rodada completa com a UI "muda" (stubs) — XP, histórico, meta, saída parcial.
     7. Modo livre: contas de todo level/tamanho corretas e, acima de tudo, NADA é salvo nem pontuado.
     12. Modo sequência (tests/sequence-section.js): gerador, estrelas, desbloqueio, saneamento e rodada completa.

   NÃO COBRE: layout/teclado/TTS reais (ver teste de navegador descrito no README).

   COMO RODAR:  node tests/run-tests.js   (ou: node run-tests.js)
   ===================================================================== */

const fs = require('fs');
const path = require('path');

global.window = global;
global.localStorage = {
  _data:{},
  getItem(k){ return Object.prototype.hasOwnProperty.call(this._data,k) ? this._data[k] : null; },
  setItem(k,v){ this._data[k]=String(v); },
  removeItem(k){ delete this._data[k]; }
};
global.navigator = { vibrate(){ return true; } };
const fakeEl = ()=>({ classList:{add(){},remove(){},toggle(){},contains(){return false;}}, appendChild(){}, style:{setProperty(){}}, setAttribute(){}, replaceChildren(){}, append(){} });
global.document = {
  addEventListener(){}, removeEventListener(){}, querySelectorAll(){ return []; }, querySelector(){ return null; },
  getElementById(){ return null; }, createElement(){ return fakeEl(); }, createElementNS(){ return fakeEl(); }
};
global.performance = global.performance || { now:()=>Date.now() };

// Mesmos módulos, mesma ordem do index.html — exceto 15-init.js (efeitos colaterais de inicialização).
const jsDir = path.join(__dirname, '..', 'assets', 'js');
const MODULES = ['01-utils.js','02-engine-constants.js','03-i18n.js','04-operations.js','05-expression-terms.js','06-tracks.js','06a-skill-catalog.js','06b-exercise-factory.js','06c-sequence-engine.js',
  '07-storage.js','08-speed-engine.js','08b-coach.js','08c-training-policy.js','09-feedback.js','10-progress.js','11-session.js','12-analytics.js','13-export.js','14-ui.js','14b-free-mode.js','14c-benchmark.js','14d-sequence-mode.js'];
const engineSrc = MODULES.map(name => fs.readFileSync(path.join(jsDir, name), 'utf8')).join('\n');

let failures = 0, passed = 0;
function ok(cond, msg){ if(cond) passed++; else { failures++; console.error('❌ FALHOU:', msg); } }
const sleep = ms => new Promise(r=>setTimeout(r,ms));

const harness = `
${engineSrc}
return (async function(ok, sleep){

function freshStore(patch){
  Store.data = Store.normalize(patch||{});
  // As verificações antigas descrevem o comportamento sem treinador; as novas (seção 9) ligam o foco explicitamente.
  if(!(patch && patch.settings && patch.settings.coachFocus)) Store.data.settings.coachFocus = 'off';
  Store.save = ()=>{};
  return Store.data;
}
function placeAll(level, m){
  Engine.activeKeys().forEach(k=>{ const tr = Engine.track(k); tr.placed = true; tr.level = Math.min(level, TRACKS[k].levels.length); tr.m = m==null?0.3:m; });
}
// executa um bloco inteiro com um "usuário" (função item → {correct, ms})
function runBlock(spec, user){
  Engine.beginBlock(spec);
  const outs = []; let item, guard=0;
  while((item = Engine.nextItem()) && guard++<200){
    const r = user(item);
    const out = Engine.registerResult(item, r.ms, r.correct, !!r.timedOut, r.typed);
    outs.push({item, out});
  }
  return outs;
}

/* ---------- 1. GERADORES ---------- */
// Verificador INDEPENDENTE para contas com grupos: lê só o TEXTO exibido (não usa a árvore) e calcula
// pela precedência real — ( ) [ ] { } agrupam; ² ³ são potência; − unário; × ÷ antes de + −, esq→dir.
// Devolve NaN se qualquer divisão não for exata (o gerador promete ÷ exato em todos os passos).
function parseExprText(text){
  const src = text.split(' ').join(''); let i = 0;
  const SUP = {'²':2,'³':3};
  const OPEN = {'(':')','[':']','{':'}'};
  function atom(){
    let v;
    if(src[i]==='−'){ i++; v = -power(); return v; }                       // −3² = −(3²)
    return power();
  }
  function power(){
    let v;
    if(OPEN[src[i]]){ const close = OPEN[src[i]]; i++; v = sum(); if(src[i]!==close) return NaN; i++; }
    else { let j = i; while(src[j]>='0' && src[j]<='9') j++; if(j===i) return NaN; v = +src.slice(i,j); i = j; }
    while(SUP[src[i]]){ v = Math.pow(v, SUP[src[i]]); i++; }
    return v;
  }
  function prod(){
    let v = atom();
    while(src[i]==='×' || src[i]==='÷'){
      const op = src[i++], r = atom();
      if(op==='×') v *= r; else { if(!Number.isInteger(v/r)) return NaN; v /= r; }
    }
    return v;
  }
  function sum(){
    let v = prod();
    while(src[i]==='+' || src[i]==='−'){ const op = src[i++], r = prod(); v = op==='+' ? v+r : v-r; }
    return v;
  }
  const out = sum();
  return i===src.length ? out : NaN;
}
// Cada par de símbolos tem de bater com o NÍVEL de aninhamento: ( ) = 1, [ ] = 2, { } = 3 (nunca mais que 3).
function bracketsMatchDepth(text){
  const pairs = {'(':')','[':']','{':'}'}, kind = {'(':1,'[':2,'{':3};
  const stack = [];
  for(const ch of text){
    if(pairs[ch]) stack.push({ch, depth:1});
    else if(ch===')' || ch===']' || ch==='}'){
      const top = stack.pop();
      if(!top || pairs[top.ch]!==ch || top.depth>3 || kind[top.ch]!==top.depth) return false;
      if(stack.length) stack[stack.length-1].depth = Math.max(stack[stack.length-1].depth, top.depth+1);
    }
  }
  return stack.length===0;
}
function round6b10(v){ return Math.round(v*1e6)/1e6; }
function evalItem(it){
  const f = it.features||{};
  if(it.tree) return parseExprText(it.exprText);
  if(f.fracOf) return it.a*it.c/it.b;
  if(f.neg || f.chain){ let v=it.terms[0].value; for(let i=0;i<it.ops.length;i++) v=applyOp2(it.ops[i],v,it.terms[i+1].value); return v; }
  switch(it.op){
    case 'soma': return it.a+it.b;
    case 'subtracao': return it.a-it.b;
    case 'multiplicacao': return it.a*it.b;
    case 'divisao': return it.a/it.b;
    case 'porcentagem': return it.a*it.b/100;
    case 'porcentagem_inversa': return it.a/it.b*100;
    case 'porcentagem_acrescimo': return it.a + it.a*it.b/100;
    case 'porcentagem_desconto': return it.a - it.a*it.b/100;
    case 'porcentagem_original': return f.aumento ? it.a/(1+it.b/100) : it.a/(1-it.b/100);
    case 'porcentagem_aumento': return (it.b-it.a)/it.a*100;
    case 'porcentagem_reducao': return (it.a-it.b)/it.a*100;
    case 'porcentagem_sucessiva': return it.a*(1-it.b/100)*(1-it.c/100);
    case 'fracao_comparacao': return Math.sign(it.a*it.d-it.c*it.b);
    case 'comparacao': return Math.sign(it.left.num*it.right.den - it.right.num*it.left.den);
    case 'base10':
      if(it.mode==='coef') return round6b10(it.value/Math.pow(10,it.exp));
      return Math.round(Math.log(it.value/it.coef)/Math.LN10);
    case 'unidade': return round6b10(it.value*it.factor);
    case 'razao':
      if(f.simplify) return it.answerFrac.n/it.answerFrac.d;
      if(f.unitRate) return it.b/it.a;
      if(f.mapScale) return it.a*it.b/100000;
      if(f.inverseProportion) return it.a*it.b/it.c;
      if(f.proportion) return it.a*it.c/it.b;
      return undefined;
    case 'equacao': return null;
    default:
      if(it.terms){ // precedência: × e ÷ antes de + e −
        const vals=[it.terms[0].value], ops=[];
        for(let i=0;i<it.ops.length;i++){
          if(it.ops[i]==='multiplicacao'||it.ops[i]==='divisao') vals[vals.length-1]=applyOp2(it.ops[i],vals[vals.length-1],it.terms[i+1].value);
          else { ops.push(it.ops[i]); vals.push(it.terms[i+1].value); }
        }
        let v=vals[0]; for(let i=0;i<ops.length;i++) v=applyOp2(ops[i],v,vals[i+1]); return v;
      }
      if(it.op==='expressao'){
        if(it.midOp){ const l=applyOp2(it.leftOp,it.a,it.b), r=applyOp2(it.rightOp,it.c,it.d); return applyOp2(it.midOp,l,r); }
        return applyOp2(it.outerOp, applyOp2(it.innerOp,it.a,it.b), it.c);
      }
  }
  return undefined;
}
freshStore();
// Contrato de exercício: semente reproduzível, resposta racional serializável e características completas.
{
  const gen=()=>{const x=5+Math.floor(Math.random()*5);return {op:'soma',a:x,b:7,answer:x+7,exprText:x+' + 7',features:{carries:1}};};
  const a=ExerciseFactory.generate(gen,{key:'soma',level:1,m:0.2,seed:123});
  const b=ExerciseFactory.generate(gen,{key:'soma',level:1,m:0.2,seed:123});
  ok(JSON.stringify(a.exercise)===JSON.stringify(b.exercise), 'fábrica: mesma semente reproduz o mesmo exercício');
  ok(a.exercise.skillIds[0]==='soma.basic' && BigInt(a.exercise.exactAnswer.n)===BigInt(a.answer) && a.exercise.exactAnswer.d==='1', 'fábrica: ID de habilidade e resposta exata serializável');
  ok(a.exercise.features.carryCount===1 && a.exercise.strategyTags.includes('carry') && a.exercise.promptAST.kind==='soma', 'fábrica: características, estratégia e AST no contrato');
  const f=ExerciseFactory.build({op:'fracao',answer:1/3,answerFrac:{n:1,d:3},exprText:'1/3',terms:[{kind:'fraction',value:1/3,num:1,den:3}],ops:[]},{key:'fracoes',level:1,m:0.2,seed:5});
  ok(f.exercise.exactAnswer.n==='1' && f.exercise.exactAnswer.d==='3', 'fábrica: fração periódica permanece exata como racional');
  const tree=X.bin('multiplicacao',X.group(X.bin('soma',X.num(8),X.num(4))),X.num(2));
  const e=ExerciseFactory.build({op:'expressao_composta',tree,answer:24,exprText:exprToText(tree),features:{}},{key:'expressoes',level:1,m:0.2,seed:7});
  ok(e.exercise.features.operationCount===2 && e.exercise.features.expressionDepth===1 && e.exercise.exactAnswer.n==='24', 'fábrica: árvore calcula operações e profundidade');
  const cmp=cmpItem({texto:'a',num:9007199254740000,den:9007199254740001},{texto:'b',num:9007199254739999,den:9007199254740000});
  ok(cmp.answer===1, 'comparação: produto cruzado acima da precisão segura usa inteiro exato');
}
// Estado adaptativo: fluência e capacidade confirmam-se por janelas e sessões distintas.
{
  const frac=diagnoseMathError({answerFrac:{n:'3',d:'4'}},'6/8');
  const carry=diagnoseMathError({op:'soma',a:47,b:35,features:{carries:1}},'72');
  const unknown=diagnoseMathError({op:'soma',a:47,b:35,features:{carries:1}},'75');
  ok(frac.type==='incomplete-simplification'&&frac.confidence==='high'&&carry.type==='carry-omitted'&&unknown.type==='unclassified','diagnóstico: só classifica com alta confiança simplificação incompleta e transporte omitido');
  const explanation=Engine.explainError({answerFrac:{n:'3',d:'4'}},frac,'6/8',true);
  ok(explanation.includes('6/8')&&explanation.includes('3/4'),'feedback: erro repetido mostra decomposição concreta da simplificação');
  let invalidRejected=false;
  try{ExerciseFactory.generate(()=>({op:'soma',a:2,b:3,answer:99}),{key:'soma',level:1,m:0.5,seed:17});}catch(_){invalidRejected=true;}
  ok(invalidRejected,'contrato: fallback com resposta que não corresponde ao enunciado é rejeitado');
}
{
  freshStore();
  const summary=Analytics.buildRoundSummary([
    {key:'soma',axis:'fluency',correct:true,ms:500,totalMs:800,motorMs:300,goalMs:700,zone:'fast',lapse:false,review:true,transfer:false},
    {key:'soma',axis:'capacity',correct:false,ms:1200,totalMs:1500,motorMs:300,goalMs:1000,zone:null,lapse:false,review:false,transfer:true}
  ],{completed:false,xp:0,bestCombo:0,events:[],tracks:['soma'],playerLevelBefore:1});
  ok(summary.byAxis.fluency.n===1&&summary.byAxis.capacity.accuracy===0&&summary.reviewCount===1&&summary.transferCount===1,'resumo: separa eixos, revisões e transferência com precisão');
  Store.data.attemptHistory=[{at:Date.now()-1000,axis:'fluency',correct:true,cognitiveMs:500,totalMs:800,motorMs:300},{at:Date.now()-1000,axis:'capacity',correct:false,cognitiveMs:1200,totalMs:1500,motorMs:300}];
  const row=Analytics.axisTimeline().at(-1);
  ok(row.axes.fluency.accuracy===1&&row.axes.capacity.accuracy===0&&row.axes.fluency.motorMedian===300,'estatísticas: comparação temporal inclui precisão e tempo motor nos dois eixos');
}
{
  freshStore();
  const speed=Store.data.skillStates['soma.basic'];
  for(let i=0;i<16;i++) TrainingPolicy.record({kind:'practice',goalMs:1000,sessionId:100+Math.floor(i/6),exercise:{skillIds:['soma.basic'],targetAxis:'fluency',familyId:'add.basic',features:{operandDigits:[1,1],operationCount:1}}},{correct:true,decisionMs:700,totalMs:900,now:1000+i});
  ok(speed.masterySpeed&&speed.p75DecisionMs<=1000,'política: 16 acertos rápidos em 3 sessões confirmam fluência');
  freshStore();
  const deadline=Store.data.skillStates['soma.basic'];
  for(let i=0;i<12;i++) TrainingPolicy.record({kind:'practice',goalMs:1000,sessionId:300+Math.floor(i/4),exercise:{skillIds:['soma.basic'],targetAxis:'fluency',familyId:'add.basic',features:{operandDigits:[1,1],operationCount:1}}},{correct:true,decisionMs:1100,totalMs:1200,now:3000+i});
  const expanded=deadline.speedDeadline;
  for(let i=0;i<12;i++) TrainingPolicy.record({kind:'practice',goalMs:1000,sessionId:400+Math.floor(i/4),exercise:{skillIds:['soma.basic'],targetAxis:'fluency',familyId:'add.basic',features:{operandDigits:[1,1],operationCount:1}}},{correct:true,decisionMs:expanded-10,totalMs:1200,now:4000+i});
  ok(expanded>1000&&deadline.speedDeadline<expanded,'política: prazo abre em janela lenta e aperta só após precisão/prazo confirmados');
  freshStore();
  const capacity=Store.data.skillStates['soma.basic'];
  for(let i=0;i<12;i++) TrainingPolicy.record({kind:'practice',goalMs:3000,sessionId:200+Math.floor(i/4),exercise:{skillIds:['soma.basic'],targetAxis:'capacity',familyId:'add.family.'+(i%4),features:{operandDigits:[3,2],operationCount:2,liveIntermediates:2}}},{correct:i!==11,decisionMs:4000,totalMs:5000,now:2000+i});
  ok(capacity.masteryCapacity,'política: 11/12 itens, 4 famílias e 3 sessões confirmam capacidade');
  ok(capacity.capacityAttempts===12&&capacity.speedDeadline===null,'política: tentativas de capacidade não alteram o prazo independente de fluência');
  capacity.nextDueAt=Date.now()-1; capacity.intervalIndex=1; capacity.reviewStreak=1;
  const due=TrainingPolicy.chooseAxis('soma.basic',{operandDigits:[3,2],operationCount:2});
  ok(due.axis==='capacity'&&due.isReview,'política: revisão vencida entra na próxima seleção');
  TrainingPolicy.record({kind:'practice',goalMs:3000,sessionId:999,exercise:{skillIds:['soma.basic'],targetAxis:'capacity',isReview:true,familyId:'add.family.1',features:{operandDigits:[3,2],operationCount:2}}},{correct:true,decisionMs:900,totalMs:1100,now:Date.now()});
  ok(capacity.intervalIndex===2&&capacity.reviewStreak===0,'política: duas revisões fortes avançam um intervalo');
  freshStore(); placeAll(4,0.5);
  Store.data.skillStates['soma.basic'].nextDueAt=Date.now()-1;
  const planned=Engine.planRound({size:20});
  ok(planned.some(b=>b.kind==='mix'&&b.parts.some(p=>p.track==='soma'&&p.review&&!p.warmup)),'planejador: reserva vaga para revisão vencida da habilidade prioritária');
}
{
  freshStore(); placeAll(4,0.5);
  Store.data.skillStates['soma.basic'].nextDueAt=Date.now()-1;
  const tr=Store.data.tracks.soma;
  tr.climb={level:tr.level+1,need:CLIMB_ITEMS,results:[],askedAt:Date.now()};
  const plan=Engine.planRound({size:20});
  const reviews=plan.reduce((n,b)=>n+(b.kind==='mix'?b.parts.filter(p=>p.review).reduce((a,p)=>a+p.count,0):b.review?b.count:0),0);
  ok(reviews>0&&plan.reduce((n,b)=>n+b.count,0)===20,'planner: overdue review keeps a slot alongside a climb within the 20 item budget');
}
{
  freshStore(); placeAll(4,0.5);
  Store.data.skillStates['soma.basic'].nextDueAt=Date.now()-10*ONE_DAY;
  Store.data.skillStates['subtracao.basic'].nextDueAt=Date.now()-2*ONE_DAY;
  const plan=Engine.planRound({size:20}), parts=plan.flatMap(b=>b.kind==='mix'?b.parts:[]);
  ok(parts.filter(p=>p.review).length>=2&&parts.filter(p=>p.review).every(p=>p.count>0),'revisões: inclui múltiplas habilidades vencidas prioritariamente quando há vagas');
}
{
  freshStore(); placeAll(4,0.5); Store.data.settings.orderMode='mixed';
  const plan=Engine.planRound({size:20}), mix=plan.find(b=>b.kind==='mix');
  if(mix){
    const counts={}; mix.parts.forEach(p=>{const s=skillForLevel(p.track,p.level);if(s)counts[s.id]=(counts[s.id]||0)+p.count;});
    ok(Object.values(counts).every(n=>n<=8),'planner: nenhuma habilidade passa 40% da rodada quando há alternativas');
    Engine.beginBlock(mix); const seq=[]; for(let i=0;i<mix.count;i++){const it=Engine.nextItem(); if(it)seq.push(it.exercise.skillIds[0]);}
    ok(seq.every((s,i)=>i<2||s!==seq[i-1]||s!==seq[i-2]),'planner: no máximo duas questões consecutivas da mesma habilidade');
  } else { ok(false,'planner: bloco misto disponível para validar limites'); ok(false,'planner: sequência intercalada disponível para validar'); }
  const focused=Engine.planRound({size:20,onlyTrack:'soma'});
  ok(focused.reduce((n,b)=>n+b.count,0)===20&&focused.every(b=>b.track==='soma'),'foco explícito: treino de uma trilha conserva a sessão completa como exceção ao limite');
}
{
  freshStore(); placeAll(4,0.5); const state=Store.data.skillStates['soma.basic']; let intro=true, introTrace=[];
  for(let i=0;i<6;i++){
    const it=Engine.generateItem('soma',1,0.4,{kind:'practice'}); introTrace.push([it.isFirstExposure,it.targetAxis,state.exposures]); intro=intro&&it.isFirstExposure&&it.targetAxis===(i<3?'fluency':'capacity');
    TrainingPolicy.record(it,{correct:true,decisionMs:it.goalMs,totalMs:it.goalMs,now:Date.now()+i});
  }
  const after=Engine.generateItem('soma',1,0.4,{kind:'practice'});
  ok(intro&&state.exposures===6&&!after.isFirstExposure,'nivelamento inicial: três itens por eixo e seis diretos antes da adaptação ('+JSON.stringify({trace:introTrace,exposures:state.exposures,axis:after.targetAxis,first:after.isFirstExposure,skill:after.exercise.skillIds})+')');
}
let seedContractProblems=0, seededLevels=0;
for(const key of TRACK_ORDER){
  for(let level=1;level<=TRACKS[key].levels.length;level++){
    const def=levelDef(key,level), opts={key,level,m:0.5,track:null,seed:0x51A7+level*97+TRACK_ORDER.indexOf(key)*1009};
    const a=ExerciseFactory.generate(def.gen,opts), b=ExerciseFactory.generate(def.gen,opts), ex=a.exercise;
    seededLevels++;
    if(JSON.stringify([ex.displayText,ex.exactAnswer,ex.familyId,ex.strategyTags,ex.semanticSignature])!==JSON.stringify([b.exercise.displayText,b.exercise.exactAnswer,b.exercise.familyId,b.exercise.strategyTags,b.exercise.semanticSignature])||!ex.referenceSolution.length||!ex.skillIds.length) seedContractProblems++;
  }
}
ok(seedContractProblems===0,'geradores: contratos reproduzíveis em níveis das 14 trilhas ('+seededLevels+' níveis)');
let genProblems = 0, genTotal = 0, negAnswers = 0, contractProblems=0; const negItems = {}, negAns = {}; const genSamples = [], contractSamples=[];
for(const key of TRACK_ORDER){
  const n = TRACKS[key].levels.length;
  for(let L=1; L<=n; L++){
    const def = levelDef(key, L);
    for(const m of [0, 0.5, 1]){
      for(let i=0;i<120;i++){
        const it = Engine.generateItem(key, L, m, {kind:'practice'});
        genTotal++;
        const ex=it.exercise;
        if(!ex||!ex.id||!ex.generatorVersion||!ex.familyId||!Array.isArray(ex.skillIds)||!ex.skillIds.length||!Array.isArray(ex.strategyTags)||!ex.promptAST||!ex.displayText||!ex.exactAnswer||!Array.isArray(ex.referenceSolution)||!ex.referenceSolution.length||!ex.features||!['fluency','capacity'].includes(ex.targetAxis)||!Number.isInteger(ex.seed)){
          contractProblems++; if(contractSamples.length<4) contractSamples.push(key+'/L'+L+': contrato incompleto');
        } else if(ex.answerKind==='rational'&&it.answerFrac&&(BigInt(ex.exactAnswer.n)!==BigInt(it.answerFrac.n)||BigInt(ex.exactAnswer.d)!==BigInt(it.answerFrac.d))){
          contractProblems++; if(contractSamples.length<4) contractSamples.push(key+'/L'+L+': resposta racional diverge');
        }
        const tag = key+'/L'+L+'/m'+m;
        const bad = msg=>{ genProblems++; if(genSamples.length<8) genSamples.push(tag+': '+msg+' '+JSON.stringify(it).slice(0,160)); };
        if(!Number.isFinite(it.answer)){ bad('resposta não finita'); continue; }
        if(!it.answerFrac){
          const dp = (String(it.answer).split('.')[1]||'').length;
          const lim = Math.max(2, (it.features && (it.features.maxDecimals || it.features.decimalPlaces)) || 0);
          if(dp>lim) bad('mais de '+lim+' casas');
        }
        if(it.isReversePath) continue;
        const ev = evalItem(it);
        if(ev===undefined) bad('op sem verificador '+it.op);
        else if(ev!==null && Math.abs(ev-it.answer)>1e-9) bad('resposta diverge '+ev+' vs '+it.answer);
        if(it.op==='equacao'){
          if(it.eqL){
            // forma estruturada: substitui x pela resposta no texto e confere os dois lados
            const js = side=>Function('"use strict"; return ('+side.replace(/−/g,'-').replace(/(\\d)\\(/g,'$1*(').replace(/(\\d)x/g,'$1*x').replace(/x/g,'('+it.answer+')')+')')();
            const [l,r] = it.exprText.split(' = ');
            if(Math.abs(js(l)-js(r))>1e-9) bad('equação (forma nova) não fecha: '+it.exprText);
          } else if(it.a*it.answer+it.b !== it.c*it.answer+it.d) bad('equação não fecha');
          if(!Number.isInteger(it.answer)) bad('x não inteiro');
        }
        if(it.answerFrac){
          const f = it.answerFrac;
          if(!(Number.isInteger(f.n) && Number.isInteger(f.d) && f.n>0 && f.d>0 && gcd2(f.n,f.d)===1)) bad('answerFrac não simplificada '+JSON.stringify(f));
          if(!fracTypedMatches(f.d===1 ? String(f.n) : f.n+'/'+f.d, it)) bad('answerFrac não confere com a própria resposta');
          if(f.d>1 && fracTypedMatches(2*f.n+'/'+2*f.d, it)) bad('fração não simplificada foi aceita');
        }
        if(!isCompareItem(it) && it.op!=='equacao' && !it.answerFrac && !Number.isInteger(it.answer) && !(it.features&&(it.features.decimalPlaces||it.features.maxDecimals))) bad('resposta não inteira');
        if(it.answer<0 && it.op!=='equacao' && !isCompareItem(it) && key!=='expressoes' && !(key==='potencias'&&[3,7].includes(L)) && it.op!=='base10' && !(it.features&&it.features.neg)) bad('resposta negativa');
        if(it.features&&it.features.neg){ negItems[key]=(negItems[key]||0)+1; if(it.answer<0) negAns[key]=(negAns[key]||0)+1; if(!def.neg) bad('sinais fora dos levels com sinais'); }
        if(it.answer<0 && key==='expressoes') negAnswers++;
        if(['soma','subtracao','multiplicacao','divisao'].includes(it.op) && def.shape){
          const sh = [digitCount(it.a),digitCount(it.b)].sort((x,y)=>y-x);
          if(sh[0]!==def.shape[0] || sh[1]!==def.shape[1]) bad('forma '+sh+' != '+def.shape);
        }
      }
    }
  }
}
ok(genProblems===0, 'geradores: '+genProblems+' problemas em '+genTotal+' itens → '+genSamples.join(' | '));
ok(contractProblems===0, 'contrato da fábrica: '+contractProblems+' itens incompletos → '+contractSamples.join(' | '));
ok(['subtracao','multiplicacao','divisao'].every(k=>negItems[k]>0 && negAns[k]>0), 'subtração/multiplicação/divisão têm contas com sinal e respostas negativas nos levels finais '+JSON.stringify(negItems));
ok(negAnswers>0, 'expressões podem ter resposta negativa ('+negAnswers+' vistas)');
/* ---------- 1b. NÍVEIS MESTRE ACRESCENTADOS NAS TRILHAS CONCLUÍDAS ---------- */
{
  const added = {fracoes:[12,13], equacoes:[11,12], comparacoes:[10,11], potencias:[8,9]};
  for(const key of Object.keys(added)){
    const oldTop = added[key][0]-1;
    ok(TRACKS[key].levels.length===added[key][added[key].length-1], key+': a escada termina nos novos níveis mestre');
    ok(TRACKS[key].levels[oldTop].goal>TRACKS[key].levels[oldTop-1].goal, key+': nível mestre tem meta maior que a do antigo topo');
    for(const L of added[key]){
      const set = new Set(); let bad = 0;
      for(let i=0;i<300;i++){
        const it = Engine.generateItem(key, L, Math.random(), {});
        set.add(it.exprText);
        if(!Number.isFinite(it.answer)) bad++;
        for(const lang of ['pt-BR','en-US']){
          const sp = spokenPhrase(it, lang);
          if(!sp || /undefined|NaN|\\[object/.test(sp)) bad++;
        }
      }
      ok(bad===0 && set.size>=25, key+' L'+L+': nível mestre gera contas válidas, variadas e faladas ('+set.size+' distintas, '+bad+' ruins)');
    }
  }
}
// metas de tempo crescem ao longo de cada trilha (exceto o salto proposital de multiplicação/raiz) e existe dica nos dois idiomas
for(const key of TRACK_ORDER){
  TRACKS[key].levels.forEach((l,i)=>{
    ok(l.goal>=500 && l.goal<=20000, key+' L'+(i+1)+' meta plausível');
    ok(Array.isArray(l.tip) && l.tip[0] && l.tip[1], key+' L'+(i+1)+' tem dica PT/EN');
    ok(Array.isArray(l.n) && l.n[0] && l.n[1], key+' L'+(i+1)+' tem nome PT/EN');
  });
}

// potência/raiz existem só dentro de expressões e são tranquilas (base ≤ 13)
ok(!TRACKS.potencia && !TRACKS.raiz, 'não há trilhas próprias de potência/raiz');
{
  const E = 'expressoes';
  let seen = 0, tooBig = 0, cubes = 0, negs = 0;
  for(let L=1; L<=TRACKS[E].levels.length; L++) for(let i=0;i<150;i++){
    const it = Engine.generateItem(E, L, Math.random(), {});
    (it.terms||[]).forEach(t=>{
      if(t.kind==='power'){ seen++; if(Math.abs(t.base)>13 || (t.exp!==2 && !(t.exp===3 && Math.abs(t.base)<=5))) tooBig++; if(t.exp===3) cubes++; if(t.base<0) negs++; }
      if(t.kind==='radical'){ seen++; if(t.value>13 || t.index!==2) tooBig++; }
    });
  }
  ok(seen>0 && tooBig===0, 'potências/raízes em expressões: quadrados ≤ 13, cubos ≤ 5 ('+seen+' vistas, '+tooBig+' fora do limite)');
  ok(cubes>0 && negs>0, 'há cubos e bases negativas nas expressões');
  // Potências/raízes também são permitidas na trilha própria; Base 10 mantém 10ⁿ.
  let outside = 0, badOutside = 0;
  for(const key of Object.keys(TRACKS)) if(key!==E) for(let L=1; L<=TRACKS[key].levels.length; L++) for(let i=0;i<60;i++){
    const it = Engine.generateItem(key, L, Math.random(), {});
    (it.terms||[]).forEach(t=>{
      if(t.kind==='radical'){ outside++; if(key!=='potencias'||(t.index===2?t.value>20:t.value>10)) badOutside++; }
      else if(t.kind==='power'){ outside++; if(!(key==='base10'&&t.base===10)&&!(key==='potencias'&&Math.abs(t.base)<=15&&Math.abs(t.exp)<=4)) badOutside++; }
    });
  }
  ok(outside>0 && badOutside===0, 'potências/raízes fora de Expressões respeitam os limites de Potências e Raízes/Base 10 ('+outside+' vistas, '+badOutside+' fora)');
}
/* ---------- 1a2. TRILHAS NOVAS: Comparações, Base 10 e Unidades ---------- */
{
  // Comparações: operandos inteiros exatos e relação por multiplicação cruzada (sem float).
  let cmpBad = 0, maxCmp = 0;
  for(let L=1; L<=TRACKS.comparacoes.levels.length; L++) for(let i=0;i<250;i++){
    const it = Engine.generateItem('comparacoes', L, Math.random(), {});
    const l = it.left, r = it.right;
    if(!l || !r || !Number.isInteger(l.num) || !Number.isInteger(l.den) || !Number.isInteger(r.num) || !Number.isInteger(r.den) || l.den<=0 || r.den<=0) cmpBad++;
    else if(it.answer!==Math.sign(l.num*r.den - r.num*l.den)) cmpBad++;
    else maxCmp = Math.max(maxCmp, Math.abs(l.num/l.den), Math.abs(r.num/r.den));
  }
  ok(cmpBad===0, 'comparações: operandos inteiros e relação exata por multiplicação cruzada');
  ok(maxCmp<=2000, 'comparações: valores dos operandos ficam ≤ 2000 ('+maxCmp.toFixed(1)+')');
  // Regressão: nada de casos óbvios (ex.: 25% de 4² ? 5³ → 4 contra 125) nas trilhas de porcentagem,
  // quase-empates e mistas. Os níveis 4 (mesmo expoente) e 6 (sinais) são conceituais e ficam de fora.
  let cmpFar = 0, cmpEq = 0, cmpTot = 0;
  for(const L of [1,2,3,5,7,8,9,10,11]) for(const m of [0.5,1]) for(let i=0;i<200;i++){
    const it = Engine.generateItem('comparacoes', L, m, {});
    const a = it.left.num/it.left.den, b = it.right.num/it.right.den;
    if(Math.abs(a-b)/Math.max(Math.abs(a),Math.abs(b))>0.30) cmpFar++;
    if(it.answer===0) cmpEq++;
    cmpTot++;
  }
  ok(cmpFar===0, 'comparações: os dois lados ficam a ≤ 30% um do outro nos níveis não conceituais ('+cmpFar+' fora)');
  ok(cmpEq/cmpTot<0.25, 'comparações: "=" não domina a trilha ('+(100*cmpEq/cmpTot).toFixed(0)+'%)');

  // Nível 10 e 11: os dois lados nunca repetem o mesmo termo (12² ? 12² + 7).
  let cmpRepeat = 0;
  for(const L of [10,11]) for(let i=0;i<3000;i++){
    const it = Engine.generateItem('comparacoes', L, Math.random(), {});
    const terms = s=>s.match(/√\d+|\d+[²³⁴⁵⁶⁷]/g)||[];
    if(terms(it.left.texto).some(x=>terms(it.right.texto).includes(x))) cmpRepeat++;
  }
  ok(cmpRepeat===0, 'comparações: níveis altos não repetem termo dos dois lados ('+cmpRepeat+')');

  // Unidades: o fator guardado confere com a tabela e a escada completa fica em valores pequenos.
  let unitBad = 0, ladderMax = 0;
  for(let L=1; L<=TRACKS.unidades.levels.length; L++) for(let i=0;i<250;i++){
    const it = Engine.generateItem('unidades', L, Math.random(), {});
    const table = UNIT_TABLES[it.unitType];
    if(!table || Math.abs(it.factor - table.units[it.from]/table.units[it.to])>1e-9) unitBad++;
    else if(it.answer!==round6b10(it.value*it.factor)) unitBad++;
    if(L===3) ladderMax = Math.max(ladderMax, Math.abs(it.value), Math.abs(it.answer));
  }
  ok(unitBad===0, 'unidades: fator e resposta conferem com a tabela');
  ok(ladderMax>0 && ladderMax<=5000, 'unidades L3 (escada completa): os dois lados ficam ≤ 5000 ('+ladderMax+')');
}
/* ---------- 1b. EXPRESSÕES COM GRUPOS (sinal, ÷, ( ) [ ] { }, potência de grupo) ---------- */
{
  const E = 'expressoes', N = TRACKS[E].levels.length;
  ok(N===15, 'trilha Expressões tem 15 levels ('+N+')');
  const caps = {7:100, 8:100, 9:100, 10:150, 11:120};
  const seen = {}; let bad = 0; const badSamples = [];
  for(let L=7; L<=11; L++){
    seen[L] = new Set();
    for(const m of [0, 0.5, 1]) for(let i=0;i<300;i++){
      const it = Engine.generateItem(E, L, m, {});
      const tag = 'L'+L+'/m'+m+' '+it.exprText;
      const flag = msg=>{ bad++; if(badSamples.length<8) badSamples.push(tag+': '+msg); };
      seen[L].add(it.exprText);
      if(it.op!=='expressao_composta' || !it.tree) { flag('não é item com árvore'); continue; }
      const parsed = parseExprText(it.exprText);
      if(!Number.isInteger(parsed)) flag('texto não calcula inteiro/÷ inexato ('+parsed+')');
      if(parsed!==it.answer) flag('resposta '+it.answer+' ≠ texto '+parsed);
      if(exprEval(it.tree)!==it.answer) flag('árvore diverge da resposta');
      if(exprToText(it.tree)!==it.exprText) flag('texto ≠ árvore');
      if(!bracketsMatchDepth(it.exprText)) flag('símbolo ( ) [ ] { } não bate com o aninhamento');
      if(Math.abs(it.answer)>caps[L]) flag('resultado explodiu ('+it.answer+' > '+caps[L]+')');
      const lits = (it.exprText.match(/[0-9]+/g)||[]).map(Number);
      if(Math.max(...lits)>caps[L]) flag('operando grande demais');
      if(L===7 && !(it.exprText.includes('−(') || it.exprText.includes('− ('))) flag('L7 sem sinal − na frente do parêntese');
      if(L===8 && !it.exprText.includes('÷')) flag('L8 sem divisão');
      if(L===9 && !(it.exprText.includes('[') && !it.exprText.includes('{'))) flag('L9 deve ter [ ] e nunca { }');
      if(L===10 && !(it.exprText.includes('{') && it.exprText.includes('[') && it.exprText.includes('('))) flag('L10 deve ter { [ ( ) ] }');
      if(L===11 && !/[²³]/.test(it.exprText)) flag('L11 sem potência');
    }
  }
  ok(bad===0, 'expressões com grupos: '+bad+' problemas → '+badSamples.join(' | '));
  ok([7,8,9,10,11].every(L=>seen[L].size>=40), 'níveis novos têm variedade (≥40 contas distintas em 900 sorteios): '+[7,8,9,10,11].map(L=>L+':'+seen[L].size).join(' '));
  // colchetes/chaves só existem a partir dos levels novos; potência de grupo e a armadilha do sinal aparecem
  let early = 0, trapNegPow = 0, trapGroupNeg = 0, groupPow = 0, leftToRight = 0;
  for(const key of TRACK_ORDER) for(let L=1; L<=TRACKS[key].levels.length; L++) for(let i=0;i<60;i++){
    const it = Engine.generateItem(key, L, Math.random(), {});
    if(['[',']','{','}'].some(c=>(it.exprText||'').includes(c)) && !(key===E && L>=9)) early++;
  }
  for(let i=0;i<600;i++){
    const t = Engine.generateItem(E, 11, Math.random(), {}).exprText;
    if(/−[0-9]²/.test(t)) trapNegPow++;
    if(/[(]−[0-9]+[)]²/.test(t)) trapGroupNeg++;
    if(t.includes(')²') || t.includes(')³')) groupPow++;
    const t8 = Engine.generateItem(E, 8, Math.random(), {}).exprText;
    if(/^[0-9]+ ÷ [0-9]+ × [0-9]+$/.test(t8)) leftToRight++;
  }
  ok(early===0, 'colchetes/chaves não vazam para outras trilhas/levels ('+early+')');
  ok(trapNegPow>0 && trapGroupNeg>0, 'L11 treina −3² e (−3)² ('+trapNegPow+' / '+trapGroupNeg+')');
  ok(groupPow>0, 'L11 tem potência aplicada a um grupo ('+groupPow+')');
  ok(leftToRight>0, 'L8 tem a armadilha a ÷ b × c (esq→dir) ('+leftToRight+')');
  // a ordem esq→dir realmente importa nessas contas (a resposta correta ≠ o erro clássico a ÷ (b × c))
  const p = parseExprText('24 ÷ 6 × 2'), q = parseExprText('−3² + 20'), r = parseExprText('(−3)² + 20'), t = parseExprText('20 − (5 − 2)'), u = parseExprText('{30 − [4 + (9 − 6)]} × 2');
  ok(p===8 && q===11 && r===29 && t===17 && u===46, 'verificador independente: 24÷6×2=8, −3²+20=11, (−3)²+20=29, 20−(5−2)=17, {30−[4+(9−6)]}×2=46 ('+[p,q,r,t,u]+')');
  ok(Number.isNaN(parseExprText('7 ÷ 2')), 'verificador acusa divisão inexata');
}
{ // renderização: o que aparece na tela (concatenando os nós) é exatamente a conta, e o formato do símbolo segue o aninhamento
  const real = document.createElement;
  const mk = ()=>{ const el = {children:[], className:'', textContent:'', classList:{add(){},remove(){},toggle(){},contains(){return false;}},
    append(...k){ k.forEach(x=>el.children.push(x)); }, appendChild(x){ el.children.push(x); }, style:{setProperty(){}}, setAttribute(){}, replaceChildren(){ el.children.length=0; } }; return el; };
  document.createElement = ()=>mk();
  const flat = n=> n.children.length ? n.children.map(flat).join('') : n.textContent;
  let bad = 0; const samples = [];
  try{
    for(let L=7; L<=11; L++) for(let i=0;i<150;i++){
      const it = Engine.generateItem('expressoes', L, Math.random(), {});
      const shown = flat(UI.mathExpr(it.tree)), expected = it.exprText.split(' ').join('').split('²').join('2').split('³').join('3'); // expoente vira <sup>2</sup> na tela
      if(shown!==expected){ bad++; if(samples.length<4) samples.push(shown+' ≠ '+expected); }
    }
  } finally { document.createElement = real; }
  ok(bad===0, 'tela desenha exatamente a conta (símbolos e sinais): '+bad+' diferenças → '+samples.join(' | '));
}
/* ---------- 2. FALA ---------- */
{
  let threw = 0;
  for(const key of TRACK_ORDER){
    for(let L=1; L<=TRACKS[key].levels.length; L++){
      for(let i=0;i<20;i++){
        const it = Engine.generateItem(key, L, Math.random(), {});
        for(const lang of ['pt-BR','en-US']){
          try{ const s = spokenPhrase(it, lang); if(typeof s!=='string' || !s.length) threw++; }catch(e){ threw++; }
        }
      }
    }
  }
  ok(threw===0, 'spokenPhrase falhou em '+threw+' casos');
}
{ // fala de grupos: cada símbolo é dito pelo NOME (abre colchetes / abre chaves) e nada vem "undefined"
  let bad = 0; const samples = [];
  const check = (L, lang, must)=>{
    for(let i=0;i<80;i++){
      const it = Engine.generateItem('expressoes', L, Math.random(), {});
      const sp = spokenPhrase(it, lang);
      if(/undefined|NaN|object/.test(sp) || !must.every(w=>sp.includes(w))){ bad++; if(samples.length<5) samples.push(L+'/'+lang+': '+it.exprText+' → '+sp); }
    }
  };
  check(9, 'pt-BR', ['abre colchetes','fecha colchetes','abre parênteses','fecha parênteses']);
  check(10, 'pt-BR', ['abre chaves','fecha chaves','abre colchetes','abre parênteses']);
  check(9, 'en-US', ['open bracket','close bracket','open parenthesis']);
  check(10, 'en-US', ['open brace','close brace','open bracket']);
  check(7, 'pt-BR', ['menos','abre parênteses']);
  check(8, 'pt-BR', ['dividido por']);
  check(11, 'pt-BR', ['elevado a']);
  ok(bad===0, 'fala das expressões com grupos: '+bad+' problemas → '+samples.join(' | '));
  const sp = spokenPhrase({op:'expressao_composta', tree:X.bin('soma', X.neg(X.pow(X.num(3),2)), X.num(20))}, 'pt-BR');
  ok(sp==='menos 3 elevado a 2 mais 20', 'fala de −3² + 20: "'+sp+'"');
}
{ // migração: trilha ganhou levels depois de concluída → reabre no primeiro level sem estrela; outras ficam como estão
  const full = {}; for(let l=1;l<=6;l++) full[l] = 3;
  const d = Store.normalize({tracks:{expressoes:{placed:true, level:6, done:true, rank:2, stars:full}}});
  const tr = d.tracks.expressoes;
  ok(tr.done===false && tr.level===7 && tr.rank===0, 'trilha concluída antes dos levels novos reabre no level 7 (done='+tr.done+', level='+tr.level+')');
  ok(tr.stars[6]===3, 'estrelas já conquistadas são mantidas');
  const starsAll = {}; for(let l=1;l<=TRACKS.soma.levels.length;l++) starsAll[l] = 2;
  const d2 = Store.normalize({tracks:{soma:{ladder:2, nlev:TRACKS.soma.levels.length, placed:true, level:TRACKS.soma.levels.length, done:true, rank:1, stars:starsAll}}});
  ok(d2.tracks.soma.done===true && d2.tracks.soma.rank===1, 'trilha realmente concluída continua concluída');
}


/* ---------- 1c. LEVELS DE VÁRIAS PARCELAS (mesma operação repetida) e EXPRESSÕES GRANDES ---------- */
{
  // [level, nº mínimo e máximo de números, dígitos máximos do maior número]
  const specs = {
    soma:{5:[3,3,2], 8:[3,3,3], 11:[4,4,3], 14:[4,4,4]},
    subtracao:{5:[3,3,2], 8:[3,3,3], 11:[4,4,4]},
    multiplicacao:{3:[3,4,1], 6:[3,3,2], 11:[3,3,2]},
    divisao:{3:[3,3,3], 6:[3,3,3], 9:[4,4,4]}
  };
  const OPK = {soma:'soma', subtracao:'subtracao', multiplicacao:'multiplicacao', divisao:'divisao'};
  let bad = 0; const samples = [];
  Object.keys(specs).forEach(key=>{
    const n = TRACKS[key].levels.length;
    ok(Object.keys(specs[key]).length>=3, key+': pelo menos 3 levels de várias parcelas');
    for(let L=1; L<=n; L++){
      const isChain = !!specs[key][L], seenMulti = {n:0, plain:0};
      for(const m of [0,0.5,1]) for(let i=0;i<150;i++){
        const it = Engine.generateItem(key, L, m, {kind:'practice'});
        const flag = msg=>{ bad++; if(samples.length<8) samples.push(key+'/L'+L+'/m'+m+' '+it.exprText+': '+msg); };
        const multi = !!(it.features && it.features.chain);
        if(multi!==isChain){ if(!(it.features&&it.features.neg)) flag(isChain ? 'level de várias parcelas gerou conta de 2 números' : 'level normal gerou várias parcelas'); }
        if(!isChain) continue;
        const [lo, hi, dig] = specs[key][L];
        if(!it.terms || it.terms.length<lo || it.terms.length>hi) flag('nº de parcelas '+(it.terms&&it.terms.length));
        if(!it.ops.every(o=>o===OPK[key])) flag('mistura de operações '+it.ops);
        if(it.op!==OPK[key]) flag('op da trilha trocada');
        const vals = it.terms.map(t=>t.value);
        if(Math.max(...vals.map(digitCount))>dig) flag('número com mais de '+dig+' dígitos');
        let v = vals[0];
        for(let j=1;j<vals.length;j++){
          if(key==='divisao' && v%vals[j]!==0) flag('divisão inexata no passo '+j);
          v = applyOp2(it.ops[j-1], v, vals[j]);
          if(key==='subtracao' && v<=0) flag('resultado do passo ≤ 0');
        }
        if(v!==it.answer) flag('resposta '+it.answer+' ≠ '+v);
        if(!(it.answer>0)) flag('resposta não positiva');
        if(it.isReversePath || it.digitKey) flag('conta de parcelas com marca de tabuada');
      }
    }
  });
  ok(bad===0, 'levels de várias parcelas: '+bad+' problemas → '+samples.join(' | '));
  // equilíbrio: cada trilha básica mistura levels de 2 números (os grandes ficam) e de várias parcelas
  for(const key of Object.keys(specs)){
    const n = TRACKS[key].levels.length, nc = Object.keys(specs[key]).length;
    ok(n-nc>=6 && nc>=3, key+': '+(n-nc)+' levels de 2 números mantidos + '+nc+' de várias parcelas');
    ok(!!specs[key][EXT_BASE[key]], key+': a escada original terminava em um level de várias parcelas');
    const goals = TRACKS[key].levels.map(l=>l.goal);
    Object.keys(specs[key]).forEach(L=>{ ok(goals[L-1]>goals[L-2], key+' L'+L+': meta de tempo maior que a do level anterior'); });
  }
  // texto/voz de conta com 4 parcelas
  const it4 = Engine.generateItem('soma', 11, 0.5, {kind:'practice'});
  ok(/^[0-9]+ [+] [0-9]+ [+] [0-9]+ [+] [0-9]+$/.test(it4.exprText) && spokenPhrase(it4,'pt-BR').split(' mais ').length===4, 'texto e fala de 4 parcelas: '+it4.exprText+' → '+spokenPhrase(it4,'pt-BR'));

  // Expressões grandes (12–15): números maiores que nos levels 7–11, todos os estilos misturados
  const caps = {12:500, 13:900, 14:1200, 15:1800}, maxChars = {12:26, 13:30, 14:34, 15:38};
  let eb = 0, relaxed = 0, total = 0; const es = []; const seen = {};
  for(let L=12; L<=15; L++){
    seen[L] = new Set();
    for(const m of [0,0.5,1]) for(let i=0;i<300;i++){
      const it = Engine.generateItem('expressoes', L, m, {});
      const flag = msg=>{ eb++; if(es.length<8) es.push('L'+L+'/m'+m+' '+it.exprText+': '+msg); };
      seen[L].add(it.exprText); total++;
      if(it.op!=='expressao_composta' || !it.tree){ flag('sem árvore'); continue; }
      const parsed = parseExprText(it.exprText);
      if(parsed!==it.answer || exprEval(it.tree)!==it.answer) flag('resposta diverge do texto ('+parsed+')');
      if(exprToText(it.tree)!==it.exprText) flag('texto ≠ árvore');
      if(!Number.isInteger(it.answer) || it.answer<2) flag('resposta fora do esperado');
      if(it.answer>caps[L]) relaxed++;
      if(it.exprText.length>maxChars[L]) relaxed++;
      if(!bracketsMatchDepth(it.exprText)) flag('símbolo ( ) [ ] { } não bate com o aninhamento');
      if(new Set(it.exprText.match(/[+−×÷]/g)).size<3) flag('menos de 3 tipos de operação');
      const hasP = it.exprText.includes('('), hasB = it.exprText.includes('['), hasC = it.exprText.includes('{');
      if(L===12 && (hasP||hasB||hasC)) flag('L12 não pode ter grupos');
      if(L===13 && !(hasP && !hasB && !hasC)) flag('L13 só com parênteses');
      if(L===14 && !(hasP && hasB && !hasC)) flag('L14 com [ ( ) ] e sem chaves');
      if(L===15 && !(hasP && hasB && hasC)) flag('L15 com { [ ( ) ] }');
      // divisões exatas em todos os passos: nada de resultado intermediário fracionado
      (function chk(nd){ if(nd.t==='bin'){ if(nd.op==='divisao' && exprEval(nd.l)%exprEval(nd.r)!==0) flag('divisão inexata'); if(exprEval(nd)<0) flag('passo negativo'); chk(nd.l); chk(nd.r); } else if(nd.t==='group') chk(nd.e); else if(nd.t==='pow') chk(nd.base); })(it.tree);
    }
  }
  ok(eb===0, 'expressões grandes (12–15): '+eb+' problemas → '+es.join(' | '));
  ok(relaxed/total<0.005, 'teto de valor/tamanho do texto respeitado (afrouxado em '+relaxed+' de '+total+' contas)');
  ok([12,13,14,15].every(L=>seen[L].size>=150), 'expressões grandes têm variedade: '+[12,13,14,15].map(L=>L+':'+seen[L].size).join(' '));
  // os números das expressões novas são maiores que os dos levels de grupos (7–11)
  const medLit = L=>{ const a=[]; for(let i=0;i<300;i++) a.push(...(Engine.generateItem('expressoes',L,0.5,{}).exprText.match(/[0-9]+/g)||[]).map(Number)); a.sort((x,y)=>x-y); return a[a.length>>1]; };
  ok(medLit(13)>medLit(9) && medLit(14)>medLit(10), 'números típicos das expressões 13/14 maiores que os dos levels 9/10 ('+medLit(13)+'>'+medLit(9)+', '+medLit(14)+'>'+medLit(10)+')');
}

/* ---------- 1d. MIGRAÇÃO DA ESCADA DE LEVELS (progresso salvo antes dos levels de parcelas) ---------- */
{
  // as formas dos levels antigos continuam as mesmas depois do remapeamento
  const oldShapes = {
    soma:[[1,1],[2,1],[2,2],[2,2],[3,2],[3,3],[4,3],[4,4]],
    subtracao:[[1,1],[2,1],[2,2],[2,2],[3,2],[3,3],[4,3],[4,4]],
    multiplicacao:[[1,1],[1,1],[2,1],[2,1],[2,2],[2,2],[3,1],[3,2]],
    divisao:[null,null,[2,1],[3,1],[3,2],[4,1]]
  };
  // frações/equações: os levels antigos mantêm o NOME depois de remapeados
  const oldNames = {
    fracoes:['Comparar: mesmo denominador ou numerador','Comparar: multiplicação cruzada','Soma e subtração (mesmo denominador)','Multiplicar e dividir frações','Comparar quase-empates'],
    equacoes:['x + b = c','ax = c','ax + b = c','ax + b = cx + d','Com números negativos']
  };
  Object.keys(oldNames).forEach(key=>{
    ok(LADDERS[key].map.length===oldNames[key].length, key+': mapa cobre os 5 levels antigos');
    oldNames[key].forEach((nm,i)=>ok(levelDef(key, LADDERS[key].map[i]).n[0]===nm, key+': level antigo '+(i+1)+' → '+LADDERS[key].map[i]+' mantém o nome'));
    ok(LADDERS[key].map.every((v,i,a)=>i===0 || v>a[i-1]) && LADDERS[key].map[4]<=trackLevels(key), key+': mapa crescente e dentro da escada');
  });
  Object.keys(oldShapes).forEach(key=>{
    ok(LADDERS[key].map.length===oldShapes[key].length, key+': mapa cobre todos os levels antigos');
    oldShapes[key].forEach((sh,i)=>{
      const nw = levelDef(key, LADDERS[key].map[i]);
      ok(JSON.stringify(nw.shape)===JSON.stringify(sh), key+': level antigo '+(i+1)+' → novo '+LADDERS[key].map[i]+' mantém a forma ('+JSON.stringify(sh)+')');
    });
    ok(LADDERS[key].map.every((v,i,a)=>i===0 || v>a[i-1]), key+': mapa crescente');
  });
  const t0 = Date.now();
  const old = {
    tracks:{
      soma:{placed:true, level:5, xp:30, stars:{1:3, 5:2, 8:1}, climb:{level:6, need:12, results:[]}, bestMedian:{5:3000}, window:[{ms:3000, correct:true, level:5, kind:'practice'}]},
      multiplicacao:{placed:true, level:3, xp:10, stars:{1:3,2:3}},
      expressoes:{placed:true, level:4, stars:{1:3}}
    },
    seenTips:{'soma:5':true, 'multiplicacao:3':true, 'divisao:2':true},
    log:[[t0, TRACK_ORDER.indexOf('soma'), 5, 0.5, 3000, 2500, 1, 'ok','x',0, 0], [t0, TRACK_ORDER.indexOf('divisao'), 5, 0.5, 3000, 2500, 1, 'ok','x',0, 0]],
    events:[{type:'levelUp', key:'soma', level:5, newLevel:6, stars:1}, {type:'levelUp', key:'divisao', level:2, newLevel:3, stars:1}]
  };
  const snapshot = JSON.stringify(old);
  const d = Store.normalize(old);
  const so = d.tracks.soma;
  ok(JSON.stringify(old)===snapshot, 'normalize não altera o objeto de entrada');
  ok(so.ladder===2 && so.level===6 && so.xp===30, 'soma: level antigo 5 (3 dígitos + 2 dígitos) → novo 6, XP mantido ('+so.level+')');
  ok(so.stars[1]===3 && so.stars[6]===2 && so.stars[10]===1 && !so.stars[5] && !so.stars[8], 'soma: estrelas acompanham os levels antigos: '+JSON.stringify(so.stars));
  ok(so.climb && so.climb.level===7, 'soma: subida em andamento aponta para o novo level (7)');
  ok(so.bestMedian[6]===3000 && so.bestMedian[5]===undefined, 'soma: recorde de tempo acompanha o level');
  ok(so.window[0].level===6, 'soma: janela de contas recentes acompanha o level');
  ok(d.tracks.multiplicacao.level===4 && d.tracks.multiplicacao.stars[4]===undefined && d.tracks.multiplicacao.stars[1]===3 && d.tracks.multiplicacao.stars[2]===3, 'multiplicação: level antigo 3 (11–19 × 1 dígito) → novo 4');
  ok(d.tracks.expressoes.level===4 && d.tracks.expressoes.ladder===1 && d.tracks.expressoes.stars[1]===3, 'expressões não são remapeadas (só ganharam levels no fim)');
  ok(d.seenTips['soma:6'] && !d.seenTips['soma:5'] && d.seenTips['multiplicacao:4'] && d.seenTips['divisao:2'], 'dicas já vistas acompanham os levels (o level novo ainda mostra a dica): '+JSON.stringify(d.seenTips));
  ok(d.log[0][2]===6 && d.log[1][2]===5, 'histórico de contas acompanha só a trilha migrada');
  ok(d.events[0].level===6 && d.events[0].newLevel===7 && d.events[1].level===2, 'marcos acompanham o level');
  // idempotente: normalizar de novo (ou recarregar) não remapeia outra vez
  const again = Store.normalize(JSON.parse(JSON.stringify(d)));
  ok(again.tracks.soma.level===6 && again.tracks.soma.stars[6]===2 && again.log[0][2]===6 && again.seenTips['soma:6'], 'migração roda uma vez só');
  // quem tinha concluído a trilha reabre no primeiro level novo (sem estrela), com as estrelas mantidas
  const allOld = {}; for(let l=1;l<=8;l++) allOld[l] = 3;
  const done = Store.normalize({tracks:{soma:{placed:true, level:8, done:true, rank:2, stars:allOld}}}).tracks.soma;
  ok(done.done===false && done.level===5 && done.rank===0 && done.stars[10]===3 && done.stars[4]===3, 'soma concluída antes reabre no 1º level novo (L5): done='+done.done+' level='+done.level);
  // dado novo e dado sem trilhas
  ok(Store.normalize({}).tracks.soma===undefined && Engine.newTrack('soma').ladder===2 && Engine.newTrack('expressoes').ladder===1, 'trilha nova já nasce na escada nova');
  // frações e equações: progresso salvo na escada antiga acompanha os levels (nomes preservados)
  {
    const oldF = Store.normalize({tracks:{
      fracoes:{placed:true, level:4, xp:20, stars:{1:3,3:2,4:1}, climb:{level:5, need:12, results:[]}, bestMedian:{4:5000}},
      equacoes:{placed:true, level:3, stars:{1:3,2:3,3:1}}}, seenTips:{'fracoes:4':true,'equacoes:3':true}});
    const f = oldF.tracks.fracoes, e = oldF.tracks.equacoes;
    ok(f.ladder===2 && f.level===7 && f.stars[1]===3 && f.stars[4]===2 && f.stars[7]===1 && f.climb.level===9 && f.bestMedian[7]===5000, 'frações: level antigo 4 (multiplicar/dividir) → 7, estrelas/subida/recorde acompanham: '+JSON.stringify(f.stars));
    ok(e.ladder===2 && e.level===4 && e.stars[1]===3 && e.stars[2]===3 && e.stars[4]===1, 'equações: level antigo 3 (ax + b = c) → 4: '+JSON.stringify(e.stars));
    ok(oldF.seenTips['fracoes:7'] && oldF.seenTips['equacoes:4'] && !oldF.seenTips['fracoes:4'], 'dicas vistas de frações/equações acompanham');
    const allF = {1:3,2:3,3:3,4:3,5:3};
    const dn = Store.normalize({tracks:{fracoes:{placed:true, level:5, done:true, stars:allF}, equacoes:{placed:true, level:5, done:true, stars:allF}}}).tracks;
    ok(!dn.fracoes.done && dn.fracoes.level===2 && !dn.equacoes.done && dn.equacoes.level===3, 'frações/equações concluídas antes reabrem no 1º level novo sem estrela: '+dn.fracoes.level+'/'+dn.equacoes.level);
    ok(Engine.newTrack('fracoes').ladder===2 && Engine.newTrack('equacoes').ladder===2, 'frações/equações novas já nascem na escada nova');
  }
  // trilhas já concluídas (Mestre) reabrem no 1º nível acrescentado, sem perder estrelas/patente antiga
  {
    const oldTops = {fracoes:11, equacoes:10, comparacoes:9, potencias:7}, oldTracks = {};
    Object.keys(oldTops).forEach(k=>{
      const stars = {}; for(let l=1;l<=oldTops[k];l++) stars[l]=3;
      oldTracks[k] = {ladder:2, placed:true, level:oldTops[k], nlev:oldTops[k], done:true, rank:3, stars};
    });
    const reopened = Store.normalize({tracks:oldTracks}).tracks;
    Object.keys(oldTops).forEach(k=>{
      const tr = reopened[k], first = oldTops[k]+1;
      ok(!tr.done && tr.level===first && tr.extOpened===first && tr.nlev===TRACKS[k].levels.length && tr.rank===0,
        k+': Mestre reabre no novo nível '+first+' ('+JSON.stringify({done:tr.done,level:tr.level,extOpened:tr.extOpened,nlev:tr.nlev,rank:tr.rank})+')');
      ok(tr.stars[oldTops[k]]===3 && !tr.stars[TRACKS[k].levels.length], k+': estrelas antigas ficam; nível novo começa sem estrela');
    });
  }
  // resposta em fração simplificada: só a forma irredutível vale
  {
    const q = {answerFrac:{n:3,d:4}}, w = {answerFrac:{n:3,d:1}};
    ok(answerMatches('3/4',q) && !answerMatches('6/8',q) && !answerMatches('3',q) && !answerMatches('3/',q) && !answerMatches('/4',q) && !answerMatches('0,75',q), 'resposta em fração: 3/4 vale; 6/8, 3, "3/" e 0,75 não');
    ok(answerMatches('3',w) && !answerMatches('6/2',w) && fmtAnswer(w)==='3' && fmtAnswer(q)==='3/4', 'resposta inteira simplificada: 3 vale, 6/2 não; texto da resposta certa');
    // voz: nenhuma conta nova gera "undefined"/"NaN"/"[object" em nenhum idioma
    let badSpeech = 0;
    for(const key of ['fracoes','equacoes']) for(let l=1;l<=trackLevels(key);l++) for(let i=0;i<40;i++){
      const it = Engine.generateItem(key, l, Math.random(), {});
      for(const lang of ['pt-BR','en-US']){ const sp = spokenPhrase(it, lang); if(!sp || /undefined|NaN|\\[object/.test(sp)) badSpeech++; }
    }
    ok(badSpeech===0, 'voz das frações/equações novas sem "undefined": '+badSpeech+' ruins');
    const sp = spokenPhrase({op:'equacao', eqL:['2(x + 4)'], eqR:['26'], exprText:'2(x + 4) = 26', answer:9}, 'pt-BR');
    ok(sp==='2 vezes abre parênteses x mais 4 fecha parênteses igual a 26', 'voz: 2(x + 4) = 26 → "'+sp+'"');
    const sp2 = spokenPhrase({op:'equacao', eqL:[{n:'x + 4', d:'3'}], eqR:['7'], exprText:'(x + 4)/3 = 7', answer:17}, 'pt-BR');
    ok(sp2==='abre parênteses x mais 4 fecha parênteses sobre 3 igual a 7', 'voz: (x + 4)/3 = 7 → "'+sp2+'"');
    // variedade: cada level novo produz contas diferentes (não degenera)
    const kinds = {};
    [['fracoes',2],['fracoes',5],['fracoes',6],['fracoes',8],['fracoes',10],['fracoes',11],['equacoes',3],['equacoes',5],['equacoes',7],['equacoes',8],['equacoes',10]].forEach(([k,l])=>{
      const set = new Set(); for(let i=0;i<300;i++) set.add(Engine.generateItem(k,l,Math.random(),{}).exprText); kinds[k+l] = set.size;
    });
    ok(Object.values(kinds).every(n=>n>=25), 'levels novos têm variedade (≥25 contas distintas em 300): '+JSON.stringify(kinds));
  }
}

/* ---------- 3. MOTOR ---------- */
// 3a. nivelamento: usuário forte termina alto, usuário fraco termina baixo
{
  freshStore();
  const key = 'multiplicacao', n = TRACKS[key].levels.length;
  const strong = runBlock({kind:'placement', track:key, level:Engine.startLevel(key), count:PLACEMENT_ITEMS}, it=>({correct:true, ms:it.goalMs*0.6}));
  const lvStrong = Engine.track(key).level;
  ok(Engine.track(key).placed, 'nivelamento marca a trilha como nivelada');
  ok(strong.some(o=>o.out.events.some(e=>e.type==='placed')), 'nivelamento emite evento placed');
  freshStore();
  runBlock({kind:'placement', track:key, level:Engine.startLevel(key), count:PLACEMENT_ITEMS}, it=>({correct:false, ms:it.goalMs*3, typed:'7777777'}));
  const lvWeak = Engine.track(key).level;
  ok(lvStrong>lvWeak, 'nivelamento: forte ('+lvStrong+') > fraco ('+lvWeak+')');
  ok(lvStrong<=n && lvWeak>=1, 'nivelamento dentro dos limites');
  ok(lvStrong>=Engine.startLevel(key), 'usuário que acerta tudo rápido não começa abaixo do ponto médio');
  ok(lvWeak<=Math.max(2, Engine.startLevel(key)-1), 'usuário que erra tudo começa baixo (level '+lvWeak+')');
}
// 3b. passo de m: pequeno, sobe no sucesso, desce no fracasso, nunca sai de [0,1]
{
  freshStore(); placeAll(3, 0.5);
  const tr = Engine.track('soma'); let maxStep = 0;
  const run = (correct, ms)=>runBlock({kind:'practice', track:'soma', level:3, count:BLOCK_MAX}, it=>{ return {correct, ms:it.goalMs*ms}; });
  let before = tr.m;
  run(true, 0.5); ok(tr.m>before, 'm sobe quando acerta rápido');
  before = tr.m;
  run(false, 2.5); ok(tr.m<before, 'm desce quando erra');
  for(let r=0;r<40;r++){
    runBlock({kind:'practice', track:'soma', level:3, count:BLOCK_MAX}, it=>{ const m0 = tr.m; const c = Math.random()<0.6; setImmediate; return {correct:c, ms:it.goalMs*(c?0.8:2)}; });
  }
  // passo máximo teórico = M_ETA * max(1-rho, rho) < 0.06
  ok(M_ETA*Math.max(1-Engine.rho(), Engine.rho()) < 0.06, 'passo máximo de m por conta é pequeno');
  ok(tr.m>=0 && tr.m<=1, 'm permanece em [0,1]');
}
// 3c. convergência: m se estabiliza onde a taxa de sucesso ≈ ρ*
{
  freshStore(); placeAll(4, 0.1);
  const tr = Engine.track('multiplicacao'); tr.placed = true; tr.level = 4; tr.m = 0.1;
  let succ = 0, tot = 0;
  for(let r=0;r<120;r++){
    runBlock({kind:'practice', track:'multiplicacao', level:4, count:BLOCK_MAX}, it=>{
      const p = 1/(1+Math.exp(6*(it.m-0.7)));   // usuário cujo ponto de equilíbrio está perto de m≈0.55+
      const c = Math.random()<p; if(r>=60){ tot++; if(c) succ++; }
      tr.testReady = false; tr.xp = 0;           // isola o teste de qualquer prova
      return {correct:c, ms:it.goalMs*(c?0.8:2)};
    });
  }
  ok(Math.abs(succ/tot-Engine.rho())<0.08, 'taxa de sucesso estável ('+(succ/tot).toFixed(2)+') perto de ρ*='+Engine.rho());
}
// 3d. nunca desce de level por erros; XP nunca negativo
{
  freshStore(); placeAll(4, 0.3);
  const tr = Engine.track('soma');
  let minXp = Infinity;
  for(let r=0;r<30;r++){
    runBlock({kind:'practice', track:'soma', level:tr.level, count:BLOCK_MAX}, it=>({correct:false, ms:it.goalMs*3, typed:'999999'}));
    minXp = Math.min(minXp, tr.xp);
  }
  ok(tr.level>=3, 'errar muito nunca derruba o level (level='+tr.level+')');
  ok(minXp>=0, 'XP da barra nunca fica negativo');
}
// 3e. XP por zona e multiplicadores
{
  freshStore(); placeAll(3, 0.5);
  const it = Engine.generateItem('soma', 3, 0.5, {kind:'practice'});
  ok(Engine.zone(it.goalMs*0.9, it.goalMs)==='fast' && Engine.zone(it.goalMs*1.5, it.goalMs)==='ok' && Engine.zone(it.goalMs*2, it.goalMs)==='slow', 'zonas fast/ok/slow');
  ok(Engine.xpFor(it,'fast')>Engine.xpFor(it,'ok') && Engine.xpFor(it,'ok')>Engine.xpFor(it,'slow'), 'XP decresce com a zona');
  const warm = Object.assign({}, it, {isWarmup:true});
  ok(Engine.xpFor(warm,'fast')<Engine.xpFor(it,'fast'), 'aquecimento rende menos XP');
}
// 3f. barra cheia + m alto libera a prova; barra cheia com m baixo espera
{
  freshStore(); placeAll(3, 0.2);
  const tr = Engine.track('soma'); tr.xp = Engine.xpNeed(tr)-1; tr.m = 0.1;
  runBlock({kind:'practice', track:'soma', level:3, count:BLOCK_MAX}, it=>({correct:true, ms:it.goalMs*0.5}));
  // m sobe aos poucos; a prova só libera quando m>=TEST_READY_M
  let guard = 0;
  while(!tr.testReady && guard++<80){ runBlock({kind:'practice', track:'soma', level:3, count:BLOCK_MAX}, it=>({correct:true, ms:it.goalMs*0.5})); }
  ok(tr.testReady, 'prova liberada com barra cheia e m alto');
  ok(tr.m>=TEST_READY_M, 'prova só libera com m>=TEST_READY_M (m='+tr.m.toFixed(2)+')');
  const plan = Engine.planRound();
  ok(!plan.some(b=>b.kind==='test' || b.kind==='climb'), 'barra cheia só RECOMENDA: nenhuma prova/subida é imposta na rodada');
}
// 3f2. subida pedida pela pessoa: só a trilha pedida recebe contas do level seguinte
{
  freshStore(); placeAll(3, 0.5);
  const tr = Engine.track('multiplicacao'), soma = Engine.track('soma');
  ok(Engine.canClimb(tr) && Engine.startClimb('multiplicacao') && tr.climb && tr.climb.level===4, 'pedido registra subida para o level seguinte');
  ok(!Engine.startClimb('multiplicacao'), 'não duplica pedido');
  const plan = Engine.planRound();
  const cb = plan.filter(b=>b.kind==='climb');
  ok(cb.length===1 && cb[0].track==='multiplicacao' && cb[0].level===4, 'rodada geral tem bloco de subida só da trilha pedida');
  ok(cb[0].count<=CLIMB_BLOCK_MAX, 'rodada geral limita as contas de subida por bloco');
  ok(plan.filter(b=>b.track!=='multiplicacao').every(b=>b.level<=3), 'demais trilhas seguem no level normal');
  const only = Engine.planRound({onlyTrack:'multiplicacao'});
  ok(only.some(b=>b.kind==='climb' && b.count===CLIMB_ITEMS), 'treinar só a trilha traz todas as contas de subida');
  // aprovação (em duas rodadas)
  const mBefore = tr.m, sBefore = soma.level;
  let outs = runBlock({kind:'climb', track:'multiplicacao', level:4, count:5}, it=>({correct:true, ms:it.goalMs*0.7}));
  ok(outs.every(o=>o.item.level===4 && o.item.kind==='climb'), 'contas da subida vêm do level seguinte');
  ok(!outs[outs.length-1].out.blockResult.test && tr.climb && tr.climb.results.length===5, 'sem decisão antes de completar as contas');
  outs = runBlock({kind:'climb', track:'multiplicacao', level:4, count:CLIMB_ITEMS-5}, it=>({correct:true, ms:it.goalMs*0.7}));
  const r = outs[outs.length-1].out.blockResult.test;
  ok(r && r.pass && r.leveledUp && tr.level===4 && !tr.climb && tr.stars[3]>=1, 'acertos suficientes sobem de level e limpam o pedido');
  ok(tr.m<=0.2 && tr.xp===0 && !tr.testReady, 'm e barra recomeçam no level novo');
  ok(soma.level===sBefore, 'outras trilhas não mudam');
  // reprovação: nada se perde
  Engine.startClimb('multiplicacao'); const lv = tr.level, st = tr.stars[lv], xp0 = tr.xp;
  outs = runBlock({kind:'climb', track:'multiplicacao', level:lv+1, count:CLIMB_ITEMS}, it=>({correct:false, ms:it.goalMs*2, typed:'99999'}));
  const o = outs[outs.length-1].out;
  ok(o.blockResult.test && !o.blockResult.test.pass && tr.level===lv && !tr.climb, 'erros não sobem e o pedido some');
  ok(o.events.some(e=>e.type==='climbFailed') && tr.xp===xp0 && tr.stars[lv]===st, 'reprovar não tira XP, estrelas nem level');
  ok(Engine.canClimb(tr), 'dá para pedir de novo');
  // lapsos de digitação não contam; limiar de acertos
  Engine.startClimb('multiplicacao'); let i = 0;
  outs = runBlock({kind:'climb', track:'multiplicacao', level:lv+1, count:CLIMB_ITEMS}, it=>({correct:(i++%4!==0), ms:it.goalMs*0.9, typed:'99999'}));
  const r2 = outs[outs.length-1].out.blockResult.test;
  ok(r2 && r2.pass===(r2.correct>=Engine.climbPassNeed(CLIMB_ITEMS)), 'decisão segue o limiar de acertos ('+r2.correct+'/'+CLIMB_ITEMS+')');
  // acerta mas lento → não sobe
  const lv2 = tr.level; Engine.startClimb('multiplicacao');
  outs = runBlock({kind:'climb', track:'multiplicacao', level:lv2+1, count:CLIMB_ITEMS}, it=>({correct:true, ms:it.goalMs*4}));
  ok(!outs[outs.length-1].out.blockResult.test.pass && tr.level===lv2, 'acertar tudo muito devagar não sobe');
  // persistência e cancelamento
  Engine.startClimb('multiplicacao'); runBlock({kind:'climb', track:'multiplicacao', level:tr.level+1, count:3}, it=>({correct:true, ms:it.goalMs}));
  const copy = Store.normalize(JSON.parse(JSON.stringify(Store.data)));
  ok(copy.tracks.multiplicacao.climb && copy.tracks.multiplicacao.climb.results.length===3, 'subida em andamento sobrevive ao salvar/carregar');
  Engine.cancelClimb('multiplicacao'); ok(!tr.climb, 'cancelar remove o pedido');
  // último level: subir = concluir a trilha
  const dv = Engine.track('divisao'), n = TRACKS.divisao.levels.length; dv.level = n;
  Engine.startClimb('divisao'); ok(dv.climb.level===n, 'no último level a subida mira o próprio level');
  runBlock({kind:'climb', track:'divisao', level:n, count:CLIMB_ITEMS}, it=>({correct:true, ms:it.goalMs*0.5}));
  ok(dv.done, 'passar na subida do último level conclui a trilha');
}
// 3f3. subida automática: só com evidência forte
{
  freshStore(); placeAll(3, 0.95);
  const tr = Engine.track('soma'); tr.xp = Engine.xpNeed(tr)-1;
  for(let i=0;i<8 && tr.level===3;i++) runBlock({kind:'practice', track:'soma', level:3, count:BLOCK_MAX}, it=>({correct:true, ms:it.goalMs*0.5}));
  ok(tr.level===4 && !tr.testReady && tr.stars[3]>=1, 'app sobe sozinho com m alto, 20 contas ≥95% e rápidas');
  freshStore(); placeAll(3, 0.95);
  const t2 = Engine.track('soma'); t2.xp = Engine.xpNeed(t2)-1; let i = 0;
  for(let r=0;r<8;r++) runBlock({kind:'practice', track:'soma', level:3, count:BLOCK_MAX}, it=>({correct:true, ms:it.goalMs*1.4}));
  ok(t2.level===3 && t2.testReady, 'correto porém sem rapidez: só recomenda, não sobe sozinho');
  freshStore(); placeAll(3, 0.7);
  const t3 = Engine.track('soma'); t3.testReady = true;
  t3.window = Array.from({length:AUTO_UP_ITEMS}, ()=>({ms:500, correct:true, zone:'fast', lapse:false, level:3, kind:'practice'}));
  Engine._maybeAutoLevelUp(t3, {events:[]});
  ok(t3.level===3, 'm abaixo de '+AUTO_UP_M+': não sobe sozinho');
  t3.m = 0.95; Engine._maybeAutoLevelUp(t3, {events:[]});
  ok(t3.level===4, 'm no topo + janela perfeita: sobe');
}
// 3f4. contas grandes × pequenas: limite decide, meta só bonifica
{
  freshStore(); placeAll(6, 0.5);
  const tr = Engine.track('soma');
  let big=0, small=0, mS=[], mB=[];
  for(let r=0;r<10;r++) runBlock({kind:'practice', track:'soma', level:6, count:BLOCK_MAX}, it=>{
    if(!it.isWarmup){ if(it.size==='big'){ big++; mB.push(it.m); } else { small++; mS.push(it.m); } }
    return {correct:true, ms:it.goalMs*0.9};
  });
  ok(Math.abs(big-small)<=big*0.4+3 && big>0 && small>0, 'metade grande / metade pequena ('+big+'/'+small+')');
  ok(U.mean(mB)>U.mean(mS)+0.3, 'contas grandes vêm da parte alta do level');
  let gapsOk = true, orderOk = true;
  TRACK_ORDER.forEach(k=>TRACKS[k].levels.forEach((lv,i)=>{
    const a = levelTimes(k,i+1,'small'), b = levelTimes(k,i+1,'big');
    if(!(a.meta<a.limit && b.meta<b.limit && a.limit<b.limit)) orderOk = false;
    if(a.limit-a.meta>2000 || b.limit-b.meta>2000) gapsOk = false;
  }));
  ok(orderOk && gapsOk, 'meta < limite, pequena < grande, folga da meta ≤ 2 s em todos os levels');
  const g = levelTimes('soma',10,'big');
  ok(g.limit>=10000 && g.limit<=13000, 'Soma Nv10 (4 dígitos + 4 dígitos): limite grande ≈ '+(g.limit/1000)+'s');
  // entre a meta e o limite: vale como "no tempo" (não bloqueia), só rende menos XP
  const it = Engine.generateItem('soma', 6, 0.5, {kind:'practice', size:'big'});
  const mid = (it.goalMs+it.limitMs)/2;
  ok(Engine.zone(it.goalMs*0.95, it.goalMs, it.limitMs)==='fast' && Engine.zone(mid, it.goalMs, it.limitMs)==='ok' && Engine.zone(it.limitMs*1.1, it.goalMs, it.limitMs)==='slow', 'zonas: meta → fast, até o limite → ok, depois slow');
  ok(Engine.xpFor(it,'fast')>Engine.xpFor(it,'ok'), 'bater a meta rende XP extra');
  // subida: acertar tudo entre a meta e o limite passa (meta não bloqueia)
  Engine.startClimb('soma');
  const outs = runBlock({kind:'climb', track:'soma', level:7, count:CLIMB_ITEMS}, it2=>({correct:true, ms:(it2.goalMs+it2.limitMs)/2}));
  ok(outs[outs.length-1].out.blockResult.test.pass, 'tempo entre meta e limite sobe de level (meta não bloqueia)');
  // grandes contas lentas porém dentro do limite grande não reprovam
  freshStore(); placeAll(6, 0.5); Engine.startClimb('soma');
  const o2 = runBlock({kind:'climb', track:'soma', level:7, count:CLIMB_ITEMS}, it2=>({correct:true, ms:it2.limitMs*0.95}));
  ok(o2[o2.length-1].out.blockResult.test.pass, 'tudo logo abaixo do limite ainda passa');
  freshStore(); placeAll(6, 0.5); Engine.startClimb('soma');
  const o3 = runBlock({kind:'climb', track:'soma', level:7, count:CLIMB_ITEMS}, it2=>({correct:true, ms:it2.limitMs*1.5}));
  ok(!o3[o3.length-1].out.blockResult.test.pass, 'tudo acima do limite não passa');
}
// 3f5. sub-tipos: desligar um grupo tira os levels dele do treino normal, sem apagar progresso
{
  // cobertura: todo level pertence a exatamente um sub-tipo e os ids não repetem
  let cover = true, idsOk = true;
  TRACK_ORDER.forEach(k=>{
    const seen = {}, ids = trackTopics(k).map(x=>x.id);
    if(new Set(ids).size!==ids.length) idsOk = false;
    trackTopics(k).forEach(tp=>{
      if(!tp.id || !tp.levels.length) idsOk = false;
      tp.levels.forEach(l=>{ if(l<1 || l>Engine.levelCount(k) || seen[l]) cover = false; seen[l] = 1; });
    });
    for(let l=1;l<=Engine.levelCount(k);l++) if(!seen[l]) cover = false;
  });
  ok(cover && idsOk, 'todo level pertence a exatamente um sub-tipo (e ids únicos)');

  freshStore();
  const tr = Engine.track('soma');
  ok(Engine.normalizeOffTopics('soma',['big','big','nope']).join(',')==='big', 'sub-tipos desligados são saneados (dedupe, ids inválidos fora)');
  ok(Engine.normalizeOffTopics('soma',Engine.topicIds('soma')).length===0, 'nunca fica com todos os sub-tipos desligados');
  ok(Engine.setOffTopics('soma', Engine.topicIds('soma'))===false && tr.offTopics.length===0, 'setOffTopics recusa desligar o último sub-tipo');

  // nível atual em grupo desligado → vai para o próximo level ligado; barra/m recomeçam
  placeAll(5, 0.5);
  tr.level = 5; tr.xp = 99; tr.m = 0.9; tr.testReady = true;
  ok(Engine.setOffTopics('soma',['parcels']), 'desligar grupo do nível atual é aceito');
  ok(tr.level===6 && tr.xp===0 && tr.m<0.5 && !tr.testReady, 'nível atual desligado vai para o próximo ligado e zera barra/m (level='+tr.level+')');
  ok(Engine.enabledLevels(tr).join(',')==='1,2,3,4,6,7,9,10,12,13', 'levels desligados saem da lista de treino');
  ok(Engine.prevEnabledLevel(tr,6)===4 && Engine.nextEnabledLevel(tr,4)===6, 'vizinhos pulam os levels desligados');
  const view = Analytics.trackView('soma');
  ok(view.topicCount===3 && view.enabledTopics===2 && view.topics.find(tp=>tp.id==='parcels').enabled===false, 'trackView expõe os sub-tipos ligados/desligados');

  // rodada normal (inclusive "treinar só esta") nunca sorteia level desligado
  let bad = 0;
  for(let r=0;r<30;r++){
    const opts = r%2 ? {size:24} : {onlyTrack:'soma', size:24};
    Engine.planRound(opts).forEach(b=>{
      if(b.kind==='climb' || b.kind==='placement') return;
      (b.parts || [b]).forEach(p=>{ if(p.track==='soma' && !Engine.isLevelEnabled(tr,p.level)) bad++; });
    });
  }
  ok(bad===0, 'nenhum bloco de treino usa level de sub-tipo desligado ('+bad+')');

  // aquecimento sai do level ligado anterior (4), não do desligado (5)
  const block = Engine.planRound({onlyTrack:'soma', size:24}).find(b=>b.kind==='practice' && b.warmup>0);
  ok(!!block && block.level===6, 'bloco de treino fica no level ligado (6)');
  if(block){
    Engine.beginBlock(block); const it = Engine.nextItem(); Engine.abortBlock();
    ok(it && it.level===4 && it.isWarmup, 'conta de aquecimento vem do level ligado anterior (level '+(it&&it.level)+')');
  }

  // subida em andamento para um level que acabou de ser desligado é cancelada sem perder nada
  tr.climb = {level:6, need:CLIMB_ITEMS, results:[], askedAt:Date.now()};
  const stars6 = tr.stars[6], totalBefore = Engine.starsTotal(tr);
  Engine.setOffTopics('soma',['parcels','big']);
  ok(!tr.climb && tr.level===4 && Engine.starsTotal(tr)===totalBefore && tr.stars[6]===stars6, 'subida para level desligado é cancelada (estrelas ficam)');
  ok(Engine.isLevelEnabled(tr,4) && !Engine.isLevelEnabled(tr,6), 'filtro vale para os levels do grupo desligado');

  // conclusão considera só os sub-tipos ligados; religar um grupo pendente reabre a trilha
  freshStore();
  const t2 = Engine.track('soma');
  t2.placed = true; t2.level = 13; t2.offTopics = ['parcels']; t2.xp = Engine.xpNeed(t2); t2.testReady = true;
  t2.stars = {1:3,2:3,3:3,4:3,6:3,7:3,9:3,10:3,12:3};
  const outs = runBlock({kind:'test', track:'soma', level:13, count:TEST_ITEMS}, it=>({correct:true, ms:it.goalMs*0.7}));
  ok(outs[outs.length-1].out.blockResult.test.pass && t2.done, 'trilha conclui quando todos os levels LIGADOS foram passados');
  ok(t2.level===13 && !(t2.stars[5]>=1) && !(t2.stars[11]>=1) && !(t2.stars[14]>=1), 'levels do grupo desligado não impedem a conclusão');
  ok(Engine.setOffTopics('soma',[]) && !t2.done && t2.level===5 && t2.rank===0, 'religar sub-tipo com levels pendentes reabre no 1º level sem estrela');
  ok(t2.stars[1]===3 && t2.stars[10]>=1, 'religar não apaga estrelas já conquistadas');

  // religar um grupo pendente também puxa a trilha de volta mesmo se ela ainda não estava "concluída"
  freshStore();
  const t3 = Engine.track('soma');
  t3.placed = true; t3.level = 13; t3.offTopics = ['parcels'];
  t3.stars = {1:3,2:3,3:3,4:3,6:3,7:3,9:3,10:3,12:3,13:3};
  ok(Engine.setOffTopics('soma',[]) && t3.level===5 && !t3.done, 'religar grupo pendente volta ao 1º level sem estrela (level '+t3.level+')');

  // nivelamento também respeita o filtro (não começa nem passa por level desligado)
  freshStore();
  const t4 = Engine.track('soma'); t4.offTopics = ['basic'];
  const sl = Engine.startLevel('soma');
  ok(Engine.isLevelEnabled(t4, sl) && sl===5, 'nivelamento começa no 1º level ligado (level '+sl+')');
  const pl = runBlock({kind:'placement', track:'soma', level:sl, count:PLACEMENT_ITEMS}, it=>({correct:true, ms:it.goalMs}));
  ok(pl.every(o=>Engine.isLevelEnabled(t4, o.item.level)), 'nivelamento só usa levels ligados');

  // persistência/migração: offTopics sobrevive ao normalize e trilha concluída com grupo desligado continua concluída
  const all = {}; [1,2,3,4,6,7,9,10,12,13].forEach(l=>all[l]=3);
  const d = Store.normalize({tracks:{soma:{ladder:2, nlev:TRACKS.soma.levels.length, placed:true, level:13, done:true, rank:1, stars:all, offTopics:['parcels','xxx']}}});
  ok(d.tracks.soma.offTopics.join(',')==='parcels' && d.tracks.soma.done===true && d.tracks.soma.level===13, 'offTopics é saneado e preservado ao carregar');
}

// 3g. prova: aprovação sobe o level e dá estrelas; reprovação mantém o level
{
  freshStore(); placeAll(3, 0.7);
  const tr = Engine.track('soma'); tr.xp = Engine.xpNeed(tr); tr.testReady = true;
  const outs = runBlock({kind:'test', track:'soma', level:3, count:TEST_ITEMS}, it=>({correct:true, ms:it.goalMs*0.7}));
  const last = outs[outs.length-1].out;
  ok(last.blockDone && last.blockResult.test.pass, 'prova perfeita é aprovada');
  ok(last.blockResult.test.stars===3, 'prova perfeita e rápida vale 3 estrelas');
  ok(tr.level===4 && !tr.testReady && tr.xp===0, 'aprovação sobe de level e zera a barra');
  ok(tr.stars[3]===3, 'estrelas gravadas no level');
  ok(tr.m<=0.2, 'm recomeça confortável no level novo');
  ok(last.events.some(e=>e.type==='levelUp'), 'evento levelUp');
  // reprova (acertos suficientes mas lento)
  tr.xp = Engine.xpNeed(tr); tr.testReady = true; const lvBefore = tr.level;
  const o2 = runBlock({kind:'test', track:'soma', level:tr.level, count:TEST_ITEMS}, it=>({correct:true, ms:it.goalMs*3}));
  ok(!o2[o2.length-1].out.blockResult.test.pass, 'prova correta porém lenta reprova');
  ok(tr.level===lvBefore, 'reprovar nunca derruba o level');
  ok(!tr.testReady && tr.xp===Math.round(Engine.xpNeed(tr)*TEST_FAIL_XP_KEEP), 'reprovar devolve a barra a '+TEST_FAIL_XP_KEEP*100+'%');
  // reprova por erros
  tr.testReady = true; tr.xp = Engine.xpNeed(tr); let i = 0;
  const o3 = runBlock({kind:'test', track:'soma', level:tr.level, count:TEST_ITEMS}, it=>({correct:(i++%2===0), ms:it.goalMs, typed:'99999'}));
  ok(!o3[o3.length-1].out.blockResult.test.pass, 'metade de erros reprova');
}
// 3g2. refazer prova de level conquistado: melhora estrelas sem mexer no level atual
{
  freshStore(); placeAll(4, 0.5);
  const tr = Engine.track('soma'); tr.stars[2] = 1;
  const plan = Engine.planRound({retake:{key:'soma', level:2}});
  ok(plan.length===1 && plan[0].kind==='test' && plan[0].level===2, 'retake gera um bloco de prova do level escolhido');
  ok(Engine.planRound({retake:{key:'soma', level:4}}).length!==1 || Engine.planRound({retake:{key:'soma', level:4}})[0].kind!=='test' || false, 'retake do level atual não é aceito');
  const outs = runBlock(plan[0], it=>({correct:true, ms:it.goalMs*0.6}));
  const r = outs[outs.length-1].out.blockResult.test;
  ok(r.pass && r.retake && tr.stars[2]===r.stars && tr.stars[2]>1 && tr.level===4, 'retake aprovado melhora as estrelas e mantém o level');
}
// 3h. lapso (digitação trocada / impulso) não pune m nem XP, e a conta da prova é reposta
{
  ok(Engine.isTypoLapse('45','54') && Engine.isTypoLapse('57','56') && !Engine.isTypoLapse('12','56') && !Engine.isTypoLapse('5','7'), 'isTypoLapse');
  freshStore(); placeAll(3, 0.5);
  const tr = Engine.track('soma'); const m0 = tr.m;
  Engine.beginBlock({kind:'practice', track:'soma', level:3, count:6});
  const it = Engine.nextItem();
  const out = Engine.registerResult(it, 100, false, false, '1');
  ok(out.lapse && tr.m===m0, 'erro rápido demais é lapso e não mexe em m');
  freshStore(); placeAll(3,0.5);
  Engine.beginBlock({kind:'test', track:'soma', level:3, count:TEST_ITEMS});
  const t1 = Engine.nextItem(); Engine.registerResult(t1, 100, false, false, '1');
  ok(Engine.block.count===TEST_ITEMS+1, 'lapso na prova repõe a conta');
}
// 3i0. modo alternado: uma rodada = 1 bloco misto com 3 trilhas que se revezam, sem repetir a trilha em seguida
{
  freshStore(); placeAll(4, 0.5);
  ok(Store.data.settings.orderMode==='mixed', 'padrão: ordem alternada');
  ok(Store.normalize({settings:{orderMode:'x'}}).settings.orderMode==='mixed' && Store.normalize({settings:{orderMode:'block'}}).settings.orderMode==='block', 'orderMode: inválido vira padrão, válido é mantido');
  for(const size of [12,20,32]){
    for(let r=0;r<40;r++){
      const plan = Engine.planRound({size});
      ok(plan.length===1 && plan[0].kind==='mix', 'rodada alternada = um bloco misto');
      const mix = plan[0], keys = mix.parts.map(p=>p.track);
      ok(mix.parts.length===MIX_TRACKS && new Set(keys).size===MIX_TRACKS, 'o bloco misto tem '+MIX_TRACKS+' trilhas distintas');
      const counts = mix.parts.map(p=>p.count);
      ok(counts.reduce((a,b)=>a+b,0)===size && Math.max(...counts)-Math.min(...counts)<=1, 'orçamento dividido por igual ('+counts+') somando '+size);
      ok(mix.count===mix.parts.reduce((a,p)=>a+p.count,0), 'count do bloco misto = soma das partes');
    }
  }
  // execução: cada trilha serve exatamente as contas dela, aquecimento no início de cada uma, nunca a mesma trilha em seguida
  let firstOrders = new Set();
  for(let r=0;r<60;r++){
    freshStore(); placeAll(4, 0.5);
    const mix = Engine.planRound({size:24})[0], seq = [], warm = [];
    const outs = runBlock(mix, it=>{ seq.push(it.key); warm.push(it.isWarmup); return {correct:true, ms:it.goalMs}; });
    ok(seq.length===mix.count && Engine.block===null, 'bloco misto serve todas as contas e termina');
    mix.parts.forEach(p=>{
      ok(seq.filter(k=>k===p.track).length===p.count, 'cada trilha recebe as contas dela');
      ok(seq.map((k,i)=>k===p.track && warm[i]).filter(Boolean).length===p.warmup, 'aquecimento por trilha');
    });
    let repeats = 0; for(let i=1;i<seq.length;i++) if(seq[i]===seq[i-1]) repeats++;
    ok(repeats===0, 'nenhuma trilha repete em seguida: '+seq.join(','));
    // só o último resultado fecha o bloco; os intermediários não
    ok(outs.slice(0,-1).every(o=>!o.out.blockDone) && outs[outs.length-1].out.blockDone && outs[outs.length-1].out.blockResult.kind==='mix', 'só a última conta fecha o bloco misto');
    firstOrders.add(seq.slice(0,3).join('>'));
    // não é periódico (a ordem do 1º ciclo não se repete sempre igual no 2º)
  }
  ok(firstOrders.size>1, 'a ordem das trilhas varia entre rodadas');
  // a ordem muda de ciclo para ciclo dentro da rodada (não é A,B,C,A,B,C,...)
  {
    let periodic = 0;
    for(let r=0;r<60;r++){
      freshStore(); placeAll(4, 0.5);
      const mix = Engine.planRound({size:24})[0], seq = [];
      runBlock(mix, it=>{ seq.push(it.key); return {correct:true, ms:it.goalMs}; });
      if(seq.slice(0,3).join()===seq.slice(3,6).join() && seq.slice(3,6).join()===seq.slice(6,9).join()) periodic++;
    }
    ok(periodic<30, 'a ordem não é um revezamento fixo ('+periodic+'/60 rodadas periódicas)');
  }
  // adaptação por trilha continua independente: acertos rápidos de uma trilha só mexem em m dela
  freshStore(); placeAll(4, 0.5);
  const mix = Engine.planRound({size:24})[0], tracked = mix.parts[0].track, other = mix.parts[1].track;
  const mOther = Engine.track(other).m;
  runBlock(mix, it=>({correct:it.key!==other, ms:it.goalMs*0.5}));
  ok(Engine.track(tracked).m>0.5, 'm da trilha que acertou subiu');
  ok(Engine.track(other).m<mOther, 'm da trilha que errou desceu');
  // folga justa pelo custo de troca: só no modo alternado, no limite e na meta, mantendo a distância entre os dois
  {
    freshStore(); placeAll(4, 0.5);
    const mixIts = [], blkIts = [];
    runBlock(Engine.planRound({size:24})[0], it=>{ mixIts.push(it); return {correct:true, ms:it.goalMs}; });
    runBlock({kind:'practice', track:'soma', level:4, count:12}, it=>{ blkIts.push(it); return {correct:true, ms:it.goalMs}; });
    ok(mixIts.every(it=>it.mixSlackMs>=MIX_SLACK_MIN_MS && it.mixSlackMs<=MIX_SLACK_MAX_MS), 'contas do modo alternado têm folga entre '+MIX_SLACK_MIN_MS+' e '+MIX_SLACK_MAX_MS+' ms');
    ok(blkIts.every(it=>it.mixSlackMs===0), 'modo em blocos não tem folga');
    ok(mixIts.every(it=>{ const base = levelTimes(it.key, it.level, it.size); return it.limitMs===base.limit+it.mixSlackMs && it.goalMs===base.meta+it.mixSlackMs && it.limitMs-it.goalMs===base.limit-base.meta; }), 'limite e meta sobem a mesma folga (distância preservada)');
    ok(Engine.mixSlack(1000)===MIX_SLACK_MIN_MS && Engine.mixSlack(100000)===MIX_SLACK_MAX_MS && Engine.mixSlack(5000)===600, 'folga: piso, teto e proporcional (12%)');
    // uma conta que estourava a meta do bloco por pouco agora cai na zona certa no modo alternado
    const it0 = mixIts[0], base0 = levelTimes(it0.key, it0.level, it0.size);
    ok(Engine.zone(base0.meta+it0.mixSlackMs, it0.goalMs, it0.limitMs)==='fast' && Engine.zone(base0.meta+it0.mixSlackMs, base0.meta, base0.limit)!=='fast', 'tempo = meta + custo de troca é "dentro da meta" só no alternado');
  }
  // poucas contas / poucas trilhas voltam a blocos comuns
  freshStore(); placeAll(4, 0.5); Store.data.settings.activeTracks = ['soma'];
  ok(Engine.planRound({size:24}).every(b=>b.kind==='practice'), 'com uma trilha ativa só há blocos comuns');
  freshStore(); placeAll(4, 0.5);
  ok(Engine.planRound({size:5}).every(b=>b.kind!=='mix'), 'rodada minúscula não vira bloco misto');
  // modo "em blocos" mantém o plano clássico
  Store.data.settings.orderMode = 'block';
  ok(Engine.planRound({size:24}).every(b=>b.kind==='practice') , 'orderMode=block gera blocos de uma trilha');
  // trilha nova ainda faz nivelamento antes do bloco misto
  freshStore(); placeAll(4, 0.5); Engine.track('soma').placed = false;
  const pl = Engine.planRound({size:24});
  ok(pl[0].kind==='placement' && pl[0].track==='soma' && pl.some(b=>b.kind==='mix'), 'nivelamento vem antes do bloco misto');
}
// 3i. blocos: um level, uma trilha; aquecimento só no 1º bloco da trilha na rodada
{
  freshStore(); placeAll(4, 0.5); Store.data.settings.orderMode = 'block';
  for(let r=0;r<30;r++){
    const plan = Engine.planRound();
    const seen = {};
    plan.forEach(b=>{
      if(b.kind==='practice'){
        if(seen[b.track]) ok(b.warmup===0, 'aquecimento só no primeiro bloco da trilha na rodada');
        seen[b.track] = true;
      }
    });
    const tot = plan.reduce((a,b)=>a+b.count,0);
    ok(tot===Engine.roundSize(), 'rodada inclui aquecimento e fecha o tamanho pedido ('+tot+')');
    // nenhum bloco repete a trilha do anterior (há mais de uma ativa)
    for(let i=1;i<plan.length;i++) if(plan[i].kind==='practice' && plan[i-1].kind==='practice') ok(plan[i].track!==plan[i-1].track, 'trilhas consecutivas diferem');
  }
  // contas de um bloco de treino têm sempre a mesma forma de dígitos
  const tr = Engine.track('multiplicacao'); tr.level = 5; tr.m = 0.5;
  let shapes = new Set();
  runBlock({kind:'practice', track:'multiplicacao', level:5, count:40}, it=>{ if(!it.isWarmup) shapes.add(Math.max(digitCount(it.a),digitCount(it.b))+'x'+Math.min(digitCount(it.a),digitCount(it.b))); return {correct:true, ms:it.goalMs}; });
  ok(shapes.size===1, 'bloco de multiplicação mantém uma forma só: '+[...shapes]);
}
// 3i2. aquecimento relâmpago: só nas 4 operações básicas
{
  freshStore(); placeAll(4, 0.5);
  const w = k=>Engine.generateItem(k, 3, 0.5, {kind:'practice', isWarmup:true}).isMasteredFlash;
  ok(w('soma') && w('subtracao') && w('multiplicacao') && w('divisao'), 'aquecimento relâmpago vale nas 4 operações');
  ok(!w('porcentagem') && !w('decimais') && !w('fracoes') && !w('expressoes') && !w('equacoes'), 'aquecimento relâmpago não vale nas demais trilhas');
  Store.data.settings.masteryFlash = false; ok(!w('soma'), 'desligado nos ajustes não borra');
}
// 3i3. escolha das contas que podem sumir
{
  freshStore(); placeAll(4, 0.5);
  Store.data.settings.flashTracks = ['soma'];
  const w = k=>Engine.generateItem(k, 3, 0.5, {kind:'practice', isWarmup:true}).isMasteredFlash;
  ok(w('soma') && !w('subtracao') && !w('multiplicacao') && !w('divisao'), 'só a trilha escolhida borra no aquecimento');
  Store.data.settings.flashTracks = [];
  ok(!w('soma'), 'nenhuma trilha escolhida = nada borra');
  const n = Store.normalize({settings:{flashTracks:['soma','porcentagem','x']}}); ok(n.settings.flashTracks.length===1 && n.settings.flashTracks[0]==='soma', 'flashTracks inválidas são saneadas');
  ok(Store.normalize({}).settings.flashTracks.length===4, 'padrão: as 4 operações');
}
// 3i4. aquecimento configurável: ligar/desligar e quantas contas por tipo/trilha
{
  freshStore(); placeAll(4, 0.5);
  ok(Store.data.settings.warmupEnabled===true && Store.data.settings.warmupItems===WARMUP_ITEMS, 'padrão: aquecimento ligado com '+WARMUP_ITEMS+' por tipo');
  ok(Engine.warmupItems()===WARMUP_ITEMS, 'Engine.warmupItems segue o padrão');
  // desligado: nenhuma conta de aquecimento em nenhum modo
  Store.data.settings.warmupEnabled = false;
  ok(Engine.warmupItems()===0, 'aquecimento desligado = 0 contas');
  let mix = Engine.planRound({size:24})[0];
  ok(mix.parts.every(p=>p.warmup===0 && p.count===8), 'desligado: rodada alternada sem aquecimento (8 por tipo)');
  Store.data.settings.orderMode = 'block';
  let plan = Engine.planRound({size:24});
  ok(plan.filter(b=>b.kind==='practice').every(b=>b.warmup===0), 'desligado: rodada em blocos sem aquecimento');
  // 1 por tipo: 3 tipos ativos no modo alternado = 3 contas de aquecimento
  Store.data.settings.warmupEnabled = true; Store.data.settings.warmupItems = 1; Store.data.settings.orderMode = 'mixed';
  mix = Engine.planRound({size:24})[0];
  ok(mix.parts.every(p=>p.warmup===1 && p.count===8), '1 conta de aquecimento por tipo dentro do orçamento');
  ok(mix.parts.reduce((a,p)=>a+p.warmup,0)===3, '3 tipos × 1 = 3 contas de aquecimento na rodada');
  let levels = [];
  runBlock(mix, it=>{ if(it.isWarmup) levels.push(it.level); return {correct:true, ms:it.goalMs}; });
  ok(levels.length===3 && levels.every(l=>l===3), 'aquecimento usa um level abaixo (Nv 4 → Nv 3)');
  // 2 por tipo: 3 tipos = 6 contas de aquecimento
  Store.data.settings.warmupItems = 2;
  mix = Engine.planRound({size:24})[0];
  ok(mix.parts.every(p=>p.warmup===2 && p.count===8), '2 contas de aquecimento por tipo dentro do orçamento');
  ok(mix.parts.reduce((a,p)=>a+p.warmup,0)===6, '3 tipos × 2 = 6 contas de aquecimento na rodada');
  // em blocos: só o 1º bloco de cada trilha ganha aquecimento, na quantidade escolhida
  Store.data.settings.orderMode = 'block';
  plan = Engine.planRound({size:24});
  const seenW = {};
  plan.filter(b=>b.kind==='practice').forEach(b=>{
    if(seenW[b.track]) ok(b.warmup===0, 'blocos: aquecimento só no 1º bloco da trilha');
    else { seenW[b.track] = true; ok(b.warmup===2, 'blocos: 1º bloco da trilha tem 2 contas de aquecimento'); }
  });
  // limites do ajuste são saneados
  ok(Store.normalize({settings:{warmupItems:99}}).settings.warmupItems===WARMUP_ITEMS_MAX, 'warmupItems acima do máximo é limitado');
  ok(Store.normalize({settings:{warmupItems:'x'}}).settings.warmupItems===WARMUP_ITEMS, 'warmupItems inválido volta ao padrão');
  ok(Store.normalize({settings:{warmupEnabled:false}}).settings.warmupEnabled===false, 'warmupEnabled desligado é mantido');
}
// 3j. reforço suave: patinar com m no mínimo faz o próximo bloco rodar um level abaixo (sem perder level)
{
  freshStore(); placeAll(4, 0.1);
  const tr = Engine.track('soma'); tr.m = 0.05; let triggered = false;
  for(let r=0;r<20 && !triggered;r++){
    const outs = runBlock({kind:'practice', track:'soma', level:4, count:BLOCK_MAX}, it=>({correct:false, ms:it.goalMs*3, typed:'9999999'}));
    triggered = outs.some(o=>o.out.events.some(e=>e.type==='reinforce'));
    if(triggered) break;
    tr.m = Math.min(tr.m, 0.05);
  }
  ok(triggered && tr.reinforce===1, 'reforço é acionado após muitos erros com m no piso');
  ok(tr.level===4, 'reforço não tira level');
  ok(tr.m>=REINFORCE_M, 'm volta a um ponto confortável');
  const plan = Engine.planRound({onlyTrack:'soma'});
  ok(plan.some(b=>b.reinforce && b.level===3), 'próximo bloco é de reforço um level abaixo');
  runBlock(plan.find(b=>b.reinforce), it=>({correct:true, ms:it.goalMs*0.8}));
  ok(tr.reinforce===0, 'reforço termina depois de um bloco');
}
// 3k. última trilha concluída entra em "Mestre": patentes e meta que encolhe
{
  freshStore(); placeAll(1); const key='divisao'; const n = TRACKS[key].levels.length;
  const tr = Engine.track(key); tr.level = n; tr.m = 0.8; tr.xp = Engine.xpNeed(tr); tr.testReady = true;
  const outs = runBlock({kind:'test', track:key, level:n, count:TEST_ITEMS}, it=>({correct:true, ms:it.goalMs*0.5}));
  ok(tr.done && outs[outs.length-1].out.blockResult.test.finished, 'passar no último level conclui a trilha');
  const g0 = Engine.goalMs(tr);
  let rankUps = 0, guard = 0;
  while(tr.rank<RANK_MAX && guard++<400){
    const o = runBlock({kind:'practice', track:key, level:n, count:BLOCK_MAX}, it=>({correct:true, ms:it.goalMs*0.5}));
    rankUps += o.filter(x=>x.out.events.some(e=>e.type==='rankUp')).length;
  }
  ok(tr.rank===RANK_MAX && rankUps===RANK_MAX, 'sobe todas as patentes Mestre');
  ok(Engine.goalMs(tr)<g0, 'meta de tempo encolhe a cada patente');
}
// 3l. simulação: usuários virtuais — nenhum NaN, acerto perto de ρ*, level cresce com a habilidade
{
  const gauss=()=>{ let u=0,v=0; while(!u)u=Math.random(); while(!v)v=Math.random(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); };
  const sim = ab=>{
    freshStore(); let items=0, correct=0, bad=false;
    for(let r=0;r<40;r++){
      Engine.activeKeys().forEach(k=>{ const t=Engine.track(k); if(t.placed && t.testReady && Engine.canClimb(t)) Engine.startClimb(k); });   // a pessoa aceita o "Recomendado"
      for(const spec of Engine.planRound()){
        Engine.beginBlock(spec); let item;
        while((item=Engine.nextItem())){
          const g = (item.level+item.m)-ab, pc = 1/(1+Math.exp(2.5*(g-1)));
          const c = Math.random()<pc, ms = Math.max(400, Math.round(0.9*Math.exp(0.55*g)*Math.exp(0.25*gauss())*item.goalMs));
          const tr = Engine.track(item.key);
          Engine.registerResult(item, ms, c, false, c?String(item.answer):String(item.answer+7));
          items++; if(c) correct++;
          if(!Number.isFinite(tr.m)||!Number.isFinite(tr.xp)||!Number.isFinite(tr.strength)) bad = true;
        }
      }
    }
    const avgLevel = Engine.activeKeys().reduce((a,k)=>a+Engine.track(k).level/TRACKS[k].levels.length,0)/Engine.activeKeys().length;
    return {acc:correct/items, avgLevel, bad};
  };
  const lo = sim(1.5), hi = sim(6.5);
  ok(!lo.bad && !hi.bad, 'simulação sem NaN');
  ok(hi.avgLevel>lo.avgLevel+0.2, 'usuário mais hábil chega a levels mais altos ('+lo.avgLevel.toFixed(2)+' → '+hi.avgLevel.toFixed(2)+')');
  ok(lo.acc>0.6 && lo.acc<0.95 && hi.acc>0.6 && hi.acc<0.95, 'acerto médio fica numa faixa saudável (iniciante '+lo.acc.toFixed(2)+', avançado '+hi.acc.toFixed(2)+')');
}

/* ---------- 4. PROGRESS ---------- */
{
  freshStore();
  for(let n=1;n<60;n++) ok(Progress.levelFloorXp(n+1)>Progress.levelFloorXp(n), 'piso de XP cresce (nível '+n+')');
  ok(Progress.levelInfo(0).level===1 && Progress.levelInfo(Progress.levelFloorXp(5)).level===5 && Progress.levelInfo(Progress.levelFloorXp(5)-1).level===4, 'levelInfo respeita os pisos');
  const li = Progress.levelInfo(250); ok(li.frac>=0 && li.frac<1 && li.into+Progress.levelFloorXp(li.level)===250, 'levelInfo.frac/into coerentes');
  const r = Progress.addXp(100000); ok(r.leveledUp && r.to>r.from, 'addXp reporta subida de nível');
  ok(Progress.addDays('2026-03-01',-1)==='2026-02-28' && Progress.addDays('2026-12-31',1)==='2027-01-01', 'addDays (mês/ano)');
  // meta diária e sequência
  freshStore(); Store.data.settings.dailyGoal = 20;
  const today = Progress.dayKey(); let justHit = 0;
  for(let i=0;i<25;i++){ if(Progress.recordItem(true).goalJustHit) justHit++; }
  ok(justHit===1, 'meta diária dispara uma única vez');
  ok(Store.data.streak.current===1 && Store.data.streak.lastGoalDay===today, 'primeiro dia vira sequência 1');
  freshStore(); Store.data.settings.dailyGoal = 20;
  Store.data.streak = {current:3, best:3, lastGoalDay:Progress.addDays(today,-1)};
  for(let i=0;i<20;i++) Progress.recordItem(true);
  ok(Store.data.streak.current===4 && Store.data.streak.best===4, 'dia seguinte estende a sequência');
  freshStore(); Store.data.settings.dailyGoal = 20;
  Store.data.streak = {current:5, best:5, lastGoalDay:Progress.addDays(today,-3)};
  ok(Progress.currentStreak()===0, 'sequência antiga não é exibida');
  for(let i=0;i<20;i++) Progress.recordItem(true);
  ok(Store.data.streak.current===1 && Store.data.streak.best===5, 'buraco de dias reinicia a sequência mas preserva o recorde');
  freshStore(); Store.data.streak = {current:2, best:2, lastGoalDay:Progress.addDays(today,-1)};
  ok(Progress.streakAtRisk() && Progress.currentStreak()===2, 'sequência em risco quando ontem bateu e hoje ainda não');
  ok(Progress.weekStrip().length===7 && Progress.weekStrip()[6].today, 'faixa da semana tem 7 dias terminando hoje');
  ok(Progress.roundStars(0.95,0.7)===3 && Progress.roundStars(0.85,0.1)===2 && Progress.roundStars(0.4,0)===1, 'estrelas da rodada (mínimo 1)');
  // meta por tempo: o relógio do dia
  freshStore(); Store.data.settings.goalMode = 'time'; Store.data.settings.dailyGoalMinutes = 1;
  ok(Progress.todayMs()===0 && Progress.addTime(30000).goalJustHit===false && Math.abs(Progress.goalFrac()-0.5)<1e-9, 'meta por tempo: relógio soma e a fração anda');
  for(let i=0;i<5;i++) Progress.recordItem(true);
  ok(!Progress.day().goalHit, 'meta por tempo: contas não batem a meta');
  ok(Progress.addTime(30000).goalJustHit===true && Progress.day().goalHit && Store.data.streak.current===1, 'meta por tempo: bate ao completar o tempo e abre a sequência');
  ok(Progress.addTime(5000).goalJustHit===false, 'meta por tempo: dispara uma única vez');
  Store.data.dayTimer = {day:Progress.addDays(today,-1), ms:99999};
  ok(Progress.todayMs()===0 && Store.data.dayTimer.day===today, 'relógio zera quando o dia muda');
  freshStore(); Store.data.settings.dailyGoal = 20; Progress.addTime(3600000);
  ok(!Progress.day().goalHit && Progress.todayMs()===3600000, 'meta por contas: tempo acumula mas não bate a meta');
  ok(U.fmtClock(65000)==='1:05' && U.fmtClock(3725000)==='1:02:05' && U.fmtClock(-5)==='0:00', 'fmtClock');
  // poda do histórico diário
  freshStore(); for(let i=0;i<DAILY_KEEP_DAYS+30;i++){ Store.data.daily[Progress.addDays(today,-i-5)] = {items:1,correct:1,xp:1,goalHit:false}; }
  Progress.prune(); ok(Object.keys(Store.data.daily).length<=DAILY_KEEP_DAYS, 'poda dias antigos');
}

/* ---------- 5. STORAGE ---------- */
{
  const junk = Store.normalize({settings:{appLang:'xx', theme:5, dailyGoal:'abc', goalMode:'xx', goalAlert:3, dailyGoalMinutes:-5, roundSize:'gigante', challenge:null, activeTracks:['nada'], gapMs:'abc', fontScale:3},
    tracks:{soma:{ladder:2, level:99, xp:-5, m:7, rank:42, stars:{'1':9,'x':1}, window:'oops'}, inexistente:{level:1}}, player:{xp:'a'}, daily:{'ontem':{}, '2026-01-01':{items:'5'}}, streak:{current:-4}});
  ok(junk.settings.appLang==='pt' && junk.settings.theme==='dark' && junk.settings.dailyGoal===DEFAULT_DAILY_GOAL && junk.settings.goalMode==='count' && junk.settings.goalAlert==='discreet' && junk.settings.dailyGoalMinutes===DEFAULT_DAILY_GOAL_MINUTES && junk.settings.roundSize==='normal' && junk.settings.challenge==='balanced', 'ajustes inválidos viram padrão');
  ok(junk.settings.activeTracks.length>0 && junk.settings.gapMs>=100 && junk.settings.fontScale===1, 'listas/limites saneados');
  const s = junk.tracks.soma;
  ok(s && s.level===TRACKS.soma.levels.length && s.xp===0 && s.m===1 && s.rank===RANK_MAX && Array.isArray(s.window) && s.stars['1']===3 && !junk.tracks.inexistente, 'trilha corrompida é saneada');
  ok(junk.player.xp===0 && !junk.daily.ontem && junk.daily['2026-01-01'].items===5 && junk.streak.current===0, 'jogador/dias/sequência saneados');
  // meta livre: qualquer inteiro ≥ 1, limitado aos máximos
  ok(Store.normalize({settings:{dailyGoal:7}}).settings.dailyGoal===7 && Store.normalize({settings:{dailyGoal:123456}}).settings.dailyGoal===DAILY_GOAL_MAX && Store.normalize({settings:{dailyGoalMinutes:45}}).settings.dailyGoalMinutes===45 && Store.normalize({settings:{dailyGoalMinutes:99999}}).settings.dailyGoalMinutes===DAILY_GOAL_MINUTES_MAX, 'meta diária aceita qualquer número (com teto)');
  ok(Store.normalize({dayTimer:{day:'lixo', ms:-3}}).dayTimer.ms===0 && Store.normalize({dayTimer:{day:'2026-01-02', ms:5000}}).dayTimer.ms===5000, 'relógio do dia saneado');
  // migração v2 → v3
  localStorage._data = {};
  localStorage.setItem('calcrapido_db_v2', JSON.stringify({settings:{appLang:'en', theme:'light', tts:true, voiceRate:1.4, mode:'hiit', selectedSkills:['x']}, history:[{date:1,total:10,accuracy:0.9,avgTime:1000}], bestStreak:12, speedProfiles:{a:1}}));
  Store.load();
  ok(Store.data.settings.appLang==='en' && Store.data.settings.theme==='light' && Store.data.settings.tts===true && Store.data.settings.voiceRate===1.4, 'migração preserva ajustes');
  ok(Store.data.history.length===1 && Store.data.bestStreak===12 && !Store.data.onboarded && Object.keys(Store.data.tracks).length===0, 'migração preserva histórico e recomeça o nivelamento');
  ok(!('mode' in Store.data.settings) && localStorage.getItem('calcrapido_db_v3')!==null, 'migração grava no formato v3');
  Store.data.settings.appLang = 'pt';
  // ida e volta
  freshStore(); Engine.track('soma').level = 4; Engine.track('soma').placed = true;
  Store._persist(); Store.load();
  ok(Store.data.tracks.soma.level===4 && Store.data.tracks.soma.placed, 'salvar e recarregar mantém a trilha');
  // textos: PT e EN têm as mesmas chaves
  const pk = Object.keys(I18N.pt), ek = Object.keys(I18N.en);
  ok(pk.every(k=>ek.includes(k)) && ek.every(k=>pk.includes(k)), 'i18n: PT e EN têm as mesmas chaves');
}

/* ---------- 6. SESSION (UI muda) ---------- */
{
  freshStore(); Store.data.settings.gapMs = 0; Store.data.settings.correctAnswerShowMs = 0; Store.data.settings.confirmBeforeAccept = false;
  placeAll(3, 0.5);
  const noop = ()=>{}; let summary = null, intros = 0, results = 0; const goalScreens = []; let goalAction = (go)=>go();
  Object.assign(UI, {resetTraining:noop, showScreen:noop, setBlockChip:noop, setItemChip:noop, updateHud:noop, popXp:noop, setPaused:noop, celebrate:noop,
    toast:noop, flashAnswer:noop, pushPulse:noop, clearAnswerFeedback:noop, showCorrectAnswer:noop, showHint:noop, setMasteryBlur:noop,
    updateAnswerDisplay:noop, setKeypadMode:noop, setTab:noop, renderHome:noop, hideOverlays:noop,
    updateHudTime:noop, showGoalReached:(info,go,exit)=>{ goalScreens.push(info); setTimeout(()=>goalAction(go,exit),0); }, renderQuestion:(item,ready)=>ready(), renderSummary:s=>{ summary = s; },
    showBlockIntro:(info,go)=>{ intros++; setTimeout(go,0); }, showTestResult:(res,go)=>{ results++; setTimeout(go,0); }});
  const xp0 = Store.data.player.xp;
  ok(Session.start({size:16}), 'Session.start inicia');
  let guard = 0;
  while(Session.active && guard++<4000){
    if(Session.current && !Session.answering && !Session.inputLocked && !Session.waiting){
      const ans = String(Session.current.answer).replace('.',',');
      for(const ch of ans) Session.submitDigit(ch==='-'?'sign':ch===','?'dec':ch);
      Session.evaluate(false);
    }
    await sleep(1);
  }
  ok(!Session.active && summary && summary.completed, 'rodada termina sozinha com resumo completo');
  ok(summary && summary.total>=16 && summary.accuracy>0.95 && summary.stars>=1, 'resumo coerente (total '+(summary&&summary.total)+')');
  ok(Store.data.player.xp>xp0 && summary.xp>0, 'XP do jogador aumentou');
  ok(Store.data.history.length===1 && Store.data.history[0].completed===true, 'rodada entrou no histórico');
  ok(Store.data.player.rounds===1 && Store.data.player.items>=16 && Progress.day().items>=16, 'contadores do jogador e do dia');
  ok(intros>=1, 'primeira visita a um level mostra a dica (intro)');
  ok(Store.data.seenTips['soma:3']===true || Object.keys(Store.data.seenTips).length>0, 'dicas vistas são lembradas');
  // saída parcial salva
  summary = null; Store.data.history.length = 0;
  Session.start({size:24}); guard = 0;
  while(Session.active && Session.records.length<5 && guard++<2000){
    if(Session.current && !Session.answering && !Session.inputLocked && !Session.waiting){
      for(const ch of String(Session.current.answer).replace('.',',')) Session.submitDigit(ch==='-'?'sign':ch===','?'dec':ch);
      Session.evaluate(false);
    }
    await sleep(1);
  }
  Session.exit(true);
  ok(!Session.active && summary && !summary.completed && summary.stars===0 && Store.data.history.length===1, 'sair no meio fecha como rodada parcial (sem estrelas)');
  ok(Engine.block===null, 'sair descarta o bloco em andamento');
  // meta batida: aviso discreto não para nada; aviso em tela para e espera continuar/sair
  const play = async (until)=>{ let g = 0; while(Session.active && !until() && g++<4000){
    if(Session.current && !Session.answering && !Session.inputLocked && !Session.waiting){
      for(const ch of String(Session.current.answer).replace('.',',')) Session.submitDigit(ch==='-'?'sign':ch===','?'dec':ch);
      Session.evaluate(false);
    }
    await sleep(1);
  } };
  // ordem das contas: alternada (padrão) alterna a trilha a cada conta; em blocos mantém 6–8 seguidas; ambas fecham a rodada
  for(const mode of ['mixed','block']){
    Store.data.history.length = 0; summary = null; Store.data.settings.orderMode = mode;
    Store.data.seenTips = {};
    const seq = []; const origRender = UI.renderQuestion; UI.renderQuestion = (item,ready)=>{ seq.push(item.key); ready(); };
    const intros0 = intros;
    Session.start({size:24}); await play(()=>false);
    UI.renderQuestion = origRender;
    ok(summary && summary.completed && summary.total>=24, mode+': rodada completa ('+(summary&&summary.total)+' contas)');
    const switches = seq.filter((k,i)=>i>0 && k!==seq[i-1]).length;
    if(mode==='mixed'){
      ok(new Set(seq).size===3 && switches===seq.length-1, 'alternada: 3 trilhas, trilha muda a cada conta (trocas '+switches+'/'+(seq.length-1)+')');
      ok(intros-intros0>=3, 'alternada: uma introdução por trilha na primeira visita ('+(intros-intros0)+')');
    } else {
      let run=1,maxRun=0; seq.forEach((k,i)=>{run=i&&k===seq[i-1]?run+1:1;maxRun=Math.max(maxRun,run);});
      ok(maxRun<=2, 'em blocos: limite de duas questões da mesma habilidade (máximo '+maxRun+')');
    }
  }
  Store.data.settings.orderMode = 'mixed';
  Store.data.history.length = 0; summary = null; goalScreens.length = 0;
  Store.data.settings.goalMode = 'count'; Store.data.settings.dailyGoal = Progress.day().items + 3; Store.data.settings.goalAlert = 'discreet';
  Progress.day().goalHit = false;
  Session.start({size:16}); await play(()=>false);
  ok(summary && summary.completed && goalScreens.length===0 && summary.goal.hit && summary.goal.mode==='count', 'aviso discreto: rodada segue sem tela de meta');
  Store.data.settings.goalAlert = 'screen'; Store.data.settings.dailyGoal = Progress.day().items + 3; Progress.day().goalHit = false; summary = null;
  Session.start({size:16}); await play(()=>false);
  ok(goalScreens.length===1 && summary && summary.completed && goalScreens[0].mode==='count', 'aviso em tela: tela aparece uma vez e "continuar" termina a rodada');
  // sair pela tela de meta
  Store.data.settings.dailyGoal = Progress.day().items + 3; Progress.day().goalHit = false; summary = null; goalScreens.length = 0;
  goalAction = (go,exit)=>exit();
  Session.start({size:24}); await play(()=>false);
  ok(goalScreens.length===1 && !Session.active && summary && !summary.completed, 'tela de meta: "sair" fecha como rodada parcial');
  // meta por tempo: o relógio dispara a tela no meio da rodada; pausa e tela de aviso não contam tempo
  goalAction = (go)=>go(); goalScreens.length = 0; summary = null; Progress.day().goalHit = false;
  Store.data.settings.goalMode = 'time'; Store.data.settings.dailyGoalMinutes = 1; Store.data.dayTimer = {day:Progress.dayKey(), ms:58000};
  Session.start({size:24}); await play(()=>Session.records.length>=2);
  while(Session.answering || Session.inputLocked) await sleep(1);
  const t0 = Progress.todayMs(); Session.togglePause(); Session._clockTick(Session._clockLast+1500); ok(Progress.todayMs()===t0, 'pausado: o relógio não conta');
  Session.togglePause(); Session._clockTick(Session._clockLast+500); ok(Progress.todayMs()===t0+500, 'rodando: o relógio conta');
  Session._clockTick(Session._clockLast+60000); ok(Progress.todayMs()-t0<=500+CLOCK_MAX_GAP_MS, 'passo longo (aparelho suspenso) é limitado');
  ok(goalScreens.length===0 && Session.goalPending===true && Progress.day().goalHit && Session.current && !Session.answering, 'meta por tempo bate no meio de uma conta: a tela espera, a conta segue');
  Session._clockTick(Session._clockLast+500); ok(goalScreens.length===0, 'tela não interrompe a conta em andamento');
  const cur = Session.current; while(Session.inputLocked) await sleep(1);
  for(const ch of String(cur.answer).replace('.',',')) Session.submitDigit(ch==='-'?'sign':ch===','?'dec':ch);
  Session.evaluate(false);
  ok(goalScreens.length===0, 'tela só entra depois do feedback da conta');
  // o feedback encadeia dois setTimeout(0): esperar um tempo fixo é frágil no Windows
  for(let waitGuard=0; waitGuard<200 && (goalScreens.length===0 || Session.goalPending); waitGuard++) await sleep(1);
  ok(goalScreens.length===1 && Session.goalPending===false, 'terminada a conta, a tela de meta aparece uma vez');
  await play(()=>false);
  ok(summary && summary.completed && summary.goal.mode==='time' && summary.goal.hit && goalScreens.length===1, 'rodada por tempo termina com resumo da meta');
  Store.data.settings.goalMode = 'count'; Store.data.settings.goalAlert = 'discreet';
  // errar não é punido: rodada toda errada ainda conclui e rende ≥ 0 XP
  Store.data.history.length = 0; summary = null;
  Session.start({size:16}); guard = 0;
  while(Session.active && guard++<4000){
    if(Session.current && !Session.answering && !Session.inputLocked && !Session.waiting){ Session.submitDigit('9'); Session.submitDigit('9'); Session.submitDigit('9'); Session.submitDigit('9'); Session.submitDigit('9'); Session.evaluate(false); }
    await sleep(1);
  }
  ok(summary && summary.completed && summary.stars===1 && summary.xp>=ROUND_COMPLETE_XP, 'rodada toda errada ainda dá 1 estrela e o bônus de conclusão '+JSON.stringify(summary&&{c:summary.completed,s:summary.stars,x:summary.xp,t:summary.total,a:Session.active,g:guard}));
  ok(Engine.activeKeys().every(k=>Engine.track(k).level>=3), 'nenhum level caiu');
  // registro por conta e relatório para IA
  ok(Store.data.log.length>=16 && Store.data.log.every(e=>e.length===13), 'cada conta respondida entra no registro compacto (13 campos, o último é o modo do treinador)');
  Session._logEvent({type:'placed', key:'soma', level:2}); ok(Store.data.events.length>0 && Store.data.events[Store.data.events.length-1].t>0, 'marcos são registrados');
  const rep = Export.aiReport();
  ok(rep.includes('Instruções para a IA') && rep.includes('Registro bruto') && rep.includes('quando,trilha,level') && rep.includes('Evolução por semana') && rep.includes('Estado atual por trilha'), 'relatório para IA tem todas as seções');
  ok(!rep.includes('NaN') && !rep.includes('undefined') && !rep.includes('Infinity'), 'relatório sem NaN/undefined');
  Store.data.log.length = 0; Store.data.events.length = 0; ok(Export.aiReport().includes('sem dados'), 'relatório funciona sem dados');
  // aviso "hora de exportar para a IA"
  freshStore(); const S0 = Store.data;
  ok(S0.settings.exportReminder===true && S0.settings.exportEvery===EXPORT_EVERY_DEFAULT && S0.exportMark.items===0, 'aviso de exportação: padrões');
  S0.player.items = EXPORT_EVERY_DEFAULT-1; ok(!Export.reminderDue() && Export.pendingItems()===EXPORT_EVERY_DEFAULT-1, 'aviso não dispara antes de X contas');
  S0.player.items = EXPORT_EVERY_DEFAULT; ok(Export.reminderDue(), 'aviso dispara ao atingir X contas');
  S0.settings.exportReminder = false; ok(!Export.reminderDue(), 'aviso desligado não dispara'); S0.settings.exportReminder = true;
  ok(Export.aiReport().includes('desde a última exportação para IA: '+EXPORT_EVERY_DEFAULT), 'relatório informa as contas desde a última exportação');
  Export.csvText(); ok(Export.pendingItems()===EXPORT_EVERY_DEFAULT, 'CSV/JSON não zeram o contador');
  Object.defineProperty(globalThis, 'navigator', {value:{clipboard:{writeText: async ()=>{}}}, configurable:true});
  Export.aiReportCopy().then(()=>{}); await sleep(5);
  ok(Export.pendingItems()===0 && !Export.reminderDue() && Store.data.exportMark.at>0, 'copiar para IA zera o contador');
  Store.data.player.items += 7; ok(Export.pendingItems()===7, 'contador volta a contar depois do reset');
  const nz = Store.normalize({settings:{exportEvery:'abc'}, player:{items:50}, exportMark:{items:999}});
  ok(nz.settings.exportEvery===EXPORT_EVERY_DEFAULT && nz.exportMark.items===50, 'exportEvery e exportMark saneados');
  ok(Store.normalize({settings:{exportEvery:1}}).settings.exportEvery===EXPORT_EVERY_MIN && Store.normalize({settings:{exportEvery:99999}}).settings.exportEvery===EXPORT_EVERY_MAX, 'exportEvery limitado');
  // exportação CSV não quebra
  ok(typeof Export.csvText()==='string' && Export.csvText().includes('trilha'), 'CSV gerado');
}

/* ---------- 7. MODO LIVRE: sem tempo, sem pontuação, nada salvo ---------- */
{
  freshStore({settings:{activeTracks:['soma']}}); Store.data.settings.gapMs = 0; Store.data.settings.confirmBeforeAccept = true; Store.data.settings.tts = false;
  placeAll(3, 0.5);
  Store.data.player.xp = 123; Store.data.player.items = 77;
  // 7a. contas: toda trilha × level × tamanho tem resposta conferível e formato de conta normal
  let badItem = 0;
  for(const key of TRACK_ORDER){
    for(let l=1; l<=trackLevels(key); l++){
      FreeMode.setTrack(key); FreeMode.setLevel(l);
      for(const size of ['small','mix','big']){
        FreeMode.setSize(size); FreeMode.recent = [];
        for(let i=0;i<6;i++){
          const it = FreeMode.makeItem();
          const typed = isCompareItem(it) ? ({'-1':'<','0':'=','1':'>'})[it.answer] : it.answerFrac ? fmtAnswer(it) : String(it.answer).replace('.',',');
          if(it.kind!=='free' || it.key!==key || it.level!==l || !Number.isFinite(it.m) || it.timeoutMs!==undefined || it.limitMs!==undefined || !answerMatches(typed, it)) badItem++;
        }
      }
    }
  }
  ok(badItem===0, 'modo livre: toda trilha × level × tamanho gera conta correta, sem campos de tempo ('+badItem+' ruins)');
  FreeMode.setTrack('soma'); FreeMode.setLevel(99); ok(FreeMode.cfg.level===trackLevels('soma'), 'modo livre: level fora da escada é limitado');
  FreeMode.setLevel(-4); ok(FreeMode.cfg.level===1, 'modo livre: level abaixo de 1 vira 1');
  FreeMode.setTrack('equacoes'); ok(FreeMode.cfg.level<=trackLevels('equacoes'), 'modo livre: trocar de trilha mantém o level válido');
  // o tamanho escolhido muda mesmo a faixa de m
  FreeMode.setTrack('soma'); FreeMode.setSize('small'); let mMax = 0; for(let i=0;i<200;i++) mMax = Math.max(mMax, FreeMode._pickM());
  FreeMode.setSize('big'); let mMin = 1; for(let i=0;i<200;i++) mMin = Math.min(mMin, FreeMode._pickM());
  ok(mMax<=0.35 && mMin>=0.65, 'modo livre: "menores" e "maiores" usam faixas diferentes do level');

  // 7b. uma sessão inteira não toca em nada persistido
  const noop = ()=>{}; const shown = []; let chosen = null;
  const fake = {classList:{add(){},remove(){},toggle(){},contains(){return false;}}, style:{setProperty(){}}, dataset:{}, textContent:'', innerHTML:'', onclick:null, disabled:false, appendChild(){}, replaceChildren(){}};
  const realGet = document.getElementById, realAll = document.querySelectorAll;
  document.getElementById = ()=>Object.assign({}, fake, {classList:fake.classList, style:fake.style, dataset:{}});
  document.querySelectorAll = ()=>[];
  const uiBackup = Object.assign({}, UI);
  Object.assign(UI, {resetTraining:noop, showScreen:n=>shown.push(n), setBlockChip:noop, pushPulse:noop, flashAnswer:noop, clearAnswerFeedback:noop,
    showCorrectAnswer:noop, showHint:noop, updateAnswerDisplay:noop, setKeypadMode:noop, hideOverlays:noop, toast:noop, renderQuestion:(item,ready)=>{ chosen = item; ready(); }});
  let saves = 0; const realSave = Store.save; Store.save = ()=>{ saves++; };
  const snapshot = JSON.stringify(Store.data), ls0 = JSON.stringify(localStorage._data);
  const player0 = JSON.stringify(Store.data.player), hist0 = Store.data.history.length, log0 = Store.data.log.length, ev0 = Store.data.events.length, tracks0 = Object.keys(Store.data.tracks).sort().join();

  FreeMode.setTrack('multiplicacao'); FreeMode.setLevel(4); FreeMode.setSize('mix');
  FreeMode.open(); ok(shown.includes('free'), 'modo livre: abre a tela de escolha');
  FreeMode.start(); ok(FreeMode.active && UI.ctl()===FreeMode && !Session.active, 'modo livre: ativo e o teclado vai para ele, não para a rodada');
  // sem cronômetro: parado numa conta por mais tempo que qualquer limite, nada acontece
  const first = FreeMode.current; await sleep(60);
  ok(FreeMode.current===first && !FreeMode.answering && Session.itemTimeoutHandle===null && Session.clockHandle===null, 'modo livre: sem tempo limite e sem relógio do dia');
  // errar: mostra a resposta e espera ✓ (sem pressa)
  FreeMode.submitDigit('9'); FreeMode.submitDigit('9'); FreeMode.submitDigit('9'); FreeMode.submitDigit('9'); FreeMode.submitDigit('9');
  FreeMode.evaluate();
  ok(FreeMode.awaitingNext && FreeMode.current===first, 'modo livre: erro espera a pessoa continuar');
  FreeMode.submitDigit('1'); ok(FreeMode.typed==='99999', 'modo livre: dígitos são ignorados enquanto espera');
  FreeMode.evaluate(); ok(!FreeMode.awaitingNext && FreeMode.current!==first, '✓ depois do erro leva à próxima conta');
  // 30 contas: metade certas, metade erradas, trocando level e tamanho no caminho
  let right = 0;
  for(let i=0;i<30;i++){
    if(i===10) FreeMode.changeLevel(+1);
    if(i===15) FreeMode.setSize('big');
    if(i===20) FreeMode.changeLevel(-2);
    const it = FreeMode.current, win = i%2===0, key = isCompareItem(it) ? (win ? ({'-1':'<','0':'=','1':'>'})[it.answer] : '<>'.includes(({'-1':'<','0':'=','1':'>'})[it.answer]) ? '=' : '<') : null;
    if(key!==null) FreeMode.submitComparison(key); else (win ? String(it.answer).replace('.',',') : '99999').split('').forEach(ch=>FreeMode.submitDigit(ch===','?'dec':ch));
    if(FreeMode.typed.length) FreeMode.evaluate();
    if(win) right++;
    if(FreeMode.awaitingNext) FreeMode.evaluate(); else { await sleep(2); }
  }
  ok(FreeMode.done>=30 && FreeMode.hits>0 && FreeMode.cfg.level===3 && chosen.level===3, 'modo livre: troca de level no meio do treino vale para as contas seguintes');
  // sem "confirmar": envia sozinho ao completar os dígitos, como na rodada normal
  Store.data.settings.confirmBeforeAccept = false; FreeMode.setSize('small');
  FreeMode.nextQuestion(); const auto = FreeMode.current; String(auto.answer).split('').forEach(ch=>FreeMode.submitDigit(ch));
  ok(isCompareItem(auto) || auto.answer<0 || FreeMode.hits>0 && FreeMode.answering, 'modo livre: auto-envio ao completar os dígitos (sem "confirmar")');
  Store.data.settings.confirmBeforeAccept = true;   // o teste mexeu neste ajuste; volta ao valor da foto
  FreeMode.exit();
  ok(!FreeMode.active && UI.ctl()===Session && shown[shown.length-1]==='free', 'modo livre: sair volta para a escolha e devolve o teclado à rodada');

  ok(saves===0, 'modo livre: Store.save nunca foi chamado ('+saves+')');
  ok(JSON.stringify(Store.data)===snapshot, 'modo livre: Store.data idêntico antes e depois (nada de XP, meta, histórico, pesos, trilhas)');
  ok(JSON.stringify(localStorage._data)===ls0, 'modo livre: localStorage intocado');
  ok(JSON.stringify(Store.data.player)===player0 && Store.data.history.length===hist0 && Store.data.log.length===log0 && Store.data.events.length===ev0, 'modo livre: sem XP, rodada, histórico, log nem marcos');
  ok(Object.keys(Store.data.tracks).sort().join()===tracks0, 'modo livre: nenhuma trilha criada ou alterada');
  ok(Progress.day().items===0 && Progress.todayMs()===0, 'modo livre: não conta para a meta diária nem para o relógio do dia');
  Store.save = realSave;
  Object.assign(UI, uiBackup); document.getElementById = realGet; document.querySelectorAll = realAll;
}

/* ---------- 8. FLUÊNCIA: velocidade medida à parte do tamanho (só observa) ---------- */
{
  freshStore();
  const KEY = 'multiplicacao', LV = 8;
  const tS = levelTimes(KEY, LV, 'small'), tB = levelTimes(KEY, LV, 'big');

  // 8a. referência: meta das pequenas em m_eff 0,3; das grandes em 0,7; interpolada no meio; constante fora
  ok(Math.abs(Engine.fluRef(KEY,LV,0.3)-tS.meta)<1 && Math.abs(Engine.fluRef(KEY,LV,0.7)-tB.meta)<1, 'fluência: referência = meta das pequenas em 0,3 e das grandes em 0,7');
  ok(Engine.fluRef(KEY,LV,0)===Engine.fluRef(KEY,LV,0.3) && Engine.fluRef(KEY,LV,1)===Engine.fluRef(KEY,LV,0.7), 'fluência: fora de 0,3–0,7 a referência fica constante (sem extrapolar)');
  const mid = Engine.fluRef(KEY,LV,0.5);
  ok(mid>tS.meta && mid<tB.meta, 'fluência: no meio a referência é interpolada');

  // 8b. z: 1,0 = exatamente a meta; proporcional ao tempo; folga e patente escalam a referência
  ok(Math.abs(Engine.fluZ(KEY,LV,'small',0.3,tS.meta,tS.meta)-1)<0.01, 'fluência: tempo = meta da conta pequena → z = 1');
  ok(Math.abs(Engine.fluZ(KEY,LV,'big',0.7,tB.meta,tB.meta)-1)<0.01, 'fluência: tempo = meta da conta grande → z = 1');
  const z1 = Engine.fluZ(KEY,LV,'small',0.3,tS.meta*0.8,tS.meta), z2 = Engine.fluZ(KEY,LV,'small',0.3,tS.meta*1.6,tS.meta);
  ok(Math.abs(z2/z1-2)<0.02 && z1<1 && z2>1, 'fluência: z é proporcional ao tempo');
  ok(Math.abs(Engine.fluZ(KEY,LV,'small',0.3,tS.meta+700,tS.meta+700)-1)<0.01, 'fluência: com folga do modo alternado, tempo = meta efetiva → z = 1');
  ok(Engine.fluZ(KEY,LV,'mid',0.6,3000,3000)===null && Engine.fluZ(KEY,LV,'small',0.3,0,3000)===null, 'fluência: conta de tamanho médio ou sem tempo não entra');
  ok(Engine.fluZ(KEY,LV,'small',0.3,1e9,tS.meta)===FLU_Z_MAX && Engine.fluZ(KEY,LV,'small',0.3,1,tS.meta)===FLU_Z_MIN, 'fluência: z limitado a [FLU_Z_MIN, FLU_Z_MAX]');

  // 8c. registro ao vivo: estados fluente / a caminho / lento (mesmo tamanho de conta, só muda o tempo)
  const tr = Engine.track(KEY); tr.placed = true; tr.level = LV; tr.m = 0.5;
  const refOf = item => Engine.fluRef(KEY, item.level, item.m) * (item.goalMs / levelTimes(KEY, item.level, item.size).meta);
  const atZ = (z, correct) => item => ({ms: refOf(item)*z, correct: correct!==false});
  runBlock({kind:'practice', track:KEY, level:8, count:14, warmup:0}, atZ(0.9));
  runBlock({kind:'practice', track:KEY, level:7, count:14, warmup:0}, atZ(1.15));
  runBlock({kind:'practice', track:KEY, level:6, count:14, warmup:0}, atZ(1.7));
  runBlock({kind:'practice', track:KEY, level:5, count:6, warmup:0}, atZ(1.0));
  const sF = Engine.fluState(tr,8), sW = Engine.fluState(tr,7), sS = Engine.fluState(tr,6), sM = Engine.fluState(tr,5), sN = Engine.fluState(tr,3);
  ok(sF.state==='fluent' && Math.abs(sF.z-0.9)<0.02, 'fluência: z ≈ 0,9 com acerto → fluente ('+sF.state+' '+(sF.z&&sF.z.toFixed(2))+')');
  ok(sW.state==='way' && Math.abs(sW.z-1.15)<0.02, 'fluência: z ≈ 1,15 → a caminho ('+sW.state+')');
  ok(sS.state==='slow' && Math.abs(sS.z-1.7)<0.03, 'fluência: z ≈ 1,7 → lento ('+sS.state+')');
  ok(sM.state==='measuring' && sM.c===6 && sN.state==='none', 'fluência: poucas contas → medindo; nenhuma → sem dados');

  // 8d. o que NÃO entra: aquecimento, nivelamento, lapso; erro e abandono contam como tentativa (sem z)
  const before = JSON.stringify(tr.flu);
  runBlock({kind:'practice', track:KEY, level:4, count:3+8, warmup:3}, atZ(1.0));
  ok(!tr.flu[3] && tr.flu[4] && tr.flu[4].n===8, 'fluência: aquecimento (um level abaixo) não entra; o resto do bloco sim ('+(tr.flu[4]&&tr.flu[4].n)+')');
  const keysBefore = Object.keys(tr.flu).join();
  runBlock({kind:'placement', track:KEY, level:2, count:6, warmup:0}, atZ(1.0));
  ok(Object.keys(tr.flu).join()===keysBefore && !tr.flu[2], 'fluência: nivelamento não entra');
  {
    const it = Engine.generateItem(KEY, 8, 0.5, {size:'small'}), n0 = tr.flu[8].n, c0 = tr.flu[8].c, z0 = tr.flu[8].z;
    Engine.registerResult(it, 180, false, false, '1');                     // impulso < 350 ms → lapso
    ok(tr.flu[8].n===n0, 'fluência: lapso de digitação não conta');
    const typo=Store.data.attemptHistory[Store.data.attemptHistory.length-1];
    ok(typo.errorType==='motor-lapse'&&typo.errorConfidence==='low'&&typo.skillIds.length>0,'tentativa: lapso mantém habilidade e confiança baixa no histórico');
    const it2 = Engine.generateItem(KEY, 8, 0.5, {size:'small'});
    Engine.registerResult(it2, 4000, false, false, '999999');
    ok(tr.flu[8].n===n0+1 && tr.flu[8].c===c0 && tr.flu[8].z===z0 && tr.flu[8].a<1, 'fluência: erro conta como tentativa, mas não mexe em z');
    const wrong=Store.data.attemptHistory[Store.data.attemptHistory.length-1];
    ok(wrong.axis&&wrong.familyId&&wrong.strategyTags.length&&wrong.referenceDeadlineMs&&wrong.cognitiveMs&&wrong.totalMs&&wrong.errorType==='unclassified','tentativa: registro adaptativo inclui contrato, eixo, tags, tempos e erro não classificado');
    const it3 = Engine.generateItem(KEY, 8, 0.5, {size:'big'});
    Engine.registerResult(it3, it3.timeoutMs, false, true, '');
    ok(tr.flu[8].n===n0+2 && tr.flu[8].c===c0, 'fluência: abandono (tempo esgotado) conta como tentativa');
    ok(Store.data.attemptHistory[Store.data.attemptHistory.length-1].timeout,'tentativa: timeout persistido como incorreto');
  }
  const itR = Engine.generateItem(KEY, 6, 0.6, {isReinforce:true}); const nR = tr.flu[6].n;
  Engine.registerResult(itR, 2500, true, false, null);
  ok(tr.flu[6].n===nR, 'fluência: conta de tamanho médio (reforço) não entra');

  // 8e. estados: acerto baixo rebaixa "fluente"; "esfriando" por dias sem treino; sem dados
  const now = Date.now(), DAY = 24*3600*1000;
  tr.flu[1] = {n:40, c:30, z:0.8, a:0.55, t:now};
  ok(Engine.fluState(tr,1,now).state==='way', 'fluência: rápido mas com acerto < 70% não é "fluente"');
  tr.flu[2] = {n:40, c:35, z:0.8, a:0.9, t:now-20*DAY};
  const cool = Engine.fluState(tr,2,now);
  ok(cool.state==='fluent' && cool.cooling && cool.days===20, 'fluência: 20 dias sem treino → continua fluente, marcado como esfriando');

  // 8f. só observa: nenhuma meta, XP, m, estrela ou nível muda por causa da fluência
  const mkItems = ()=>{ const a=[]; for(let i=0;i<60;i++){ const big=i%2===0; a.push({it:Engine.generateItem('soma', 7, big?0.55:0.25, {size:big?'big':'small'}), ms:800+((i*397)%2300), ok:(i%6)!==0}); } return a; };
  const replay = (items, stub)=>{
    freshStore(); const t2 = Engine.track('soma'); t2.placed = true; t2.level = 7; t2.m = 0.4;
    const keep = Engine.fluUpdate; if(stub) Engine.fluUpdate = ()=>{};
    items.forEach(x=>Engine.registerResult(JSON.parse(JSON.stringify(x.it)), x.ms, x.ok, false, x.ok?null:'7'));
    Engine.fluUpdate = keep;
    return JSON.stringify({m:t2.m, xp:t2.xp, s:t2.strength, lvl:t2.level, st:t2.stars, w:t2.window.map(w=>[w.ms,w.correct,w.zone]), pw:t2.patternWeights, rf:t2.reinforce, tr:t2.testReady});
  };
  freshStore(); const fixed = mkItems();
  { const probe = JSON.parse(replay(fixed,true)); ok(probe.m>0.05 && probe.m<0.95, 'fluência: (sanidade do teste) m termina no interior do level, onde qualquer interferência apareceria ('+probe.m.toFixed(2)+')'); }
  ok(replay(fixed,false)===replay(fixed,true), 'fluência: só observa — m, XP, força, estrelas e janela idênticos com e sem o registro de fluência');

  // 8g. metas realistas: a fluência NUNCA pede mais do que o que já existe, e ninguém aperta metas sem querer.
  // BASELINE = metas-base (ms) de cada level quando a fluência entrou. Apertar uma meta em mais de 10% quebra este
  // teste de propósito: se for intencional, confira se continua humanamente possível (ex.: 2 dígitos × 2 dígitos
  // leva 5 s, não 1,5 s) e atualize o BASELINE junto com o README.
  {
    const BASELINE = {
      soma:[1000,1400,1800,2400,2800,3000,3800,4600,4800,5800,6800,7000,8000,9400],
      subtracao:[1100,1500,2000,2600,3000,3300,4200,4600,5200,6300,7200,8000,9200],
      multiplicacao:[1000,1500,2000,2200,2800,3400,3800,5000,5500,9000,9500,10000,15000,17000],
      divisao:[1200,1800,2400,2800,3800,4400,5000,6000,7000,8000,9000,10500],
      porcentagem:[1800,2400,3000,3600,4000,5500],
      decimais:[2000,2800,3600,3000,4200,5500],
      fracoes:[1800,3200,3000,3500,4800,3500,4200,6000,5500,7000,8500,9000,10000],
      expressoes:[3000,3800,4200,6000,5500,7000,5000,6000,7500,9000,7000,7500,8500,9500,10000],
      equacoes:[2500,3000,3200,4000,4500,5500,5000,6000,7500,7000,8000,9000],
      comparacoes:[2200,2600,3200,3000,3600,3800,3400,4200,4800,5200,6000],
      base10:[1800,2300,2600,2800,3400,3200,3800,4000],
      unidades:[2000,2600,3600,2200,2200,2600,3400,3800,4200],
      potencias:[2200,2900,3500,2600,3400,4200,5200,5600,6500],
      razoes:[2500,3600,3800,4500,4800,5200]
    };
    const tight = [];
    Object.keys(TRACKS).forEach(k=>{
      const base = BASELINE[k];
      if(!base || base.length!==TRACKS[k].levels.length){ tight.push(k+': escada mudou (atualize o BASELINE)'); return; }
      TRACKS[k].levels.forEach((lv,i)=>{ if(lv.goal < base[i]*0.9) tight.push(k+' Nv'+(i+1)+': '+lv.goal+' < '+base[i]); });
    });
    ok(tight.length===0, 'metas: nenhuma meta de level ficou mais de 10% mais apertada que o baseline ('+tight.join('; ')+')');
    ok(levelGoalMs('multiplicacao', 8)>=4500 && levelGoalMs('multiplicacao', 10)>=8000, 'metas: 2 dígitos × 2 dígitos ≥ 4,5 s e 3 dígitos × 2 dígitos ≥ 8 s');
    ok(Math.pow(RANK_GOAL_DECAY, RANK_MAX)>=0.69, 'metas: as patentes Mestre nunca encolhem a meta além de ~30%');
  }

  // 8h. reconstrução a partir do log = registro ao vivo (mesmas regras), inclusive no modo alternado
  {
    freshStore();
    ['soma','multiplicacao'].forEach(k=>{ const x = Engine.track(k); x.placed = true; x.level = 6; x.m = 0.5; });
    let lapseCnt = 0;
    const play = (spec)=>{
      Engine.beginBlock(spec); let item, g = 0;
      while((item = Engine.nextItem()) && g++<200){
        const force = (++lapseCnt % 7)===0, good = !force && Math.random()<0.85, ms = (!good && (force || Math.random()<0.5)) ? 200 : 900 + Math.floor(Math.random()*5000);   // um lapso garantido a cada 7 contas   // erro em 200 ms = lapso de impulso
        const out = Engine.registerResult(item, ms, good, false, good?null:'3');
        Session._logItem(item, ms, good, out);
      }
    };
    for(let i=0;i<4;i++){ play({kind:'practice', track:'soma', level:6, count:3+8, warmup:3}); play({kind:'practice', track:'multiplicacao', level:6, count:8, warmup:0}); }
    play({kind:'mix', track:'soma', level:6, count:20, warmup:0, parts:[{track:'soma', level:6, count:3+7, warmup:3, reinforce:false},{track:'multiplicacao', level:6, count:10, warmup:0, reinforce:false}]});
    ['soma','multiplicacao'].forEach(k=>{
      const t2 = Engine.track(k), live = JSON.parse(JSON.stringify(t2.flu));
      Engine.backfillFlu(t2, Store.data.log);
      const lv = Object.keys(live);
      const same = lv.length>0 && lv.join()===Object.keys(t2.flu).join() && lv.every(l=>live[l].n===t2.flu[l].n && live[l].c===t2.flu[l].c
        && Math.abs((live[l].z||0)-(t2.flu[l].z||0))<0.03 && Math.abs((live[l].a||0)-(t2.flu[l].a||0))<0.001);
      ok(same, 'fluência: reconstruir do log dá o mesmo que o registro ao vivo ('+k+')');
      ok(Store.data.log.some(e=>e[1]===TRACK_ORDER.indexOf(k) && e[9]===1), 'fluência: (sanidade do teste) o log tem lapsos para a reconstrução ignorar ('+k+')');
    });

    // 8i. armazenamento: dados de antes da fluência são reconstruídos uma vez; depois não mexe mais; lixo é saneado
    const snap = JSON.parse(JSON.stringify(Store.data));
    Object.keys(snap.tracks).forEach(k=>{ delete snap.tracks[k].flu; delete snap.tracks[k].fluInit; });
    const old = Store.normalize(snap);
    ok(old.tracks.soma.fluInit===true && Object.keys(old.tracks.soma.flu).length>0 && old.tracks.soma.flu[6] && old.tracks.soma.flu[6].n>0, 'armazenamento: dados sem fluência são reconstruídos do log ao carregar');
    const again = JSON.parse(JSON.stringify(old)); again.log = [];
    ok(Object.keys(Store.normalize(again).tracks.soma.flu).length>0, 'armazenamento: com fluInit=true não reconstrói de novo (nem apaga)');
    const bad = JSON.parse(JSON.stringify(old));
    bad.tracks.soma.flu = {'3':{n:'x'}, '99':{n:5,c:5,z:1,a:1,t:1}, '2':{n:5,c:99,z:-5,a:7,t:'zz'}, '4':null, '5':{n:3,c:1,z:null,a:null,t:5}};
    const cl = Store.normalize(bad).tracks.soma.flu;
    ok(!cl[3] && !cl[99] && !cl[4], 'armazenamento: fluência com level inválido ou lixo é descartada');
    ok(cl[2] && cl[2].c===5 && cl[2].z===FLU_Z_MIN && cl[2].a===1 && cl[2].t===0, 'armazenamento: números fora da faixa são limitados');
    ok(cl[5] && cl[5].z===null && cl[5].a===null, 'armazenamento: z/acerto nulos continuam nulos');
    const stored = Store.normalize(JSON.parse(JSON.stringify(Store.data)));
    ok(JSON.stringify(stored.tracks.soma.flu)===JSON.stringify(Store.data.tracks.soma.flu), 'armazenamento: fluência sobrevive a salvar e carregar sem mudar');

    // 8j. visão do mapa
    const fv = Analytics.fluView('soma');
    ok(fv.levels.length===Engine.levelCount('soma') && fv.levels[5].reached && fv.levels[5].current && !fv.levels[10].reached, 'mapa: um item por level; alcançados/atual/inalcançados corretos');
    ok(fv.measuredCount>=1 && fv.fluentCount<=fv.measuredCount && fv.reachedCount>=1, 'mapa: contagens coerentes');
    const rep = Export.aiReport();
    ok(rep.indexOf('Mapa de habilidades')>=0 && rep.indexOf('Fluência (')>=0 && rep.indexOf('= 1,0 é exatamente a meta')>=0, 'relatório para IA: traz o mapa de habilidades e explica a fluência');
  }
}

/* ---------- 9. TREINADOR: Esticar / Acelerar / Manter ---------- */
{
  const KEY = 'multiplicacao';
  const setup = (focus, level) => {
    freshStore({settings:{coachFocus:focus, activeTracks:[KEY]}});
    const tr = Engine.track(KEY); tr.placed = true; tr.level = level||5; tr.m = 0.4;
    for(let l=1;l<tr.level;l++) tr.stars[l] = 1;
    return tr;
  };
  const setFlu = (tr, l, z, s, daysAgo) => { tr.flu[l] = {n:40, c:38, z, a:0.95, t:Date.now()-(daysAgo||0)*86400000, s:s||0}; };
  const pick = (n) => { const o = {stretch:0, sprint:0, keep:0}; for(let i=0;i<n;i++){ const c = Coach.choose(KEY); if(c) o[c.mode]++; } return o; };

  // 9a. foco e casos em que o treinador não manda
  let tr = setup('off'); ok(Coach.choose(KEY)===null, 'treinador: foco desligado não manda nada (comportamento antigo)');
  tr = setup('auto'); tr.placed = false; ok(Coach.choose(KEY)===null, 'treinador: sem nivelamento não manda');
  tr = setup('auto'); tr.done = true; ok(Coach.choose(KEY)===null, 'treinador: trilha concluída (Mestre) não manda');
  tr = setup('size'); setFlu(tr, 3, 1.8, 0);
  let p = pick(200); ok(p.stretch===200, 'foco Tamanho: só Esticar ('+JSON.stringify(p)+')');
  tr = setup('speed'); setFlu(tr, 3, 1.8, 0);
  p = pick(200); ok(p.stretch===0 && p.sprint>150, 'foco Velocidade: nunca Esticar ('+JSON.stringify(p)+')');
  tr = setup('speed'); p = pick(60); ok(p.stretch===0 && p.sprint>=50, 'foco Velocidade sem nada lento: acelera o level atual mesmo assim');
  tr = setup('auto'); setFlu(tr, 3, 1.8, 0);
  p = pick(600); ok(p.stretch>100 && p.sprint>100, 'foco Auto: mistura Esticar e Acelerar ('+JSON.stringify(p)+')');
  const c1 = Coach.analyze(KEY); ok(c1.sprint && c1.sprint.level===3 && c1.sprint.state==='slow', 'Auto: o Acelerar vai para o level lento já passado');
  tr = setup('auto'); [1,2,3,4].forEach(l=>setFlu(tr, l, 0.78, 0));
  ok(Coach.analyze(KEY).sprint===null, 'Auto: tudo fluente e o level atual sem treino → nada para acelerar');
  tr = setup('auto'); ok(Number.isFinite(Coach.weights(KEY).w.sprint) && Number.isFinite(Coach.weights(KEY).w.stretch), 'pesos sempre finitos (sem NaN)');

  // level atual sem nenhuma medida (só Esticar até aqui): depois de ~15 contas vira candidato a medir, com peso finito
  tr = setup('auto'); [1,2,3,4].forEach(l=>setFlu(tr, l, 0.78, 0));
  ok(Coach.analyze(KEY).sprint===null, 'sem medida e sem treino no level atual: ainda não acelera');
  for(let i=0;i<20;i++) tr.window.push({ms:5000, correct:true, zone:'ok', lapse:false, level:5, kind:'practice', size:'small', at:Date.now(), cm:'stretch'});
  const cm = Coach.analyze(KEY).sprint; ok(cm && cm.level===5 && Number.isFinite(cm.w) && cm.w>0, 'level atual sem medida depois de treino: Acelerar entra para medir (pessoa bem lenta não fica só no Esticar)');

  // 9b. retornos decrescentes: o Acelerar reveza os levels
  tr = setup('auto'); setFlu(tr, 3, 1.8, 0); setFlu(tr, 4, 1.7, 0);
  setFlu(tr, 3, 1.8, 120);
  ok(Coach.analyze(KEY).sprint.level===4, 'Acelerar reveza: level já muito acelerado perde a vez');

  // 9c. Esticar: relógio folgado, não mede fluência
  tr = setup('auto');
  const base = Engine.generateItem(KEY, 5, 0.4, {kind:'practice', size:'small'});
  const st = Engine.generateItem(KEY, 5, 0.4, {kind:'practice', size:'small', cmode:'stretch'});
  ok(Math.abs(st.limitMs/base.limitMs - REACH_LIMIT_MULT) < 0.02, 'Esticar: limite = limite normal x '+REACH_LIMIT_MULT);
  Engine.registerResult(st, st.limitMs*0.9, true, false, null);
  ok(!tr.flu[5] || tr.flu[5].n===0, 'Esticar não entra na fluência');

  // 9d. Acelerar: degrau do prazo, nunca abaixo da meta, nunca mexe em m
  tr = setup('auto'); setFlu(tr, 4, 1.5, 0);
  const f0 = Engine.sprintF(tr, 4);
  ok(Math.abs(f0 - 1.5*SPRINT_F_FROM_Z) < 0.01, 'Acelerar: o prazo começa de onde a pessoa está (z x '+SPRINT_F_FROM_Z+') = '+f0.toFixed(2));
  const sp = Engine.generateItem(KEY, 4, 0.4, {kind:'practice', size:'small', cmode:'sprint'});
  ok(Math.abs(sp.limitMs - sp.goalMs*f0) < 5, 'Acelerar: prazo = meta x fator');
  const m0 = tr.m; tr.sprint[4] = f0;   // fixa o degrau: a primeira conta também atualiza z, que é de onde o degrau parte
  Engine.registerResult(sp, sp.limitMs*0.5, true, false, null);
  ok(Math.abs(Engine.sprintF(tr,4) - (f0 - SPRINT_STEP_DOWN)) < 0.002, 'Acelerar: acerto dentro do prazo aperta o degrau');
  ok(tr.m===m0, 'Acelerar não mexe em m');
  const fMid = Engine.sprintF(tr,4);
  const sp2 = Engine.generateItem(KEY, 4, 0.4, {kind:'practice', size:'small', cmode:'sprint'});
  Engine.registerResult(sp2, sp2.limitMs*1.5, true, false, null);
  ok(Engine.sprintF(tr,4) > fMid, 'Acelerar: estourar o prazo afrouxa o degrau');
  tr.sprint[4] = 1.01;
  for(let i=0;i<30;i++){ const x = Engine.generateItem(KEY, 4, 0.4, {kind:'practice', size:'small', cmode:'sprint'}); Engine.registerResult(x, 100, true, false, null); const ss = tr.flu[4].s; setFlu(tr, 4, 1.5, ss); }   // z preso em 1,5: segue não fluente
  ok(Engine.sprintF(tr,4)===1, 'Acelerar: nunca fica abaixo de 1,0 x meta ('+Engine.sprintF(tr,4)+')');
  ok(tr.flu[4].s>=30, 'Acelerar: conta os itens de Acelerar na fluência');
  tr.sprint[4] = 99; ok(Engine.sprintF(tr,4)===SPRINT_F_MAX, 'Acelerar: prazo limitado ao teto');

  // 9d2. degrau aberto: fluente desce abaixo da meta, mas só até 0,8 x meta; quem não é fluente fica em 1,0
  tr = setup('auto'); [1,2,3].forEach(l=>setFlu(tr, l, 0.78, 0)); setFlu(tr, 4, 0.9, 0); tr.sprint[4] = 1.0;
  ok(Engine.sprintMin(tr,4)===0.8, 'degrau aberto: fluente com acerto alto pode ir até 0,8 x meta');
  ok(Coach.analyze(KEY).sprint && Coach.analyze(KEY).sprint.state==='fluent', 'degrau aberto: fluente com folga ainda recebe Acelerar (peso baixo)');
  for(let i=0;i<40;i++){ const x = Engine.generateItem(KEY, 4, 0.4, {kind:'practice', size:'small', cmode:'sprint'}); Engine.registerResult(x, 50, true, false, null); }
  ok(Math.abs(Engine.sprintF(tr,4)-0.8)<0.001, 'degrau aberto: tem teto, para em 0,8 x meta ('+Engine.sprintF(tr,4)+')');
  tr.flu[4].a = 0.6; ok(Engine.sprintMin(tr,4)===1.0, 'degrau aberto: acerto baixo volta ao piso de 1,0 x meta');
  tr = setup('auto'); setFlu(tr, 4, 1.2, 0); ok(Engine.sprintMin(tr,4)===1.0, 'degrau aberto: não fluente fica em 1,0 x meta');
  tr = setup('auto'); setFlu(tr, 4, 0.79, 0); [1,2,3].forEach(l=>setFlu(tr, l, 0.79, 0));
  ok(Coach.analyze(KEY).sprint===null, 'degrau aberto: quem já está no teto não recebe mais Acelerar');

  // 9e. dívida de fluência trava o avanço, e o Acelerar paga
  tr = setup('auto', 6); setFlu(tr, 2, 1.9, 0); setFlu(tr, 3, 1.8, 0);
  ok(Engine.fluDebt(tr)===2 && Engine.debtBlocked(tr), 'dívida: dois levels passados lentos travam o avanço');
  ok(Engine.canClimb(tr, KEY)===false || Engine.canClimb(KEY)===false, 'dívida: bloqueia a subida por prova');
  const wb = Coach.weights(KEY); ok(wb.w.stretch===0 && wb.w.sprint>0, 'dívida: sem Esticar enquanto travado, só Acelerar');
  setFlu(tr, 3, 1.8, SPRINT_ESCAPE_ITEMS);
  ok(Engine.fluDebt(tr)===1 && !Engine.debtBlocked(tr), 'dívida: Acelerar suficiente quita o level mesmo sem ficar fluente');
  tr = setup('off', 6); setFlu(tr, 2, 1.9, 0); setFlu(tr, 3, 1.8, 0);
  ok(!Engine.debtBlocked(tr), 'dívida: com o treinador desligado nunca trava');

  // 9f. Manter: level passado que esfriou
  tr = setup('auto', 6); setFlu(tr, 2, 0.9, 0, 30); setFlu(tr, 3, 0.9, 0, 3);
  const an = Coach.analyze(KEY); ok(an.keep && an.keep.level===2 && an.keep.days>=14, 'Manter: escolhe o level passado parado há 14+ dias');
  setFlu(tr, 2, 0.9, 0, 5); ok(Coach.analyze(KEY).keep===null, 'Manter: nada esfriado → nada a manter');
  tr = setup('auto', 6); setFlu(tr, 2, 0.9, 0, 30);
  Engine.beginBlock({kind:'practice', track:KEY, level:2, count:20, warmup:0, cmode:'keep'});
  let kc = 0; { let it; while((it = Engine.nextItem()) && kc<50){ ok(it.m>=0.29 && it.m<=0.71, 'Manter usa m fixo (metade pequena 0,3 / grande 0,7), veio '+it.m); kc++; Engine.registerResult(it, 3000, true, false, null); } }
  ok(kc>0, 'Manter gera contas');

  // 9f2. retenção espaçada: o intervalo dobra quando o Manter vai bem, encolhe quando vai mal
  tr = setup('auto', 6); setFlu(tr, 2, 0.9, 0, 20);
  ok(Engine.keepInterval(tr,2)===14 && Engine.fluState(tr,2).cooling, 'espaçada: intervalo inicial 14 dias, 20 dias parado = esfriando');
  const keepRun = (lv, ms) => { for(let i=0;i<KEEP_EVAL_N;i++){ const x = Engine.generateItem(KEY, lv, 0.5, {kind:'practice', size:'small', cmode:'keep'}); Engine.registerResult(x, ms(x), true, false, null); } };
  keepRun(2, x=>x.goalMs*0.7); ok(Engine.keepInterval(tr,2)===28, 'espaçada: Manter bem-sucedido dobra o intervalo (14 → 28)');
  setFlu(tr, 2, 0.9, 0, 20); ok(!Engine.fluState(tr,2).cooling && Coach.analyze(KEY).keep===null, 'espaçada: 20 dias parado já não esfria com intervalo de 28');
  keepRun(2, x=>x.goalMs*0.7); keepRun(2, x=>x.goalMs*0.7); keepRun(2, x=>x.goalMs*0.7); keepRun(2, x=>x.goalMs*0.7); keepRun(2, x=>x.goalMs*0.7);
  ok(Engine.keepInterval(tr,2)===KEEP_D_MAX, 'espaçada: o intervalo tem teto ('+Engine.keepInterval(tr,2)+')');
  keepRun(2, x=>x.limitMs*1.6); ok(Engine.keepInterval(tr,2)===Math.round(KEEP_D_MAX/2), 'espaçada: Manter ruim encolhe pela metade');
  for(let i=0;i<8;i++) keepRun(2, x=>x.limitMs*1.6);
  ok(Engine.keepInterval(tr,2)===KEEP_D_MIN, 'espaçada: o intervalo tem piso ('+Engine.keepInterval(tr,2)+')');
  tr = setup('auto', 6); setFlu(tr, 2, 0.9, 0, 20); keepRun(3, x=>x.goalMs*0.7);
  ok(Engine.keepInterval(tr,2)===14, 'espaçada: o intervalo é por level');
  const kn = Store.normalize(Object.assign(JSON.parse(JSON.stringify(Store.normalize({}))), {})); const sd = JSON.parse(JSON.stringify(kn));
  sd.tracks.soma = Object.assign(sd.tracks.soma||{}, {placed:true, fluInit:true, keep:{'2':{d:9999,n:50,h:70}, '3':{d:1,n:0,h:0}, '99':{d:20}, '4':'x'}});
  const kc2 = Store.normalize(sd).tracks.soma.keep;
  ok(kc2[2].d===KEEP_D_MAX && kc2[2].n<KEEP_EVAL_N && kc2[2].h<=kc2[2].n && kc2[3].d===KEEP_D_MIN && !kc2[99] && !kc2[4], 'armazenamento: intervalos de retenção limitados e lixo descartado');

  // 9g. provas: relógio folgado só com treinador ligado
  tr = setup('auto'); const tOn = Engine.generateItem(KEY, 5, 0.5, {kind:'test', size:'small'});
  tr = setup('off'); const tOff = Engine.generateItem(KEY, 5, 0.5, {kind:'test', size:'small'});
  ok(Math.abs(tOn.limitMs/tOff.limitMs - REACH_LIMIT_MULT) < 0.02, 'provas: com treinador o relógio tem folga '+REACH_LIMIT_MULT+'x, desligado é o antigo');

  // 9h. armazenamento
  const raw = {settings:{coachFocus:'lixo'}, tracks:{multiplicacao:{placed:true, fluInit:true, level:5, sprint:{'3':0.2, '4':9, '99':1.5, '5':'x'}, flu:{'3':{n:5,c:5,z:1,a:1,t:1,s:-4}}}}};
  const seed = JSON.parse(JSON.stringify(Store.normalize({}))); seed.settings.coachFocus = 'lixo';
  seed.tracks.soma = Object.assign(seed.tracks.soma||{}, raw.tracks.multiplicacao);
  const nz = Store.normalize(seed);
  ok(nz.settings.coachFocus==='auto', 'armazenamento: foco inválido volta para auto');
  const sn = nz.tracks.soma.sprint;
  ok(sn[3]===SPRINT_F_FLOOR && sn[4]===SPRINT_F_MAX && sn[99]===undefined && sn[5]===undefined, 'armazenamento: degraus do Acelerar limitados e lixo descartado');
  ok(nz.tracks.soma.flu[3] && !(nz.tracks.soma.flu[3].s<0), 'armazenamento: contagem de Acelerar nunca negativa');
  ok(Store.normalize({}).settings.coachFocus==='auto', 'padrão: foco Auto');
  ['size','speed','off','auto'].forEach(f=> ok(Store.normalize({settings:{coachFocus:f}}).settings.coachFocus===f, 'armazenamento: foco '+f+' é mantido'));

  // 9j. escada aberta: levels novos no fim de Soma/Subtração/Multiplicação/Divisão
  ['soma','subtracao','multiplicacao','divisao'].forEach(k=>{
    ok(TRACKS[k].levels.length>EXT_BASE[k], k+': a escada ganhou levels depois do antigo fim ('+EXT_BASE[k]+' → '+TRACKS[k].levels.length+')');
    let bad = 0, maxItemLimit = 0;
    for(let L=EXT_BASE[k]+1; L<=TRACKS[k].levels.length; L++){
      ok(TRACKS[k].levels[L-1].goal>=TRACKS[k].levels[EXT_BASE[k]-1].goal*0.7, k+' L'+L+': meta não é menor que a do antigo topo');
      for(const m of [0,0.5,1]) for(let i=0;i<60;i++){
        freshStore({settings:{coachFocus:'auto', activeTracks:[k]}});
        const it = Engine.generateItem(k, L, m, {kind:'practice', size: i%2?'big':'small'});
        const st = Engine.generateItem(k, L, m, {kind:'practice', size:'big', cmode:'stretch'});
        if(!Number.isFinite(it.answer) || it.timeoutMs < it.limitMs*1.5 || st.timeoutMs < st.limitMs*1.3) bad++;
        maxItemLimit = Math.max(maxItemLimit, st.limitMs);
      }
    }
    ok(bad===0, k+': levels novos geram contas válidas e o tempo-limite de abandono sempre passa do limite ('+bad+' ruins, maior limite '+maxItemLimit+' ms)');
  });
  // migração: quem tinha concluído a trilha antes da expansão reabre no 1º level novo, sem perder as estrelas
  { const st = {}; for(let l=1;l<=EXT_BASE.soma;l++) st[l]=3;
    const raw = JSON.parse(JSON.stringify(Store.normalize({}))); raw.tracks.soma = {ladder:2, placed:true, level:EXT_BASE.soma, done:true, rank:3, xp:50, stars:st};
    const o = Store.normalize(raw).tracks.soma;
    ok(o.done===false && o.level===EXT_BASE.soma+1 && o.rank===0 && o.stars[EXT_BASE.soma]===3 && o.nlev===TRACKS.soma.levels.length, 'escada aberta: trilha concluída antes reabre no 1º level novo ('+o.level+') e mantém as estrelas');
    const o2 = Store.normalize(JSON.parse(JSON.stringify({tracks:{soma:Object.assign({}, o, {done:true, rank:1, level:TRACKS.soma.levels.length, stars:Object.assign({}, o.stars, {12:2,13:2,14:2})})}}))).tracks.soma;
    ok(o2.done===true, 'escada aberta: depois de migrada, concluir de verdade não reabre de novo');
    const raw2 = JSON.parse(JSON.stringify(Store.normalize({}))); raw2.tracks.soma = {ladder:2, placed:true, level:4, done:false, stars:{1:3}};
    ok(Store.normalize(raw2).tracks.soma.level===4, 'escada aberta: quem estava no meio da trilha não muda de level');
  }
  ok(Engine.startLevel('multiplicacao')<=5, 'escada aberta: o nivelamento inicial não sobe por causa dos levels novos');

  // 9i. realismo
  tr = setup('auto', 8); for(let l=1;l<8;l++) setFlu(tr, l, 3.5, 0);
  ok(Engine.sprintF(tr, 3) <= SPRINT_F_MAX && Engine.sprintF(tr, 3) >= SPRINT_F_MIN, 'realismo: pessoa muito lenta recebe prazo folgado (<= '+SPRINT_F_MAX+'x meta)');
  ok(Coach.weights(KEY).w.sprint>0, 'realismo: pessoa lenta sempre tem Acelerar para sair da dívida');
}


/* ---------- 10. BENCHMARK QUINZENAL ---------- */
{
  freshStore({settings:{coachFocus:'auto'}});
  ['soma','multiplicacao'].forEach(k=>{ const x = Engine.track(k); x.placed = true; x.level = 8; });
  Engine.track('subtracao').placed = false; Engine.track('divisao').placed = false;
  Store.data.player.items = 400;
  // 10a. contas fixas: mesma semente → mesma conta; Math.random volta ao normal
  const rnd0 = Math.random;
  const a1 = Benchmark.makeItem('multiplicacao', 7, 1), a2 = Benchmark.makeItem('multiplicacao', 7, 1), a3 = Benchmark.makeItem('multiplicacao', 7, 2), a4 = Benchmark.makeItem('soma', 7, 1);
  ok(a1.a===a2.a && a1.b===a2.b && a1.answer===a2.answer && a1.exprText===a2.exprText, 'benchmark: a mesma âncora gera sempre a mesma conta');
  ok(a1.answer!==a3.answer || a1.a!==a3.a, 'benchmark: contas diferentes da mesma âncora são diferentes');
  ok(Math.random===rnd0, 'benchmark: Math.random é restaurado depois de gerar');
  let same = true; for(let i=0;i<40;i++){ const x = Benchmark.makeItem('soma', 6, i%3), y = Benchmark.makeItem('soma', 6, i%3); if(x.answer!==y.answer || x.a!==y.a) same = false; }
  ok(same, 'benchmark: determinismo em 40 repetições');
  ok(a1.goalMs===levelTimes('multiplicacao',7,'big',0).meta || a1.goalMs===levelTimes('multiplicacao',7,'small',0).meta, 'benchmark: meta de referência sem patente (fixa)');
  ok(a1.timeoutMs>a1.limitMs, 'benchmark: abandono só depois do limite');
  ok(Benchmark.makeItem('soma',6,0).targetAxis==='fluency'&&Benchmark.makeItem('soma',6,1).targetAxis==='capacity','benchmark: âncoras fixas incluem os dois eixos');
  // 10b. plano
  ok(JSON.stringify(Benchmark.anchors('soma'))==='[4,7]' || JSON.stringify(Benchmark.anchors('soma'))==='[4,7,10]', 'benchmark: âncoras fixas na escada original e só as já alcançadas ('+JSON.stringify(Benchmark.anchors('soma'))+')');
  ok(Benchmark.anchors('soma').every(l=>l<=8), 'benchmark: nenhuma âncora além do level alcançado');
  const plan = Benchmark.buildPlan();
  ok(plan.length===Benchmark.anchors('soma').length*3 + Benchmark.anchors('multiplicacao').length*3 && plan.every(p=>['soma','multiplicacao'].includes(p.key)), 'benchmark: plano só tem trilhas niveladas ('+plan.length+' contas)');
  ok(plan.slice(0,4).map(p=>p.key).join()==='soma,multiplicacao,soma,multiplicacao', 'benchmark: trilhas intercaladas');
  Engine.track('soma').level = 2; Engine.track('soma').done = false;
  ok(JSON.stringify(Benchmark.anchors('soma'))==='[2]', 'benchmark: quem ainda não chegou na 1ª âncora usa o level atual');
  Engine.track('soma').level = 8;
  // 10c. conta
  const recs = [
    {key:'soma', level:4, ok:true, ms:2000, z:1.0}, {key:'soma', level:4, ok:true, ms:3000, z:1.5}, {key:'soma', level:4, ok:false, ms:9000, z:null},
    {key:'soma', level:7, ok:true, ms:4000, z:0.8}
  ];
  const r1 = Benchmark.compute(recs);
  const partial=Benchmark.compute(recs.slice(0,1),false), storedPartial=Store.normalize({benchmarkPartial:partial}).benchmarkPartial;
  ok(storedPartial&&!storedPartial.complete&&storedPartial.n===1&&Benchmark.compare(r1,storedPartial)===null,'benchmark: resultado parcial sobrevive à normalização e não é comparado como completo');
  ok(r1.n===4 && r1.c===3 && r1.tracks.soma.a[4].c===2 && r1.tracks.soma.a[4].n===3 && r1.tracks.soma.a[4].ms===2500, 'benchmark: acertos e mediana de ms só dos acertos');
  ok(Math.abs(r1.z-1.0)<1e-9 && r1.tracks.soma.acc===0.75, 'benchmark: z mediano e acerto');
  const prev = {t:1, v:BENCHMARK_VERSION, itemBankVersion:BENCHMARK_ITEM_BANK_VERSION, generatorVersion:EXERCISE_GENERATOR_VERSION, tracks:{soma:{a:{4:{ms:5000}, 7:{ms:4000}}}}, acc:0.5};
  const cmp = Benchmark.compare(r1, prev);
  ok(cmp && Math.abs(cmp.ratio-_benchMedian([0.5,1]))<1e-9 && cmp.anchors===2, 'benchmark: razão mediana de ms nas âncoras em comum');
  ok(Benchmark.compare(r1, null)===null && Benchmark.compare(r1, {tracks:{multiplicacao:{a:{4:{ms:100}}}}})===null, 'benchmark: sem base em comum não compara');
  ok(Benchmark.compare(r1, Object.assign({},prev,{v:1}))===null, 'benchmark: itens de versões diferentes não são comparados');
  ok(Benchmark.compare(r1, Object.assign({},prev,{generatorVersion:EXERCISE_GENERATOR_VERSION+1}))===null, 'benchmark: geradores incompatíveis não são comparados');
  ok(Benchmark.fmtDelta(0.8,-0.05).includes('precisão caiu'),'benchmark: ganho de velocidade com precisão menor explicita a queda de precisão');
  ok(Benchmark.fmtDelta(0.9).indexOf('10')>=0 && Benchmark.fmtDelta(1.2).indexOf('20')>=0, 'benchmark: texto do delta');
  // 10d. lembrete quinzenal
  Store.data.bench = []; Store.data.player.items = 50; ok(!Benchmark.due(), 'benchmark: não cobra o primeiro antes de treinar um pouco');
  Store.data.player.items = 400; ok(Benchmark.due(), 'benchmark: cobra o primeiro depois de treinar');
  const nowT = Date.now(); Store.data.bench = [{t:nowT-5*86400000, tracks:{}, n:1, c:1, z:1, acc:1}];
  ok(!Benchmark.due(nowT) && Benchmark.daysSince(nowT)===5, 'benchmark: 5 dias depois, ainda não é hora');
  ok(Benchmark.due(nowT+10*86400000), 'benchmark: 15 dias depois, é hora');
  // 10e. executar de verdade não mexe no progresso
  Store.data.bench = [];
  const snap = () => JSON.stringify({tracks:Store.data.tracks, player:Store.data.player, log:Store.data.log, events:Store.data.events, history:Store.data.history, streak:Store.data.streak});
  const s0 = snap();
  const bNoop = ()=>{}, bFake = {classList:{add(){},remove(){},toggle(){},contains(){return false;}}, style:{setProperty(){}}, dataset:{}, textContent:'', innerHTML:'', onclick:null, disabled:false, appendChild(){}, replaceChildren(){}};
  const bGet = document.getElementById, bAll = document.querySelectorAll, bQ = document.querySelector, bUI = Object.assign({}, UI);
  document.getElementById = ()=>Object.assign({}, bFake, {dataset:{}}); document.querySelectorAll = ()=>[]; document.querySelector = ()=>null;
  Object.assign(UI, {resetTraining:bNoop, showScreen:bNoop, setBlockChip:bNoop, pushPulse:bNoop, flashAnswer:bNoop, clearAnswerFeedback:bNoop, showCorrectAnswer:bNoop, showHint:bNoop,
    updateAnswerDisplay:bNoop, setKeypadMode:bNoop, hideOverlays:bNoop, toast:bNoop, renderQuestion:(item,ready)=>{ ready(); }});
  Benchmark.start();
  ok(Benchmark.active && UI.ctl()===Benchmark && !Session.active && !FreeMode.active, 'benchmark: ativo e o teclado vai para ele');
  let guard = 0, k = 0;
  while(Benchmark.active && guard++<80){
    const it = Benchmark.current; if(!it) break;
    if(k++%5===4){ String(99999999).split('').forEach(ch=>Benchmark.submitDigit(ch)); Benchmark.evaluate(); if(Benchmark.awaitingNext) Benchmark.evaluate(); }
    else { String(it.answer).replace('.',',').split('').forEach(ch=>Benchmark.submitDigit(ch==='-'?'sign':ch===','?'dec':ch)); if(!Benchmark.answering) Benchmark.evaluate(); await sleep(Store.data.settings.gapMs+5); }
  }
  ok(!Benchmark.active && Store.data.bench.length===1, 'benchmark: terminou e gravou exatamente um resultado');
  const br = Store.data.bench[0];
  ok(br.n===plan.length && br.c>=Math.floor(plan.length*0.6) && br.c<br.n, 'benchmark: resultado coerente com as respostas dadas ('+br.c+'/'+br.n+')');
  ok(snap()===s0, 'benchmark: não mexe em trilhas, XP, log, eventos, histórico nem sequência');
  // sair no meio não grava
  Benchmark.start(); Benchmark.exit(); ok(!Benchmark.active && Store.data.bench.length===1, 'benchmark: sair no meio não grava nada');
  document.getElementById = bGet; document.querySelectorAll = bAll; document.querySelector = bQ; Object.keys(bUI).forEach(k=>{ UI[k] = bUI[k]; });
  { const keepB = Store.data.bench.slice(); for(let i=0;i<BENCH_KEEP+8;i++) Benchmark.save({t:1000+i, v:1, n:1, c:1, z:1, acc:1, tracks:{}}); ok(Store.data.bench.length===BENCH_KEEP && Store.data.bench[BENCH_KEEP-1].t===1000+BENCH_KEEP+7, 'benchmark: guarda só os últimos '+BENCH_KEEP+' resultados'); Store.data.bench = keepB; }
  // 10f. armazenamento
  const sd = JSON.parse(JSON.stringify(Store.normalize({}))); sd.bench = [
    {t:5, tracks:{soma:{n:9, c:99, a:{4:{n:3, c:7, ms:-5, z:999}, 99:{n:1}}, z:2, acc:5}, lixo:{}}, n:9, c:50, z:'x', acc:2},
    {t:0, n:1}, 'x', {t:3, tracks:null, n:2, c:1, z:1, acc:0.5}
  ];
  const sb = Store.normalize(sd).bench;
  ok(sb.length===2 && sb[0].t===3 && sb[1].t===5, 'armazenamento: benchmarks inválidos descartados e ordenados');
  ok(sb[1].tracks.soma && !sb[1].tracks.lixo && sb[1].tracks.soma.c<=sb[1].tracks.soma.n && sb[1].tracks.soma.a[4].c<=3 && sb[1].tracks.soma.a[4].ms===0 && sb[1].tracks.soma.a[4].z===50 && !sb[1].tracks.soma.a[99] && sb[1].c<=sb[1].n && sb[1].z===null && sb[1].acc===1, 'armazenamento: números limitados e trilha/level inválidos descartados');
  const many = []; for(let i=1;i<=60;i++) many.push({t:i, n:1, c:1, z:1, acc:1, tracks:{}});
  sd.bench = many; ok(Store.normalize(sd).bench.length===BENCH_KEEP, 'armazenamento: guarda só os últimos '+BENCH_KEEP);
  ok(Array.isArray(Store.normalize({}).bench) && Store.normalize({}).bench.length===0, 'padrão: sem benchmarks');
}


/* ---------- 11. GARGALOS (grafo de dependências) ---------- */
{
  const setupB = (focus, lv) => {
    freshStore({settings:{coachFocus:focus, activeTracks:['soma','subtracao','multiplicacao','divisao']}});
    Engine.activeKeys().forEach(k=>{ const tr = Engine.track(k); tr.placed = true; tr.level = lv[k]||5; for(let l=1;l<tr.level;l++) tr.stars[l] = 1; });
  };
  const setF = (k, l, z) => { Engine.track(k).flu[l] = {n:40, c:38, z, a:0.95, t:Date.now(), s:0}; };
  // 11a. equilibrado: ninguém segura ninguém
  setupB('auto', {soma:6, subtracao:6, multiplicacao:6, divisao:6});
  ok(Coach.bottlenecks().length===0, 'gargalo: trilhas equilibradas não têm gargalo');
  // 11b. soma muito atrás de multiplicação/subtração → gargalo de tamanho
  setupB('auto', {soma:2, subtracao:9, multiplicacao:11, divisao:4});
  let bn = Coach.bottlenecks(); const bs = bn.find(b=>b.prereq==='soma');
  ok(bs && bs.kind==='size' && bs.holds.includes('multiplicacao') && bs.holds.includes('subtracao') && bs.severity>0 && bs.severity<=1, 'gargalo: base muito atrás é apontada (tamanho) e diz quem ela segura ('+JSON.stringify(bs&&bs.holds)+')');
  ok(bn[0].severity>=bn[bn.length-1].severity, 'gargalo: ordenados por gravidade');
  ok(!bn.some(b=>b.prereq==='divisao' && b.holds.includes('soma')), 'gargalo: dependência não é simétrica (soma não depende de divisão)');
  ok(Coach.trackBoost('soma')>0 && Coach.trackBoost('multiplicacao')===0, 'gargalo: só a trilha-base ganha peso de sorteio');
  ok(Coach.trackBoost('soma')<=BOTTLE_BOOST+1e-9, 'gargalo: peso de sorteio limitado');
  // 11c. o reforço vai para o modo certo e só no foco Auto
  const wAuto = Coach.weights('soma').w;
  setupB('auto', {soma:5, subtracao:5, multiplicacao:5, divisao:5}); const wBase = Coach.weights('soma').w;
  ok(wAuto.stretch>wBase.stretch, 'gargalo (tamanho): Esticar pesa mais na trilha-base');
  setupB('size', {soma:2, subtracao:9, multiplicacao:11, divisao:4}); ok(Coach.weights('soma').w.stretch===1, 'gargalo: foco Tamanho não é alterado pelo gargalo');
  setupB('speed', {soma:2, subtracao:9, multiplicacao:11, divisao:4}); ok(Coach.weights('soma').w.stretch===0, 'gargalo: foco Velocidade não é alterado pelo gargalo');
  setupB('off', {soma:2, subtracao:9, multiplicacao:11, divisao:4}); ok(Coach.bottlenecks().length===0 && Coach.trackBoost('soma')===0, 'gargalo: treinador desligado não vê gargalo');
  // 11d. velocidade: base lenta nos levels passados enquanto quem depende já avançou
  setupB('auto', {soma:8, subtracao:8, multiplicacao:8, divisao:8});
  for(let l=1;l<8;l++) setF('soma', l, 1.9);
  bn = Coach.bottlenecks(); const bv = bn.find(b=>b.prereq==='soma');
  ok(bv && bv.kind==='speed' && bv.speed===1 && bv.size===0, 'gargalo (velocidade): base lenta nos levels passados ('+JSON.stringify(bv&&{k:bv.kind,s:bv.speed})+')');
  const wS = Coach.weights('soma'); setupB('auto', {soma:8, subtracao:8, multiplicacao:8, divisao:8}); for(let l=1;l<8;l++) setF('soma', l, 1.9);
  Coach.bottlenecks(); ok(wS.w.sprint>0, 'gargalo (velocidade): Acelerar tem peso na trilha-base');
  for(let l=1;l<8;l++) setF('soma', l, 0.9); ok(Coach.bottlenecks().length===0, 'gargalo: base fluente não segura ninguém');
  // 11e. só trilhas ativas e niveladas contam
  setupB('auto', {soma:2, subtracao:9, multiplicacao:11, divisao:4});
  Engine.track('soma').placed = false; ok(!Coach.bottlenecks().some(b=>b.prereq==='soma'), 'gargalo: base sem nivelamento não entra');
  Engine.track('soma').placed = true; Engine.track('multiplicacao').placed = false; Engine.track('subtracao').placed = false;
  ok(!Coach.bottlenecks().some(b=>b.prereq==='soma'), 'gargalo: quem depende e não está nivelado não gera gargalo');
  // 11f. no sorteio de trilhas a base aparece mais
  setupB('auto', {soma:2, subtracao:9, multiplicacao:11, divisao:10});
  const cnt = {}; for(let i=0;i<4000;i++){ const k = Engine.pickTrack(Engine.activeKeys(), null, {}); cnt[k] = (cnt[k]||0)+1; }
  setupB('off', {soma:2, subtracao:9, multiplicacao:11, divisao:10});
  const cnt0 = {}; for(let i=0;i<4000;i++){ const k = Engine.pickTrack(Engine.activeKeys(), null, {}); cnt0[k] = (cnt0[k]||0)+1; }
  ok(cnt.soma > cnt0.soma*1.1, 'gargalo: a trilha-base é sorteada mais vezes ('+cnt.soma+' contra '+cnt0.soma+' sem treinador)');
  // 11g. consistência do grafo e relatório
  ok(Object.keys(TRACK_DEPS).every(k=>TRACKS[k] && TRACK_DEPS[k].every(p=>TRACKS[p] && p!==k)), 'grafo: toda dependência aponta para uma trilha existente e diferente');
  const seen = {}; let cyc = false; const visit = (k, path) => { if(path.includes(k)) cyc = true; (TRACK_DEPS[k]||[]).forEach(p=>visit(p, path.concat(k))); }; Object.keys(TRACK_DEPS).forEach(k=>visit(k, []));
  ok(!cyc, 'grafo: sem ciclos');
  setupB('auto', {soma:2, subtracao:9, multiplicacao:11, divisao:4}); Store.data.bench = [{t:Date.now(), v:1, n:3, c:3, z:1.1, acc:1, tracks:{soma:{n:3, c:3, a:{}, z:1.1, acc:1}}}];
  const rep2 = Export.aiReport();
  ok(rep2.indexOf('## Gargalos entre trilhas')>=0 && rep2.indexOf('| Soma |')>=0 && rep2.indexOf('## Benchmark quinzenal')>=0, 'relatório para IA: traz gargalos e benchmark');
}


${fs.readFileSync(path.join(__dirname, 'sequence-section.js'), 'utf8')}

})(ok, sleep);
`;

(async()=>{
  try{
    await new Function('ok','sleep','require','Buffer','setImmediate', harness)(ok, sleep, require, Buffer, setImmediate);
  }catch(e){ failures++; console.error('❌ EXCEÇÃO NA SUÍTE:', e && e.stack || e); }
  console.log(failures===0 ? `✅ ${passed} verificações passaram.` : `\n${failures} falha(s), ${passed} verificações passaram.`);
  process.exit(failures===0 ? 0 : 1);
})();
