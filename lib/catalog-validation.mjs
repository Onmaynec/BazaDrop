const safeText=(v)=>typeof v==='string'&&v.length>0;
const price=(v)=>v===null||(Number.isSafeInteger(v)&&v>0&&v<=100_000_000_000);
export function validateCatalog(c,{allowEmpty=false}={}){
 if(!c||c.version!==1||!Array.isArray(c.items)||!Array.isArray(c.cases))throw Error('Неподдерживаемая структура каталога');
 if(!allowEmpty&&(!c.items.length||!c.cases.length))throw Error('Пустой каталог не может заменить рабочий снимок');
 const ids=new Set;let prices=0;
 for(const i of c.items){
  if(!i||!safeText(i.id)||ids.has(i.id)||!safeText(i.name)||!safeText(i.english)||!safeText(i.category)||!price(i.price))throw Error('Недопустимая или повторяющаяся запись предмета: '+(i?.id||'?'));
  ids.add(i.id);if(i.price!==null)prices++;
 }
 if(c.priceCount!==prices)throw Error('Число цен не соответствует каталогу');
 const caseIds=new Set;
 for(const k of c.cases){
  if(!k||!safeText(k.id)||caseIds.has(k.id)||!safeText(k.name)||!price(k.price)||!Array.isArray(k.drops)||typeof k.complete!=='boolean')throw Error('Недопустимый кейс: '+(k?.id||'?'));
  caseIds.add(k.id);
  const groups=new Set;let weight=0;
  for(const d of k.drops){
   if(!safeText(d.group)||groups.has(d.group)||!Number.isFinite(d.weight)||d.weight<=0||!Array.isArray(d.variants)||!d.variants.length||new Set(d.variants).size!==d.variants.length||d.variants.some(x=>!ids.has(x)))throw Error('Некорректный состав кейса: '+k.id);
   groups.add(d.group);weight+=d.weight;
  }
  if(k.complete&&(!k.drops.length||Math.abs(weight-100000)>0.01||k.missing?.length))throw Error('Неверная сумма шансов кейса: '+k.id);
 }
 return {items:ids.size,cases:caseIds.size,prices,incomplete:c.cases.filter(x=>!x.complete).length};
}
