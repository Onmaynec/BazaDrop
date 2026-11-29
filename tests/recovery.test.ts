import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fixture} from './fixture';
import {validImage,inspectCached,downloadImage,ImageCache,mediaKey,catalogImages} from '../lib/image-cache.mjs';
import {parsePrices,mergePrices} from '../lib/prices.mjs';
const run=promisify(execFile);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xr9cAAAAASUVORK5CYII=','base64');
const url=(id:string)=>'https://community.akamai.steamstatic.com/economy/image/'+id;
async function temp(fn:(root:string)=>Promise<void>){const root=await mkdtemp(join(tmpdir(),'baza-recovery-'));try{await fn(root)}finally{await rm(root,{recursive:true,force:true})}}
const row=(name:string,price:number,currency='RUB')=>({market_hash_name:name,median_price:price,currency});
test('Цены: точные RUB котировки, дубликаты, отсутствие совпадений',()=>{
 const parsed=parsePrices([row('Test a',12.34),row('Test a',12.34),row('Test b',1,'USD'),row('Test c',0),null]);
 assert.equal(parsed.quotes.get('Test a'),1234);assert.equal(parsed.ignored,3);
 assert.throws(()=>parsePrices([row('Test a',2),row('Test a',3)]),/Противоречивые/);
 assert.throws(()=>parsePrices([row('Test a',1,'USD')]),/Нет допустимых/);
 assert.throws(()=>mergePrices(fixture(),fixture(),parsePrices([row('not-found',1)]),'file',null,{requireMatch:true}),/точных совпадений/);
});
test('Цены: частичное обновление сохраняет дату старой оценки и состав',()=>{
 const old=fixture(),asOf='2026-02-01T00:00:00Z';
 old.items[1].priceAsOf='2025-12-01T00:00:00Z';old.items[3].priceOrigin='test';
 const next=mergePrices(old,old,parsePrices([row('Test a',12.34)]),'file',asOf,{requireMatch:true});
 assert.equal(next.priceStatus,'mixed');assert.equal(next.items[0].price,1234);assert.equal(next.items[0].priceAsOf,asOf);
 assert.equal(next.items[1].price,500);assert.equal(next.items[1].priceAsOf,old.items[1].priceAsOf);
 assert.equal(next.items[3].price,null);assert.equal(next.items[3].priceAsOf,null);
 assert.deepEqual(next.cases[0].drops,old.cases[0].drops);assert.equal(next.cases[0].price,old.cases[0].price);
 assert.equal(next.priceCoverage?.retained,3);assert.equal(next.priceCoverage?.missing,1);assert.equal(old.items[0].price,100);
});
test('CLI: обновление только оценок, ошибочный файл не меняет снимок',()=>temp(async root=>{
 const old=fixture(),target=join(root,'catalog.json'),file=join(root,'quotes.json'),env={...process.env,BAZA_DATA_DIR:root};
 const text=JSON.stringify(old);await writeFile(target,text);await writeFile(file,JSON.stringify([row('Test a',1.23)]));
 await run(process.execPath,['scripts/import-prices.mjs','--prices='+file],{env});
 const result=await readFile(target,'utf8'),c=JSON.parse(result);
 assert.equal(c.items[0].price,123);assert.equal(c.importedAt,old.importedAt);assert.deepEqual(c.cases[0].drops,old.cases[0].drops);
 assert.equal(c.priceStatus,'mixed');assert.equal(c.sourceDetails['skinport-rub.json'].status,'file');
 await writeFile(file,JSON.stringify([row('nonexistent',2)]));
 await assert.rejects(run(process.execPath,['scripts/import-prices.mjs','--prices='+file],{env}),/точных совпадений/);
 assert.equal(await readFile(target,'utf8'),result);
 await assert.rejects(run(process.execPath,['scripts/import-prices.mjs','--cached'],{env}),/действующий каталог сохранён/);
 assert.equal(await readFile(target,'utf8'),result);
 const report=JSON.parse(await readFile(join(root,'catalog-source-report.json'),'utf8'));
 assert.equal(report.sources['skinport-rub.json'].networkError,'offline');
}));
test('Изображения: структурная проверка и восстановление битого файла',()=>temp(async root=>{
 assert.ok(validImage(png));assert.ok(!validImage(png.subarray(0,20)));assert.ok(!validImage(Buffer.from('not image')));
 const src=url('first');await mkdir(join(root,'images'));await writeFile(join(root,'images',mediaKey(src)),png.subarray(0,20));
 assert.equal((await inspectCached(root,src)).status,'corrupt');
 let calls=0;const transport=async()=>{calls++;return {status:200,bytes:png}};
 assert.equal((await downloadImage(root,src,{transport})).cached,false);
 assert.equal((await downloadImage(root,src,{transport})).cached,true);
 assert.equal(calls,1);assert.equal((await inspectCached(root,src)).status,'valid');
}));
test('Изображения: безопасные редиректы, повтор только временной ошибки',()=>temp(async root=>{
 let calls=0;const transport=async()=>++calls===1?{status:500}:calls===2?{status:302,location:url('redirect')}:{status:200,bytes:png};
 await downloadImage(root,url('start'),{transport,delay:async()=>{}});assert.equal(calls,3);
 calls=0;await assert.rejects(downloadImage(root,url('bad'),{transport:async()=>{calls++;return {status:302,location:'https://evil.example/pic'}}}),{code:'redirect'});assert.equal(calls,1);
 calls=0;await assert.rejects(downloadImage(root,url('denied'),{transport:async()=>{calls++;return {status:403}}}),{code:'forbidden'});assert.equal(calls,1);
}));
test('Изображения: очередь, дедупликация и пауза при ошибке',()=>temp(async root=>{
 let calls=0,release!:()=>void;
 const gate=new Promise<void>(r=>{release=r});
 const a=url('a'),b=url('b'),c=url('c');
 const cache=new ImageCache(root,{concurrency:1,maxPending:2,transport:async(_root:string,u:string)=>{calls++;await gate;return u===b?{status:403}:{status:200,bytes:png}}});
 const first=cache.get(a),same=cache.get(a),second=cache.get(b);const denied=assert.rejects(second,{code:'forbidden'});
 const media=new Map([a,b,c].map(u=>[mediaKey(u),u]));
 let status=await cache.status(media);
 const deadline=Date.now()+3000;
 while(status.queued!==1&&Date.now()<deadline){await new Promise(r=>setTimeout(r,10));status=await cache.status(media)}
 await assert.rejects(cache.get(c),{code:'queue'});
 assert.equal(status.active,1);assert.equal(status.queued,1);
 release();await Promise.all([first,same,denied]);await assert.rejects(cache.get(b),{code:'forbidden'});assert.equal(calls,2);
 assert.equal((await cache.status(media)).failureCodes.forbidden,1);
}));
test('CLI: приоритет кейсов, проверка и безопасное повторение',()=>temp(async root=>{
 const c=fixture();c.cases[0].image=url('cover');c.items[0].image=url('drop');c.items[1].image=url('drop');c.items[2].image=url('other');
 assert.deepEqual(catalogImages(c,'contents'),[url('cover'),url('drop')]);assert.deepEqual(catalogImages(c,'all'),[url('cover'),url('drop'),url('other')]);
 await writeFile(join(root,'catalog.json'),JSON.stringify(c));await mkdir(join(root,'images'));await writeFile(join(root,'images',mediaKey(url('cover'))),png);
 const env={...process.env,BAZA_DATA_DIR:root};
 await run(process.execPath,['scripts/cache-images.mjs','--cases','--verify'],{env});
 await assert.rejects(run(process.execPath,['scripts/cache-images.mjs','--case-contents','--verify'],{env}));
 const report=JSON.parse(await readFile(join(root,'image-cache-report.json'),'utf8'));
 assert.equal(report.total,2);assert.equal(report.valid,1);assert.equal(report.missing,1);assert.equal(report.attempted,0);
}));
