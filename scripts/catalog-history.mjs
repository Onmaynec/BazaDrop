import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {acquireLock,atomicWrite,snapshotCatalog,dataDir} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
const dir=dataDir(),cmd=process.argv[2]||'list',file=join(dir,'catalog.json'),history=join(dir,'catalog-history');
const hash=s=>createHash('sha256').update(s).digest('hex');
try{
 if(cmd==='verify'){const txt=await readFile(file,'utf8');const c=JSON.parse(txt);console.log(validateCatalog(c),'SHA-256',hash(txt),'цены',c.priceStatus||'старый формат',c.priceAsOf||'—')}
 else if(cmd==='list'){const names=(await readdir(history).catch(e=>{if(e.code==='ENOENT')return [];throw e})).filter(s=>/^[a-f0-9]{64}\.json$/.test(s));for(const n of names){const txt=await readFile(join(history,n),'utf8'),c=JSON.parse(txt);console.log(n.slice(0,-5),c.importedAt,hash(txt)===n.slice(0,-5)?'OK':'ОШИБКА SHA-256',c.items.length+' предметов')}}
 else if(cmd==='restore'){
  const id=process.argv[3];if(!/^[a-f0-9]{64}$/.test(id||''))throw Error('Укажите точный SHA-256 снимка');
  const release=await acquireLock(dir,'catalog');try{
   const txt=await readFile(join(history,id+'.json'),'utf8');if(hash(txt)!==id)throw Error('Нарушена контрольная сумма');validateCatalog(JSON.parse(txt));
   try{const current=await readFile(file,'utf8');try{validateCatalog(JSON.parse(current));await snapshotCatalog(dir,current,{})}catch{await atomicWrite(join(dir,'catalog-corrupt-'+hash(current)+'.json'),current)}}catch(e){if(e.code!=='ENOENT')throw e}
   await atomicWrite(file,txt);console.log('Снимок восстановлен. Выполните ADMIN.bat reload.')
  }finally{await release()}
 }else throw Error('Команды: list, verify, restore SHA256');
}catch(e){console.error(e.message);process.exitCode=1}
