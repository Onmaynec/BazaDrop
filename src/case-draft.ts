import type {Case,Item} from '../server/types';
export interface DraftRow {id:string;item:Item|null;weight:string}
export const decimalInt=(value:string,places:number)=>{
 const clean=value.trim().replace(',','.');if(!new RegExp('^(?:[0-9]+(?:\\.[0-9]{0,'+places+'})?|\\.[0-9]{1,'+places+'})$').test(clean))return null;
 const [whole='',fraction='']=clean.split('.'),n=Number(whole||'0')*10**places+Number(fraction.padEnd(places,'0'));
 return Number.isSafeInteger(n)?n:null
};
export function draftFromCase(c:Case,available:{group:string;item:Item}[]){
 const items=new Map(available.map(d=>[d.group,d.item]));
 return c.drops.map(d=>({id:d.variants[0]||d.group,item:items.get(d.group)||null,weight:String(d.weight/1000)}))
}
export function validateDraft(name:string,description:string,price:string,rows:DraftRow[],cover:string|null){
 const errors:string[]=[],cents=decimalInt(price,2),weights=rows.map(d=>decimalInt(d.weight,3));
 const total=weights.reduce<number>((s,w)=>s+(w??0),0);
 if(!name.trim()||name.trim().length>80)errors.push('Название: от 1 до 80 символов.');
 if(description.length>500)errors.push('Описание: не более 500 символов.');
 if(cents===null||cents<1||cents>100_000_000_000)errors.push('Укажите положительную стоимость с точностью до копейки.');
 if(rows.length<2||rows.length>100)errors.push('Добавьте от 2 до 100 уникальных предметов.');
 if(new Set(rows.map(d=>d.id)).size!==rows.length)errors.push('Предметы в составе не должны повторяться.');
 if(rows.some(d=>!d.item))errors.push('В составе отсутствуют предметы — восстановите каталог или удалите эти строки.');
 if(weights.some(w=>w===null||w<1||w>100000))errors.push('Шанс каждой строки должен быть положительным, не более 100% и с точностью до 0,001%.');
 if(total!==100000)errors.push('Сумма шансов должна составлять ровно 100%.');
 if(cover&&!rows.some(d=>d.id===cover&&!!d.item))errors.push('Выберите обложку из доступных предметов состава.');
 return {errors,total,cents,weights,valid:!errors.length}
}
