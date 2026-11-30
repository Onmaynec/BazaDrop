import {mkdir,readFile,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {acquireLock,atomicWrite,snapshotCatalog} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {allowedMedia} from '../lib/media.mjs';
import {parsePrices,validPrices,mergePrices} from '../lib/prices.mjs';
import {loadSource,saveSourceReport} from '../lib/source-fetch.mjs';
import {BULK_CACHE,ORDERS_CACHE} from '../lib/bulk-prices.mjs';
import {STEAM_CACHE,readSteamQuotes,mergeSteamPrices} from '../lib/steam-prices.mjs';
const dir=resolve(process.env.BAZA_DATA_DIR||'.local');
await mkdir(dir,{recursive:true});
const release=await acquireLock(dir,'catalog');
const sourceDetails={};
try {
const base='https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/';
const ru='https://raw.githubusercontent.com/vlad-khramykh/fork-ByMykel-CSGO-API/main/public/api/ru/';
const tokensBase='https://raw.githubusercontent.com/ByMykel/counter-strike-file-tracker/main/static/';
const categories={skins_not_grouped:'Скины',crates:'Контейнеры',stickers:'Наклейки',agents:'Агенты',keychains:'Брелоки',graffiti:'Граффити',music_kits:'Музыкальные наборы',patches:'Нашивки',collectibles:'Коллекционные предметы',keys:'Ключи',sticker_slabs:'Запечатанные наклейки',tools:'Инструменты',pets:'Питомцы',highlights:'Моменты',base_weapons:'Базовое оружие'};
const R={'rarity_common_weapon':'Ширпотреб','rarity_uncommon_weapon':'Промышленное качество','rarity_rare_weapon':'Армейское качество','rarity_mythical_weapon':'Запрещённое','rarity_legendary_weapon':'Засекреченное','rarity_ancient_weapon':'Тайное','rarity_ancient':'Экстраординарное','rarity_contraband_weapon':'Контрабандное'};
const wear={'Factory New':'Прямо с завода','Minimal Wear':'Немного поношенное','Field-Tested':'После полевых испытаний','Well-Worn':'Поношенное','Battle-Scarred':'Закалённое в боях'};
const sourceStatus={};
const cachedOnly=process.argv.includes('--cached');
async function get(url,file,required=true,check=v=>Array.isArray(v)&&v.length>0){
 const result=await loadSource(dir,url,file,{required,check,cachedOnly,details:sourceDetails});
 sourceStatus[file]=sourceDetails[file].status;return result
}
const enTok=await get(tokensBase+'csgo_english.json','tokens-en.json',false,v=>!!v?.lang?.Tokens),ruTok=await get(tokensBase+'csgo_russian.json','tokens-ru.json',false,v=>!!v?.lang?.Tokens);
const translations=new Map();
const et=enTok?.lang?.Tokens||{},rt=Object.fromEntries(Object.entries(ruTok?.lang?.Tokens||{}).map(([k,v])=>[k.toLowerCase(),v]));
for(const [k,v] of Object.entries(et))if(typeof v==='string'&&typeof rt[k.toLowerCase()]==='string')translations.set(v,rt[k.toLowerCase()]);
let rawPrices=null,priceStatus='missing',priceAsOf=null;
const file=process.argv.find(x=>x.startsWith('--prices='));
if(file){
 const path=resolve(file.slice(9));rawPrices=JSON.parse(await readFile(path,'utf8'));
 if(!validPrices(rawPrices))throw Error('Переданный файл цен не содержит допустимых рублёвых медианных цен. Снимок не изменён.');
 priceStatus='file';priceAsOf=(await stat(path)).mtime.toISOString();sourceStatus['skinport-rub.json']='file';sourceDetails['skinport-rub.json']={status:'file',checkedAt:new Date().toISOString(),cachedAt:priceAsOf};
}
let previous=null,previousText=null;
try{previousText=await readFile(join(dir,'catalog.json'),'utf8');previous=JSON.parse(previousText);validateCatalog(previous)}catch{previous=null;previousText=null}
const items=[],crates=[];
function tr(v){return translations.get(v)||v}
function localized(x,r,category){
 if(r?.name)return {name:r.name,nameSource:'snapshot'};
 if(category==='skins_not_grouped'&&x.weapon){
  const weapon=tr(x.weapon.name),pattern=x.pattern?tr(x.pattern.name):'',w=x.wear?.name;
  const name=(x.stattrak?'StatTrak™ ':x.souvenir?'Сувенирный ':'')+(x.name.includes('★')?'★ ':'')+weapon+(pattern?' | '+pattern:'')+(w?' ('+(wear[w]||tr(w))+')':'');
  const complete=translations.has(x.weapon.name)&&(!x.pattern||translations.has(x.pattern.name))&&(!w||wear[w]||translations.has(w));
  return {name,nameSource:complete?'tokens':name===x.name?'original':'partial'}
 }
 const token=x.original?.item_name?.replace(/^#/,'').toLowerCase();
 const translated=rt[token]||translations.get(x.name);return {name:translated||x.name,nameSource:translated?'tokens':'original'}
}
for(const [key,label] of Object.entries(categories)){
 const [english,russian]=await Promise.all([get(base+key+'.json','en-'+key+'.json',key!=='base_weapons'),get(ru+key+'.json','ru-'+key+'.json',false)]);
 if(!english){console.warn('Категория временно недоступна: '+label);continue}
 const rm=new Map((Array.isArray(russian)?russian:[]).map(x=>[x.id,x]));
 console.log(label+': '+english.length);
 for(const x of english){
  if(typeof x.id!=='string'||typeof x.name!=='string')continue;
  const r=rm.get(x.id),{name,nameSource}=localized(x,r,key),hash=x.market_hash_name||x.name;
  const allowed=allowedMedia(x.image||'');
  items.push({id:x.id,group:x.skin_id||x.id,name,nameSource,english:x.name,market:hash,category:label,rarity:R[x.rarity?.id]||r?.rarity?.name||tr(x.rarity?.name||'Обычный'),rarityId:x.rarity?.id||'',color:x.rarity?.color||'#a9acb3',image:allowed?x.image:null,price:null,wear:wear[x.wear?.name]||x.wear?.name||null,stattrak:!!x.stattrak,souvenir:!!x.souvenir,minFloat:x.min_float??null,maxFloat:x.max_float??null,paint:x.paint_index??null,legacy:!!x.legacy_model});
  if(key==='crates'&&x.type==='Case'){
   const contains=[...(x.contains||[]).map(y=>({group:y.id,rare:false,rarity:y.rarity?.id})),...(x.contains_rare||[]).map(y=>({group:y.id,rare:true,rarity:y.rarity?.id}))];
   crates.push({id:x.id,name,description:r?.description||'',image:x.image,price:null,official:true,contains})
  }
 }
}
const variantGroups=new Map();for(const i of items){if(i.category!=='Скины'||i.souvenir)continue;const a=variantGroups.get(i.group)||[];if(!a.includes(i.id))a.push(i.id);variantGroups.set(i.group,a)}
const odds={rarity_rare_weapon:79923,rarity_mythical_weapon:15985,rarity_legendary_weapon:3197,rarity_ancient_weapon:639,rare:256};
const cases=crates.map(c=>{
 const tiers=new Map(),missing=[];
 for(const x of c.contains){const variants=variantGroups.get(x.group)||[];if(!variants.length){missing.push(x.group);continue}const key=x.rare?'rare':x.rarity;const a=tiers.get(key)||[];if(!a.some(y=>y.group===x.group))a.push({group:x.group,variants});tiers.set(key,a)}
 const drops=[...tiers].flatMap(([key,groups])=>groups.map(g=>({...g,weight:(odds[key]||0)/groups.length}))).filter(d=>d.weight>0);
 const complete=missing.length===0&&drops.length>0&&Math.abs(drops.reduce((s,d)=>s+d.weight,0)-100000)<0.01;
 return {...c,drops,missing,complete,price:c.price,active:true,probability:'Справочные вероятности редкостей; варианты качества и фазы равновероятны в локальной модели'}
});
const unique=[...new Map(items.map(x=>[x.id,x])).values()];
const nameSources={snapshot:0,tokens:0,partial:0,original:0};for(const i of unique)nameSources[i.nameSource]++;
const structural={version:1,importedAt:new Date().toISOString(),source:'ByMykel/CSGO-API',priceSource:'Skinport, median_price, RUB',sourceStatus,sourceDetails,untranslated:unique.filter(i=>i.name===i.english).length,nameSources,cases,items:unique};
let steamQuotes=new Map();
try{steamQuotes=readSteamQuotes(JSON.parse(await readFile(join(dir,STEAM_CACHE),'utf8')))}catch(e){if(e.code!=='ENOENT')console.warn('Кэш Steam недоступен:',e.message)}
let snapshot;
if(file){
 if((previous?.priceSource?.startsWith('Steam Community Market')||previous?.priceSource?.startsWith('Market.CSGO'))||steamQuotes.size)throw Error('Импорт Skinport не может перезаписать котировки Steam.');
 snapshot=mergePrices(structural,previous,parsePrices(rawPrices),priceStatus,priceAsOf,{requireMatch:true});
}else{
 snapshot=mergeSteamPrices(structural,previous,steamQuotes,'cached');
 for(const key of [BULK_CACHE,ORDERS_CACHE]){if(previous?.sourceStatus?.[key])snapshot.sourceStatus[key]=previous.sourceStatus[key];if(previous?.sourceDetails?.[key])snapshot.sourceDetails[key]=previous.sourceDetails[key]}
 if(steamQuotes.size){snapshot.sourceStatus[STEAM_CACHE]='cached';snapshot.sourceDetails[STEAM_CACHE]={status:'cached',checkedAt:new Date().toISOString(),cachedAt:snapshot.priceAsOf}}
}
const target=join(dir,'catalog.json');
const verified=validateCatalog(snapshot);
if(previous&&snapshot.items.length<previous.items.length*0.9)throw Error('Новый каталог потерял более 10% предметов. Старый снимок сохранён.');
if(previous&&[...new Set(previous.items.map(x=>x.category))].some(cat=>!snapshot.items.some(i=>i.category===cat)))throw Error('В новом снимке исчезла целая категория. Старый снимок сохранён.');
if(previous&&snapshot.cases.length<previous.cases.length)throw Error('В новом справочнике меньше оружейных кейсов. Старый снимок сохранён.');
if(previous&&previous.cases.some(k=>k.complete&&!snapshot.cases.some(n=>n.id===k.id&&n.complete)))throw Error('Ранее полный кейс исчез или стал неполным. Старый снимок сохранён.');
if(previousText)await snapshotCatalog(dir,previousText,{importedAt:previous.importedAt});
const text=JSON.stringify(snapshot);await snapshotCatalog(dir,text,{importedAt:snapshot.importedAt});await atomicWrite(target,text);
console.log('Импортировано:',verified,'; цены:',snapshot.priceStatus,snapshot.priceAsOf||'—');
if(!verified.prices)console.warn('Рыночные цены недоступны. Тестовые значения не импортируются.');
}finally{try{await saveSourceReport(dir,sourceDetails)}finally{await release()}}
