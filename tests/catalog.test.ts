import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CatalogIndex,normalizeSearch,pagination} from '../server/catalog-query';
import {imageType,allowedMedia} from '../lib/media.mjs';
import {fixture} from './fixture';
import type {Item} from '../server/types';
const seed=fixture().items[0];
const items:Item[]=[
 {...seed,id:'a',group:'same',name:'АК-47 | Чёрный лёд',english:'AK-47 | Black Ice',market:'AK-47 | Black Ice (Factory New)',wear:'Прямо с завода',price:100},
 {...seed,id:'b',group:'same',name:'StatTrak™ АК-47 | Чёрный лёд',english:'StatTrak™ AK-47 | Black Ice',market:'StatTrak™ AK-47 | Black Ice (Field-Tested)',wear:'После полевых испытаний',stattrak:true,price:200},
 {...seed,id:'c',group:'same',name:'Сувенирный АК-47 | Чёрный лёд',english:'Souvenir AK-47 | Black Ice',wear:'Прямо с завода',souvenir:true,price:null},
 {...seed,id:'d',group:'other',name:'Наклейка | Альфа',english:'Sticker | Alpha',category:'Наклейки',rarity:'Обычное',price:500},
];
const index=new CatalogIndex(items);
const query=(q:Record<string,unknown>)=>index.query(q,i=>i.price);
test('Каталог: поиск по токенам на русском и английском с нормализацией ё и разделителей',()=>{
 assert.equal(normalizeSearch('  ЧЁРНЫЙ / ЛЁД  '),'черный лед');
 assert.equal(query({q:'лед ак-47'}).total,3);
 assert.equal(query({q:'ICE StatTrak'}).items[0].id,'b');
 assert.equal(query({q:'Factory New'}).items[0].id,'a');
});
test('Каталог: совместимые фильтры категории, редкости, износа и типа',()=>{
 assert.deepEqual(query({category:'Скины',rarity:'Тест',wear:'Прямо с завода',quality:'souvenir'}).items.map(i=>i.id),['c']);
 assert.deepEqual(query({wear:'none',quality:'normal'}).items.map(i=>i.id),['d']);
 assert.equal(query({category:'Наклейки',quality:'stattrak'}).total,0);
 assert.equal(query({}).categories.length,2);
 assert.equal(query({}).wears.length,2);
});
test('Каталог: неизвестные цены всегда последними; пагинация и границы',()=>{
 assert.deepEqual(query({sort:'price'}).items.map(i=>i.id),['a','b','d','c']);
 assert.deepEqual(query({sort:'price-desc'}).items.map(i=>i.id),['d','b','a','c']);
 assert.deepEqual(query({price:'no'}).items.map(i=>i.id),['c']);
 assert.deepEqual(query({price:'yes',min:150,sort:'price-desc',offset:1,limit:1}).items.map(i=>i.id),['b']);
 assert.deepEqual(pagination({offset:-1,limit:999}),{offset:0,limit:100});
 assert.deepEqual(pagination({offset:'Infinity',limit:'NaN'}),{offset:0,limit:32});
 assert.equal(query({offset:100}).items.length,0);
});
test('Каталог: полная группа вариантов без подмешивания другого предмета',()=>{
 assert.deepEqual(index.variants(items[0]).map(i=>i.id),['a','b','c']);
 assert.deepEqual(index.variants(items[3]).map(i=>i.id),['d']);
});
test('Изображения: точные сигнатуры и разрешённые HTTPS-источники',()=>{
 assert.equal(imageType(Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0])),'image/png');
 assert.equal(imageType(Buffer.from('RIFF0000WEBP')),'image/webp');
 assert.equal(imageType(Buffer.from('RIFF0000WAVE')),null);
 assert.equal(imageType(Buffer.from('GIF89a000000')),'image/gif');
 assert.equal(imageType(Buffer.from([255,216,255,0,0,0,0,0,0,0,0,0])),'image/jpeg');
 assert.equal(imageType(Buffer.alloc(12,137)),null);
 assert.equal(imageType(Buffer.from('<html>bad</html>')),null);
 assert.ok(allowedMedia('https://community.akamai.steamstatic.com/economy/image/test'));
 assert.ok(!allowedMedia('https://community.akamai.steamstatic.com.evil.invalid/image'));
 assert.ok(!allowedMedia('https://community.akamai.steamstatic.com:81/image'));
 assert.ok(!allowedMedia('http://community.akamai.steamstatic.com/image'));
});
