import {readFileSync,writeFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const core=read('./core.mjs').replace(/^export /gm,'');
const examples=['baseline','candidate'].map(n=>JSON.stringify(read('./'+n+'.csv')).replaceAll('<','\\u003c'));
writeFileSync(new URL('./index.html',import.meta.url),read('./web.template.html').replace('/*__CORE__*/',()=>core).replace('/*__DEMOS__*/',()=>`const DEMO_A=${examples[0]},DEMO_B=${examples[1]};`));
