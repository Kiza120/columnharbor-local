// ColumnHarbor Local — pure deterministic core, no network/runtime dependencies.
export const LIMITS = Object.freeze({bytes:5*1024*1024, rows:50000, columns:128, cells:500000});
const TYPES=['integer','decimal','boolean','date','text'];
const forbidden=/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u;
function fail(message) { throw new Error(message); }
export function parseCSV(input, delimiter=',') {
  if(typeof input!=='string') fail('CSV must be a UTF-8 text string.');
  if(new TextEncoder().encode(input).length>LIMITS.bytes) fail('CSV exceeds 5 MiB limit.');
  if(input.charCodeAt(0)===0xfeff) input=input.slice(1);
  if(![',',';','\t'].includes(delimiter)) fail('Unsupported delimiter.');
  if(!input.length) fail('CSV is empty.');
  let records=[], row=[], field='', state='start', cells=0, record=1;
  function pushField(){if(++cells>LIMITS.cells)fail('CSV exceeds cell limit.');row.push(field); if(row.length>LIMITS.columns)fail('CSV exceeds 128 columns.');field='';state='start';}
  function pushRow(){pushField();if(records.length && row.length!==records[0].length)fail('Ragged CSV at record '+record+'.');records.push(row);if(records.length>LIMITS.rows+1)fail('CSV exceeds 50,000 data rows.');row=[];record++;}
  for(let i=0;i<input.length;i++){
    let c=input[i];
    if(c==='\0') fail('NUL byte is not allowed in CSV.');
    if(state==='quoted'){
      if(c==='"'){if(input[i+1]==='"'){field+='"';i++;}else state='closed';}
      else field+=c;
      continue;
    }
    if(c===delimiter){pushField();continue;}
    if(c==='\r'||c==='\n'){if(c==='\r'&&input[i+1]==='\n')i++;pushRow();continue;}
    if(state==='closed')fail('Unexpected character after quoted field at record '+record+'.');
    if(c==='"'){if(state!=='start')fail('Unexpected quote at record '+record+'.');state='quoted';continue;}
    state='plain';field+=c;
  }
  if(state==='quoted')fail('Unterminated quoted field at record '+record+'.');
  if(row.length || field.length || state==='closed')pushRow();
  if(!records.length)fail('CSV has no header.');
  const headers=records.shift();
  if(headers.some(h=>!h||h!==h.trim()||h.length>128||forbidden.test(h))) fail('Headers must be nonempty, trimmed, at most 128 characters and free of control/bidi characters.');
  if(new Set(headers).size!==headers.length)fail('Duplicate CSV header.');
  return {headers,rows:records};
}
function dateValid(value){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if(!m)return false;
  const [y,mo,d]=m.slice(1).map(Number);
  if(y<1||mo<1||mo>12||d<1)return false;
  const leap=y%4===0&&(y%100!==0||y%400===0);
  return d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][mo-1];
}
export function lexicalType(value){
  if(value.trim()==='')return 'null';
  if(/^(true|false)$/i.test(value))return 'boolean';
  if(dateValid(value))return 'date';
  if(/^[+-]?(0|[1-9]\d*)$/.test(value))return 'integer';
  if(/^[+-]?(?:(?:0|[1-9]\d*)\.\d+|(?:0|[1-9]\d*))(?:[eE][+-]?\d+)?$/.test(value))return 'decimal';
  return 'text';
}
export function profile(table){
  return table.headers.map((name,i)=>{
    const counts={integer:0,decimal:0,boolean:0,date:0,text:0,null:0};
    for(const row of table.rows) counts[lexicalType(row[i])]++;
    return {name,counts,types:TYPES.filter(k=>counts[k]),nullRate:table.rows.length?counts.null/table.rows.length:0};
  });
}
function finiteIn(x,min,max){return typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;}
const defaultPolicy=Object.freeze({nullIncreasePP:5,rowChangePct:20,strictOrder:false,denyAdded:false});
function normalizePolicy(policy={}){
  if(!policy||typeof policy!=='object'||Array.isArray(policy))fail('Invalid policy.');
  const p={...defaultPolicy,...policy};
  if(!finiteIn(p.nullIncreasePP,0,100)||!finiteIn(p.rowChangePct,0,1000)||typeof p.strictOrder!=='boolean'||typeof p.denyAdded!=='boolean')fail('Invalid policy thresholds.');
  return {nullIncreasePP:p.nullIncreasePP,rowChangePct:p.rowChangePct,strictOrder:p.strictOrder,denyAdded:p.denyAdded};
}
function keyStats(t,key){
  const index=t.headers.indexOf(key); if(index<0)return null;
  let blank=0,duplicate=0; const seen=new Set();
  for(const row of t.rows){const v=row[index];if(v.trim()===''){blank++;continue;}if(seen.has(v))duplicate++;else seen.add(v);}
  return {blank,duplicate};
}
export function deriveContract(table,{key=null,policy={}}={}){
  if(!table.rows.length)fail('Baseline must contain at least one data row.');
  if(key!==null){const k=keyStats(table,key);if(!k||k.blank||k.duplicate)fail('Baseline key must exist and contain no blanks or duplicate values.');}
  const columns=profile(table).map(p=>({name:p.name,types:p.types.includes('decimal')?p.types.filter(t=>t!=='integer'):p.types,baselineNullRate:p.nullRate}));
  return {version:1,baselineRows:table.rows.length,key,policy:normalizePolicy(policy),columns};
}
export function validateContract(input){
  if(typeof input!=='object'||input===null||input.version!==1||!Number.isSafeInteger(input.baselineRows)||input.baselineRows<1||input.baselineRows>LIMITS.rows||!Array.isArray(input.columns)||!input.columns.length||input.columns.length>LIMITS.columns)fail('Invalid v1 contract.');
  const columns=input.columns.map(c=>{
    if(!c||typeof c.name!=='string'||!c.name||c.name!==c.name.trim()||c.name.length>128||forbidden.test(c.name)||!Array.isArray(c.types)||c.types.length>TYPES.length||new Set(c.types).size!==c.types.length||c.types.some(t=>!TYPES.includes(t))||!finiteIn(c.baselineNullRate,0,1))fail('Invalid contract column.');
    return {name:c.name,types:TYPES.filter(t=>c.types.includes(t)),baselineNullRate:c.baselineNullRate};
  });
  const names=new Set(columns.map(c=>c.name));
  if(names.size!==columns.length||!(input.key===null||typeof input.key==='string'&&names.has(input.key)))fail('Invalid contract key or duplicate column.');
  return {version:1,baselineRows:input.baselineRows,key:input.key,policy:normalizePolicy(input.policy),columns};
}
export function checkContract(contract,candidate){
  const c=validateContract(contract), p=c.policy, stats=profile(candidate);
  const known=new Map(c.columns.map(x=>[x.name,x])), actual=new Map(stats.map(x=>[x.name,x]));
  let findings=[], columns=[];
  const add=(severity,code,column,detail)=>findings.push({severity,code,column,detail});
  const rows=candidate.rows.length, rowChangePct=100*(rows-c.baselineRows)/c.baselineRows;
  if(!rows)add('breaking','EMPTY_BATCH',null,'Candidate contains no data rows.');
  if(Math.abs(rowChangePct)>p.rowChangePct+1e-10)add('warning','ROW_COUNT',null,'Absolute row-count change exceeds '+p.rowChangePct+'%.');
  for(const base of c.columns){
    const obs=actual.get(base.name);
    if(!obs){add('breaking','COLUMN_MISSING',base.name,'Expected column is absent.');columns.push({name:base.name,state:'missing',expected:base.types,observed:[],baselineNullRate:base.baselineNullRate,candidateNullRate:null});continue;}
    const bad=obs.types.filter(t=>!base.types.includes(t)&&!(t==='integer'&&base.types.includes('decimal')));
    if(bad.length){const count=bad.reduce((n,t)=>n+obs.counts[t],0);add(base.types.length?'breaking':'warning',base.types.length?'TYPE_DRIFT':'UNKNOWN_BASELINE',base.name,count+' non-null value(s) with previously unseen lexical type(s): '+bad.join(', ')+'.');}
    if(rows&&100*(obs.nullRate-base.baselineNullRate)>p.nullIncreasePP+1e-10)add('warning','NULL_INCREASE',base.name,'Null rate increased beyond '+p.nullIncreasePP+' percentage points.');
    if(rows&&obs.counts.null===rows&&base.types.length)add('warning','ALL_NULL',base.name,'Previously populated column is now fully null.');
    columns.push({name:base.name,state:'present',expected:base.types,observed:obs.types,baselineNullRate:base.baselineNullRate,candidateNullRate:rows?obs.nullRate:null});
  }
  for(const obs of stats)if(!known.has(obs.name)){add(p.denyAdded?'breaking':'warning','COLUMN_ADDED',obs.name,'Unexpected column.');columns.push({name:obs.name,state:'added',expected:[],observed:obs.types,baselineNullRate:null,candidateNullRate:rows?obs.nullRate:null});}
  const expectedOrder=c.columns.filter(x=>actual.has(x.name)).map(x=>x.name);
  const candidateOrder=candidate.headers.filter(x=>known.has(x));
  if(expectedOrder.some((v,i)=>v!==candidateOrder[i]))add(p.strictOrder?'breaking':'warning','ORDER_CHANGED',null,'Order of shared columns changed.');
  if(c.key!==null&&actual.has(c.key)){const k=keyStats(candidate,c.key);
    if(k.blank)add('breaking','KEY_NULL',c.key,k.blank+' blank key row(s).');
    if(k.duplicate)add('breaking','KEY_DUPLICATE',c.key,k.duplicate+' duplicate key row(s) beyond the first.');
  }
  const breaking=findings.filter(f=>f.severity==='breaking').length, warnings=findings.length-breaking;
  return {version:1,status:breaking?'fail':warnings?'warn':'pass',baselineRows:c.baselineRows,candidateRows:rows,rowChangePct,breaking,warnings,findings,columns};
}
