import {readFile, mkdir,readdir,rename,unlink} from 'node:fs/promises';
import {join,resolve,basename} from 'node:path';
import {createHash,randomInt,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
import type {Catalog,Case,Item} from './types';
import {validateCatalog} from '../lib/catalog-validation.mjs';
export const dir=()=>resolve(process.env.BAZA_DATA_DIR||'.local');
export async function loadCatalog():Promise<Catalog>{
 try { const c=JSON.parse(await readFile(join(dir(),'catalog.json'),'utf8'));validateCatalog(c);return c }
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {version:1,importedAt:'',priceSource:'Нет импорта',priceCount:0,items:[],cases:[],untranslated:0};throw e}
}
export function draw(c:Case,rand=(max:number)=>randomInt(max)):string{
 const weights=c.drops.map(d=>Math.max(1,Math.round(d.weight*1e6)));
 const total=weights.reduce((a,b)=>a+b,0);
 let n=rand(total); for(let i=0;i<weights.length;i++){n-=weights[i];if(n<0){const v=c.drops[i].variants;return v[rand(v.length)]}}
 throw Error('Неверная таблица выпадений')
}
export const mediaKey=(url:string)=>createHash('sha256').update(url).digest('hex');
import {imageType,allowedMedia} from '../lib/media.mjs';
export {allowedMedia};
const pending=new Map<string,Promise<Buffer>>();
const failed=new Map<string,number>();
export async function mediaStatus(media:Map<string,string>){
 const root=join(dir(),'images');const entries=await readdir(root,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e});
 const known=[...media].filter(([,url])=>allowedMedia(url));const keys=new Set(known.map(([id])=>id));
 return {total:media.size,allowed:known.length,cached:entries.filter(e=>e.isFile()&&keys.has(e.name)).length,pending:pending.size,temporarilyFailed:[...failed].filter(([path,until])=>until>Date.now()&&keys.has(basename(path))).length};
}
export async function localMedia(url:string):Promise<Buffer>{
 if(!allowedMedia(url))throw Error('Источник изображения недоступен');
 const root=join(dir(),'images'),path=join(root,mediaKey(url));await mkdir(root,{recursive:true});
 try{const b=await readFile(path);if(imageType(b))return b}catch{}
 if((failed.get(path)||0)>Date.now())throw Error('Источник временно недоступен');
 if(!pending.has(path)&&pending.size>=12)throw Error('Очередь загрузки изображений занята');
 if(!pending.has(path))pending.set(path,(async()=>{
 const tmp=path+'.'+randomUUID()+'.tmp';try{await run('curl',['--fail','--silent','--show-error','--max-time','20','--max-filesize','10000000',url,'-o',tmp],{maxBuffer:1024*1024});
 const bytes=await readFile(tmp);if(!imageType(bytes))throw Error('Изображение недоступно');
 await rename(tmp,path);return bytes
 }finally{await unlink(tmp).catch(()=>{})}
 })().catch(e=>{if(failed.size>=1000)failed.clear();failed.set(path,Date.now()+60000);throw e}).finally(()=>{pending.delete(path)}));
 return pending.get(path)!
}
export function publicItem(i:Item){return {...i,image:i.image?'/api/media/'+mediaKey(i.image):null}}
export function publicCase(c:Case){return {...c,image:c.image?'/api/media/'+mediaKey(c.image):null}}
