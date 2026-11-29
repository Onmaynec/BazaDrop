import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomInt} from 'node:crypto';
import {ImageCache,mediaKey} from '../lib/image-cache.mjs';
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
export {mediaKey};
export {allowedMedia} from '../lib/media.mjs';
let cache:ImageCache|undefined,cacheRoot='';
const currentCache=()=>{const root=dir();if(!cache||cacheRoot!==root){cacheRoot=root;cache=new ImageCache(root)}return cache};
export const mediaStatus=(media:Map<string,string>)=>currentCache().status(media);
export const localMedia=(url:string)=>currentCache().get(url);
export function publicItem(i:Item){return {...i,image:i.image?'/api/media/'+mediaKey(i.image):null}}
export function publicCase(c:Case){return {...c,image:c.image?'/api/media/'+mediaKey(c.image):null}}
