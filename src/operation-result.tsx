import React,{useEffect,useState} from 'react';
import {Picture} from './item-inspector';
import type {Event,Holding,Item,OperationReceipt,HistoryPage} from '../server/types';

export const operationLabels:Record<string,string>={open:'Открытие кейса',sell:'Обмен на тестовый баланс',upgrade:'Апгрейд',contract:'Контракт',battle:'Кейс-батл',admin_balance:'Корректировка баланса',register:'Регистрация',owner_created:'Создание владельца',case_saved:'Сохранение кейса',test_prices:'Тестовые цены',user_block:'Изменение блокировки'};
const currency=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
const rub=(n?:number|null)=>typeof n==='number'&&Number.isFinite(n)?currency.format(n/100)+' ₽':'Нет данных';
const signed=(n:number)=>(n>0?'+':'')+rub(n);
const date=(v:string)=>new Date(v).toLocaleString('ru-RU');
const player=(i:number)=>i===0?'Ты':'Бот '+i;
type ResultData={kind:string;receipt?:OperationReceipt;event?:Event;case?:string;quantity?:number;unitPrice?:number|null;items?:Holding[];item?:Holding|null;inputs?:Item[];target?:Item;success?:boolean;chance?:number;roll?:number;min?:number;max?:number;amount?:number;count?:number;format?:string;scores?:number[];rounds?:{case:string;price?:number|null;items:Item[]}[];winner?:number;active?:boolean;enabled?:boolean;blocked?:boolean;login?:string};
function Value({label,value}:{label:string;value:React.ReactNode}){return <div className="receipt-value"><small>{label}</small><strong>{value}</strong></div>}
function SnapshotCard({item,caption}:{item:Item;caption?:string}){
 return <article className="snapshot-card" style={{'--rarity':/^#[0-9a-f]{6}$/i.test(item.color)?item.color:'#9298a2'} as React.CSSProperties}>
  {caption&&<div className="snapshot-caption">{caption}</div>}
  <Picture src={item.image} alt={item.name}/><div className="snapshot-copy"><small style={{color:item.color}}>{item.rarity}</small><b>{item.name}</b><strong>{item.price===null?'Нет оценки':rub(item.price)}</strong>
  {item.priceOrigin&&<small>{item.priceOrigin==='test'?'Тестовая оценка':item.priceOrigin==='market'?'Справочный снимок':'Без оценки'}</small>}</div>
 </article>;
}
function Snapshots({title,items,animate=false}:{title:string;items:Item[];animate?:boolean}){
 return items.length?<section className="result-section"><div className="section-title"><h3>{title}</h3><small>{items.length} шт.</small></div><div className={'snapshot-grid '+(animate?'result-entrance':'')}>{items.map((i,n)=><div key={i.id+':'+n} style={{'--entry-delay':Math.min(n,4)*35+'ms'} as React.CSSProperties}><SnapshotCard item={i}/></div>)}</div></section>:null;
}
function BattleReport({data}:{data:ResultData}){
 const [round,setRound]=useState(0);
 const scores=data.scores||[],rounds=data.rounds||[],team=data.format==='2v2',winner=data.winner;
 const groups=team?[[0,1],[2,3]]:scores.map((_,i)=>[i]);
 const selected=rounds[Math.min(round,Math.max(0,rounds.length-1))];
 return <section className="result-section">
  <div className="section-title"><h3>Сводка батла · {data.format}</h3><small>{rounds.length} раундов</small></div>
  <div className="battle-scoreboard">{groups.map((indices,i)=><div className={'score-team '+(winner===i?'score-winner':'')} key={i}><div className="score-title"><b>{team?(i===0?'Твоя команда':'Команда ботов'):player(i)}</b>{winner===i&&<span className="score-label">Победитель</span>}</div>
    {indices.map(n=><div key={n} className="score-participant"><span>{player(n)}</span><b>{rub(scores[n])}</b></div>)}
    {team&&<div className="score-participant score-total"><span>Сумма команды</span><b>{rub(indices.reduce((s,n)=>s+(scores[n]||0),0))}</b></div>}</div>)}</div>
  {rounds.length>0&&<><div className="section-title"><h3>Результаты раундов</h3></div><div className="round-nav" role="group" aria-label="Раунды">{rounds.map((_,i)=><button className={'chip '+(round===i?'active':'')} key={i} aria-pressed={round===i} onClick={()=>setRound(i)}>Раунд {i+1}</button>)}</div>
    {selected&&<div className="round-report"><div className="section-title"><h3>{selected.case}</h3>{selected.price!=null&&<small>{rub(selected.price)}</small>}</div><div className="snapshot-grid">{selected.items.map((item,i)=><SnapshotCard key={i} item={item} caption={player(i)+(team?' / команда '+(i<2?1:2):'')}/>)}</div></div>}</>}
 </section>
}
export function OperationResult({data,animate=false}:{data:ResultData;animate?:boolean}){
 const {receipt,event}=data,kind=receipt?.kind||event?.kind||data.kind;
 const received=(data.items||(data.item?[data.item]:[])).map(h=>h.item);
 const action=['open','sell','upgrade','contract','battle'].includes(kind);
 return <div className="operation-report">
  <div className="receipt-header"><div><div className="eyebrow">BAZA DROP / ЛОКАЛЬНЫЙ ЖУРНАЛ</div><h2>{operationLabels[kind]||kind}</h2><p>{receipt||event?'Запись сохранена в базе':'Результат получен от сервера'}</p></div><span className="tag receipt-tag">{receipt?.priceMode==='test'?'ТЕСТОВЫЙ РЕЖИМ':receipt?'СПРАВОЧНЫЙ РЕЖИМ':'АРХИВ'}</span></div>
  {(receipt||event)&&<section className="receipt-metadata"><div className="receipt-id"><span>Идентификатор</span><code>{receipt?.id||event?.id}</code><span>{date(receipt?.created||event!.created)}</span></div>
   <div className="receipt-grid">{receipt&&<><Value label="Баланс до" value={rub(receipt.balanceBefore)}/><Value label="Баланс после" value={rub(receipt.balanceAfter)}/></>}<Value label="Изменение баланса" value={signed(receipt?receipt.balanceAfter-receipt.balanceBefore:event!.delta)}/></div>
   {!receipt&&action&&<p className="notice">Архивная запись предыдущей версии. Часть подробностей могла не сохраняться.</p>}</section>}
  {kind==='open'&&<div className="receipt-grid"><Value label="Кейс" value={data.case||'—'}/><Value label="Количество" value={data.quantity??received.length}/>{data.unitPrice!=null&&<Value label="Цена одного кейса" value={rub(data.unitPrice)}/>}</div>}
  {kind==='sell'&&<div className="receipt-grid"><Value label="Зачислено на тестовый баланс" value={rub(data.amount??event?.delta)}/><Value label="Передано предметов" value={data.count??data.inputs?.length??'—'}/></div>}
  {kind==='upgrade'&&<><div className="receipt-grid"><Value label="Итог" value={data.success?'Успех':'Неудача'}/><Value label="Шанс в локальной модели" value={data.chance!=null?data.chance+'%':'—'}/><Value label="Показание генератора" value={data.roll!=null?data.roll+'%':'—'}/></div>{data.target&&<Snapshots title="Выбранная цель" items={[data.target]}/>}</>}
  {kind==='contract'&&<div className="receipt-grid"><Value label="Диапазон модели" value={rub(data.min)+' — '+rub(data.max)}/></div>}
  {kind==='battle'&&<BattleReport data={data}/>}
  {data.inputs&&<Snapshots title={kind==='sell'?'Переданные предметы':'Использованные предметы'} items={data.inputs}/>}
  {received.length>0?<Snapshots title="Получено в инвентарь" items={received} animate={animate}/>:action&&kind!=='sell'&&<div className="empty">В этой операции новые предметы не получены.</div>}
  {!action&&<section className="receipt-grid">{data.case&&<Value label="Кейс" value={data.case}/>}
    {data.login&&<Value label="Профиль" value={data.login}/>}
    {data.active!==undefined&&<Value label="Активен" value={data.active?'Да':'Нет'}/>}
    {data.enabled!==undefined&&<Value label="Режим" value={data.enabled?'Включён':'Отключён'}/>}
    {data.blocked!==undefined&&<Value label="Блокировка" value={data.blocked?'Включена':'Снята'}/>}</section>}
  <p className="muted receipt-footnote">Это архив локальной симуляции. Предметы и оценки отображаются по сохранённым данным, а не по текущему каталогу.</p>
 </div>
}
export function HistoryJournal({load,revision,onOpen,busy}:{load:(path:string)=>Promise<HistoryPage>;revision:string;onOpen:(id:string)=>void;busy:boolean}){
 const [kind,setKind]=useState(''),[offset,setOffset]=useState(0),[page,setPage]=useState<HistoryPage|null>(null),[status,setStatus]=useState('loading'),[retry,setRetry]=useState(0);
 const limit=20;
 useEffect(()=>{let current=true;setStatus('loading');const params=new URLSearchParams({kind,offset:String(offset),limit:String(limit)});
  load('history?'+params).then(value=>{if(!current)return;if(offset&&offset>=value.total){setOffset(Math.max(0,Math.floor((value.total-1)/limit)*limit));return}setPage(value);setStatus('ready')}).catch(()=>{if(current)setStatus('error')});return()=>{current=false}
 },[load,revision,kind,offset,retry]);
 const description=(e:Event)=>e.details?.case||(e.kind==='upgrade'&&typeof e.details?.success==='boolean'?(e.details.success?'Успех':'Неудача'):e.details?.format?'Формат '+e.details.format:e.details?.count?'Предметов: '+e.details.count:e.details?.quantity?'Количество: '+e.details.quantity:'—');
 return <section className="history-journal"><div className="history-controls"><label>Тип операции<select aria-label="Тип операции" value={kind} onChange={e=>{setKind(e.target.value);setOffset(0)}}><option value="">Все операции</option>{page?.kinds.map(k=><option key={k} value={k}>{operationLabels[k]||k}</option>)}</select></label><button className="ghost" onClick={()=>{setOffset(0);setRetry(n=>n+1)}}>Обновить журнал</button></div>
  {status==='loading'&&<div role="status" className="empty">Загрузка журнала…</div>}{status==='error'&&<div className="notice bad">Не удалось загрузить историю. <button className="ghost" onClick={()=>setRetry(n=>n+1)}>Повторить</button></div>}
  {status==='ready'&&page&&<><div className="section-title"><h2>Записей: {page.total}</h2><small>Только твой профиль</small></div>{!page.events.length?<div className="empty">Записей по этому фильтру нет.</div>:<div className="journal-rows">{page.events.map(e=><article key={e.id} className="journal-row"><div className="journal-kind"><small>{date(e.created)}</small><b>{operationLabels[e.kind]||e.kind}</b><span>{description(e)}</span></div><div className="journal-delta"><small>Баланс</small><strong>{signed(e.delta)}</strong></div><button className="ghost" disabled={busy} onClick={()=>onOpen(e.id)} aria-label={'Открыть запись: '+(operationLabels[e.kind]||e.kind)}>Подробнее</button></article>)}</div>}
  <div className="pager"><button className="ghost" disabled={!offset} onClick={()=>setOffset(v=>Math.max(0,v-limit))}>Назад</button><span>{page.total?offset+1:0}–{Math.min(offset+limit,page.total)} / {page.total}</span><button className="ghost" disabled={offset+limit>=page.total} onClick={()=>setOffset(v=>v+limit)}>Далее</button></div></>}
 </section>
}
