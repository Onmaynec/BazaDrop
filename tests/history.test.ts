import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {Service} from '../server/service';
import {fixture} from './fixture';
import {mediaKey} from '../server/catalog';
import type {Item,Holding} from '../server/types';

test('Журнал: снимки, квитанция, идемпотентность, приватность и сохранность после перезапуска',async()=>{
 const root=await mkdtemp(join(tmpdir(),'baza-history-'));process.env.BAZA_DATA_DIR=root;
 const f=fixture(),url='https://community.akamai.steamstatic.com/economy/image/history-test';
 f.items[0].image=url;
 f.cases[0].drops=[{group:'a',variants:['a'],weight:100000}];
 let s:Service|undefined;
 try{
  s=await new Service().init(new PGlite(join(root,'db')),f);
  const user=await s.register('history-test','history-password-123'),other=await s.register('history-other','history-password-123');
  await s.credit(user.login,1000);
  // Запись формата до 0.4, без квитанции и списка исходных предметов.
  await s.log(s.db,user.id,'sell',10,{count:1});
  await s.db.exec('DROP TABLE history_media');
  await s.db.close();s=undefined;
  s=await new Service().init(new PGlite(join(root,'db')),f);
  const key='history-retry-00000001',payload={case:'case-test',quantity:2};
  const a=await s.act(user,'open',payload,key);assert.ok(a.receipt);
  const b=await s.act(user,'open',payload,key);assert.deepEqual(a,b);
  const r=a.receipt!;assert.equal(r.balanceBefore,1000);assert.equal(r.balanceAfter,800);assert.equal(r.kind,'open');
  assert.equal(r.priceMode,'reference');assert.ok('items' in a&&a.items);
  const held=a.items as Holding[];assert.equal(held.length,2);
  let event=await s.historyDetail(user.id,r.id);
  assert.equal(event.delta,-200);assert.deepEqual(event.details.receipt,r);assert.deepEqual(event.details.items,held);
  await assert.rejects(s.historyDetail(other.id,r.id),/Операция не найдена/);
  assert.equal((await s.history(other.id,{kind:'open'})).total,0);
  const page=await s.history(user.id,{kind:'open',limit:1});assert.equal(page.total,1);assert.equal(page.events[0].id,r.id);assert.ok(!('items' in page.events[0].details));assert.ok(page.kinds.includes('sell'));
  const sale=await s.act(user,'sell',{ids:held.map(h=>h.id)});
  assert.ok(sale.receipt&&'inputs' in sale);assert.equal(sale.receipt!.balanceBefore,800);assert.equal(sale.receipt!.balanceAfter,1000);
  assert.deepEqual((sale.inputs as Item[]).map(i=>i.id),['a','a']);
  assert.ok((await s.historyDetail(user.id,sale.receipt!.id)).details.inputs.every((i:Item)=>i.price===100&&i.priceOrigin==='market'));
  const sales=await s.history(user.id,{kind:'sell',limit:1});
  assert.equal(sales.total,2);const second=await s.history(user.id,{kind:'sell',limit:1,offset:1});assert.notEqual(sales.events[0].id,second.events[0].id);
  const legacy=await s.historyDetail(user.id,second.events[0].id);assert.deepEqual(legacy.details,{count:1});
  assert.equal((await s.history(user.id,{limit:999})).limit,50);
  await assert.rejects(s.history(user.id,{kind:['open','sell']}),/Некорректный тип/);
  // Удаление исходного предмета из нового справочника не переписывает историю.
  const next=fixture();next.items=next.items.filter(i=>i.id!=='a');next.priceCount=next.items.length;next.cases[0].drops=[{group:'b',variants:['b'],weight:100000}];
  await s.db.close();s=undefined;
  s=await new Service().init(new PGlite(join(root,'db')),next);
  assert.equal(s.media.get(mediaKey(url)),url);
  event=await s.historyDetail(user.id,r.id);assert.deepEqual(event.details.items,held);
  assert.deepEqual(await s.act(user,'open',payload,key),a);
  assert.equal((await s.state(user.id)).user.balance,1000);
  assert.equal((await s.state(user.id)).inventory.length,0);
 }finally{await s?.db.close();await rm(root,{recursive:true,force:true})}
});

test('Журнал: исходные снимки апгрейда, контракта и команды батла',async()=>{
 const root=await mkdtemp(join(tmpdir(),'baza-history-modes-'));process.env.BAZA_DATA_DIR=root;
 const s=await new Service().init(new PGlite(),fixture());
 try{
  const user=await s.register('history-modes','history-password-123');
  const holdings=await s.db.transaction(async tx=>Promise.all(Array.from({length:4},()=>s.grant(tx,user.id,'a'))));
  const upgrade=await s.act(user,'upgrade',{ids:[holdings[0].id],target:'d'});
  assert.ok('target' in upgrade&&upgrade.receipt);assert.equal(upgrade.target!.id,'d');assert.equal(upgrade.inputs!.length,1);
  assert.equal(upgrade.receipt!.balanceBefore,upgrade.receipt!.balanceAfter);
  const contract=await s.act(user,'contract',{ids:holdings.slice(1).map(h=>h.id)});
  assert.ok('min' in contract&&contract.receipt);assert.equal(contract.inputs!.length,3);
  assert.deepEqual((await s.historyDetail(user.id,contract.receipt!.id)).details.inputs,contract.inputs);
  await s.credit(user.login,1000);const battle=await s.act(user,'battle',{format:'2v2',cases:['case-test','case-test']});
  assert.ok('rounds' in battle&&battle.receipt);assert.equal(battle.rounds!.length,2);
  assert.equal(battle.scores!.length,4);assert.ok(battle.rounds!.every(r=>r.items.length===4&&r.items.every(i=>i.priceOrigin==='market')));
  const teams=[battle.scores![0]+battle.scores![1],battle.scores![2]+battle.scores![3]];
  assert.equal(teams[battle.winner!],Math.max(...teams));
  assert.equal(battle.receipt!.balanceBefore-battle.receipt!.balanceAfter,200);
  assert.deepEqual((await s.historyDetail(user.id,battle.receipt!.id)).details.rounds,battle.rounds);
 }finally{await s.db.close();await rm(root,{recursive:true,force:true})}
});
