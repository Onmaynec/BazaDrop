import React,{useEffect,useState} from 'react';
import {priceAge,priceProviderLabel} from './price-age';
import type {Item} from '../server/types';

export type VariantResult={total:number;items:Item[];missing?:number};
export type LoadVariants=(path:string)=>Promise<VariantResult>;
export function Picture({src,alt='',className=''}:{src?:string|null;alt?:string;className?:string}){
 const [failed,setFailed]=useState<string|null>(null);
 const unavailable=!src||failed===src;
 return <img key={src} className={className} src={unavailable?'/placeholder.svg':src} alt={alt} title={unavailable?'Изображение недоступно':alt||undefined} data-unavailable={unavailable||undefined} loading="lazy" onError={()=>{if(src)setFailed(src)}}/>;
}
export function ItemInspector({initial,path,load,rub,caseGroup,testPrices,priceAsOf}:{initial:Item;path:string;load:LoadVariants;rub:(n:number|null)=>string;caseGroup?:boolean;testPrices?:boolean;priceAsOf?:string|null}){
 const [item,setItem]=useState(initial),[offset,setOffset]=useState(0),[variants,setVariants]=useState<VariantResult|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[loading,setLoading]=useState(true),[photoError,setPhotoError]=useState(false),[photoRetry,setPhotoRetry]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setError('');load(path+(path.includes('?')?'&':'?')+'offset='+offset+'&limit=24').then(v=>{if(active)setVariants(v)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[path,load,offset,retry]);
 useEffect(()=>{setPhotoError(false);setPhotoRetry(0)},[item.id,item.image]);
 const priceOrigin=item.priceOrigin||(testPrices?'test':item.price===null?'unknown':'market');
 const itemPriceDate=item.priceAsOf!==undefined?item.priceAsOf:priceAsOf;
 const imageUnavailable=!item.image||photoError;
 return <>
  <div className="inspect-hero" style={{'--rarity':/^#[0-9a-f]{6}$/i.test(item.color)?item.color:'#9298a2'} as React.CSSProperties}>
   <div className="inspect-image">
    <img key={item.image+':'+photoRetry} src={imageUnavailable?'/placeholder.svg':item.image!} alt={item.name} onError={()=>setPhotoError(true)}/>
    {imageUnavailable&&<span className="image-note">Изображение недоступно</span>}
    {photoError&&item.image&&<button type="button" className="ghost" onClick={()=>{setPhotoError(false);setPhotoRetry(n=>n+1)}}>Повторить загрузку</button>}
   </div>
   <div className="inspect-copy"><span className="eyebrow">{item.category} / {item.rarity}</span><h2>{item.name}</h2><p>{item.english}</p>{item.nameSource&&<small className="muted">{({snapshot:"Название из русского справочника",tokens:"Название из игровых токенов",partial:"Частичная локализация",original:"Оригинальное название — перевода в источниках нет"})[item.nameSource]}</small>}
   <strong className="inspect-price">{rub(item.price)}</strong>
   <span className="muted">{priceOrigin==='test'?'Синтетическая тестовая оценка':priceOrigin==='market'?(item.priceProvider?priceProviderLabel(item.priceProvider)+' · оценка по рыночному названию в RUB':'Справочная оценка'):'Нет оценки из источника'}</span>
   {priceOrigin==='market'&&itemPriceDate&&<small className="muted">Дата оценки: {priceAge(itemPriceDate)}</small>}
   <div className="inspect-tags"><span>{item.stattrak?'StatTrak™':item.souvenir?'Сувенирный':'Обычный вариант'}</span>{item.wear&&<span>{item.wear}</span>}</div></div>
  </div>
  <dl className="inspect-specs"><div><dt>Редкость</dt><dd>{item.rarity}</dd></div><div><dt>Диапазон Float</dt><dd>{item.minFloat??'—'} – {item.maxFloat??'—'}</dd></div><div><dt>Индекс раскраски</dt><dd>{item.paint??'—'}</dd></div><div><dt>Market hash name</dt><dd>{item.market||item.english}</dd></div></dl>
  <div className="section-title"><h2>{caseGroup?'Варианты в этом кейсе':'Варианты предмета'}</h2><small>{variants?.total??'—'}</small></div>
  <p className="muted">{caseGroup?'Только записи из этой группы в составе выбранного кейса.':'Другие записи этой раскраски из импортированного справочника.'}</p>
  {loading&&<div role="status" className="empty">Загрузка вариантов…</div>}
  {error&&<div className="notice bad">{error} <button className="ghost" onClick={()=>setRetry(n=>n+1)}>Повторить</button></div>}
  {!loading&&!error&&variants&&<>{!!variants.missing&&<div className="notice bad">Отсутствуют записи: {variants.missing}</div>}
   <div className="variant-list">{variants.items.map(v=><button type="button" key={v.id} className={'variant-row '+(v.id===item.id?'selected':'')} aria-pressed={v.id===item.id} onClick={()=>setItem(v)}><Picture src={v.image} alt=""/><span><b>{v.wear||v.name}</b><small>{v.stattrak?'StatTrak™':v.souvenir?'Сувенирный':'Обычный вариант'}</small></span><strong>{rub(v.price)}</strong></button>)}</div>
   {variants.total>24&&<div className="pager"><button className="ghost" disabled={!offset} onClick={()=>setOffset(o=>Math.max(0,o-24))}>Назад</button><span>{offset+1}–{Math.min(offset+24,variants.total)} / {variants.total}</span><button className="ghost" disabled={offset+24>=variants.total} onClick={()=>setOffset(o=>o+24)}>Далее</button></div>}
  </>}
 </>;
}
