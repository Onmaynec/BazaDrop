import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {PGlite} from '@electric-sql/pglite';
import {Service} from '../server/service';
import {fixture} from './fixture';
import type {Holding,Case,Item} from '../server/types';
import {defaultInventoryFilter,filterInventory,inventorySummary,inventoryFacets,reconcileSelection,selectVisible} from '../src/inventory-query';
import {decimalInt,draftFromCase,validateDraft} from '../src/case-draft';
const seed=fixture().items[0];
const holding=(id:string,item:Partial<Item>,created:string):Holding=>({id,item:{...seed,...item},created});
const entries=[
 holding('h1',{name:'Чёрный лёд',english:'Black Ice',price:100,priceOrigin:'market'},'2026-01-01T01:00:00Z'),
 holding('h2',{name:'StatTrak™ Чёрный лёд',english:'StatTrak™ Black Ice',price:300,stattrak:true,wear:'Прямо с завода',priceOrigin:'test'},'2026-01-02T01:00:00Z'),
 holding('h3',{name:'Наклейка',category:'Наклейки',price:null,priceOrigin:'unknown'},'2026-01-03T01:00:00Z'),
 holding('h4',{name:'Старый снимок',price:500},'2026-01-04T01:00:00Z'),
];
test('Инвентарь: совместные фильтры, старые снимки, сортировка и суммы',()=>{
 const query=(f:Partial<typeof defaultInventoryFilter>,selected:string[]=[])=>
  filterInventory(entries,{...defaultInventoryFilter,...f},selected).map(h=>h.id);
 assert.deepEqual(query({q:'лед',quality:'stattrak',origin:'test'}),['h2']);
 assert.deepEqual(query({q:'Black Ice',wear:'none'}),['h1']);
 assert.deepEqual(query({origin:'legacy'}),['h4']);
 assert.deepEqual(query({origin:'unknown',category:'Наклейки'}),['h3']);
 assert.deepEqual(query({sort:'price'}),['h1','h2','h4','h3']);
 assert.deepEqual(query({sort:'price-desc'}),['h4','h2','h1','h3']);
 assert.deepEqual(query({onlySelected:true},['h3','h1']),['h3','h1']);
 assert.deepEqual(inventorySummary(entries),{count:4,known:3,unknown:1,reference:100,test:300,legacy:500,knownValue:900});
 assert.deepEqual(inventoryFacets(entries).categories,['Наклейки','Скины']);
 assert.deepEqual(entries.map(h=>h.id),['h1','h2','h3','h4']);
});
test('Инвентарь: выбор экземпляров, лимиты, удалённые предметы и исключение неизвестных оценок',()=>{
 assert.deepEqual(reconcileSelection(entries,['h2','missing','h2','h3'],2),['h2','h3']);
 assert.deepEqual(selectVisible(entries,['h2'],[entries[0],entries[2],entries[3]],3,true),['h2','h1','h4']);
 assert.deepEqual(selectVisible(entries,['h2'],[entries[0],entries[2]],2),['h2','h1']);
 assert.deepEqual(selectVisible(entries,[],[entries[2]],10,true),[]);
});
test('Черновик: точные десятичные значения и обязательные ограничения',()=>{
 assert.equal(decimalInt('0,001',3),1);assert.equal(decimalInt('12.34',2),1234);assert.equal(decimalInt('1.2345',3),null);
 assert.equal(decimalInt('1e2',3),null);assert.equal(decimalInt('-1',2),null);
 const rows=[{id:'a',item:seed,weight:'33.333'},{id:'b',item:{...seed,id:'b'},weight:'66.667'}];
 assert.ok(validateDraft('Тест','','1.00',rows,'a').valid);
 assert.ok(!validateDraft('Тест','','1.001',rows,'a').valid);
 assert.ok(!validateDraft('Тест','','1.00',rows,'absent').valid);
 assert.ok(!validateDraft('Тест','','1.00',[rows[0],{...rows[1],weight:'66.668'}],null).valid);
});
test('Черновик: пропавший предмет не сдвигает веса оставшихся строк',()=>{
 const c:Case={...fixture().cases[0],official:false,drops:[{group:'a',variants:['a'],weight:25000},{group:'b',variants:['b'],weight:75000}]};
 const rows=draftFromCase(c,[{group:'b',item:fixture().items[1]}]);
 assert.deepEqual(rows.map(r=>[r.id,r.item?.id||null,r.weight]),[['a',null,'25'],['b','b','75']]);
 assert.ok(validateDraft('Тест','','1.00',rows,null).errors.some(e=>e.includes('отсутствуют')));
});
test('Владелец: диагностика, аудит с фильтрами, права доступа и проверка обложки',async()=>{
 const root=await mkdtemp(join(tmpdir(),'baza-workspace-'));process.env.BAZA_DATA_DIR=root;
 const f=fixture();f.items[1].price=null;f.priceCount--;
 const s=await new Service().init(new PGlite(),f);
 try{
  const owner=await s.register('workspace-owner','workspace-pass-123',true),user=await s.register('workspace-user','workspace-pass-123');
  await assert.rejects(s.diagnostics(user),/Только владелец/);
  await assert.rejects(s.audit(user,{}),/Только владелец/);
  const draft={name:'Черновик теста',price:100,active:false,drops:[{id:'a',weight:25000},{id:'b',weight:75000}]};
  await assert.rejects(s.saveCase(owner,{...draft,coverItem:'e'}),/Обложка/);
  const c=await s.saveCase(owner,{...draft,coverItem:'a'});assert.equal(c.coverItem,'a');assert.equal(c.active,false);
  await s.db.transaction(async tx=>{await s.grant(tx,user.id,'a');await s.grant(tx,user.id,'b')});
  await s.testMode(true,null);await s.testMode(false,null);
  await s.credit(user.login,1000);const open=await s.act(user,'open',{case:'case-test',quantity:1},'workspace-open-001');
  const d=await s.diagnostics(owner);assert.equal(d.version,'0.10.0');assert.equal(d.catalog.official,1);assert.equal(d.catalog.custom,1);assert.equal(d.catalog.drafts,1);assert.equal(d.database.inventory,3);assert.ok(d.database.unpriced>=1);assert.equal(d.database.requests,1);
  const page=await s.audit(owner,{uid:user.id,kind:'open',limit:1});
  assert.equal(page.total,1);assert.equal(page.events[0].login,user.login);assert.equal(page.events[0].id,open.receipt!.id);
  assert.ok(!('items' in page.events[0].details));
  assert.deepEqual((await s.auditDetail(owner,open.receipt!.id)).details,open);
  await assert.rejects(s.auditDetail(user,open.receipt!.id),/Только владелец/);
  assert.equal((await s.audit(owner,{uid:'system',kind:'test_prices'})).total,2);
  assert.equal((await s.audit(owner,{limit:100})).limit,50);
  await assert.rejects(s.audit(owner,{uid:['a','b']}),/Некорректный профиль/);
  const next=fixture();next.items=next.items.filter(i=>i.id!=='a');next.priceCount=next.items.length;next.cases[0].drops=[{group:'b',variants:['b'],weight:100000}];
  await s.reload(next);const after=await s.diagnostics(owner);
  assert.ok(after.database.absentFromCatalog>=1);assert.equal(after.catalog.incomplete,1);
  assert.equal(s.cases.get(c.id)?.drops[1].weight,75000);
  assert.equal((await s.admin(owner,true)).events.length,0);
 }finally{await s.db.close();await rm(root,{recursive:true,force:true})}
});
