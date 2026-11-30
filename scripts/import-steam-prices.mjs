import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {dataDir,acquireLock,atomicWrite,snapshotCatalog} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {saveSourceReport} from '../lib/source-fetch.mjs';
import {STEAM_CACHE,readSteamQuotes,steamSnapshot,steamMarkets,mergeSteamPrices} from '../lib/steam-prices.mjs';
import {readSync,saveSync,parseBatchOptions,cooling,setCooldown,seedSteamQuotes,steamPlan,classifySteamResponse} from '../lib/steam-sync.mjs';
const run=promisify(execFile),root=dataDir(),args=process.argv.slice(2),now=()=>new Date().toISOString();
if(args.includes('--help')){console.log('npm run catalog:prices -- [--scope=cases|case-contents|all] [--case=название_или_ID] [--limit=1..200] [--cached | --file=steam-rub.json]');process.exit(0)}
const get=k=>args.find(x=>x.startsWith('--'+k+'='))?.slice(k.length+3);
const scope=get('scope')??'cases',limit=Number(get('limit')??42),file=get('file'),cached=args.includes('--cached'),caseName=get('case');
if(args.some(a=>!/^--(?:scope=|case=|limit=|file=|cached$)/.test(a))||new Set(args.map(a=>a.split('=')[0])).size!==args.length||cached&&file!==undefined||file===''||get('limit')===''||(cached||file!==undefined)&&(get('scope')!==undefined||caseName!==undefined||get('limit')!==undefined))throw Error('Некорректные параметры. См. --help.');
parseBatchOptions({scope,limit,caseName});
let interrupted=false;process.once('SIGINT',()=>{interrupted=true});process.once('SIGTERM',()=>{interrupted=true});
if(process.send){process.on('message',m=>{if(m?.type==='stop')interrupted=true});process.on('disconnect',()=>{interrupted=true})}
const release=await acquireLock(root,'catalog'),entry={status:'missing',checkedAt:now(),cachedAt:null},details={[STEAM_CACHE]:entry};
let sync,batch;
try{
 sync=await readSync(root);
 if(!cached&&!file&&cooling(sync))throw Error('Steam: пауза до '+sync.cooldownUntil+' ('+sync.cooldownReason+'). Запросы не отправлены.');
 const target=join(root,'catalog.json'),oldText=await readFile(target,'utf8'),old=JSON.parse(oldText);validateCatalog(old);
 const cache=join(root,STEAM_CACHE);let quotes=new Map(),failures=0;
 try{quotes=readSteamQuotes(JSON.parse(await readFile(cache,'utf8')))}catch(e){if(e.code!=='ENOENT')console.warn('Кэш Steam непригоден:',e.message)}
 quotes=seedSteamQuotes(old,quotes);
 const mode=file?'file':cached?'cached':'network';
 batch={id:randomUUID(),state:'running',mode,scope,caseName:caseName??null,limit,startedAt:now(),finishedAt:null,total:0,attempted:0,updated:0,missing:0,errors:0,current:null,message:null};
 sync.batch=batch;
 const persist=()=>saveSync(root,sync);
 await persist();
 if(file){
  const imported=readSteamQuotes(JSON.parse(await readFile(resolve(file),'utf8')));
  if(!old.items.some(i=>imported.has(i.market)))throw Error('Нет точных совпадений с каталогом. Снимок сохранён.');
  for(const [market,q] of imported)if(!quotes.has(market)||Date.parse(q.asOf)>Date.parse(quotes.get(market).asOf)){quotes.set(market,q);batch.updated++}
 }else if(!cached){
  const attemptFile=join(root,'steam-attempts.json');let attempts=Object.create(null);
  try{const a=JSON.parse(await readFile(attemptFile,'utf8'));if(a&&typeof a==='object'&&!Array.isArray(a))attempts=Object.assign(Object.create(null),a)}catch{}
  const markets=steamPlan(steamMarkets(old,scope,caseName),quotes,attempts);
  batch.total=markets.length;await persist();
  console.log('Steam Market / RUB:',markets.length,'ожидают запроса. Лимит:',limit);
  for(const market of markets.slice(0,limit)){
   if(interrupted)break;
   if(batch.attempted)await delay(1500);
   if(interrupted)break;
   batch.current=market;batch.attempted++;await persist();
   let result;
   try{
    const url=new URL('https://steamcommunity.com/market/priceoverview/');url.search=new URLSearchParams({appid:'730',currency:'5',market_hash_name:market}).toString();
    const {stdout}=await run('curl',['--fail','--silent','--show-error','--proto','=https','--connect-timeout','8','--max-time','18','--max-filesize','100000',url.href],{maxBuffer:100000});
    result=classifySteamResponse(JSON.parse(stdout));
    if(result.kind==='error')throw Error(result.reason);
   }catch(e){
    const http=String(e.stderr||'').match(/returned error: (\d{3})/)?.[1];entry.networkError=http?'HTTP '+http:e instanceof SyntaxError?'invalid_json':['invalid_response','currency_or_price'].includes(e.message)?e.message:'unavailable';
    batch.errors++;console.warn('Steam:',entry.networkError,market);
    if(http==='429'||http==='403'||++failures>=3){sync=setCooldown(sync,entry.networkError);batch.message='Запросы приостановлены до '+sync.cooldownUntil;await saveSync(root,sync);break}
    await persist();continue
   }
   failures=0;
   if(result.kind==='missing'){attempts[market]=now();await atomicWrite(attemptFile,JSON.stringify(attempts));batch.missing++;console.log('Нет предложения:',market)}
   else{quotes.set(market,{price:result.price,asOf:now()});await atomicWrite(cache,JSON.stringify(steamSnapshot(quotes)));batch.updated++;console.log('Steam:',market,'—',result.price/100,'₽')}
   await persist()
  }
 }
 // Cache may contain a newer checkpoint from an interrupted batch. Apply it even if no new requests were necessary.
 const actualChange=old.items.some(i=>{const q=quotes.get(i.market);return q&&(i.priceProvider!=='steam'||i.priceOrigin!=='market'||i.price!==q.price||i.priceAsOf!==q.asOf)});
 if(!quotes.size)throw Error('Нет проверенных рублёвых котировок Steam. Действующий каталог сохранён.');
 if(file&&!old.items.some(i=>quotes.has(i.market)))throw Error('Нет точных совпадений с каталогом. Снимок сохранён.');
 entry.status=file?'file':cached||!batch.updated?'cached':'fresh';
 entry.cachedAt=[...quotes.values()].reduce((a,b)=>!a||Date.parse(b.asOf)>Date.parse(a)?b.asOf:a,null);
 if(actualChange){
  const next=mergeSteamPrices(old,old,quotes,entry.status,{requireMatch:true});
  next.sourceStatus={...old.sourceStatus,[STEAM_CACHE]:entry.status};next.sourceDetails={...old.sourceDetails,...details};
  validateCatalog(next);const body=JSON.stringify(next);
  await atomicWrite(cache,JSON.stringify(steamSnapshot(quotes)));
  await snapshotCatalog(root,oldText,{importedAt:old.importedAt});await snapshotCatalog(root,body,{importedAt:next.importedAt});await atomicWrite(target,body);
 }
 batch.state=interrupted?'paused':batch.errors||batch.missing||batch.attempted<batch.total?'partial':actualChange?'complete':'no-change';
 batch.message??=actualChange?'Каталог обновлён.':'Новых совпадающих котировок нет; каталог не изменён.';
 console.log('Steam Market:',batch.updated,'новых;',batch.missing,'без предложения;',batch.errors,'ошибок;',batch.attempted,'запросов. '+batch.message);
}catch(e){
 if(batch){batch.state=interrupted?'paused':'failed';batch.message=e.message}
 console.error(e.message);process.exitCode=1
}finally{
 try{if(batch&&sync){batch.finishedAt=now();batch.current=null;await saveSync(root,sync)}await saveSourceReport(root,details)}
 finally{await release();if(process.connected)process.disconnect()}
}
