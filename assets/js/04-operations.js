/* =====================================================================
   assets/js/04-operations.js — operações usadas para RENDERIZAR e FALAR
   cada conta (símbolo e rótulo). A progressão não depende mais daqui: ela
   vive nas trilhas (06-tracks.js).
   Depende de: nada.
   Usado por: 05, 06, 08, 09, 10 e 13.
   ===================================================================== */

/* ---------- 3. OPERAÇÕES (símbolos/labels) ---------- */
const OPS = {
  soma: {key:'soma', label:'Soma', label_en:'Addition', symbol:'+'},
  subtracao: {key:'subtracao', label:'Subtração', label_en:'Subtraction', symbol:'−'},
  multiplicacao: {key:'multiplicacao', label:'Multiplicação', label_en:'Multiplication', symbol:'×'},
  divisao: {key:'divisao', label:'Divisão', label_en:'Division', symbol:'÷'},
  porcentagem: {key:'porcentagem', label:'Porcentagem', label_en:'Percentage', symbol:'%'},
  porcentagem_inversa: {key:'porcentagem_inversa', label:'Porcentagem inversa', label_en:'Reverse percentage', symbol:'?%'},
  porcentagem_acrescimo: {key:'porcentagem_acrescimo', label:'Acréscimo de %', label_en:'Percentage markup', symbol:'+%'},
  porcentagem_desconto: {key:'porcentagem_desconto', label:'Desconto de %', label_en:'Percentage discount', symbol:'−%'},
  porcentagem_original: {key:'porcentagem_original', label:'Valor original após %', label_en:'Original value before %', symbol:'x=%'},
  porcentagem_aumento: {key:'porcentagem_aumento', label:'Aumento entre valores', label_en:'Increase between values', symbol:'→+%'},
  porcentagem_reducao: {key:'porcentagem_reducao', label:'Redução entre valores', label_en:'Decrease between values', symbol:'→−%'},
  porcentagem_sucessiva: {key:'porcentagem_sucessiva', label:'Descontos sucessivos', label_en:'Successive discounts', symbol:'−−%'},
  expressao: {key:'expressao', label:'Expressão', label_en:'Expression', symbol:'()'},
  expressao_encadeada: {key:'expressao_encadeada', label:'Encadeada', label_en:'Chained', symbol:'⋯'},
  expressao_composta: {key:'expressao_composta', label:'Com grupos', label_en:'With groups', symbol:'[ ]'},
  fracao: {key:'fracao', label:'Fração', label_en:'Fraction', symbol:'/'},
  fracao_comparacao: {key:'fracao_comparacao', label:'Fração — comparação', label_en:'Fraction — comparison', symbol:'⇔'},
  comparacao: {key:'comparacao', label:'Comparação', label_en:'Comparison', symbol:'?'},
  potencia: {key:'potencia', label:'Potência', label_en:'Power', symbol:'^'},
  radical: {key:'radical', label:'Radical', label_en:'Root', symbol:'√'},
  razao: {key:'razao', label:'Razão', label_en:'Ratio', symbol:':'},
  equacao: {key:'equacao', label:'Equação', label_en:'Equation', symbol:'x'},
  base10: {key:'base10', label:'Base 10', label_en:'Base 10', symbol:'10ⁿ'},
  unidade: {key:'unidade', label:'Unidades', label_en:'Units', symbol:'↔'}
};

// Aplica uma operação básica (pelas chaves de OPS) a dois operandos — usado pelos
// geradores de expressões.
function applyOp2(opKey, x, y){
  if(opKey==='soma') return x+y;
  if(opKey==='subtracao') return x-y;
  if(opKey==='multiplicacao') return x*y;
  if(opKey==='divisao') return y!==0 ? x/y : NaN;
  return NaN;
}

// Serializável, exata representação de um inteiro ou decimal finito.
// BigInt mantém comparações corretas mesmo quando produtos cruzados passam de Number.MAX_SAFE_INTEGER.
function bigGcd(a,b){ a=a<0n?-a:a; b=b<0n?-b:b; while(b){ const r=a%b; a=b; b=r; } return a||1n; }
function rationalReduce(n,d){
  n=BigInt(n); d=BigInt(d); if(d===0n) throw new RangeError('Denominador zero');
  if(d<0n){ n=-n; d=-d; } const g=bigGcd(n,d);
  return {n:(n/g).toString(), d:(d/g).toString()};
}
function rationalFromDecimal(value){
  if(!Number.isFinite(+value)) throw new TypeError('Valor não finito');
  const s=String(+value).toLowerCase(), parts=s.split('e'), exponent=parts.length>1?+parts[1]:0, base=parts[0];
  const neg=base[0]==='-', unsigned=neg?base.slice(1):base, dot=unsigned.indexOf('.');
  const decimals=dot<0?0:unsigned.length-dot-1, digits=unsigned.replace('.','');
  let n=BigInt(digits||'0')*(neg?-1n:1n), d=10n**BigInt(decimals);
  if(exponent>0) n*=10n**BigInt(exponent); else if(exponent<0) d*=10n**BigInt(-exponent);
  return rationalReduce(n,d);
}
function rationalCompare(a,b){
  const left=BigInt(a.n)*BigInt(b.d), right=BigInt(b.n)*BigInt(a.d);
  return left<right?-1:left>right?1:0;
}

// Comparação de frações: o símbolo respondido (<, > ou =) viaja como inteiro no campo
// `answer` (mesma exigência de resposta numérica das demais contas). Fonte única do
// mapeamento — usada pela correção (11-session.js), pelo teclado e pelo feedback de erro
// (14-ui.js). O inverso só é seguro para itens de comparação (op checada antes).
const COMPARE_SYMBOLS = {'<':-1, '=':0, '>':1};
function compareSymbolOf(code){ return code<0 ? '<' : code>0 ? '>' : '='; }
// Todo item que se responde com <, = ou > (comparação de frações antiga e a trilha Comparações).
function isCompareItem(item){
  return !!item && (item.op==='fracao_comparacao' || item.op==='comparacao');
}
// Resposta em fração simplificada ({n,d}, d=1 → inteiro): texto mostrado e conferência do que foi digitado ("3/4").
function fmtAnswer(item){
  if(!item) return '';
  const f = item.answerFrac;
  return f ? (f.d===1 ? String(f.n) : f.n+'/'+f.d) : U.fmtNum(item.answer);
}
function fracTypedMatches(typed, item){
  const m = /^(\d+)(?:\/(\d+))?$/.exec(typed);
  if(!m) return false;
  const n = +m[1], d = m[2]===undefined ? 1 : +m[2];
  return d>0 && n===item.answerFrac.n && d===item.answerFrac.d;   // fração não simplificada (6/8) não vale
}
