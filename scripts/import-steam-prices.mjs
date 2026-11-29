import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {dataDir,acquireLock,atomicWrite,snapshotCatalog} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {saveSourceReport} from '../lib/source-fetch.mjs';
import {STEAM_CACHE,FRESH_MS,parseSteamRub,readSteamQuotes,steamSnapshot,steamMarkets,mergeSteamPrices} from '../lib/steam-prices.mjs';
const run=promisify(execFile),root=dataDir(),args=process.argv.slice(2);
if(args.includes('--help')){console.log('npm run catalog:prices -- [--scope=cases|case-contents|all] [--case=название_или_ID] [--limit=1..200] [--cached | --file=steam-rub.json]');process.exit(0)}
const scope=args.find(x=>x.startsWith('--scope='))?.slice(8)||'cases',limit=Number(args.find(x=>x.startsWith('--limit='))?.slice(8)||42),file=args.find(x=>x.startsWith('--file='))?.slice(7),cached=args.includes('--cached'),caseName=args.find(x=>x.startsWith('--case='))?.slice(7);
if(args.some(a=>!/^--(?:scope=|case=|limit=|file=|cached$)/.test(a))||!['cases','case-contents','all'].includes(scope)||!Number.isInteger(limit)||limit<1||limit>200||cached&&file||args.includes('--file=')||args.includes('--case=')||caseName&&scope!=='case-contents')throw Error('Некорректные параметры. См. --help.');
let interrupted=false;process.once('SIGINT',()=>{interrupted=true});process.once('SIGTERM',()=>{interrupted=true});
const release=await acquireLock(root,'catalog'),entry={status:'missing',checkedAt:new Date().toISOString(),cachedAt:null},details={[STEAM_CACHE]:entry};
try{
 const target=join(root,'catalog.json'),oldText=await readFile(target,'utf8'),old=JSON.parse(oldText);validateCatalog(old);
 const cache=join(root,STEAM_CACHE);let quotes=new Map(),updated=0,missing=0,attempted=0,failures=0;
 try{quotes=readSteamQuotes(JSON.parse(await readFile(cache,'utf8')))}catch(e){if(e.code!=='ENOENT')console.warn('Кэш Steam непригоден:',e.message)}
 if(file){const imported=readSteamQuotes(JSON.parse(await readFile(resolve(file),'utf8')));for(const [market,q] of imported){if(!quotes.has(market)||Date.parse(q.asOf)>=Date.parse(quotes.get(market).asOf)){quotes.set(market,q);updated++}}}
 else if(!cached){
  const attemptFile=join(root,'steam-attempts.json');let attempts={};
  try{const a=JSON.parse(await readFile(attemptFile,'utf8'));if(a&&typeof a==='object'&&!Array.isArray(a))attempts=a}catch{}
  const last=m=>Math.max(Date.parse(quotes.get(m)?.asOf)||0,Date.parse(attempts[m])||0);
  const markets=steamMarkets(old,scope,caseName).filter(m=>Date.now()-last(m)>=FRESH_MS).sort((a,b)=>last(a)-last(b));
  console.log('Steam Market / RUB:',markets.length,'котировок ожидают запроса. Лимит:',limit);
  for(const market of markets.slice(0,limit)){
   if(interrupted)break;
   if(attempted)await delay(1500);
   if(interrupted)break;
   attempted++;
   try{
    const url=new URL('https://steamcommunity.com/market/priceoverview/');url.search=new URLSearchParams({appid:'730',currency:'5',market_hash_name:market}).toString();
    const {stdout}=await run('curl',['--fail','--silent','--show-error','--proto','=https','--connect-timeout','8','--max-time','18','--max-filesize','100000',url.href],{maxBuffer:100000});
    const response=JSON.parse(stdout),price=response.success===true?parseSteamRub(response.lowest_price):null;
    failures=0;
    if(price===null){attempts[market]=new Date().toISOString();await atomicWrite(attemptFile,JSON.stringify(attempts));missing++;console.log('Нет рублёвой котировки:',market);continue}
    quotes.set(market,{price,asOf:new Date().toISOString()});updated++;
    await atomicWrite(cache,JSON.stringify(steamSnapshot(quotes)));
    console.log('Steam:',market,'—',price/100,'₽');
   }catch(e){
    const http=String(e.stderr||'').match(/returned error: (\d{3})/)?.[1];entry.networkError=http?'HTTP '+http:e instanceof SyntaxError?'invalid_json':'unavailable';
    console.warn('Steam:',entry.networkError,market);
    if(http==='429'||http==='403'||++failures>=3){console.warn('Запросы остановлены. Повторите позже, кэш сохранён.');break}
   }
  }
 }
 if(!quotes.size)throw Error('Нет проверенных рублёвых котировок Steam. Действующий каталог сохранён.');
 if(!updated&&!cached&&!file&&attempted&&entry.networkError)throw Error('Новых котировок нет: '+entry.networkError+'. Действующий каталог сохранён.');
 entry.status=file?'file':cached||!updated?'cached':'fresh';
 entry.cachedAt=[...quotes.values()].reduce((a,b)=>!a||Date.parse(b.asOf)>Date.parse(a)?b.asOf:a,null);
 const next=mergeSteamPrices(old,old,quotes,entry.status,{requireMatch:true});
 next.sourceStatus={...old.sourceStatus,[STEAM_CACHE]:entry.status};next.sourceDetails={...old.sourceDetails,...details};
 validateCatalog(next);const body=JSON.stringify(next);
 await atomicWrite(cache,JSON.stringify(steamSnapshot(quotes)));
 await snapshotCatalog(root,oldText,{importedAt:old.importedAt});await snapshotCatalog(root,body,{importedAt:next.importedAt});await atomicWrite(target,body);
 console.log('Steam Market:',next.priceCount,'предметов с оценкой;',updated,'новых;',missing,'без ответа;',attempted,'запросов. Перечитайте каталог: ADMIN.bat reload');
}finally{try{await saveSourceReport(root,details)}finally{await release()}}
