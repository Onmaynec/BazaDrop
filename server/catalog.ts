import {readFile, mkdir,stat,writeFile,rename} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash,randomInt} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
import type {Catalog,Case,Item} from './types';
export const dir=()=>resolve(process.env.BAZA_DATA_DIR||'.local');
export async function loadCatalog():Promise<Catalog>{
 try { const c=JSON.parse(await readFile(join(dir(),'catalog.json'),'utf8'));if(c.version!==1||!Array.isArray(c.items)||!Array.isArray(c.cases))throw Error('Версия каталога');return c }
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {version:1,importedAt:'',priceSource:'Нет импорта',priceCount:0,items:[],cases:[],untranslated:0};throw e}
}
export function draw(c:Case,rand=(max:number)=>randomInt(max)):string{
 const weights=c.drops.map(d=>Math.max(1,Math.round(d.weight*1e6)));
 const total=weights.reduce((a,b)=>a+b,0);
 let n=rand(total); for(let i=0;i<weights.length;i++){n-=weights[i];if(n<0){const v=c.drops[i].variants;return v[rand(v.length)]}}
 throw Error('Неверная таблица выпадений')
}
export const mediaKey=(url:string)=>createHash('sha256').update(url).digest('hex');
export const allowedMedia=(url:string)=>{try{const u=new URL(url);return u.protocol==='https:'&&['community.akamai.steamstatic.com','community.cloudflare.steamstatic.com','steamcdn-a.akamaihd.net','cdn.steamstatic.com','raw.githubusercontent.com','steamcommunity-a.akamaihd.net'].includes(u.hostname)&&!u.username&&!u.password}catch{return false}};
const pending=new Map<string,Promise<Buffer>>();
export async function localMedia(url:string):Promise<Buffer>{
 if(!allowedMedia(url))throw Error('Источник изображения недоступен');
 const root=join(dir(),'images'),path=join(root,mediaKey(url));await mkdir(root,{recursive:true});
 try{return await readFile(path)}catch{}
 if(!pending.has(path))pending.set(path,(async()=>{
 const tmp=path+'.tmp';await run('curl',['--fail','--silent','--show-error','--max-time','20','--max-filesize','10000000',url,'-o',tmp],{maxBuffer:1024*1024});
 const bytes=await readFile(tmp);if(bytes.length>10_000_000||!(bytes[0]===0x89||bytes[0]===0xff||bytes.subarray(0,4).toString()==='RIFF'||bytes.subarray(0,3).toString()==='GIF'))throw Error('Изображение недоступно');
 await rename(tmp,path);return bytes
 })().finally(()=>pending.delete(path)));
 return pending.get(path)!
}
export function publicItem(i:Item){return {...i,image:i.image?'/api/media/'+mediaKey(i.image):null}}
export function publicCase(c:Case){return {...c,image:c.image?'/api/media/'+mediaKey(c.image):null}}
