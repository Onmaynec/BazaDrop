import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {dataDir,acquireLock,atomicWrite,snapshotCatalog} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {BULK_CACHE,BULK_URL,ORDERS_CACHE,ORDERS_URL,BULK_REPORT,parseBulkPrices,mergeBulkPrices,readBulkReport,bulkCoverage} from '../lib/bulk-prices.mjs';
const run=promisify(execFile),root=dataDir(),args=process.argv.slice(2),now=()=>new Date().toISOString();
if(args.includes('--help')){console.log('npm run catalog:prices:bulk -- [--cached | --file=Market.CSGO-RUB.json [--orders-file=orders-RUB.json]]');process.exit(0)}
const file=args.find(a=>a.startsWith('--file='))?.slice(7),cached=args.includes('--cached'),ordersFile=args.find(a=>a.startsWith('--orders-file='))?.slice(14);
if(args.length>2||new Set(args.map(a=>a.split('=')[0])).size!==args.length||args.some(a=>a!=='--cached'&&!a.startsWith('--file=')&&!a.startsWith('--orders-file='))||file===''||ordersFile===''||ordersFile&&!file||cached&&file)throw Error('Некорректные параметры');
let stopped=false;process.once('SIGINT',()=>{stopped=true});process.once('SIGTERM',()=>{stopped=true});
if(process.send){process.on('message',m=>{if(m?.type==='stop')stopped=true});process.on('disconnect',()=>{stopped=true})}
const release=await acquireLock(root,'catalog'),path=join(root,'catalog.json'),cache=join(root,BULK_CACHE);
let report=null;
const persist=()=>atomicWrite(join(root,BULK_REPORT),JSON.stringify(report,null,2));
try{
 const previousReport=await readBulkReport(root);
 if(!file&&!cached&&previousReport?.cooldownUntil&&Date.parse(previousReport.cooldownUntil)>Date.now())throw Error('Market.CSGO: пауза до '+previousReport.cooldownUntil);
 if(!file&&!cached&&previousReport?.state==='complete'&&Date.now()-Date.parse(previousReport.finishedAt)<5*60000){console.log('Снимок уже обновлялся за последние 5 минут.'); }
 else{
 report={state:'running',startedAt:now(),finishedAt:null,asOf:null,rows:0,matched:0,retained:0,missing:0,message:null,cooldownUntil:null};await persist();
 const oldText=await readFile(path,'utf8'),old=JSON.parse(oldText);validateCatalog(old);
 let raw;
 if(file||cached)raw=JSON.parse(await readFile(file?resolve(file):cache,'utf8'));
 else{
  console.log('Market.CSGO: загрузка всех минимальных предложений RUB одним запросом…');
  try{const {stdout}=await run('curl',['--fail','--silent','--show-error','--compressed','--proto','=https','--connect-timeout','10','--max-time','60','--max-filesize','35000000',BULK_URL],{maxBuffer:35000000});raw=JSON.parse(stdout)}
  catch(e){const http=String(e.stderr||'').match(/returned error: (\d{3})/)?.[1];report.cooldownUntil=new Date(Date.now()+(http==='429'||http==='403'?60:10)*60000).toISOString();throw Error('Market.CSGO: '+(http?'HTTP '+http:'загрузка или формат недоступны')+'. Каталог сохранён.')}
 }
 if(stopped)throw Error('Импорт остановлен до применения снимка');
 const {quotes,asOf}=parseBulkPrices(raw);report.asOf=asOf;report.rows=quotes.size;
 let orderRaw=null,orders=null,orderError=null;
 // Optional reserve: real buy orders only for items without any verified sell quote.
 try{
  if(ordersFile||cached)orderRaw=JSON.parse(await readFile(ordersFile?resolve(ordersFile):join(root,ORDERS_CACHE),'utf8'));
  else if(!file&&!stopped){const {stdout}=await run('curl',['--fail','--silent','--show-error','--compressed','--proto','=https','--connect-timeout','10','--max-time','60','--max-filesize','35000000',ORDERS_URL],{maxBuffer:35000000});orderRaw=JSON.parse(stdout)}
  if(orderRaw)orders=parseBulkPrices(orderRaw,Date.now(),true);
 }catch(e){if(ordersFile)throw e;orderRaw=null;orderError=e.code==='ENOENT'?'Кэш заявок отсутствует':'Резервные заявки недоступны или устарели';const http=String(e.stderr||'').match(/returned error: (\d{3})/)?.[1];if(!file&&!cached)report.cooldownUntil=new Date(Date.now()+(http==='429'||http==='403'?60:10)*60000).toISOString()}
 if(stopped)throw Error('Импорт остановлен до применения снимка');
 const status=file?'file':cached?'cached':'fresh',next=mergeBulkPrices(old,old,quotes,status,orders?.quotes);
 next.sourceStatus={...old.sourceStatus,[BULK_CACHE]:status};next.sourceDetails={...old.sourceDetails,[BULK_CACHE]:{status,checkedAt:now(),cachedAt:asOf}};
 if(orders){next.sourceStatus[ORDERS_CACHE]=status;next.sourceDetails[ORDERS_CACHE]={status,checkedAt:now(),cachedAt:orders.asOf};report.ordersRows=orders.quotes.size;report.ordersMatched=next.priceCoverage.ordersMatched??0}
 validateCatalog(next);const body=JSON.stringify(next);
 if(stopped)throw Error('Импорт остановлен до применения снимка');
 await atomicWrite(cache,JSON.stringify(raw));if(orders)await atomicWrite(join(root,ORDERS_CACHE),JSON.stringify(orderRaw));await snapshotCatalog(root,oldText,{importedAt:old.importedAt});await snapshotCatalog(root,body,{importedAt:next.importedAt});await atomicWrite(path,body);
 Object.assign(report,{state:'complete',matched:next.priceCoverage.matched,retained:next.priceCoverage.retained,missing:next.priceCoverage.missing,message:'Каталог обновлён. Состав кейсов, баланс и снимки инвентаря не изменены.'+(orderError?' '+orderError:'')});
 console.log('Market.CSGO:',report.rows,'рыночных наименований;',report.matched,'записей обновлено;',report.retained,'сохранено;',report.missing,'без цены. Покрытие:',bulkCoverage(next));
 }
}catch(e){if(report){report.state=stopped?'paused':'failed';report.message=e.message}console.error(e.message);process.exitCode=1}
finally{try{if(report){report.finishedAt=now();await persist()}}finally{await release();if(process.connected)process.disconnect()}}
