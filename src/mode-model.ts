import type {Case,Holding,Item,OperationReceipt,Event} from '../server/types';

export const battleFormats=[
 {id:'1v1',label:'1 × 1',participants:2,teams:false},
 {id:'1v1v1',label:'1 × 1 × 1',participants:3,teams:false},
 {id:'1v1v1v1',label:'1 × 1 × 1 × 1',participants:4,teams:false},
 {id:'2v2',label:'2 × 2',participants:4,teams:true}
] as const;
export const playerLabel=(index:number)=>index===0?'Ты':'Бот '+index;
export const rub=(n:number|null|undefined)=>typeof n==='number'&&Number.isFinite(n)?money.format(n/100)+' ₽':'Нет цены';
const money=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
export function selectionValue(holdings:Holding[]):number|null{
 if(holdings.some(h=>h.item.price===null))return null;
 return holdings.reduce((sum,h)=>sum+(h.item.price??0),0)
}
export function upgradeQuote(holds:Holding[],target:Item|null){
 const total=selectionValue(holds),price=target?.price??null;
 let reason='';
 if(!holds.length)reason='Выбери исходные предметы.';
 else if(holds.length>5)reason='Допустимо не более пяти предметов.';
 else if(total===null||total<=0)reason='Все исходные предметы должны иметь оценку.';
 else if(!target)reason='Выбери целевой предмет.';
 else if(price===null||price<=total)reason='Цена цели должна быть выше суммы исходных предметов.';
 // В точности соответствует целочисленной модели сервера: шаг 0,01 п.п.
 const points=reason?0:Math.min(9500,Math.floor(total!*10000/price!));
 if(!reason&&points<1)reason='Вероятность слишком мала для локальной модели.';
 return {total,price,chance:points/100,reason,ready:!reason}
}
export function contractQuote(holds:Holding[]){
 const total=selectionValue(holds);
 const reason=holds.length<3?'Выбери ещё '+(3-holds.length)+' предмет(а) для контракта.':holds.length>10?'Допустимо не более десяти предметов.':total===null?'У каждого предмета должна быть оценка.':'';
 return {total,min:total===null?null:Math.floor(total/2),max:total===null?null:Math.floor(total*1.5),reason,ready:!reason}
}
export function caseQuote(c:Case|undefined,count:number,balance?:number){
 const total=c?.price!=null&&Number.isInteger(count)&&count>=1&&count<=5?c.price*count:null;
 const reason=!c||!c.active||!c.complete?'Кейс недоступен: проверь состав и статус.':total===null?'Нет справочной стоимости или выбрано неверное количество.':balance!==undefined&&balance<total?'Недостаточно тестового баланса.':'';
 return {total,reason,ready:!reason}
}
export function battleQuote(ids:string[],cases:Case[],balance?:number){
 const map=new Map(cases.map(c=>[c.id,c])),rounds=ids.map(id=>map.get(id));
 const total=rounds.some(c=>c?.price==null)?null:rounds.reduce((sum,c)=>sum+c!.price!,0);
 const reason=!ids.length?'Добавь хотя бы один раунд.':ids.length>5?'Допустимо не более пяти раундов.':rounds.some(c=>!c?.complete||!c.active||c.price===null||(c.totalVariants!==undefined&&c.pricedVariants!==c.totalVariants))?'В последовательности есть недоступный кейс. Убери его или обнови каталог.':balance!==undefined&&total!==null&&balance<total?'Недостаточно тестового баланса.':'';
 return {rounds,total,reason,ready:!reason}
}
export function moveRound<T>(rounds:T[],from:number,to:number):T[]{
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||from>=rounds.length||to<0||to>=rounds.length||from===to)return rounds;
 const copy=rounds.slice();const [entry]=copy.splice(from,1);copy.splice(to,0,entry);return copy
}

export type ResultData={kind:string;reelItems?:Item[];receipt?:OperationReceipt;event?:Event;case?:string;quantity?:number;unitPrice?:number|null;items?:Holding[];item?:Holding|null;inputs?:Item[];target?:Item;success?:boolean;chance?:number;roll?:number;min?:number;max?:number;amount?:number;count?:number;format?:string;scores?:number[];rounds?:{case:string;price?:number|null;items:Item[]}[];winner?:number;active?:boolean;enabled?:boolean;blocked?:boolean;login?:string};
export type Round=NonNullable<ResultData['rounds']>[number];
export function roundTotals(rounds:Round[],last:number,participants:number):(number|null)[]{
 return Array.from({length:participants},(_,i)=>{
  const values=rounds.slice(0,last+1).map(r=>r.items[i]?.price);
  return values.some(p=>p==null)?null:values.reduce<number>((sum,p)=>sum+p!,0)
 })
}
export type Frame={kind:'open'|'upgrade'|'contract'|'battle';title:string;subtitle:string;entries:{item:Item;label:string;total?:number|null}[];outcome?:string;chance?:number;roll?:number};
export function resultFrames(data:ResultData):Frame[]{
 // Просмотр генерируется только из уже полученной серверной квитанции. Никаких случайных кадров.
 if(!data.receipt||data.event)return [];
 switch(data.receipt.kind){
  case 'open':return (data.items||[]).slice(0,5).map((h,i)=>({kind:'open',title:'Полученный предмет '+(i+1),subtitle:data.case||'Открытие кейса',entries:[{item:h.item,label:'Экземпляр '+(i+1)}]}));
  case 'upgrade':return data.target&&typeof data.success==='boolean'?[{kind:'upgrade',title:data.success?'Апгрейд: успех':'Апгрейд: неудача',subtitle:'Зафиксированный результат симуляции',entries:[{item:data.target,label:'Выбранная цель'}],outcome:data.success?'Предмет получен':'Новый предмет не получен',chance:data.chance,roll:data.roll}]:[];
  case 'contract':return data.item?[{kind:'contract',title:'Результат контракта',subtitle:'Использовано предметов: '+(data.inputs?.length||0),entries:[{item:data.item.item,label:'Полученный экземпляр'}]}]:[];
  case 'battle':return (data.rounds||[]).slice(0,5).map((r,i)=>{
   const totals=roundTotals(data.rounds!,i,r.items.length);
   return {kind:'battle',title:'Раунд '+(i+1),subtitle:r.case,entries:r.items.map((item,n)=>({item,label:playerLabel(n)+(data.format==='2v2'?' · команда '+(n<2?1:2):''),total:totals[n]}))}
  });
  default:return [];
 }
}
