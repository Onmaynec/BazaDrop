import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {fixture} from './fixture';
import {emptySync,setCooldown,saveSync} from '../lib/steam-sync.mjs';
test('HTTP: запуск, неизвестные цены, повтор операции, отказ чужому Origin и доступ к админке',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bd-http-'));
 const net=createServer();net.listen(0,'127.0.0.1');await once(net,'listening');const port=(net.address() as any).port;await new Promise<void>(r=>net.close(()=>r()));
 const f=fixture();Object.assign(f.items[1],{priceProvider:'steam',priceOrigin:'market',priceAsOf:new Date().toISOString()});f.items[4].price=null;f.priceCount--;f.items.push({...f.items[0],id:'a-st',name:'StatTrak™ Тест a',english:'StatTrak™ Test a',stattrak:true,wear:'Прямо с завода',price:300});f.priceCount++;f.cases[0].drops[0].variants.push('a-st');await writeFile(join(root,'catalog.json'),JSON.stringify(f));
 const child=spawn(process.execPath,['--import','tsx','server/main.ts'],{env:{...process.env,BAZA_DATA_DIR:root,BAZA_PORT:String(port),BAZA_OPEN_BROWSER:'0',BAZA_STEAM_AUTO:'0'},stdio:['ignore','pipe','pipe']});
 let startupLog='',startupError:Error|undefined;
 const append=(chunk:Buffer)=>{startupLog=(startupLog+chunk.toString('utf8')).slice(-8000)};
 child.stdout?.on('data',append);child.stderr?.on('data',append);child.on('error',e=>{startupError=e});
 const base='http://127.0.0.1:'+port+'/api/';
 const call=async(path:string,data?:any,headers:Record<string,string>={})=>fetch(base+path,{headers:{...headers,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});
 try{
  // Windows CI может одновременно инициализировать несколько экземпляров WASM PostgreSQL.
  // Ожидание ограничено дедлайном, а каждый запрос имеет собственный тайм-аут.
  let healthy=false;const deadline=Date.now()+45_000;
  while(Date.now()<deadline){
   if(startupError||child.exitCode!==null||child.signalCode!==null)throw Error('Сервер завершился при запуске: '+(startupError?.message||child.exitCode||child.signalCode)+'\n'+startupLog);
   try{if((await fetch(base+'health',{signal:AbortSignal.timeout(1500)})).ok){healthy=true;break}}catch{}
   await new Promise(r=>setTimeout(r,150))
  }
  assert.ok(healthy,'HTTP-сервер не готов за 45 секунд:\n'+startupLog);
  assert.equal((await (await call('health')).json()).version,'0.10.0');
  const result=await (await call('catalog?min=0')).json();assert.equal(result.total,6);assert.ok(result.items.some((x:any)=>x.price===null));
  const filtered=await (await call('catalog?quality=stattrak&q=Test&wear='+encodeURIComponent('Прямо с завода'))).json();
  assert.equal(filtered.total,1);assert.equal(filtered.items[0].id,'a-st');assert.ok(filtered.wears.includes('Прямо с завода'));
  const variants=await (await call('catalog/a/variants?limit=1&offset=1')).json();assert.equal(variants.total,2);assert.equal(variants.items[0].id,'a-st');
  const d=await (await call('cases/case-test')).json();assert.equal(d.drops[0].group,'a');assert.equal(d.drops[0].variants,2);
  const cv=await (await call('cases/case-test/variants?group=a')).json();assert.equal(cv.total,2);assert.deepEqual(cv.items.map((i:any)=>i.id),['a','a-st']);
  assert.equal((await call('cases/case-test/variants?group=not-found')).status,404);
  assert.equal((await call('catalog/not-found/variants')).status,404);
  const media=await (await call('media/status')).json();assert.deepEqual(media,{total:0,allowed:0,cached:0,pending:0,temporarilyFailed:0,active:0,queued:0,failureCodes:{}});
  assert.equal((await call('catalog',undefined,{Origin:'https://foreign.example'})).status,403);
  assert.equal((await call('register',{login:'http-test',password:'test-password-123'})).status,201);
  const login=await (await call('login',{login:'http-test',password:'test-password-123'})).json(),auth={Authorization:'Bearer '+login.token};
  assert.equal((await call('admin',undefined,auth)).status,403);
  const token=await readFile(join(root,'console.token'),'utf8');assert.equal((await call('console/credit',{login:'http-test',amount:1000},{'X-Local-Admin':token})).status,201);
  assert.equal((await call('console/owner',{login:'owner-test',password:'owner-password-123'},{'X-Local-Admin':token})).status,201);
  const owner=await (await call('login',{login:'owner-test',password:'owner-password-123'})).json(),ownerAuth={Authorization:'Bearer '+owner.token};
  assert.equal((await call('admin/steam')).status,401);
  assert.equal((await call('admin/prices/bulk',{},auth)).status,403);
  assert.equal((await call('admin/steam',undefined,auth)).status,403);
  assert.equal((await call('admin/steam/start',{scope:'cases',limit:1},auth)).status,403);
  assert.equal((await call('admin/steam/start',{scope:'all',limit:201},ownerAuth)).status,400);
  assert.equal((await call('admin/steam/start',{scope:'case-contents',caseName:'bad',limit:1},ownerAuth)).status,400);
  const steam=await (await call('admin/steam',undefined,ownerAuth)).json();
  assert.equal(steam.bulk.total,6);assert.equal(steam.bulk.steam,1);assert.equal(steam.catalog.fresh,1);assert.equal(steam.catalog.missing,1);assert.equal(steam.catalog.other,4);
  assert.equal(steam.cases[0].total,3);assert.equal(steam.cases[0].fresh,1);
  // No case-container market identifiers in this fixture, so the managed package never makes a network request.
  assert.equal((await call('admin/steam/start',{scope:'cases',limit:1},ownerAuth)).status,201);
  let done:any;
  for(let i=0;i<50;i++){done=await (await call('admin/steam',undefined,ownerAuth)).json();if(!done.active&&done.sync.batch)break;await new Promise(r=>setTimeout(r,100))}
  assert.equal(done.active,false);assert.equal(done.sync.batch.state,'no-change');assert.equal(done.sync.batch.attempted,0);
  await saveSync(root,setCooldown(emptySync(),'HTTP 429'));
  assert.equal((await call('admin/steam/start',{scope:'cases',limit:1},ownerAuth)).status,409);
  assert.equal((await call('admin/steam/stop',{},ownerAuth)).status,409);
 const draft=await (await call('admin/cases',{name:'Черновик',price:100,active:false,drops:[{id:'a',weight:50000},{id:'b',weight:50000}]},ownerAuth)).json();
  const draftPath='cases/'+draft.id+'/variants?group=a';
  assert.equal((await call(draftPath)).status,404);
  assert.equal((await call(draftPath,undefined,auth)).status,404);
  assert.equal((await call(draftPath,undefined,{Authorization:'Bearer invalid'})).status,404);
  assert.equal((await (await call(draftPath,undefined,ownerAuth)).json()).total,1);
  const payload={case:'case-test',quantity:1},head={...auth,'X-Request-Id':'http-request-abcdefgh'};
  const statusPath='play/status/'+head['X-Request-Id'];
  assert.equal((await call(statusPath)).status,401);
  assert.equal((await call('play/status/short',undefined,auth)).status,400);
  assert.deepEqual(await (await call(statusPath,undefined,auth)).json(),{found:false});
  const a=await (await call('play/open',payload,head)).json();
  const status=await (await call(statusPath,undefined,auth)).json();
  assert.equal(status.found,true);assert.deepEqual(status.result,a.result);assert.equal(status.state.user.balance,900);
  assert.deepEqual(await (await call(statusPath,undefined,ownerAuth)).json(),{found:false});
  const b=await (await call('play/open',payload,head)).json();
  assert.deepEqual(a.result,b.result);assert.equal(b.state.user.balance,900);assert.equal(b.state.inventory.length,1);
  assert.equal(a.result.receipt.balanceBefore,1000);assert.equal(a.result.receipt.balanceAfter,900);
  assert.equal((await call('history')).status,401);
  const history=await (await call('history?kind=open&limit=1',undefined,auth)).json();
  assert.equal(history.total,1);assert.equal(history.events[0].id,a.result.receipt.id);
  const path='history/'+a.result.receipt.id;
  assert.equal((await call(path,undefined,ownerAuth)).status,404);
  assert.deepEqual((await (await call(path,undefined,auth)).json()).details,a.result);
  assert.equal((await call('history?kind=open&kind=sell',undefined,auth)).status,400);
  assert.equal((await call('admin/diagnostics')).status,401);
  assert.equal((await call('admin/diagnostics',undefined,auth)).status,403);
  const diagnostics=await (await call('admin/diagnostics',undefined,ownerAuth)).json();
  assert.equal(diagnostics.version,'0.10.0');assert.equal(diagnostics.catalog.items,6);assert.equal(diagnostics.database.inventory,1);
  assert.equal((await call('admin/audit',undefined,auth)).status,403);
  const audit=await (await call('admin/audit?kind=open',undefined,ownerAuth)).json();assert.equal(audit.total,1);assert.equal(audit.events[0].login,'http-test');
  const auditPath='admin/audit/'+a.result.receipt.id;
  assert.equal((await call(auditPath,undefined,auth)).status,403);
  assert.deepEqual((await (await call(auditPath,undefined,ownerAuth)).json()).details,a.result);
  assert.equal((await call('play/open',{...payload,quantity:2},head)).status,409);
  const acceptance=JSON.parse((await promisify(execFile)(process.execPath,['scripts/acceptance.mjs','--json'],{env:{...process.env,BAZA_DATA_DIR:root,BAZA_PORT:String(port)}})).stdout);
  assert.equal(acceptance.checks.find((x:any)=>x.id==='server').status,'pass');
  assert.equal(acceptance.checks.find((x:any)=>x.id==='catalog').details.items,6);
 }finally{child.kill('SIGTERM');await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,3000))]);if(child.exitCode===null)child.kill('SIGKILL');await rm(root,{recursive:true,force:true});await rm(root+'.database.lock',{force:true})}
});
