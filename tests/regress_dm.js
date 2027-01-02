/* 당뇨 급여 단계 판정 검사: node tests/regress_dm.js <새 dm html> [이전 dm html]
   1) 단계 판정 기대값  2) 이전 판이 있으면 reimbEngine 조합 배지 전수 비교(의도한 차이: 인슐린+이프라글리플로진, 추가 옵션의 GLP-1RA 배지) */
const fs=require('fs'),path=require('path'),{JSDOM,VirtualConsole}=require('jsdom');
const [,,np,op]=process.argv;
const D={M:{class:'metformin'},S:{class:'su'},D:{class:'dpp4i'},G:{class:'sglt2i',member:'dapa'},P:{class:'sglt2i',member:'ipra'},E:{class:'sglt2i',member:'enavo'},
 T:{class:'tzd'},A:{class:'agi'},N:{class:'meglitinide'},L:{class:'glp1ra',member:'dulaglutide'},I:{class:'insulin',member:'basal'},
 X:{class:'insulin',member:'degludec+liraglutide',isCombo:true},Q:{class:'insulin',member:'glargine+lixisenatide',isCombo:true}};
const mk=s=>[...s].map(c=>({...D[c]}));
function load(p){const errs=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/scrollTo|not implemented|parse CSS/i.test(e.message))errs.push(e.message);});
 const w=new JSDOM(fs.readFileSync(p,'utf8'),{runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,url:'https://local.test/'}).window;return{w,errs};}
const N=load(np);let fail=N.errs.length;N.errs.forEach(e=>console.log('pageerror',e));
for(const c of JSON.parse(fs.readFileSync(path.join(__dirname,'dm_reimb_cases.json'),'utf8'))){
 const {d,...r}=c.in,i=JSON.stringify({...r,drugs:mk(d)});
 const s=JSON.parse(N.w.eval(`JSON.stringify(reimbStage(${i}))`)),b=JSON.parse(N.w.eval(`JSON.stringify(reimbEngine(${i}).perDrug.map(p=>p.badge))`));
 const ok=(!c.status||s&&s.status===c.status)&&(!c.rule||s.rules.some(x=>x.id==='dm:reimb:stage.'+c.rule))&&(!c.badges||JSON.stringify(b)===JSON.stringify(c.badges));
 if(!ok){fail++;console.log('✗',c.id,s&&s.status,s&&s.rules.map(x=>x.id),b);}
}
const r=JSON.parse(N.w.eval(`JSON.stringify(recommend({currentDrugs:${JSON.stringify(mk('MDG'))},a1c:6.5}))`));
if(!r.stage||r.stage.status!=='record'||!Array.isArray(r.drugs)){fail++;console.log('✗ recommend.stage',r.stage);}
const g=JSON.parse(N.w.eval(`JSON.stringify(recommend({currentDrugs:${JSON.stringify(mk('MD'))},a1c:8,bmi:27}).drugs.filter(d=>d.source==='addon'&&d.class==='glp1ra'))`));
if(g.some(d=>d.badge==='급여')){fail++;console.log('✗ MET+DPP4i 추가 GLP-1RA',g);}
if(op){const O=load(op),ks=Object.keys(D);let n=0,diff=[];
 for(let m=1;m<1<<ks.length;m++){const s=ks.filter((_,i)=>m>>i&1).join('');if(s.length>5)continue;
  for(const bmi of [null,27]){n++;const q=`JSON.stringify(reimbEngine({drugs:${JSON.stringify(mk(s))},bmi:${bmi}}).perDrug)`;
   if(N.w.eval(q)!==O.w.eval(q)){const ok=/[IXQ]/.test(s)&&/P/.test(s);if(!ok){fail++;}diff.push((ok?'':'✗')+s);}}
  const q=`JSON.stringify((r=>(delete r.stage,r.drugs=r.drugs.filter(d=>!(d.source==='addon'&&d.class==='glp1ra')),r))(recommend({currentDrugs:${JSON.stringify(mk(s))},a1c:8,bmi:27,egfr:50})))`;
  if(N.w.eval(q)!==O.w.eval(q)&&!(/[IXQ]/.test(s)&&/P/.test(s))){fail++;diff.push('✗rec '+s);}}
 console.log('조합',n,'차이',diff.length,diff.filter(x=>x[0]==='✗').slice(0,10));}
console.log(fail?'FAIL '+fail:'DM REIMB PASS');process.exit(fail?1:0);
