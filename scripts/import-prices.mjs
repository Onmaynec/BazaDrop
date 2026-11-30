import {readFile,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {dataDir,acquireLock,atomicWrite,snapshotCatalog} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {parsePrices,validPrices,mergePrices} from '../lib/prices.mjs';
import {PRICE_URL,loadSource,saveSourceReport} from '../lib/source-fetch.mjs';
const root=dataDir(),args=process.argv.slice(2),file=args.find(a=>a.startsWith('--prices='));
if(args.includes('--help')){console.log('npm run catalog:prices -- [--cached | --prices=путь.json]');process.exit(0)}
if(args.some(a=>a!=='--cached'&&!a.startsWith('--prices='))||args.length>1||file==='--prices=')throw Error('Допустим один параметр --cached или --prices=путь.json');
const release=await acquireLock(root,'catalog'),details={};
try{
 const target=join(root,'catalog.json'),oldText=await readFile(target,'utf8'),old=JSON.parse(oldText);validateCatalog(old);
 if((old.priceSource?.startsWith('Steam Community Market')||old.priceSource?.startsWith('Market.CSGO')))throw Error('Skinport не может перезаписать котировки Steam. Используйте catalog:prices.');
 let raw,status,asOf;
 if(file){
  const path=resolve(file.slice(9));details['skinport-rub.json']={status:'missing',checkedAt:new Date().toISOString(),cachedAt:null};
  try{raw=JSON.parse(await readFile(path,'utf8'));parsePrices(raw)}catch(e){details['skinport-rub.json'].cacheError='invalid_file';throw e}
  status='file';asOf=(await stat(path)).mtime.toISOString();
  details['skinport-rub.json']={status,checkedAt:new Date().toISOString(),cachedAt:asOf}
 }else{
  raw=await loadSource(root,PRICE_URL,'skinport-rub.json',{cachedOnly:args.includes('--cached'),required:false,check:validPrices,details});
  const entry=details['skinport-rub.json'];status=entry.status;asOf=entry.cachedAt;
  if(!raw)throw Error('Источник цен недоступен ('+entry.networkError+'); действующий каталог сохранён.')
 }
 let next;try{next=mergePrices(old,old,parsePrices(raw),status,asOf,{requireMatch:true})}catch(e){details['skinport-rub.json'].cacheError='no_matches';throw e}
 next.sourceStatus={...old.sourceStatus,'skinport-rub.json':status};next.sourceDetails={...old.sourceDetails,...details};
 validateCatalog(next);const text=JSON.stringify(next);
 await snapshotCatalog(root,oldText,{importedAt:old.importedAt});await snapshotCatalog(root,text,{importedAt:next.importedAt});await atomicWrite(target,text);
 console.log('Цены обновлены:',next.priceCoverage,'; статус:',next.priceStatus,'; структура кейсов не изменена.')
}finally{try{if(Object.keys(details).length)await saveSourceReport(root,details)}finally{await release()}}
