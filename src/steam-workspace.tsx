import React,{useEffect,useState,useCallback,useRef} from 'react';
import type {SteamStatus,SteamScope,QuoteCoverage,SteamBatchOptions} from '../server/types';

const fmt=(n:number)=>new Intl.NumberFormat('ru-RU').format(n);
const time=(t:string|null)=>t?new Date(t).toLocaleString('ru-RU'):'—';
const stateLabels={running:'Выполняется',complete:'Завершено',partial:'Частично завершено',paused:'Остановлено',failed:'Ошибка','no-change':'Без новых цен'};
const quoteLabels={fresh:'Свежая',stale:'Старше суток',missing:'Нет цены',other:'Другой источник'};
function Coverage({data}:{data:QuoteCoverage}){
 const segments=[['fresh',data.fresh],['stale',data.stale],['other',data.other],['missing',data.missing]] as const;
 return <div className="steam-coverage"><div className="steam-bar" role="img" aria-label={`Свежие ${data.fresh}, устаревшие ${data.stale}, иные ${data.other}, отсутствуют ${data.missing}`}>{segments.map(([kind,n])=><span className={'steam-segment '+kind} key={kind} style={{width:(data.total?n/data.total*100:0)+'%'}}/>)}</div><div className="steam-legend">{segments.map(([kind,n])=><span key={kind}><i className={'steam-indicator '+kind}/>{quoteLabels[kind]}: <b>{fmt(n)}</b></span>)}</div></div>
}
export function SteamWorkspace({load,start,startBulk,stop}:{load:()=>Promise<SteamStatus>;startBulk:()=>Promise<unknown>;start:(body:SteamBatchOptions)=>Promise<unknown>;stop:()=>Promise<unknown>}){
 const [data,setData]=useState<SteamStatus|null>(null),[error,setError]=useState(''),[actionError,setActionError]=useState(''),[busy,setBusy]=useState(false),[scope,setScope]=useState<SteamScope>('cases'),[caseName,setCaseName]=useState(''),[limit,setLimit]=useState('42'),[query,setQuery]=useState(''),[onlyIncomplete,setOnlyIncomplete]=useState(false);
 const requestSeq=useRef(0);
 const refresh=useCallback(async()=>{const seq=++requestSeq.current;try{const next=await load();if(seq===requestSeq.current){setData(next);setError('')}}catch(e){if(seq===requestSeq.current)setError((e as Error).message);throw e}},[load]);
 useEffect(()=>{let live=true,timer:number|undefined;const poll=async()=>{try{await refresh()}catch{}finally{if(live)timer=window.setTimeout(poll,2500)}};void poll();return()=>{live=false;requestSeq.current++;window.clearTimeout(timer)}},[refresh]);
 const request=async(fn:()=>Promise<unknown>)=>{setBusy(true);setActionError('');try{await fn();await refresh()}catch(e){setActionError((e as Error).message)}finally{setBusy(false)}};
 const cool=!!data?.sync.cooldownUntil&&Date.parse(data.sync.cooldownUntil)>Date.now(),batch=data?.sync.batch,limitValue=Number(limit),valid=limit.trim()!==''&&Number.isInteger(limitValue)&&limitValue>=1&&limitValue<=200;
 const rows=data?.cases.filter(c=>c.name.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))&&(!onlyIncomplete||c.fresh!==c.total||c.container!=='fresh'))||[];
 return <section className="steam-workspace" aria-label="Управление ценами Steam">
  <section className="panel bulk-overview"><div className="section-title"><div><span className="eyebrow">MARKET.CSGO / RUB · МАССОВЫЙ СНИМОК</span><h2>Цены всего каталога</h2></div><button className="primary" disabled={!data||busy||data.active||!!(data.bulkReport?.cooldownUntil&&Date.parse(data.bulkReport.cooldownUntil)>Date.now())} onClick={()=>request(startBulk)}>Загрузить цены</button></div>
  <p>Два массовых снимка в рублях: минимальные предложения и заявки покупателей только там, где нет оценки продажи. Steam остаётся отдельным источником.</p>
  {data&&<><div className="steam-metrics">{[['Свежие Market.CSGO',data.bulk.fresh,'fresh'],['Заявки (резерв)',data.bulk.ordersFresh,'other'],['Старше суток',data.bulk.stale+data.bulk.ordersStale,'stale'],['Steam',data.bulk.steam,'other'],['Без цены',data.bulk.missing,'missing']].map(([label,n,kind])=><div key={label} className={'steam-stat '+kind}><small>{label}</small><strong>{fmt(Number(n))}</strong></div>)}</div><p>Контейнеры: <b>{data.bulk.casesPriced}/{data.bulk.casesTotal}</b> · Полный состав с ценами: <b>{data.bulk.casesComplete}/{data.bulk.casesTotal}</b></p></>}
  {data?.bulkReport&&<p className="muted" role="status">{stateLabels[data.bulkReport.state]} · Снимок: {time(data.bulkReport.asOf)} · {fmt(data.bulkReport.rows)} предложений · {fmt(data.bulkReport.ordersMatched??0)} резервных оценок из заявок. {data.bulkReport.message}{data.bulkReport.cooldownUntil&&' Пауза до '+time(data.bulkReport.cooldownUntil)}</p>}
  </section>
  <div className="panel steam-summary"><div className="section-title"><div><span className="eyebrow">STEAM MARKET / RUB</span><h2>Покрытие котировок</h2></div><button className="ghost" disabled={busy} onClick={()=>request(async()=>{})}>Обновить данные</button></div>
   <p>Минимальные предложения Steam. Свежими считаются котировки, полученные менее 24 часов назад; цены инвентаря остаются снимками.</p>
   {data?<><div className="steam-metrics">{[['Свежие',data.catalog.fresh,'fresh'],['Старше суток',data.catalog.stale,'stale'],['Нет оценки',data.catalog.missing,'missing'],['Иной источник',data.catalog.other,'other']].map(([label,n,kind])=><div key={label} className={'steam-stat '+kind}><small>{label}</small><strong>{fmt(Number(n))}</strong></div>)}</div><Coverage data={data.catalog}/><p className="muted">Всего записей: {fmt(data.catalog.total)} · Обновлено: {time(data.checkedAt)}</p></>:<div className="empty" role="status">Загрузка отчёта…</div>}
   {data?.testPrices&&<p className="notice">Включён синтетический режим. Эта панель считает только настоящие сохранённые котировки; импорт не меняет режим цен.</p>}
  </div>
  <div className="steam-operations"><section className="panel"><span className="eyebrow">01 / ИМПОРТ</span><h2>Обновить цены</h2><p>Один последовательный пакет, без параллельных запросов. При отказе Steam повтор блокируется на время паузы.</p>
    <div className="steam-form"><label>Область<select aria-label="Область импорта" value={scope} onChange={e=>{setScope(e.target.value as SteamScope);setCaseName('')}} disabled={busy||data?.active}><option value="cases">Контейнеры CS2</option><option value="case-contents">Кейсы и их содержимое</option><option value="all">Весь каталог по частям</option></select></label>
     {scope==='case-contents'&&<label>Конкретный кейс<select aria-label="Кейс для импорта" value={caseName} onChange={e=>setCaseName(e.target.value)} disabled={busy||data?.active}><option value="">Все официальные кейсы</option>{data?.cases.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
     <label>Лимит запросов<input aria-label="Лимит запросов Steam" type="number" min="1" max="200" value={limit} onChange={e=>setLimit(e.target.value)} disabled={busy||data?.active}/></label>
    </div>
    {cool&&<div className="notice">Пауза до {time(data!.sync.cooldownUntil)} · {data!.sync.cooldownReason}</div>}
    {data?.reportError&&<div role="alert" className="notice bad">{data.reportError}</div>}
    <div className="toolbar"><button className="primary" disabled={!data||busy||data.active||cool||!!data.reportError||!valid} onClick={()=>request(()=>start({scope,limit:limitValue,...(caseName?{caseName}:{})}))}>Начать пакет</button><button className="ghost" disabled={busy||!data?.managed||data.stopping} onClick={()=>request(stop)}>{data?.stopping?'Остановка…':'Остановить пакет'}</button></div>
    <p className="muted">PRICES.bat без аргументов загружает доступный Market.CSGO; для Steam укажите --scope=cases. Импорт не меняет баланс или предметы профиля.</p>
   </section><section className="panel"><span className="eyebrow">02 / СОСТОЯНИЕ</span><h2>Последний пакет</h2>
    {data?.active&&<div className="notice" role="status">{data.managed?'Управляемый импорт выполняется':'Каталог занят консольным импортом или требует диагностики'}</div>}
    {batch?<><div className="steam-batch"><b>{stateLabels[batch.state]}</b><span>{time(batch.startedAt)}</span></div><progress max={Math.max(1,Math.min(batch.limit,batch.total))} value={batch.attempted} aria-label="Прогресс пакета Steam"/><div className="steam-batch-numbers"><div><small>Запросов</small><b>{batch.attempted} / {Math.min(batch.limit,batch.total)}</b></div><div><small>Получено</small><b>{batch.updated}</b></div><div><small>Без предложения</small><b>{batch.missing}</b></div><div><small>Ошибки</small><b>{batch.errors}</b></div></div>
    {batch.current&&<p className="steam-current">Запрос: {batch.current}</p>}{batch.message&&<p>{batch.message}</p>}<small className="muted">Ожидает проверки в выбранной области: {Math.max(0,batch.total-batch.attempted)} · Завершён: {time(batch.finishedAt)}</small></>:<div className="empty">Пакеты ещё не выполнялись.</div>}
   </section></div>
   {(actionError||error)&&<div role="alert" className="notice bad">{actionError||error}</div>}
   <section className="panel"><div className="section-title"><div><span className="eyebrow">03 / КАТАЛОГ</span><h2>Покрытие по кейсам</h2></div><small className="muted">{rows.length} кейсов</small></div>
    <div className="toolbar"><input aria-label="Поиск кейса в покрытии" placeholder="Поиск кейса…" value={query} onChange={e=>setQuery(e.target.value)}/><label className="checkbox"><input type="checkbox" checked={onlyIncomplete} onChange={e=>setOnlyIncomplete(e.target.checked)}/> С неполным свежим покрытием</label></div>
    <div className="steam-case-list">{rows.map(c=><article key={c.id} className="steam-case-row"><div><b>{c.name}</b><small>Контейнер: <span className={'steam-quote '+c.container}>{quoteLabels[c.container]}</span> · Варианты: {fmt(c.total)}</small></div><Coverage data={c}/><button className="ghost" onClick={()=>{setScope('case-contents');setCaseName(c.id);window.scrollTo({top:0,behavior:'instant'})}} disabled={busy||data?.active} aria-label={'Выбрать кейс для импорта: '+c.name}>Выбрать</button></article>)}</div>
    {data&&!rows.length&&<div className="empty">Кейсы не найдены по фильтру.</div>}
  </section>
 </section>
}
