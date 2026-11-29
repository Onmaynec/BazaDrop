import {useCallback,useEffect,useState} from 'react';

export const routes=['home','cases','upgrade','contract','battle','catalog','inventory','profile','history','admin'] as const;
export type Route=typeof routes[number];
const allowed=new Set<string>(routes);
export function routeFromLocation(path:string,hash:string):Route{
 if(path==='/admin'||path==='/admin/')return 'admin';
 if(path!=='/')return 'home';
 const name=hash.startsWith('#')?hash.slice(1):hash;
 return allowed.has(name)?name as Route:'home'
}
export function routeHref(route:Route){return route==='home'?'/':route==='admin'?'/admin':'/#'+route}
export function useNavigation(){
 const current=()=>routeFromLocation(location.pathname,location.hash);
 const [page,setPage]=useState<Route>(current);
 useEffect(()=>{
  const read=()=>{const route=current(),href=routeHref(route);if(location.pathname+location.search+location.hash!==href)history.replaceState(null,'',href);setPage(route)};
  read();window.addEventListener('hashchange',read);window.addEventListener('popstate',read);
  return()=>{window.removeEventListener('hashchange',read);window.removeEventListener('popstate',read)}
 },[]);
 const navigate=useCallback((name:string)=>{
  const route=allowed.has(name)?name as Route:'home',href=routeHref(route);
  if(location.pathname+location.search+location.hash!==href)history.pushState(null,'',href);
  setPage(route)
 },[]);
 return {page,navigate}
}
export function readSession(key:string){try{return sessionStorage.getItem(key)}catch{return null}}
export function writeSession(key:string,value:string){try{sessionStorage.setItem(key,value);return sessionStorage.getItem(key)===value}catch{return false}}
export function removeSession(key:string){try{sessionStorage.removeItem(key)}catch{}}

export type FilterRoute='catalog'|'upgrade'|'admin';
export type Filters={query:string;category:string;rarity:string;wear:string;quality:string;sort:string;offset:number;priced:boolean};
export const emptyFilters:Filters={query:'',category:'',rarity:'',wear:'',quality:'',sort:'',offset:0,priced:false};
export type PublicView={filters:Record<FilterRoute,Filters>;caseSearch:string;caseFilter:string;battleCases:string[];battleFormat:string};
const stringValue=(v:unknown,max=120)=>typeof v==='string'?v.slice(0,max):'';
const choice=(v:unknown,options:string[],fallback:string)=>typeof v==='string'&&options.includes(v)?v:fallback;
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
function safeFilters(v:unknown):Filters{
 const x=record(v);
 return {query:stringValue(x.query),category:stringValue(x.category),rarity:stringValue(x.rarity),wear:stringValue(x.wear),quality:choice(x.quality,['','normal','stattrak','souvenir'],''),
  sort:choice(x.sort,['','name','price','price-desc'],''),priced:x.priced===true,offset:typeof x.offset==='number'&&Number.isSafeInteger(x.offset)&&x.offset>=0&&x.offset<=1_000_000?Math.floor(x.offset/40)*40:0}
}
export function parsePublicView(raw:string|null):PublicView{
 let v:unknown;try{v=raw?JSON.parse(raw):null}catch{v=null}
 const x=record(v),f=record(x.filters);
 return {filters:{catalog:safeFilters(f.catalog),upgrade:safeFilters(f.upgrade),admin:safeFilters(f.admin)},caseSearch:stringValue(x.caseSearch),caseFilter:choice(x.caseFilter,['all','official','custom'],'all'),
  battleCases:Array.isArray(x.battleCases)?x.battleCases.filter((id):id is string=>typeof id==='string'&&id.length>0&&id.length<=180).slice(0,5):[],
  battleFormat:choice(x.battleFormat,['1v1','1v1v1','1v1v1v1','2v2'],'1v1')}
}
const viewKey='bd-public-view-v1';
export function usePublicView(){
 const [view,setView]=useState(()=>parsePublicView(readSession(viewKey)));
 useEffect(()=>{writeSession(viewKey,JSON.stringify(view))},[view]);
 return [view,setView] as const
}
