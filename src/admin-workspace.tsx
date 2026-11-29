import React,{useEffect,useState} from 'react';
import type {AdminDiagnostics,AuditPage,User} from '../server/types';
import {operationLabels} from './operation-result';
const fmt=(n:number)=>new Intl.NumberFormat('ru-RU').format(n);
const currency=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
const date=(v:string|null)=>v?new Date(v).toLocaleString('ru-RU'):'—';
const sourceLabel=(v:string)=>({fresh:'Загружен',cached:'Из кэша',previous:'Предыдущий снимок',file:'Локальный файл',missing:'Нет данных',legacy:'Старая запись'} as Record<string,string>)[v]||v;
function Line({label,value}:{label:string;value:React.ReactNode}){return <div className="stat-line"><span>{label}</span><b>{value}</b></div>}
export function AdminDiagnosticsPanel({load,revision}:{load:()=>Promise<AdminDiagnostics>;revision:string}){
 const [data,setData]=useState<AdminDiagnostics|null>(null),[status,setStatus]=useState('loading'),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setStatus('loading');load().then(v=>{if(live){setData(v);setStatus('ready')}}).catch(()=>{if(live)setStatus('error')});return()=>{live=false}},[load,revision,retry]);
 return <section className="admin-diagnostics">
  <div className="section-title"><div><h2>Диагностика локальной среды</h2><small className="muted">{data?'Проверено '+date(data.checkedAt):'Состояние базы и справочника'}</small></div><button className="ghost" onClick={()=>setRetry(x=>x+1)}>Обновить диагностику</button></div>
  {status==='loading'&&<div role="status" className="empty">Проверка состояния…</div>}
  {status==='error'&&<div className="notice bad">Диагностика недоступна. Повторите запрос.</div>}
  {status==='ready'&&data&&<><div className="inventory-overview"><div><small>ПРОФИЛИ</small><strong>{fmt(data.database.profiles)}</strong><span>Заблокировано: {data.database.blocked}</span></div><div><small>ЭКЗЕМПЛЯРЫ</small><strong>{fmt(data.database.inventory)}</strong><span>Без оценки: {data.database.unpriced}</span></div><div><small>ЛОКАЛЬНЫЕ ЗАПИСИ</small><strong>{fmt(data.database.events)}</strong><span>Идемпотентных запросов: {data.database.requests}</span></div></div>
   <div className="mode-columns"><section className="panel"><h3>Каталог</h3><Line label="Предметы" value={fmt(data.catalog.items)}/><Line label="Официальные кейсы" value={data.catalog.official}/><Line label="Авторские / черновики" value={data.catalog.custom+' / '+data.catalog.drafts}/><Line label="Неполные кейсы" value={data.catalog.incomplete}/><Line label="Снимок" value={date(data.catalog.importedAt)}/><Line label="Справочные цены" value={fmt(data.catalog.prices)}/><Line label="Статус цен" value={sourceLabel(data.catalog.priceStatus)}/><Line label="Дата оценки" value={date(data.catalog.priceAsOf)}/></section>
   <section className="panel"><h3>Хранилище и изображения</h3><Line label="Версия" value={data.version}/><Line label="Режим оценки" value={data.testPrices?'Тестовый':'Справочный'}/><Line label="Экземпляры вне каталога" value={data.database.absentFromCatalog}/><Line label="Исторические URL" value={data.database.historicalImages}/><Line label="Файлы в кэше" value={fmt(data.media.cached)+' / '+fmt(data.media.allowed)}/><Line label="В загрузке" value={data.media.pending}/><Line label="Временно недоступно" value={data.media.temporarilyFailed}/><p className="muted">Число файлов не гарантирует декодирование всех изображений; сохранённые экземпляры не удаляются при изменении справочника.</p></section></div>
   {!!data.catalog.incomplete&&<div className="notice bad">Есть кейсы с неполным составом. Открытие таких кейсов недоступно.</div>}
   {!data.catalog.prices&&<div className="notice">Справочные цены отсутствуют. Режим синтетических оценок настраивается отдельно.</div>}
   {data.catalog.nameSources&&<div className="panel"><h3>Локализация</h3>{Object.entries(data.catalog.nameSources).map(([key,count])=><Line key={key} label={({snapshot:'Русский справочник',tokens:'Игровые токены',partial:'Частичная локализация',original:'Оригинал'} as Record<string,string>)[key]||key} value={fmt(count)}/>)}</div>}
   <section className="panel"><h3>Источники импорта</h3>{Object.keys(data.catalog.sourceStatus).length?<div className="diagnostic-sources">{Object.entries(data.catalog.sourceStatus).sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=><div key={key}><code>{key}</code><span>{sourceLabel(value)}</span></div>)}</div>:<p className="muted">Снимок не содержит сведений об источниках.</p>}</section>
  </>}
 </section>
}
export function AdminAudit({load,users,revision,onOpen,busy}:{load:(path:string)=>Promise<AuditPage>;users:User[];revision:string;onOpen:(id:string)=>void;busy:boolean}){
 const [kind,setKind]=useState(''),[uid,setUid]=useState(''),[offset,setOffset]=useState(0),[data,setData]=useState<AuditPage|null>(null),[status,setStatus]=useState('loading'),[retry,setRetry]=useState(0);
 const limit=20;
 useEffect(()=>{let live=true;setStatus('loading');const params=new URLSearchParams({kind,uid,offset:String(offset),limit:String(limit)});
  load('admin/audit?'+params).then(v=>{if(!live)return;if(offset&&offset>=v.total){setOffset(Math.max(0,Math.floor((v.total-1)/limit)*limit));return}setData(v);setStatus('ready')}).catch(()=>{if(live)setStatus('error')});return()=>{live=false}
 },[load,revision,kind,uid,offset,retry]);
 return <section><div className="history-controls"><label>Операция<select aria-label="Операция аудита" value={kind} onChange={e=>{setKind(e.target.value);setOffset(0)}}><option value="">Все операции</option>{data?.kinds.map(k=><option value={k} key={k}>{operationLabels[k]||k}</option>)}</select></label><label>Профиль<select aria-label="Профиль аудита" value={uid} onChange={e=>{setUid(e.target.value);setOffset(0)}}><option value="">Все профили</option><option value="system">Система / консоль</option>{users.map(u=><option key={u.id} value={u.id}>{u.login}</option>)}</select></label><button className="ghost" onClick={()=>{setOffset(0);setRetry(x=>x+1)}}>Обновить аудит</button></div>
  {status==='loading'&&<div className="empty" role="status">Загрузка аудита…</div>}{status==='error'&&<div className="notice bad">Ошибка запроса аудита.</div>}
  {status==='ready'&&data&&<><div className="section-title"><h2>Записей: {fmt(data.total)}</h2><small>Только владельцу</small></div>{!data.events.length?<div className="empty">Нет операций по фильтрам.</div>:<div className="journal-rows">{data.events.map(e=><article key={e.id} className="journal-row"><div className="journal-kind"><small>{date(e.created)}</small><b>{operationLabels[e.kind]||e.kind}</b><span>{e.login||'Система / консоль'} {e.details.case?' · '+e.details.case:''}</span></div><div className="journal-delta"><small>Баланс</small><strong>{e.delta>0?'+':''}{currency.format(e.delta/100)+' ₽'}</strong></div><button className="ghost" aria-label={'Запись аудита: '+(operationLabels[e.kind]||e.kind)} disabled={busy} onClick={()=>onOpen(e.id)}>Подробнее</button></article>)}</div>}
  <div className="pager"><button className="ghost" disabled={!offset} onClick={()=>setOffset(x=>Math.max(0,x-limit))}>Назад</button><span>{data.total?offset+1:0}–{Math.min(offset+limit,data.total)} / {data.total}</span><button className="ghost" disabled={offset+limit>=data.total} onClick={()=>setOffset(x=>x+limit)}>Далее</button></div></>}
 </section>
}
