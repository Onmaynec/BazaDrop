import {readFile,stat,mkdir,unlink,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {atomicWrite} from './storage.mjs';
import {allowedMedia,imageType} from './media.mjs';
const run=promisify(execFile);
export const MAX_IMAGE=10_000_000;
export const mediaKey=url=>createHash('sha256').update(url).digest('hex');
export class MediaError extends Error {
 constructor(code,message){super(message);this.code=code}
}
// Проверка контейнера и границ файла. Не является полноценным декодированием.
export function validImage(b){
 const type=imageType(b);if(!type)return false;
 if(type==='image/png'){
  if(b.length<45||b.readUInt32BE(8)!==13||b.toString('ascii',12,16)!=='IHDR'||!b.readUInt32BE(16)||!b.readUInt32BE(20))return false;
  let offset=8,hasData=false;while(offset+12<=b.length){
   const length=b.readUInt32BE(offset),end=offset+12+length;if(end>b.length)return false;
   const chunk=b.toString('ascii',offset+4,offset+8);if(chunk==='IDAT')hasData=true;
   if(chunk==='IEND')return length===0&&hasData&&end===b.length;
   offset=end
  }
  return false
 }
 if(type==='image/jpeg')return b.length>=16&&b[b.length-2]===255&&b[b.length-1]===217;
 if(type==='image/webp')return b.length>=20&&b.readUInt32LE(4)+8===b.length&&['VP8 ','VP8L','VP8X'].includes(b.toString('ascii',12,16));
 return b.length>=14&&b.readUInt16LE(6)>0&&b.readUInt16LE(8)>0&&b[b.length-1]===0x3b;
}
export async function inspectCached(root,url){
 const path=join(root,'images',mediaKey(url));
 try{const info=await stat(path);if(!info.isFile()||info.size<12||info.size>MAX_IMAGE)return {status:'corrupt',bytes:info.size};
  const b=await readFile(path);return {status:validImage(b)?'valid':'corrupt',bytes:info.size}
 }catch(e){if(e.code==='ENOENT')return {status:'missing',bytes:0};return {status:'unreadable',bytes:0}}
}
async function readCached(root,url){
 try{const path=join(root,'images',mediaKey(url)),info=await stat(path);if(!info.isFile()||info.size<12||info.size>MAX_IMAGE)return null;
  const b=await readFile(path);return validImage(b)?b:null
 }catch{return null}
}
function classifyCurl(e){
 return new MediaError(e.code===28?'timeout':e.code===6?'dns':e.code===7?'connection':e.code===60?'tls':e.code===63?'size':e.code==='ENOENT'?'curl_missing':'transport','Не удалось получить изображение');
}
export async function curlMedia(root,url){
 const folder=join(root,'images');await mkdir(folder,{recursive:true});
 const temp=join(folder,'.download-'+randomUUID()+'.tmp');
 try{
  let stdout;
  try{({stdout}=await run('curl',['--silent','--show-error','--proto','=https','--connect-timeout','7','--max-time','20','--max-filesize',String(MAX_IMAGE),'--write-out','%{http_code}\n%{redirect_url}',url,'-o',temp],{maxBuffer:64*1024}))}
  catch(e){throw classifyCurl(e)}
  const [code,location]=stdout.trim().split(/\r?\n/),status=Number(code);
  if(status!==200)return {status,location};
  const info=await stat(temp);if(info.size>MAX_IMAGE)throw new MediaError('size','Изображение превышает допустимый размер');
  return {status,bytes:await readFile(temp)};
 }finally{await unlink(temp).catch(()=>{})}
}
const transient=new Set(['timeout','dns','connection','transport','http_5xx']);
export async function downloadImage(root,url,{transport=curlMedia,attempts=2,delay=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!allowedMedia(url))throw new MediaError('source','Запрещённый источник изображения');
 const old=await readCached(root,url);if(old)return {bytes:old,cached:true};
 let last;
 for(let attempt=0;attempt<attempts;attempt++){
  try{
   let current=url;
   for(let redirects=0;redirects<=3;redirects++){
    const outcome=await transport(root,current);
    if([301,302,303,307,308].includes(outcome.status)){
     let next;try{next=new URL(outcome.location,current).href}catch{throw new MediaError('redirect','Некорректное перенаправление')}
     if(!allowedMedia(next)||redirects===3)throw new MediaError('redirect','Перенаправление вне разрешённых источников или превышен лимит');
     current=next;continue
    }
    if(outcome.status!==200)throw new MediaError(outcome.status===429?'rate_limit':outcome.status===403?'forbidden':outcome.status===404?'not_found':outcome.status>=500?'http_5xx':'http_'+outcome.status,'HTTP '+outcome.status);
    const b=outcome.bytes;if(!validImage(b))throw new MediaError('invalid_image','Ответ не является целым изображением допустимого формата');
    const path=join(root,'images',mediaKey(url));
    try{await atomicWrite(path,b)}catch(e){const concurrent=await readCached(root,url);if(concurrent)return {bytes:concurrent,cached:true};throw new MediaError('storage','Не удалось сохранить изображение')}
    return {bytes:b,cached:false}
   }
  }catch(e){last=e instanceof MediaError?e:new MediaError('transport','Ошибка загрузки');if(!transient.has(last.code)||attempt+1>=attempts)throw last;await delay(250*(attempt+1))}
 }
 throw last||new MediaError('transport','Загрузка не выполнена');
}
export class ImageCache {
 constructor(root,{concurrency=4,maxPending=64,clock=()=>Date.now(),transport=curlMedia}={}){
  this.root=root;this.concurrency=concurrency;this.maxPending=maxPending;this.clock=clock;this.transport=transport;
  this.pending=new Map();this.failures=new Map();this.queue=[];this.active=0;
 }
 async get(url){
  if(!allowedMedia(url))throw new MediaError('source','Запрещённый источник изображения');
  const key=mediaKey(url),cached=await readCached(this.root,url);if(cached){this.failures.delete(key);return cached}
  if(this.pending.has(key))return this.pending.get(key);
  const failure=this.failures.get(key);if(failure&&failure.until>this.clock())throw new MediaError(failure.code,'Источник временно недоступен');
  if(this.pending.size>=this.maxPending)throw new MediaError('queue','Очередь загрузки заполнена');
  const promise=new Promise((resolve,reject)=>{this.queue.push({url,key,resolve,reject})});
  this.pending.set(key,promise);this.pump();return promise
 }
 pump(){
  while(this.active<this.concurrency&&this.queue.length){
   const job=this.queue.shift();this.active++;
   downloadImage(this.root,job.url,{transport:this.transport}).then(({bytes})=>{this.failures.delete(job.key);job.resolve(bytes)},e=>{
    if(this.failures.size>=2000)this.failures.delete(this.failures.keys().next().value);
    this.failures.set(job.key,{code:e.code||'transport',until:this.clock()+(['rate_limit','forbidden','not_found'].includes(e.code)?180_000:60_000)});job.reject(e)
   }).finally(()=>{this.active--;this.pending.delete(job.key);this.pump()})
  }
 }
 async status(media){
  const entries=await readdir(join(this.root,'images'),{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e});
  const known=[...media].filter(([,url])=>allowedMedia(url)),keys=new Set(known.map(([id])=>id));
  const failed=[...this.failures].filter(([key,f])=>keys.has(key)&&f.until>this.clock());
  const failureCodes={};for(const [,f] of failed)failureCodes[f.code]=(failureCodes[f.code]||0)+1;
  return {total:media.size,allowed:known.length,cached:entries.filter(e=>e.isFile()&&keys.has(e.name)).length,pending:this.pending.size,temporarilyFailed:failed.length,active:this.active,queued:this.queue.length,failureCodes}
 }
}
export function catalogImages(c,scope='cases'){
 const all=c.items||[],caseItems=new Set(c.cases.flatMap(k=>k.drops.flatMap(d=>d.variants)));
 const items=scope==='all'?[...all.filter(i=>caseItems.has(i.id)),...all]:scope==='contents'?all.filter(i=>caseItems.has(i.id)):[];
 return [...new Set([...c.cases,...items].map(x=>x.image).filter(url=>typeof url==='string'&&allowedMedia(url)))];
}
