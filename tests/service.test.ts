import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Service} from '../server/service';
import {draw} from '../server/catalog';
import {fixture} from './fixture';
import type {User} from '../server/types';
let s:Service,user:User,owner:User,other:User,root:string;
before(async()=>{root=await mkdtemp(join(tmpdir(),'baza-test-'));process.env.BAZA_DATA_DIR=root;s=await new Service().init(new PGlite(),fixture());user=await s.register('tester','test-password-123');owner=await s.register('owner','test-password-123',true);other=await s.register('another','test-password-123')});
after(async()=>{await s.db.close();await rm(root,{recursive:true,force:true})});
test('Новый пользователь получает нулевой баланс, пароль и сессия проверяются',async()=>{
 assert.equal(user.balance,0);await assert.rejects(s.login(user.login,'bad-password'),/Неверный/);
 const auth=await s.login(user.login,'test-password-123');assert.equal((await s.auth(auth.token)).id,user.id);await s.logout(auth.token);await assert.rejects(s.auth(auth.token),/Войдите/);
 await assert.rejects(s.register('owner2','test-password-123',true),/Владелец уже существует/);
});
test('Операции с балансом транзакционны, недостаток средств не создаёт дроп',async()=>{
 await assert.rejects(s.act(user,'open',{case:'case-test',quantity:5}),/Недостаточно/);
 assert.equal((await s.state(user.id)).inventory.length,0);
 await s.credit(user.login,1000);
 const r=await s.act(user,'open',{case:'case-test',quantity:5});assert.ok(r&&'items' in r);assert.equal(r.items!.length,5);assert.equal((await s.state(user.id)).user.balance,500);
 await assert.rejects(s.act(user,'open',{case:'case-test',quantity:6}),/целое/);
});
test('Нельзя обменивать чужие предметы или дважды списывать один',async()=>{
 const h=(await s.state(user.id)).inventory[0];
 await assert.rejects(s.act(other,'sell',{ids:[h.id]}),/не принадлежит/);
 await assert.rejects(s.act(user,'sell',{ids:[h.id,h.id]}),/разных/);
 const before=(await s.state(user.id)).user.balance;
 await s.act(user,'sell',{ids:[h.id]});assert.equal((await s.state(user.id)).user.balance,before+h.item.price!);
 await assert.rejects(s.act(user,'sell',{ids:[h.id]}),/использован/);
});
test('Апгрейд расходует выбранный предмет и записывает шанс/результат',async()=>{
 const h=(await s.state(user.id)).inventory[0];const result=await s.act(user,'upgrade',{ids:[h.id],target:'d'});assert.ok(result&&'success' in result);assert.equal(typeof result.success,'boolean');assert.equal(typeof result.chance,'number');
 assert.ok(!(await s.state(user.id)).inventory.some(x=>x.id===h.id));
});
test('Контракт расходует три уникальных предмета, результат в диапазоне',async()=>{
 await s.credit(user.login,1000);await s.act(user,'open',{case:'case-test',quantity:5});
 const ids=(await s.state(user.id)).inventory.slice(0,3).map(x=>x.id);
 const result=await s.act(user,'contract',{ids});assert.ok(result&&'min' in result);assert.ok(result.item!.item.price!>=result.min!);assert.ok(result.item!.item.price!<=result.max!);
 assert.ok(!(await s.state(user.id)).inventory.some(x=>ids.includes(x.id)));
});
test('Все четыре формата кейс-батлов учитывают участников и раунды',async()=>{
 for(const [format,count] of [['1v1',2],['1v1v1',3],['1v1v1v1',4],['2v2',4]] as const){
 await s.credit(user.login,1000);const before=(await s.state(user.id)).user.balance;
 const r=await s.act(user,'battle',{format,cases:['case-test','case-test']});assert.ok(r&&'rounds' in r);assert.equal(r.rounds.length,2);assert.equal(r.scores.length,count);assert.equal((await s.state(user.id)).user.balance,before-200);
 }
});
test('Владелец редактирует свои кейсы, пользователи не могут, шансы проверяются',async()=>{
 const d={name:'Согласованный тест',price:100,active:false,drops:[{id:'a',weight:50000},{id:'b',weight:50000}]};
 await assert.rejects(s.saveCase(user,d),/Только владелец/);
 await assert.rejects(s.saveCase(owner,{...d,drops:[{id:'a',weight:1},{id:'b',weight:1}]}),/100%/);
 const c=await s.saveCase(owner,d);assert.equal(c.active,false);
 await assert.rejects(s.act(user,'open',{case:c.id,quantity:1}),/недоступен/);
 await assert.rejects(s.saveCase(owner,{...d,id:'case-test'}),/Оригинальные/);
 await s.saveCase(owner,{...d,id:c.id,active:true});assert.equal(s.cases.get(c.id)?.active,true);
});
test('Блокировка отзывает доступ и не затрагивает владельца',async()=>{
 const {token}=await s.login(other.login,'test-password-123');await s.block(owner,other.login,true);await assert.rejects(s.auth(token),/Войдите/);
 await assert.rejects(s.block(owner,owner.login,true),/Нельзя/);
});
test('Границы таблицы случайного выбора',()=>{const c=fixture().cases[0];assert.equal(draw(c,()=>0),'a');assert.equal(draw(c,max=>max-1),'b')});
test('Повтор запроса не списывает баланс и не повторяет дроп',async()=>{
 await s.credit(user.login,1000);const balance=(await s.state(user.id)).user.balance;
 const key='unique-replay-test-001',payload={case:'case-test',quantity:1};
 const [a,b]=await Promise.all([s.act(user,'open',payload,key),s.act(user,'open',payload,key)]);
 assert.deepEqual(a,b);assert.equal((await s.state(user.id)).user.balance,balance-100);
 await assert.rejects(s.act(user,'open',{...payload,quantity:2},key),/Идентификатор уже использован/);
});
test('Блокировка отзывает сессию навсегда, даже после разблокировки',async()=>{
 await s.block(owner,other.login,false);const {token}=await s.login(other.login,'test-password-123');
 await s.block(owner,other.login,true);await s.block(owner,other.login,false);await assert.rejects(s.auth(token),/Войдите/);
});
test('При смене режима цены снимки инвентаря не переоцениваются',async()=>{
 await s.testMode(true,owner.id);await s.credit(user.login,100000);
 const a=await s.act(user,'open',{case:'case-test',quantity:1});
 assert.ok(a&&'items' in a);const h=a.items![0];assert.equal(h.item.priceOrigin,'test');
 await s.testMode(false,owner.id);const existing=(await s.state(user.id)).inventory.find(x=>x.id===h.id);assert.equal(existing?.item.price,h.item.price);assert.equal(existing?.item.priceOrigin,'test');
});
test('Перечитывание каталога отключает авторский кейс с исчезнувшим предметом, инвентарь сохранён',async()=>{
 const c=await s.saveCase(owner,{name:'Согласованный тест на миграцию',price:100,active:true,drops:[{id:'a',weight:50000},{id:'d',weight:50000}]});
 const before=(await s.state(user.id)).inventory;
 const next=fixture();next.items=next.items.filter(x=>x.id!=='d');next.priceCount=next.items.length;
 await s.reload(next);assert.equal(s.cases.get(c.id)?.complete,false);await assert.rejects(s.act(user,'open',{case:c.id,quantity:1}),/недоступен/);
 assert.deepEqual((await s.state(user.id)).inventory,before);await s.reload(fixture());assert.equal(s.cases.get(c.id)?.complete,true);
});
