import type {Catalog, Item} from '../server/types';
export function fixture():Catalog {
 const item=(id:string,price:number):Item=>({id,group:id,name:'Тест '+id,english:'Test '+id,market:'Test '+id,category:'Скины',rarity:'Тест',rarityId:'rarity_rare_weapon',color:'#4b69ff',image:null,price,wear:null,stattrak:false,souvenir:false,minFloat:null,maxFloat:null,paint:null,legacy:false});
 return {version:1,importedAt:'2026-01-01T00:00:00Z',priceSource:'Тестовый набор',priceCount:5,untranslated:0,items:[item('a',100),item('b',500),item('e',300),item('c',1000),item('d',2000)],cases:[{id:'case-test',name:'Тестовый кейс',description:'Только для тестов',image:null,price:100,official:true,complete:true,active:true,probability:'Тест',drops:[{group:'a',variants:['a'],weight:50000},{group:'b',variants:['b'],weight:50000}]}]};
}
