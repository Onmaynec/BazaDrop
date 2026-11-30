import React,{useState} from 'react';
import type {Case,Holding,Item} from '../server/types';
import {priceAge,priceProviderLabel} from './price-age';

import {Picture} from './item-inspector';
import {battleFormats,battleQuote,caseQuote,contractQuote,moveRound,playerLabel,rub,upgradeQuote} from './mode-model';

const rarityColor=(color:string)=>/^#[0-9a-f]{6}$/i.test(color)?color:'#9298a2';
export function ModeStatus({reason,pending=false}:{reason:string;pending?:boolean}){
 return <p className={'mode-status '+(reason||pending?'mode-status-wait':'mode-status-ready')} aria-live="polite"><span aria-hidden="true"/>{pending?'Запрос обрабатывается сервером…':reason||'Параметры готовы. Результат определяет сервер.'}</p>
}
export function SoundControl({enabled,onChange}:{enabled:boolean;onChange:(v:boolean)=>void}){return <label className="checkbox motion-option"><input type="checkbox" checked={enabled} onChange={e=>onChange(e.target.checked)}/> Звук открытия</label>}
export function MotionControl({fast,onChange}:{fast:boolean;onChange:(value:boolean)=>void}){
 return <label className="checkbox motion-option"><input type="checkbox" checked={fast} onChange={e=>onChange(e.target.checked)}/> Без анимации</label>
}
function Metric({label,children}:{label:string;children:React.ReactNode}){return <div className="mode-metric"><small>{label}</small><strong>{children}</strong></div>}
function Slot({item,index,required=false}:{item?:Item;index:number;required?:boolean}){
 return <div className={'mode-slot '+(item?'mode-slot-filled':required?'mode-slot-required':'')} style={{'--slot-color':item?rarityColor(item.color):'#57606b'} as React.CSSProperties} title={item?.name||'Свободный слот '+(index+1)}>
  <span className="slot-index">{String(index+1).padStart(2,'0')}</span>{item?<><Picture src={item.image} alt={item.name}/><small>{item.name}</small></>:<span className="slot-empty" aria-label={required?'Обязательный слот':'Дополнительный слот'}>—</span>}
 </div>
}
export function ChanceDial({chance}:{chance:number}){
 const p=Math.max(0,Math.min(100,chance));
 return <div className="mode-dial" role="img" aria-label={'Вероятность '+p.toFixed(2)+' процента'}>
  <svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="67" fill="none" stroke="#30343d" strokeWidth="2" strokeDasharray="2 7"/><circle cx="80" cy="80" r="55" fill="none" stroke="#373942" strokeWidth="12"/><circle cx="80" cy="80" r="55" fill="none" stroke="#ff6958" strokeWidth="12" pathLength="100" strokeDasharray={p+' '+(100-p)} transform="rotate(-90 80 80)"/><circle cx="80" cy="80" r="43" stroke="#383941" strokeWidth="1" fill="#16181e"/></svg>
  <div><strong>{p.toFixed(2)}%</strong><small>Вероятность</small></div>
 </div>
}
export function CaseSetup({c,items,count,onCount,balance,pending,blockedReason,fast,onFast,onSubmit,sound,onSound}:{c:Case;items:Item[];count:number;onCount:(n:number)=>void;balance?:number;pending:boolean;blockedReason?:string;fast:boolean;onFast:(v:boolean)=>void;onSubmit:()=>void;sound:boolean;onSound:(v:boolean)=>void}){
 const q=caseQuote(c,count,balance);
 return <section className="case-setup">
  <div className="case-setup-art"><div className="case-crosshair" aria-hidden="true"/><Picture src={c.image} alt={c.name}/></div>
  <div className="case-setup-body"><span className="eyebrow">{c.official?'ОФИЦИАЛЬНЫЙ КЕЙС CS2':'АВТОРСКИЙ КЕЙС'} · {items.length} групп</span>
   <div className="mode-metrics"><Metric label="Один кейс">{rub(c.price)}</Metric><Metric label="Всего">{rub(q.total)}</Metric></div>
   {c.priceProvider&&<p className="muted mode-hint">{priceProviderLabel(c.priceProvider)}{c.priceProvider==='market-csgo-order'?' (резервная оценка)':' · минимальное предложение'} · {priceAge(c.priceAsOf)}</p>}{c.totalVariants!==undefined&&<p className="muted mode-hint">С оценками: {c.pricedVariants} / {c.totalVariants} вариантов. {c.pricedVariants!==c.totalVariants?'Неизвестные оценки останутся пустыми. Батл требует полного покрытия.':'Все варианты имеют оценку.'}</p>}
   <div className="quantity-line"><span>Количество</span><div role="group" aria-label="Количество кейсов">{[1,2,3,4,5].map(n=><button className={'chip '+(count===n?'active':'')} key={n} aria-pressed={count===n} disabled={pending} onClick={()=>onCount(n)}>{n}</button>)}</div></div>
   <div className="case-preferences"><MotionControl fast={fast} onChange={onFast}/><SoundControl enabled={sound} onChange={onSound}/></div><ModeStatus reason={blockedReason||q.reason} pending={pending}/>
   <button className="primary full" disabled={pending||!!blockedReason||!q.ready} onClick={onSubmit}>Открыть · {rub(q.total)}</button>
  </div>
  <details className="case-rules"><summary>О модели выпадения</summary><p>{c.probability}</p></details>
 </section>
}
export function UpgradeSetup({selection,target,pending,blockedReason,fast,onFast,onSubmit}:{selection:Holding[];target:Item|null;pending:boolean;blockedReason?:string;fast:boolean;onFast:(v:boolean)=>void;onSubmit:()=>void}){
 const q=upgradeQuote(selection,target);
 return <section className="panel mode-control-panel upgrade-stage">
  <div className="mode-panel-title"><div><span className="eyebrow">BD / АПГРЕЙД</span><h2>Настройка апгрейда</h2></div><small>ЛОКАЛЬНАЯ МОДЕЛЬ</small></div>
  <div className="upgrade-arena">
   <div className="upgrade-side"><span className="eyebrow">ТВОИ ПРЕДМЕТЫ</span><div className="mode-slot-grid source-slots">{Array.from({length:5},(_,i)=><Slot key={i} index={i} item={selection[i]?.item}/>)}</div><Metric label={selection.length+' из 5 предметов'}>{rub(q.total)}</Metric></div>
   <div className="upgrade-center"><ChanceDial chance={q.chance}/><span className="upgrade-factor">{q.total&&q.price?(q.price/q.total).toFixed(2)+'×':'—'}</span><small className="muted">Множитель стоимости</small></div>
   <div className="upgrade-side"><span className="eyebrow">ЦЕЛЕВОЙ ПРЕДМЕТ</span><div className="upgrade-target" style={{'--slot-color':target?rarityColor(target.color):'#57606b'} as React.CSSProperties}>{target?<><Picture src={target.image} alt={target.name}/><small>{target.rarity}</small><b>{target.name}</b><strong>{rub(target.price)}</strong></>:<><span aria-hidden="true">◎</span><small>Цель не выбрана</small></>}</div><Metric label="Цена цели">{rub(q.price)}</Metric></div>
  </div>
  <div className="mode-action-bar"><MotionControl fast={fast} onChange={onFast}/><button className="primary" disabled={!q.ready||pending||!!blockedReason} onClick={onSubmit}>Запустить симуляцию</button><ModeStatus reason={blockedReason||q.reason} pending={pending}/></div>
 </section>
}
export function ContractSetup({selection,pending,blockedReason,fast,onFast,onSubmit,picker}:{selection:Holding[];pending:boolean;blockedReason?:string;fast:boolean;onFast:(v:boolean)=>void;onSubmit:()=>void;picker:React.ReactNode}){
 const q=contractQuote(selection);
 return <section className="panel mode-control-panel contract-stage"><div className="mode-panel-title"><div><span className="eyebrow">BD / СБОРКА</span><h2>Сборка контракта</h2></div><small>{selection.length} / 10</small></div>
  <div className="contract-mode-slots mode-slot-grid">{Array.from({length:10},(_,i)=><Slot key={i} index={i} item={selection[i]?.item} required={i<3}/>)}</div>
  <div className="contract-summary"><span>Выбрано: <b>{selection.length} / 10</b></span><b>{selection.length<3?'Добавьте ещё '+(3-selection.length)+' предмет(а)':'Состав готов'}</b><span>Сумма: <b>{rub(q.total)}</b></span></div>
  <div className="contract-workspace"><section className="contract-picker"><div className="mode-panel-title"><h2>Мои предметы</h2><small>{selection.length} / 10</small></div>{picker}</section>
  <section className="contract-result-panel"><div className="contract-output"><span className="eyebrow">ДИАПАЗОН РЕЗУЛЬТАТА</span><span className="contract-symbol">?</span><strong>{rub(q.min)} — {rub(q.max)}</strong><small>Локальная справочная модель</small></div>
  <div className="mode-action-bar"><MotionControl fast={fast} onChange={onFast}/><button className="primary" disabled={!q.ready||pending||!!blockedReason} onClick={onSubmit}>Создать контракт</button><ModeStatus reason={blockedReason||q.reason} pending={pending}/></div>
  <p className="muted mode-hint">Не является обменным контрактом Steam.</p></section></div>
 </section>
}
export function BattleSetup({cases,sequence,onSequence,format,onFormat,balance,pending,blockedReason,fast,onFast,onSubmit}:{cases:Case[];sequence:string[];onSequence:(v:string[])=>void;format:string;onFormat:(v:string)=>void;balance?:number;pending:boolean;blockedReason?:string;fast:boolean;onFast:(v:boolean)=>void;onSubmit:()=>void}){
 const [query,setQuery]=useState('');
 const q=battleQuote(sequence,cases,balance),f=battleFormats.find(f=>f.id===format)||battleFormats[0];
 const available=cases.filter(c=>c.complete&&c.active&&c.price!==null&&(c.totalVariants===undefined||c.pricedVariants===c.totalVariants)&&c.name.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')));
 return <div className="mode-columns battle-workspace"><section className="panel mode-control-panel"><div className="mode-panel-title"><div><span className="eyebrow">01 / УЧАСТНИКИ</span><h2>Формат</h2></div><small>БОТЫ / ЛОКАЛЬНО</small></div>
  <div className="format-grid" role="group" aria-label="Формат батла">{battleFormats.map(x=><button key={x.id} aria-pressed={format===x.id} className={'chip '+(format===x.id?'active':'')} disabled={pending} onClick={()=>onFormat(x.id)}>{x.label}</button>)}</div>
  <div className="participant-layout">{Array.from({length:f.participants},(_,i)=><div key={i} className={'participant-card '+(i===0?'participant-you':'')}><span className="participant-id">{i===0?'BD':String(i).padStart(2,'0')}</span><b>{playerLabel(i)}</b><small>{f.teams?'Команда '+(i<2?1:2):i===0?'Профиль':'Виртуальный'}</small></div>)}</div>
  <div className="mode-panel-title"><div><span className="eyebrow">02 / РАУНДЫ</span><h2>Последовательность</h2></div><small>{sequence.length} / 5</small></div>
  <ol className="battle-sequence" aria-label="Последовательность раундов">{Array.from({length:5},(_,i)=>{const c=q.rounds[i];return <li key={i} className={i<sequence.length?'battle-round-filled':''}><span className="round-number">{String(i+1).padStart(2,'0')}</span>{i<sequence.length?<><Picture src={c?.image} alt=""/><div className="round-copy"><b>{c?.name||'Недоступный кейс'}</b><small>{rub(c?.price)}</small></div><div className="round-actions"><button className="ghost" aria-label={'Переместить раунд '+(i+1)+' вверх'} disabled={pending||i===0} onClick={()=>onSequence(moveRound(sequence,i,i-1))}>↑</button><button className="ghost" aria-label={'Переместить раунд '+(i+1)+' вниз'} disabled={pending||i===sequence.length-1} onClick={()=>onSequence(moveRound(sequence,i,i+1))}>↓</button><button className="ghost" aria-label={'Удалить раунд '+(i+1)} disabled={pending} onClick={()=>onSequence(sequence.filter((_,n)=>n!==i))}>×</button></div></>:<span className="round-copy muted">Свободный раунд</span>}</li>})}</ol>
  <div className="mode-metrics"><Metric label="Всего раундов">{sequence.length}</Metric><Metric label="Стоимость">{rub(q.total)}</Metric></div>
  <MotionControl fast={fast} onChange={onFast}/><ModeStatus reason={blockedReason||q.reason} pending={pending}/><button className="primary full" disabled={pending||!!blockedReason||!q.ready} onClick={onSubmit}>Начать батл с ботами</button>
  <p className="muted mode-hint">При запуске сервер дополнительно проверяет наличие оценок всех вариантов и состояние кейсов.</p>
 </section><section className="panel battle-catalog"><div className="mode-panel-title"><div><span className="eyebrow">03 / КАТАЛОГ</span><h2>Добавить раунд</h2></div><small>{available.length} доступно</small></div>
  <label className="battle-search">Поиск кейса<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название кейса…" aria-label="Поиск кейса для батла"/></label>
  <div className="battle-list">{available.map(c=><div className="battle-case" key={c.id}><Picture src={c.image} alt=""/><div><b>{c.name}</b><small>{rub(c.price)}</small></div><button className="ghost square" aria-label={'Добавить раунд: '+c.name} disabled={pending||sequence.length>=5} onClick={()=>onSequence([...sequence,c.id])}>+</button></div>)}
   {!available.length&&<p className="empty">Нет доступных кейсов по этому поиску.</p>}</div>
 </section></div>
}
