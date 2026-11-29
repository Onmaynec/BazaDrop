import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {fixture} from './fixture';
test('HTTP: запуск, неизвестные цены, повтор операции, отказ чужому Origin и доступ к админке',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bd-http-'));
 const net=createServer();net.listen(0,'127.0.0.1');await once(net,'listening');const port=(net.address() as any).port;await new Promise<void>(r=>net.close(()=>r()));
 const f=fixture();f.items[4].price=null;f.priceCount--;await writeFile(join(root,'catalog.json'),JSON.stringify(f));
 const child=spawn(process.execPath,['--import','tsx','server/main.ts'],{env:{...process.env,BAZA_DATA_DIR:root,BAZA_PORT:String(port),BAZA_OPEN_BROWSER:'0'},stdio:'ignore'});
 const base='http://127.0.0.1:'+port+'/api/';
 const call=async(path:string,data?:any,headers:Record<string,string>={})=>fetch(base+path,{headers:{...headers,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});
 try{
  let healthy=false;for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Сервер завершился');try{if((await call('health')).ok){healthy=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}assert.ok(healthy);
  assert.equal((await (await call('health')).json()).version,'0.2.0');
  const result=await (await call('catalog?min=0')).json();assert.equal(result.total,5);assert.ok(result.items.some((x:any)=>x.price===null));
  assert.equal((await call('catalog',undefined,{Origin:'https://foreign.example'})).status,403);
  assert.equal((await call('register',{login:'http-test',password:'test-password-123'})).status,201);
  const login=await (await call('login',{login:'http-test',password:'test-password-123'})).json(),auth={Authorization:'Bearer '+login.token};
  assert.equal((await call('admin',undefined,auth)).status,403);
  const token=await readFile(join(root,'console.token'),'utf8');assert.equal((await call('console/credit',{login:'http-test',amount:1000},{'X-Local-Admin':token})).status,201);
  const payload={case:'case-test',quantity:1},head={...auth,'X-Request-Id':'http-request-abcdefgh'};
  const a=await (await call('play/open',payload,head)).json(),b=await (await call('play/open',payload,head)).json();
  assert.deepEqual(a.result,b.result);assert.equal(b.state.user.balance,900);assert.equal(b.state.inventory.length,1);
  assert.equal((await call('play/open',{...payload,quantity:2},head)).status,409);
 }finally{child.kill('SIGTERM');await Promise.race([once(child,'exit'),new Promise(r=>setTimeout(r,3000))]);if(child.exitCode===null)child.kill('SIGKILL');await rm(root,{recursive:true,force:true});await rm(root+'.database.lock',{force:true})}
});
