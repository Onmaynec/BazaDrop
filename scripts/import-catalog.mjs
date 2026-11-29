import {mkdir,readFile,writeFile,rename,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
const run=promisify(execFile);
const dir=resolve(process.env.BAZA_DATA_DIR||'.local');
await mkdir(dir,{recursive:true});
const base='https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/';
const ru='https://raw.githubusercontent.com/vlad-khramykh/fork-ByMykel-CSGO-API/main/public/api/ru/';
const tokensBase='https://raw.githubusercontent.com/ByMykel/counter-strike-file-tracker/main/static/';
const categories={skins_not_grouped:'Скины',crates:'Контейнеры',stickers:'Наклейки',agents:'Агенты',keychains:'Брелоки',graffiti:'Граффити',music_kits:'Музыкальные наборы',patches:'Нашивки',collectibles:'Коллекционные предметы',keys:'Ключи',sticker_slabs:'Запечатанные наклейки',tools:'Инструменты',pets:'Питомцы',highlights:'Моменты',base_weapons:'Базовое оружие'};
const R={'rarity_common_weapon':'Ширпотреб','rarity_uncommon_weapon':'Промышленное качество','rarity_rare_weapon':'Армейское качество','rarity_mythical_weapon':'Запрещённое','rarity_legendary_weapon':'Засекреченное','rarity_ancient_weapon':'Тайное','rarity_ancient':'Экстраординарное','rarity_contraband_weapon':'Контрабандное'};
const wear={'Factory New':'Прямо с завода','Minimal Wear':'Немного поношенное','Field-Tested':'После полевых испытаний','Well-Worn':'Поношенное','Battle-Scarred':'Закалённое в боях'};
async function get(url,file,required=true){
 const path=join(dir,file),tmp=path+'.tmp';
 // One file per URL, atomic replacement and existing snapshot on a failed update.
 try{await run('curl',['--fail','--location','--silent','--show-error','--max-time','120','--retry','1','--compressed',url,'-o',tmp],{maxBuffer:1024*1024});const parsed=JSON.parse(await readFile(tmp,'utf8'));await rename(tmp,path);return parsed}
 catch(e){try{return JSON.parse(await readFile(path,'utf8'))}catch{if(required)throw Error('Не удалось загрузить '+url+': '+e.message);return null}}
}
const enTok=await get(tokensBase+'csgo_english.json','tokens-en.json',false),ruTok=await get(tokensBase+'csgo_russian.json','tokens-ru.json',false);
const translations=new Map();
const et=enTok?.lang?.Tokens||{},rt=Object.fromEntries(Object.entries(ruTok?.lang?.Tokens||{}).map(([k,v])=>[k.toLowerCase(),v]));
for(const [k,v] of Object.entries(et))if(typeof v==='string'&&typeof rt[k.toLowerCase()]==='string')translations.set(v,rt[k.toLowerCase()]);
let rawPrices=null;
try {
 const file=process.argv.find(x=>x.startsWith('--prices='));
 rawPrices=file?JSON.parse(await readFile(file.slice(9),'utf8')):await get('https://api.skinport.com/v1/items?app_id=730&currency=RUB','skinport-rub.json',false)
}catch(e){console.warn('Цены недоступны:',e.message)}
const priceMap=new Map((Array.isArray(rawPrices)?rawPrices:[]).filter(x=>x.currency==='RUB'&&Number.isFinite(x.median_price)&&x.median_price>0).map(x=>[x.market_hash_name,Math.round(x.median_price*100)]));
const items=[],crates=[]; let untranslated=0;
function tr(v){return translations.get(v)||v}
function localized(x,r,category){
 if(r?.name)return r.name;
 if(category==='skins_not_grouped'&&x.weapon){
  const weapon=tr(x.weapon.name),pattern=x.pattern?tr(x.pattern.name):'',w=x.wear?.name;
  return (x.stattrak?'StatTrak™ ':x.souvenir?'Сувенирный ':'')+(x.name.includes('★')?'★ ':'')+weapon+(pattern?' | '+pattern:'')+(w?' ('+(wear[w]||tr(w))+')':'')
 }
 const token=x.original?.item_name?.replace(/^#/,'').toLowerCase();
 return rt[token]||tr(x.name)
}
for(const [key,label] of Object.entries(categories)){
 const [english,russian]=await Promise.all([get(base+key+'.json','en-'+key+'.json',true),get(ru+key+'.json','ru-'+key+'.json',false)]);
 const rm=new Map((Array.isArray(russian)?russian:[]).map(x=>[x.id,x]));
 console.log(label+': '+english.length);
 for(const x of english){
  if(typeof x.id!=='string'||typeof x.name!=='string')continue;
  const r=rm.get(x.id),name=localized(x,r,key),hash=x.market_hash_name||x.name;
  if(name===x.name)untranslated++;
  const allowed=/^https:\/\/(?:community\.akamai\.steamstatic\.com|community\.cloudflare\.steamstatic\.com|steamcdn-a\.akamaihd\.net|cdn\.steamstatic\.com|raw\.githubusercontent\.com)\//.test(x.image||'');
  items.push({id:x.id,group:x.skin_id||x.id,name,english:x.name,market:hash,category:label,rarity:R[x.rarity?.id]||r?.rarity?.name||tr(x.rarity?.name||'Обычный'),rarityId:x.rarity?.id||'',color:x.rarity?.color||'#a9acb3',image:allowed?x.image:null,price:priceMap.get(hash)??null,wear:wear[x.wear?.name]||x.wear?.name||null,stattrak:!!x.stattrak,souvenir:!!x.souvenir,minFloat:x.min_float??null,maxFloat:x.max_float??null,paint:x.paint_index??null,legacy:!!x.legacy_model});
  if(key==='crates'&&x.type==='Case'){
   const contains=[...(x.contains||[]).map(y=>({group:y.id,rare:false,rarity:y.rarity?.id})),...(x.contains_rare||[]).map(y=>({group:y.id,rare:true,rarity:y.rarity?.id}))];
   crates.push({id:x.id,name,description:r?.description||'',image:x.image,price:priceMap.get(hash)??null,official:true,contains})
  }
 }
}
const variantGroups=new Map();for(const i of items){if(i.category!=='Скины'||i.souvenir)continue;const a=variantGroups.get(i.group)||[];a.push(i.id);variantGroups.set(i.group,a)}
const odds={rarity_rare_weapon:79923,rarity_mythical_weapon:15985,rarity_legendary_weapon:3197,rarity_ancient_weapon:639,rare:256};
const cases=crates.map(c=>{
 const tiers=new Map(),missing=[];
 for(const x of c.contains){const variants=variantGroups.get(x.group)||[];if(!variants.length){missing.push(x.group);continue}const key=x.rare?'rare':x.rarity;const a=tiers.get(key)||[];if(!a.some(y=>y.group===x.group))a.push({group:x.group,variants});tiers.set(key,a)}
 const drops=[...tiers].flatMap(([key,groups])=>groups.map(g=>({...g,weight:(odds[key]||0)/groups.length})));
 return {...c,drops,missing,complete:missing.length===0&&drops.length>0&&drops.every(d=>d.weight>0),price:c.price,active:true,probability:'Справочные вероятности редкостей; варианты качества и фазы равновероятны в локальной модели'}
});
const unique=[...new Map(items.map(x=>[x.id,x])).values()];
const snapshot={version:1,importedAt:new Date().toISOString(),source:'ByMykel/CSGO-API',priceSource:'Skinport, median_price, RUB',priceCount:unique.filter(x=>x.price!==null).length,untranslated,cases,items:unique};
const target=join(dir,'catalog.json');await writeFile(target+'.tmp',JSON.stringify(snapshot));await rename(target+'.tmp',target);
console.log('Импортировано: '+unique.length+' предметов, '+cases.length+' оружейных кейсов, '+snapshot.priceCount+' цен. Неполные кейсы: '+cases.filter(x=>!x.complete).length);
