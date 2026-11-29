import type {Item} from './types';

export const normalizeSearch=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const compare=(a:string,b:string)=>a.localeCompare(b,'ru',{numeric:true});
const distinct=(values:string[])=>[...new Set(values.filter(Boolean))].sort(compare);
const quality=(i:Item)=>i.souvenir?'souvenir':i.stattrak?'stattrak':'normal';
const pageNumber=(value:unknown,fallback:number,min:number,max:number)=>{
 const n=Number(value);return Number.isFinite(n)&&value!==''?Math.min(max,Math.max(min,Math.floor(n))):fallback;
};
export function pagination(q:Record<string,unknown>){return {offset:pageNumber(q.offset,0,0,1_000_000),limit:pageNumber(q.limit,32,1,100)}}
export class CatalogIndex {
 private rows:{item:Item;search:string}[];
 private groups=new Map<string,Item[]>();
 readonly facets:{categories:string[];rarities:string[];wears:string[]};
 constructor(items:Item[]){
  this.rows=items.map(item=>({item,search:normalizeSearch([item.name,item.english,item.market,item.wear,item.rarity,item.stattrak?'StatTrak':'',item.souvenir?'Souvenir Сувенирный':''].join(' '))}));
  for(const i of items){const list=this.groups.get(i.group)||[];list.push(i);this.groups.set(i.group,list)}
  this.facets={categories:distinct(items.map(i=>i.category)),rarities:distinct(items.map(i=>i.rarity)),wears:distinct(items.map(i=>i.wear||''))};
 }
 variants(item:Item){return this.groups.get(item.group)||[item]}
 query(q:Record<string,unknown>,value:(i:Item)=>number|null){
  const terms=normalizeSearch(String(q.q||'').slice(0,100)).split(' ').filter(Boolean),{offset,limit}=pagination(q);
  const min=Number(q.min),minActive=Number.isFinite(min)&&min>0;
  const filtered=this.rows.filter(({item:i,search})=>
    (!q.category||i.category===q.category)&&(!q.rarity||i.rarity===q.rarity)&&
    (!q.wear||(q.wear==='none'?i.wear==null:i.wear===q.wear))&&
    (!q.quality||quality(i)===q.quality)&&terms.every(t=>search.includes(t)))
   .map(({item})=>({item,price:value(item)}))
   .filter(({price})=>(q.price!=='yes'||price!==null)&&(q.price!=='no'||price===null)&&(!minActive||(price!==null&&price>=min)));
  if(q.sort==='price'||q.sort==='price-desc')filtered.sort((a,b)=>{
   if(a.price===null||b.price===null)return a.price===b.price?0:a.price===null?1:-1;
   return q.sort==='price'?a.price-b.price:b.price-a.price;
  });
  if(q.sort==='name')filtered.sort((a,b)=>compare(a.item.name,b.item.name)||compare(a.item.id,b.item.id));
  return {total:filtered.length,items:filtered.slice(offset,offset+limit).map(({item,price})=>({...item,price})),...this.facets};
 }
}
