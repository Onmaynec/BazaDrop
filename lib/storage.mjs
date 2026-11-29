import {mkdir,open,readFile,writeFile,rename,unlink,stat,lstat,readdir,copyFile} from 'node:fs/promises';
import {dirname,resolve,join,relative,sep} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';

/** Одно локальное окружение — один процесс. Отдельные блокировки для БД и импорта. */
export const dataDir=()=>resolve(process.env.BAZA_DATA_DIR||'.local');
export const lockPath=(root,kind='database')=>resolve(root)+'.'+kind+'.lock';
export async function readLock(root,kind='database'){
 try{return JSON.parse(await readFile(lockPath(root,kind),'utf8'))}catch(e){if(e.code==='ENOENT')return null;return {invalid:true}}
}
export function pidAlive(pid){
 if(!Number.isInteger(pid)||pid<1)return null;
 try{process.kill(pid,0);return true}catch(e){if(e.code==='ESRCH')return false;if(e.code==='EPERM')return true;return null}
}
export async function acquireLock(root,kind='database'){
 const path=lockPath(root,kind),id=randomUUID();
 await mkdir(dirname(path),{recursive:true});
 let f;
 try{f=await open(path,'wx',0o600)}catch(e){if(e.code==='EEXIST')throw Error('Хранилище занято или осталась блокировка после аварии. Выполните npm run doctor.');throw e}
 try{await f.writeFile(JSON.stringify({id,pid:process.pid,kind,created:new Date().toISOString()}));await f.sync()}
 catch(e){await f.close();await unlink(path).catch(()=>{});throw e}
 await f.close();
 return async()=>{const current=await readLock(root,kind);if(current?.id===id)await unlink(path).catch(e=>{if(e.code!=='ENOENT')throw e})};
}
/** Явное снятие только подтверждённой мёртвой блокировки, без удаления данных. */
export async function clearDeadLock(root,kind='database'){
 const current=await readLock(root,kind);
 if(!current)return false;
 if(current.invalid||pidAlive(current.pid)!==false)throw Error('Нельзя безопасно снять блокировку: состояние процесса не подтверждено.');
 const path=lockPath(root,kind);
 const confirm=await readLock(root,kind);
 if(!confirm||confirm.id!==current.id)throw Error('Блокировка изменилась, повторите проверку.');
 await unlink(path);return true
}
export async function atomicWrite(path,contents){
 await mkdir(dirname(path),{recursive:true});
 const tmp=path+'.'+randomUUID()+'.tmp';let f;
 try{f=await open(tmp,'wx',0o600);await f.writeFile(contents);await f.sync();await f.close();f=null;await rename(tmp,path)}
 finally{if(f)await f.close().catch(()=>{});await unlink(tmp).catch(()=>{})}
}
export async function hashFile(path){return new Promise((ok,no)=>{const h=createHash('sha256'),s=createReadStream(path);s.on('data',b=>h.update(b));s.on('error',no);s.on('end',()=>ok(h.digest('hex')))})}
export async function treeEntries(root){
 const files=[],directories=[];
 if(!(await lstat(root)).isDirectory())throw Error('Ожидалась папка');
 async function walk(path){for(const entry of await readdir(path,{withFileTypes:true})){
  const p=join(path,entry.name);if(entry.isSymbolicLink())throw Error('Символические ссылки в резервной копии не поддерживаются.');
  if(entry.isDirectory()){directories.push(relative(root,p).split(sep).join('/'));await walk(p)}else if(entry.isFile())files.push(relative(root,p).split(sep).join('/'));else throw Error('Недопустимый тип файла: '+entry.name)
 }}
 await walk(root);return {files:files.sort(),directories:directories.sort()}
}
export async function treeFiles(root){return (await treeEntries(root)).files}
export async function snapshotCatalog(root,text,metadata){
 const hash=createHash('sha256').update(text).digest('hex');
 const folder=join(root,'catalog-history');await mkdir(folder,{recursive:true});
 const path=join(folder,hash+'.json');
 try{await stat(path)}catch(e){if(e.code!=='ENOENT')throw e;await atomicWrite(path,text)}
 return {sha256:hash,path:relative(root,path),...metadata}
}
