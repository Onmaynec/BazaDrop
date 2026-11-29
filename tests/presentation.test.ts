import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Holding,OperationReceipt,Item} from '../server/types';
import {fixture} from './fixture';
import {battleQuote,caseQuote,contractQuote,moveRound,roundTotals,resultFrames,upgradeQuote,type ResultData} from '../src/mode-model';

const c=fixture();
const item=(price:number|null,id='sample'):Item=>({...c.items[0],price,id});
const h=(price:number|null,id='held'):Holding=>({id,item:item(price,id),created:'2026-01-01T00:00:00Z'});
const receipt=(kind:OperationReceipt['kind']):OperationReceipt=>({id:'server-result',kind,created:'2026-01-01T00:00:00Z',balanceBefore:10000,balanceAfter:9900,priceMode:'test'});
test('Параметры открытия: количество, общая цена, неполный кейс, баланс',()=>{
 assert.deepEqual(caseQuote(c.cases[0],5,500),{total:500,reason:'',ready:true});
 assert.equal(caseQuote(c.cases[0],5,499).ready,false);
 assert.equal(caseQuote(c.cases[0],6).ready,false);
 assert.equal(caseQuote({...c.cases[0],complete:false},1).ready,false);
 assert.equal(caseQuote({...c.cases[0],price:null},1).total,null);
});
test('Предпросмотр апгрейда: точность серверной модели и границы',()=>{
 assert.deepEqual(upgradeQuote([h(1)],item(3)),{total:1,price:3,chance:33.33,reason:'',ready:true});
 assert.equal(upgradeQuote([h(999)],item(1000)).chance,95);
 assert.equal(upgradeQuote([h(1)],item(10001)).ready,false);
 assert.equal(upgradeQuote([h(200)],item(200)).ready,false);
 assert.equal(upgradeQuote([h(null)],item(1000)).total,null);
 assert.equal(upgradeQuote([],null).ready,false);
});
test('Контракт: целые копейки, 3–10 экземпляров и неизвестная цена',()=>{
 assert.deepEqual(contractQuote([h(101,'1'),h(101,'2'),h(101,'3')]),{total:303,min:151,max:454,reason:'',ready:true});
 assert.equal(contractQuote([h(1),h(2)]).ready,false);
 assert.equal(contractQuote([h(null),h(1),h(2)]).min,null);
 assert.equal(contractQuote(Array.from({length:11},(_,i)=>h(1,String(i)))).ready,false);
});
test('Батл: порядок, повторные кейсы, отсутствующие цены и недостаток баланса',()=>{
 const a=c.cases[0],b={...a,id:'b',price:200};
 const ids=[a.id,b.id,a.id];
 assert.equal(battleQuote(ids,[a,b],400).total,400);
 assert.equal(battleQuote(ids,[a,b],399).ready,false);
 assert.equal(battleQuote(ids,[a]).total,null);
 assert.equal(battleQuote([a.id,b.id],[a,{...b,active:false}]).ready,false);
 assert.deepEqual(moveRound(ids,1,0),[b.id,a.id,a.id]);
 assert.deepEqual(ids,[a.id,b.id,a.id]);
 assert.equal(moveRound(ids,0,-1),ids);
});
test('Кадры открытия и контракта содержат только сохранённые экземпляры, архив не проигрывается',()=>{
 const data:ResultData={kind:'open',receipt:receipt('open'),case:'Кейс',items:[h(100,'x'),h(200,'y'),h(null,'z')]};
 assert.deepEqual(resultFrames(data).map(f=>f.entries[0].item.id),['x','y','z']);
 assert.equal(resultFrames({...data,receipt:undefined}).length,0);
 assert.equal(resultFrames({...data,event:{id:'archive',kind:'open',delta:0,created:'',details:{}}}).length,0);
 const contract:ResultData={kind:'contract',receipt:receipt('contract'),inputs:[item(100),item(100),item(100)],item:h(150,'result')};
 assert.equal(resultFrames(contract)[0].entries[0].item.id,'result');
 assert.deepEqual(resultFrames({kind:'sell',receipt:receipt('sell'),items:[h(100)]}),[]);
});
test('Апгрейд: неудача не превращает цель в полученный предмет',()=>{
 const data:ResultData={kind:'upgrade',receipt:receipt('upgrade'),target:item(300),success:false,chance:33.33,roll:42.1,item:null};
 const frame=resultFrames(data)[0];
 assert.equal(frame.title,'Апгрейд: неудача');assert.equal(frame.outcome,'Новый предмет не получен');
 assert.equal(frame.entries[0].label,'Выбранная цель');
 assert.equal(frame.roll,42.1);assert.equal(frame.chance,33.33);
});
test('Батл: накопленные суммы настоящих раундов, неизвестная оценка не равна нулю',()=>{
 const rounds=[{case:'Первый',items:[item(100,'a'),item(200,'b'),item(300,'c'),item(400,'d')]},{case:'Второй',items:[item(150,'e'),item(250,'f'),item(null,'g'),item(450,'h')]}];
 assert.deepEqual(roundTotals(rounds,0,4),[100,200,300,400]);
 assert.deepEqual(roundTotals(rounds,1,4),[250,450,null,850]);
 const data:ResultData={kind:'battle',receipt:receipt('battle'),format:'2v2',rounds,scores:[250,450,0,850],winner:1};
 const frames=resultFrames(data);
 assert.equal(frames.length,2);assert.equal(frames[1].entries[3].total,850);
 assert.equal(frames[1].entries[2].total,null);
 assert.equal(frames[1].entries[2].label,'Бот 2 · команда 2');
 assert.equal(frames[1].entries[0].item.id,'e');
 assert.equal(data.winner,1);
});
