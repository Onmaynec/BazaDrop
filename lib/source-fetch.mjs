import {readFile,stat,rename,unlink,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {atomicWrite} from './storage.mjs';
const run=promisify(execFile);
export const PRICE_URL='https://api.skinport.com/v1/items?app_id=730&currency=RUB';
export async function readJson(path,check){
 const parsed=JSON.parse(await readFile(path,'utf8'));if(!check(parsed))throw Error('invalid_data');return parsed
}
function reason(e){
 const status=String(e.stderr||'').match(/returned error: (\d{3})/);
 if(status)return 'HTTP '+status[1];
 if(e.code==='ENOENT')return 'file_missing';
 if(e instanceof SyntaxError)return 'invalid_json';
 return ({6:'dns',7:'connection',28:'timeout',60:'tls',63:'size'})[e.code]||(['offline','invalid_data'].includes(e.message)?e.message:'unavailable')
}
export async function loadSource(root,url,file,{cachedOnly=false,required=true,check=v=>Array.isArray(v)&&v.length>0,details={}}={}){
 await mkdir(root,{recursive:true});
 const path=join(root,file),tmp=path+'.'+randomUUID()+'.tmp',entry={status:'missing',checkedAt:new Date().toISOString(),cachedAt:null};
 details[file]=entry;
 try{
  if(cachedOnly)throw Error('offline');
  await run('curl',['--fail','--location','--proto','=https','--proto-redir','=https','--max-redirs','3','--silent','--show-error','--connect-timeout','8','--max-time','90','--max-filesize','100000000','--retry','1','--compressed',url,'-o',tmp],{maxBuffer:1024*1024});
  const parsed=await readJson(tmp,check);await rename(tmp,path);entry.status='fresh';entry.cachedAt=(await stat(path)).mtime.toISOString();return parsed
 }catch(e){
  entry.networkError=reason(e);
  try{const parsed=await readJson(path,check);entry.status='cached';entry.cachedAt=(await stat(path)).mtime.toISOString();return parsed}
  catch(cacheError){entry.cacheError=reason(cacheError);if(required)throw Error('Источник '+file+' недоступен: '+entry.networkError+'; кэш: '+entry.cacheError);return null}
 }finally{await unlink(tmp).catch(()=>{})}
}
export async function saveSourceReport(root,details){
 await atomicWrite(join(root,'catalog-source-report.json'),JSON.stringify({checkedAt:new Date().toISOString(),sources:details},null,2))
}
