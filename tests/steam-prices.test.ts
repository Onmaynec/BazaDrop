import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fixture} from './fixture';
import {parseSteamRub,steamSnapshot,readSteamQuotes,mergeSteamPrices,steamMarkets} from '../lib/steam-prices.mjs';
import {buildReel,REEL_STOP} from '../src/case-reel';
import {priceAge} from '../src/price-age';
const run=promisify(execFile),date='2026-01-02T12:00:00Z';
test('Steam: принимаются только явно рублёвые цены и корректные копейки',()=>{
 for(const [input,price] of [['9,74 руб.',974],['1 234,56 ₽',123456],['1.234,56 руб.',123456],['1\u00a0234,56 ₽',123456],['100 руб.',10000]] as const)assert.equal(parseSteamRub(input),price);
 for(const input of ['$3.00','3,00 €','1,234.56 USD','0,00 руб.','1 23,00 руб.','-1,00 ₽','1,2 ₽',null,10])assert.equal(parseSteamRub(input),null);
});
test('Steam: точные имена, старые цены только из Steam, без подмены тестовых или Skinport',()=>{
 const old=fixture();old.items[1].priceProvider='steam';old.items[1].priceOrigin='market';old.items[1].priceAsOf=date;
 old.items[2].priceProvider='skinport';old.items[2].priceOrigin='market';
 const q=new Map([['Test a',{price:1234,asOf:date}],['Test b',{price:20,asOf:'2025-01-01T00:00:00Z'}],['test c',{price:2,asOf:date}]]);
 const next=mergeSteamPrices(old,old,readSteamQuotes(steamSnapshot(q)),'fresh',{requireMatch:true});
 assert.equal(next.items[0].price,1234);assert.equal(next.items[0].priceProvider,'steam');
 assert.equal(next.items[1].price,500);assert.equal(next.items[1].priceAsOf,date);
 assert.equal(next.items[2].price,null);assert.equal(next.items[3].price,null);
 assert.equal(next.priceCount,2);assert.deepEqual(next.cases[0].drops,old.cases[0].drops);
 assert.throws(()=>readSteamQuotes({...steamSnapshot(q),currency:'USD'}),/формат/);
 assert.throws(()=>readSteamQuotes({...steamSnapshot(q),quotes:[{market:'x',price:1,asOf:'2099-01-01'}]}),/котировка/);
 assert.throws(()=>mergeSteamPrices(old,old,new Map(),'cached',{requireMatch:true}),/совпадений/);
 assert.match(priceAge(date,Date.parse(date)+86400001),/старше 24 ч/);
});
test('Steam: приоритет кейсов и дедупликация вариантов',()=>{
 const c=fixture();c.items.push({...c.items[0],id:'case-test',market:'Test Case'});
 assert.deepEqual(steamMarkets(c,'cases'),['Test Case']);
 assert.deepEqual(steamMarkets(c,'case-contents','case-test'),['Test Case','Test a','Test b']);
 assert.throws(()=>steamMarkets(c,'case-contents','unknown'),/не найден/);
});
test('Steam CLI: атомарный локальный импорт и отказ от невалидного снимка',async()=>{
 const root=await mkdtemp(join(tmpdir(),'baza-steam-'));try{
  const c=fixture(),target=join(root,'catalog.json'),file=join(root,'quotes.json'),env={...process.env,BAZA_DATA_DIR:root};
  c.items.push({...c.items[0],id:'case-test',market:'Test Case'});c.priceCount++;
  await writeFile(target,JSON.stringify(c));await writeFile(file,JSON.stringify(steamSnapshot(new Map([['Test a',{price:456,asOf:date}],['Test Case',{price:123,asOf:date}]]))));
  await run(process.execPath,['scripts/import-steam-prices.mjs','--file='+file],{env});
  const body=await readFile(target,'utf8'),next=JSON.parse(body);
  assert.equal(next.cases[0].price,123);assert.equal(next.items[0].price,456);assert.equal(next.priceCount,2);
  await writeFile(file,JSON.stringify({currency:'USD',quotes:[]}));await assert.rejects(run(process.execPath,['scripts/import-steam-prices.mjs','--file='+file],{env}));
  assert.equal(await readFile(target,'utf8'),body);
 }finally{await rm(root,{recursive:true,force:true})}
});
test('Прокрутка: стоп всегда точно совпадает с предметом из квитанции, в том числе при другой вариации',()=>{
 const [a,b,c]=fixture().items;
 for(let i=0;i<5;i++){const strip=buildReel([a,b],c,i);assert.equal(strip.length,25);assert.equal(strip[REEL_STOP],c);assert.ok(strip.filter((_,n)=>n!==REEL_STOP).every(x=>x===a||x===b))}
 assert.equal(buildReel([],c)[REEL_STOP],c);
});
