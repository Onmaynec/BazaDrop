import {priceProviderLabel} from './price-age';
import React,{useMemo,useState} from 'react';
import type {Holding} from '../server/types';
import {Picture} from './item-inspector';
import {defaultInventoryFilter,filterInventory,inventoryFacets,inventorySummary,originLabel,selectVisible,type InventoryFilter} from './inventory-query';
const formatter=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
const rub=(n:number|null)=>n===null?'Нет оценки':formatter.format(n/100)+' ₽';
const date=(v:string)=>new Date(v).toLocaleString('ru-RU');
const fmt=(n:number)=>new Intl.NumberFormat('ru-RU').format(n);
type Props={holdings:Holding[];selected:string[];onSelection:(v:string[])=>void;onInspect:(h:Holding)=>void;max:number;pending:boolean;compact?:boolean;pricedOnly?:boolean};
export function InventoryWorkspace({holdings,selected,onSelection,onInspect,max,pending,compact=false,pricedOnly=false}:Props){
 const [filters,setFilters]=useState<InventoryFilter>(defaultInventoryFilter),[page,setPage]=useState(0),[view,setView]=useState<'grid'|'list'>('grid');
 const pageSize=compact?12:24;
 const facets=useMemo(()=>inventoryFacets(holdings),[holdings]),stats=useMemo(()=>inventorySummary(holdings),[holdings]);
 const result=useMemo(()=>filterInventory(holdings,filters,selected),[holdings,filters,selected]),chosen=useMemo(()=>new Set(selected),[selected]);
 const totalPages=Math.max(1,Math.ceil(result.length/pageSize)),currentPage=Math.min(page,totalPages-1),visible=result.slice(currentPage*pageSize,(currentPage+1)*pageSize);
 const update=<K extends keyof InventoryFilter>(key:K,value:InventoryFilter[K])=>{setFilters(f=>({...f,[key]:value}));setPage(0)};
 const toggle=(h:Holding)=>{if(chosen.has(h.id))onSelection(selected.filter(x=>x!==h.id));else if(selected.length<max&&(!pricedOnly||h.item.price!==null))onSelection([...selected,h.id])};
 const chosenRows=holdings.filter(h=>chosen.has(h.id)),selectionStats=inventorySummary(chosenRows);
 return <div className={'inventory-workspace '+(compact?'inventory-compact':'')}>
  {!compact&&<div className="inventory-overview"><div><small>ПРЕДМЕТЫ</small><strong>{fmt(stats.count)}</strong><span>Сохранённые экземпляры</span></div><div><small>С ОЦЕНКОЙ</small><strong>{fmt(stats.known)}</strong><span>Без оценки: {fmt(stats.unknown)}</span></div><div><small>СУММА ИЗВЕСТНЫХ ОЦЕНОК</small><strong>{rub(stats.knownValue)}</strong><span>Справочные: {rub(stats.reference)} · тестовые: {rub(stats.test)}{stats.legacy>0?' · старые: '+rub(stats.legacy):''}</span></div></div>}
  <div className="inventory-filters"><div className="filter-search"><label htmlFor="inventory-search">ПОИСК В ИНВЕНТАРЕ</label><input id="inventory-search" aria-label="Поиск в инвентаре" placeholder="Название предмета…" value={filters.q} onChange={e=>update('q',e.target.value)}/><button className="ghost" onClick={()=>{setFilters(defaultInventoryFilter);setPage(0)}}>Сбросить</button></div>
   <div className="filter-grid"><label>Категория<select aria-label="Категория инвентаря" value={filters.category} onChange={e=>update('category',e.target.value)}><option value="">Все категории</option>{facets.categories.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Редкость<select aria-label="Редкость инвентаря" value={filters.rarity} onChange={e=>update('rarity',e.target.value)}><option value="">Все редкости</option>{facets.rarities.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Состояние<select aria-label="Состояние инвентаря" value={filters.wear} onChange={e=>update('wear',e.target.value)}><option value="">Любое</option><option value="none">Без износа</option>{facets.wears.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Тип<select aria-label="Тип в инвентаре" value={filters.quality} onChange={e=>update('quality',e.target.value)}><option value="">Все типы</option><option value="normal">Обычный</option><option value="stattrak">StatTrak™</option><option value="souvenir">Сувенирный</option></select></label>
   <label>Источник оценки<select aria-label="Источник оценки" value={filters.origin} onChange={e=>update('origin',e.target.value)}><option value="">Все источники</option><option value="market">Справочная</option><option value="test">Тестовая</option><option value="legacy">Старый снимок</option><option value="unknown">Без оценки</option></select></label>
   <label>Сортировка<select aria-label="Сортировка инвентаря" value={filters.sort} onChange={e=>update('sort',e.target.value)}><option value="new">Сначала новые</option><option value="old">Сначала старые</option><option value="name">По названию</option><option value="price">Сначала дешевле</option><option value="price-desc">Сначала дороже</option></select></label></div>
   <div className="inventory-options"><label className="checkbox"><input type="checkbox" checked={filters.onlySelected} onChange={e=>update('onlySelected',e.target.checked)}/> Только выбранные</label><div className="toolbar"><button className={'chip '+(view==='grid'?'active':'')} aria-pressed={view==='grid'} onClick={()=>setView('grid')}>Карточки</button><button className={'chip '+(view==='list'?'active':'')} aria-pressed={view==='list'} onClick={()=>setView('list')}>Список</button></div></div>
  </div>
  <div className="inventory-selection"><div><strong>Выбрано {chosenRows.length} / {max}</strong><span>Известная сумма: {rub(selectionStats.knownValue)}{selectionStats.unknown?' · без оценки: '+selectionStats.unknown:''}</span></div><div className="toolbar"><button className="ghost" disabled={pending||chosenRows.length>=max||!visible.some(h=>!chosen.has(h.id)&&(!pricedOnly||h.item.price!==null))} onClick={()=>onSelection(selectVisible(holdings,selected,visible,max,pricedOnly))}>Выбрать страницу</button><button className="ghost" disabled={pending||!chosenRows.length} onClick={()=>onSelection([])}>Снять выбор</button></div></div>
  <div className="section-title"><h3>Найдено {fmt(result.length)}</h3><small>{result.length?currentPage*pageSize+1:0}–{Math.min((currentPage+1)*pageSize,result.length)}</small></div>
  {!holdings.length?<div className="empty">Инвентарь пуст.</div>:!result.length?<div className="empty">Нет предметов по этим фильтрам.</div>:<div className={'inventory-items '+(view==='list'?'inventory-list':'')}>{visible.map(h=>{
   const isSelected=chosen.has(h.id),disabled=pending||(!isSelected&&(chosenRows.length>=max||(pricedOnly&&h.item.price===null)));return <article key={h.id} className={'inventory-item '+(isSelected?'selected':'')} style={{'--rarity':/^#[0-9a-f]{6}$/i.test(h.item.color)?h.item.color:'#9298a2'} as React.CSSProperties}>
    <button type="button" className="inventory-pick" aria-pressed={isSelected} aria-label={'Выбрать '+h.item.name} disabled={disabled} onClick={()=>toggle(h)}><span className="inventory-image"><Picture src={h.item.image} alt=""/>{isSelected&&<span className="checkmark">✓</span>}</span><span className="inventory-copy"><small>{h.item.rarity}</small><b>{h.item.name}</b><strong>{rub(h.item.price)}</strong><span>{originLabel(h.item)}</span></span></button>
    <button className="ghost inventory-inspect" onClick={()=>onInspect(h)} aria-label={'Подробнее: '+h.item.name}>Подробнее</button></article>
  })}</div>}
  <div className="pager"><button className="ghost" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Назад</button><span>{currentPage+1} / {totalPages}</span><button className="ghost" disabled={currentPage+1>=totalPages} onClick={()=>setPage(currentPage+1)}>Далее</button></div>
 </div>
}
export function HoldingDetails({holding}:{holding:Holding}){
 const i=holding.item;
 return <div className="holding-detail"><div className="inspect-hero" style={{'--rarity':/^#[0-9a-f]{6}$/i.test(i.color)?i.color:'#9298a2'} as React.CSSProperties}>
  <div className="inspect-image"><Picture src={i.image} alt={i.name}/></div><div className="inspect-copy"><span className="eyebrow">СНИМОК ИНВЕНТАРЯ / {i.rarity}</span><h2>{i.name}</h2><p>{i.english}</p><strong className="inspect-price">{rub(i.price)}</strong><span className="muted">{originLabel(i)}</span></div></div>
  <dl className="inspect-specs"><div><dt>Получен</dt><dd>{date(holding.created)}</dd></div><div><dt>Экземпляр</dt><dd>{holding.id}</dd></div><div><dt>Категория</dt><dd>{i.category}</dd></div><div><dt>Состояние</dt><dd>{i.wear||'Не применимо'}</dd></div><div><dt>Тип</dt><dd>{i.stattrak?'StatTrak™':i.souvenir?'Сувенирный':'Обычный'}</dd></div><div><dt>Источник оценки</dt><dd>{i.priceOrigin==='test'?'Тестовый режим':i.priceProvider?priceProviderLabel(i.priceProvider)+' · оценка по рыночному названию':'Справочный / прежний снимок'}</dd></div><div><dt>Дата оценки</dt><dd>{i.priceAsOf?date(i.priceAsOf):'Не записана'}</dd></div><div><dt>Market hash name</dt><dd>{i.market}</dd></div><div><dt>Диапазон Float</dt><dd>{i.minFloat??'—'} – {i.maxFloat??'—'}</dd></div><div><dt>Индекс раскраски</dt><dd>{i.paint??'—'}</dd></div></dl><p className="notice">Снимок на момент получения. Не переоценивается после обновления каталога или переключения режима цен.</p>
 </div>
}
