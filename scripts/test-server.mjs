import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'baza-e2e-'));
const it=(id,price)=>({id,group:id,name:'Тест '+id,english:'Test '+id,market:'Test '+id,category:'Скины',rarity:'Армейское качество',rarityId:'rarity_rare_weapon',color:'#4b69ff',image:null,price,wear:null,stattrak:false,souvenir:false,minFloat:null,maxFloat:null,paint:null,legacy:false});
await writeFile(join(dir,'catalog.json'),JSON.stringify({version:1,importedAt:'2026-01-01T00:00:00Z',priceSource:'Тест',priceCount:4,untranslated:0,items:[it('a',200),it('b',1000),it('c',2000),{...it('a-st',300),group:'a',name:'StatTrak™ Тест a',english:'StatTrak™ Test a',stattrak:true,wear:'Прямо с завода'}],cases:[{id:'case-test',name:'Тестовый кейс',description:'Тест',image:null,price:100,official:true,complete:true,active:true,probability:'Тест',drops:[{group:'a',variants:['a','a-st'],weight:50000},{group:'b',variants:['b'],weight:50000}]},{id:'case-control',name:'Контрольный контейнер',description:'Тест последовательности',image:null,price:200,official:true,complete:true,active:true,probability:'Тест',drops:[{group:'a',variants:['a','a-st'],weight:50000},{group:'b',variants:['b'],weight:50000}]}]}));
// Тест отчётов не зависит от внешних источников.
await writeFile(join(dir,'catalog-source-report.json'),JSON.stringify({checkedAt:'2026-01-02T00:00:00Z',sources:{'skinport-rub.json':{status:'missing',checkedAt:'2026-01-02T00:00:00Z',cachedAt:null,networkError:'HTTP 403',cacheError:'file_missing'}}}));
await writeFile(join(dir,'image-cache-report.json'),JSON.stringify({scope:'cases',mode:'verify',total:1,checked:1,valid:0,missing:1,corrupt:0,unreadable:0,downloaded:0,failed:0,stopped:false,finishedAt:'2026-01-02T00:00:00Z'}));
// Изолированная тестовая БД — не используется при обычном запуске.
process.env.BAZA_DATA_DIR=dir;
const {Service}=await import('../server/service.ts');
const seed=await new Service().init();
try{
 const user=await seed.register('browser-history','history-password-123');
 await seed.credit(user.login,2500);
 const holdings=await seed.db.transaction(async tx=>Promise.all(Array.from({length:4},()=>seed.grant(tx,user.id,'a'))));
 await seed.act(user,'upgrade',{ids:[holdings[0].id],target:'c'});
 await seed.act(user,'contract',{ids:holdings.slice(1).map(h=>h.id)});
 const owner=await seed.register('browser-owner','owner-password-123',true);
 const inventory=await seed.register('browser-inventory','inventory-password-123');
 await seed.db.transaction(async tx=>{await seed.grant(tx,inventory.id,'a');await seed.grant(tx,inventory.id,'b')});
 await seed.testMode(true,owner.id);
 await seed.db.transaction(async tx=>{await seed.grant(tx,inventory.id,'a-st')});
 await seed.testMode(false,owner.id);
 const motion=await seed.register('browser-motion','motion-password-123');
 await seed.credit(motion.login,10000);
 const recovery=await seed.register('browser-recovery','recovery-password-123');
 await seed.credit(recovery.login,1000);
 await seed.db.transaction(async tx=>{for(let i=0;i<6;i++)await seed.grant(tx,motion.id,'a')});
}finally{await seed.db.close()}
const child=spawn(process.execPath,['--import','tsx','server/main.ts'],{env:{...process.env,BAZA_PORT:'8768',BAZA_DATA_DIR:dir},stdio:'inherit'});
const stop=()=>child.kill('SIGTERM');process.on('SIGTERM',stop);process.on('SIGINT',stop);
child.on('exit',async code=>{await rm(dir,{recursive:true,force:true});process.exit(code||0)});
