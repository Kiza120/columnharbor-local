#!/usr/bin/env node
import {open} from 'node:fs/promises';
import {parseCSV,deriveContract,checkContract,LIMITS,validateContract} from './core.mjs';
async function read(path){
  const f=await open(path,'r');
  try{const s=await f.stat();if(!s.isFile()||s.size>LIMITS.bytes)throw new Error('Expected regular file within 5 MiB.');const b=Buffer.alloc(LIMITS.bytes+1);let n=0;while(n<b.length){const r=await f.read(b,n,b.length-n,null);if(!r.bytesRead)break;n+=r.bytesRead;}if(n>LIMITS.bytes)throw new Error('File exceeds 5 MiB.');return new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(0,n));}finally{await f.close();}
}
function options(args){
  const opts={key:null,policy:{},delimiter:',',failWarn:false};
  for(const s of args){
    if(s.startsWith('--key='))opts.key=s.slice(6);
    else if(s.startsWith('--null-pp='))opts.policy.nullIncreasePP=Number(s.slice(10));
    else if(s.startsWith('--row-pct='))opts.policy.rowChangePct=Number(s.slice(10));
    else if(s==='--strict-order')opts.policy.strictOrder=true;
    else if(s==='--deny-added')opts.policy.denyAdded=true;
    else if(s==='--fail-warn')opts.failWarn=true;
    else if(s==='--semicolon')opts.delimiter=';';
    else if(s==='--tab')opts.delimiter='\t';
    else throw new Error('Unknown option.');
  }
  return opts;
}
try{
  const args=process.argv.slice(2),cmd=args.shift();
  const usage='Usage: node cli.mjs compare baseline.csv candidate.csv [options]\n       node cli.mjs contract baseline.csv [options]\n       node cli.mjs check contract.json candidate.csv [--semicolon|--tab] [--fail-warn]\noptions: --key=column --null-pp=5 --row-pct=20 --strict-order --deny-added --fail-warn --semicolon --tab';
  if(cmd==='--help'||!cmd){console.log(usage);process.exit(0);}
  if(!['compare','contract','check'].includes(cmd))throw new Error('Unknown command. '+usage);
  const files=args.splice(0,cmd==='contract'?1:2);
  if(files.length!==(cmd==='contract'?1:2)||files.some(f=>f.startsWith('--')))throw new Error(usage);
  const o=options(args);let c;
  if(cmd==='check'){
    if(o.key!==null||Object.keys(o.policy).length)throw new Error('Contract policy is fixed when checking a snapshot.');
    c=validateContract(JSON.parse(await read(files[0])));
  }else c=deriveContract(parseCSV(await read(files[0]),o.delimiter),o);
  const output=cmd==='contract'?c:checkContract(c,parseCSV(await read(files[1]),o.delimiter));
  console.log(JSON.stringify(output,null,2));
  if(output.status==='fail'||o.failWarn&&output.status==='warn')process.exitCode=2;
}catch(e){console.error('ColumnHarbor error: '+(e instanceof SyntaxError?'Invalid JSON contract.':e.message));process.exitCode=1;}
