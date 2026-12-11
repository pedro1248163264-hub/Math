/* =====================================================================
   Catálogo de habilidades. IDs são semânticos e permanentes; referências a
   levels servem só de ponte para as escadas existentes.
   Depende de: 06-tracks.js.
   ===================================================================== */
const SKILL_PREREQUISITES = {
  'subtracao.basic':['soma.basic'], 'subtracao.big':['soma.big'], 'subtracao.parcels':['soma.parcels'],
  'multiplicacao.teens':['multiplicacao.table'], 'multiplicacao.factors':['multiplicacao.table'],
  'multiplicacao.chains':['multiplicacao.factors'], 'divisao.table':['multiplicacao.table'],
  'divisao.one':['divisao.table','multiplicacao.table'], 'divisao.two':['divisao.one'], 'divisao.chains':['divisao.one'],
  'porcentagem.change':['porcentagem.basics'], 'porcentagem.inverse':['porcentagem.basics'], 'porcentagem.advanced':['porcentagem.change','porcentagem.inverse'],
  'decimais.muldiv':['decimais.addsub','multiplicacao.factors'],
  'fracoes.simplify':['divisao.table'], 'fracoes.compare':['fracoes.simplify'], 'fracoes.addsub':['fracoes.simplify'],
  'fracoes.ofqty':['fracoes.simplify','multiplicacao.factors'], 'fracoes.muldiv':['fracoes.simplify','multiplicacao.factors'],
  'expressoes.order':['expressoes.parens','multiplicacao.factors'], 'expressoes.powers':['expressoes.order'],
  'expressoes.brackets':['expressoes.order'], 'expressoes.bigger':['expressoes.brackets'],
  'equacoes.linear':['equacoes.basic','subtracao.basic'], 'equacoes.parens':['equacoes.linear','expressoes.parens'],
  'equacoes.both':['equacoes.linear'], 'equacoes.proportion':['equacoes.linear','fracoes.muldiv'],
  'equacoes.negative':['equacoes.linear'], 'comparacoes.pow':['comparacoes.pct'],
  'comparacoes.mixed':['comparacoes.pct','comparacoes.pow'], 'base10.notation':['base10.shift'],
  'base10.scientific':['base10.notation'], 'unidades.masscap':['unidades.length'], 'unidades.time':['unidades.length'],
  'unidades.area':['unidades.length'], 'unidades.speed':['unidades.time','unidades.length'],
  'potencias.powers':['multiplicacao.table'], 'potencias.roots':['potencias.powers'],
  'razoes.simplify':['fracoes.simplify'], 'razoes.rate':['divisao.one'],
  'razoes.direct':['razoes.rate'], 'razoes.scale':['razoes.direct','unidades.length'],
  'razoes.inverse':['razoes.rate'], 'razoes.applied':['razoes.direct','razoes.inverse']
};

const SKILL_CATALOG = Object.freeze(Object.keys(TRACKS).flatMap(track=>trackTopics(track).map(topic=>{
  const id = track+'.'+topic.id;
  return Object.freeze({id, track, topic:topic.id, name:topic.name.slice(), levelRefs:topic.levels.slice(),
    introLevel:Math.min(...topic.levels), prerequisites:(SKILL_PREREQUISITES[id]||[]).slice(), planned:false});
})).concat([
  {id:'potencias.raizes',track:'potencias',topic:'powers-roots',name:['Potências e raízes','Powers and roots'],levelRefs:[],introLevel:null,prerequisites:['expressoes.powers'],planned:true},
  {id:'razoes.proporcoes',track:'razoes',topic:'ratios-proportions',name:['Razões e proporções','Ratios and proportions'],levelRefs:[],introLevel:null,prerequisites:['multiplicacao.factors','fracoes.muldiv'],planned:true}
].map(Object.freeze)));
const SKILL_BY_ID = Object.freeze(Object.fromEntries(SKILL_CATALOG.map(skill=>[skill.id,skill])));

function skillForLevel(track, level){
  const topic = topicOfLevel(track, level);
  return topic ? SKILL_BY_ID[track+'.'+topic.id] || null : null;
}
