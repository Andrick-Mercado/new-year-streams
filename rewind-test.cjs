const {chromium}=require('playwright-core');const fs=require('fs');
(async()=>{const b=await chromium.launch({channel:'chrome',headless:false,args:['--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage({viewport:{width:1400,height:1000}});p.on('pageerror',e=>console.log('ERR',e.message));
// only the first rows, so that the machine keeps up
const list=JSON.parse(fs.readFileSync(process.env.GITHUB_WORKSPACE+'/streams.json')).filter(s=>s.v);
const pickd=[...list.filter(s=>s.o).slice(0,3),...list.filter(s=>!s.o).slice(0,5)];
await p.route(/streams\.json/,r=>r.fulfill({json:pickd}));
// keep hold of the players, to look inside
await p.addInitScript(()=>{window.PL={};let y;Object.defineProperty(window,'YT',{configurable:true,get:()=>y,set:v=>{y=v;let P;const wrap=O=>class extends O{constructor(f,o){const id=f.closest?.('.tile')?.dataset.id;super(f,o);window.PL[id||'tv']=this}};if(y&&y.Player)y.Player=wrap(y.Player);else if(y)Object.defineProperty(y,'Player',{configurable:true,get:()=>P,set:v=>{P=wrap(v)}})}})});
await p.goto('http://localhost:8040/');
const look=()=>p.evaluate(()=>Object.entries(PL).map(([id,q])=>{let i=q.playerInfo||{};const g=f=>{try{return f()}catch(e){return 'x'}};
 return {id,name:document.querySelector(`.tile[data-id="${id}"] b`)?.textContent,label:document.querySelector(`.tile[data-id="${id}"] .back span`)?.textContent,state:g(()=>q.getPlayerState()),cur:g(()=>q.getCurrentTime()),dur:g(()=>q.getDuration()),live:g(()=>q.getVideoData().isLive),progress:i.progressState,ref:i.mediaReferenceTime,keys:Object.keys(i).join()}}));
const show=(n,a,keys)=>{console.log('##',n,new Date().toISOString());for(const x of a){if(!keys)delete x.keys;console.log(JSON.stringify(x))}};
await p.waitForTimeout(25000);show('start',await look(),true);await p.screenshot({path:'out/1.png'});
await p.evaluate(()=>document.querySelectorAll('.tile [data-b="-60"]').forEach(b=>b.click()));await p.waitForTimeout(9000);show('back 1 min',await look());
await p.evaluate(()=>document.querySelectorAll('.tile [data-b="mid"]').forEach(b=>b.click()));await p.waitForTimeout(4000);show('midnight +4s',await look());await p.waitForTimeout(8000);show('midnight +12s',await look());await p.screenshot({path:'out/2.png'});
await b.close()})().catch(e=>console.log('FAIL',e));
