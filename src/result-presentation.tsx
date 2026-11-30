import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useSystemReducedMotion} from './motion-preference';
import {OperationResult,SnapshotCard} from './operation-result';
import {CaseReel} from './case-reel';
import {resultFrames,rub,type ResultData} from './mode-model';

// Кадры показывают только полученный ответ сервера. Таймер не выполняет запросов.
export const FRAME_DURATION=700;
export function ResultPresentation({data,animate,sound=false}:{data:ResultData;animate:boolean;sound?:boolean}){
 const reduced=useSystemReducedMotion();
 const frames=useMemo(()=>resultFrames(data),[data]);
 const [step,setStep]=useState(0),[paused,setPaused]=useState(false),[landed,setLanded]=useState(false);
 const view=animate&&!reduced&&step<frames.length;
 const frame=frames[step];
 useEffect(()=>{if(!animate||reduced)setStep(frames.length)},[animate,reduced,frames.length]);
 const report=useRef<HTMLDivElement>(null),previous=useRef(view);
 useEffect(()=>{
  if(!view||paused||data.kind==='open')return;
  const timer=window.setTimeout(()=>setStep(s=>Math.min(s+1,frames.length)),FRAME_DURATION);
  return()=>window.clearTimeout(timer)
 },[view,paused,step,frames.length,data.kind]);
 useEffect(()=>{if(!landed||paused||!view)return;const timer=window.setTimeout(()=>setStep(frames.length),550);return()=>window.clearTimeout(timer)},[landed,paused,view,frames.length]);
 useEffect(()=>{
  if(previous.current&&!view&&document.activeElement===document.body)report.current?.focus();
  previous.current=view
 },[view]);
 if(!view)return <div ref={report} tabIndex={-1} className="result-final"><OperationResult data={data}/></div>;
 if(data.kind==='open')return <section className="presentation-console case-presentation" aria-label="Просмотр сохранённого результата">
  <div className="presentation-top"><div><span className="eyebrow">BAZA DROP / ОТКРЫТИЕ</span><b>Результат уже сохранён</b><small>Прокрутка показывает серверный результат, не меняя его.</small></div><button className="ghost" onClick={()=>setStep(frames.length)}>Показать итог</button></div>
  <div className="reel-stack">{frames.map((f,i)=><CaseReel key={i} pool={data.reelItems||[]} winner={f.entries[0].item} index={i} paused={paused} sound={sound&&i===0} onDone={i===frames.length-1?()=>setLanded(true):undefined}/>)}</div>
  <div className="presentation-controls"><button className="ghost" aria-pressed={paused} onClick={()=>setPaused(v=>!v)}>{paused?'Продолжить':'Пауза'}</button><span role="status" className="muted">{paused?'Прокрутка на паузе':landed?'Прокрутка завершена':'Прокрутка · '+frames.length+' кейс(ов)'}</span></div>
 </section>;

 return <section className="presentation-console" aria-label="Просмотр сохранённого результата">
  <div className="presentation-top"><div><span className="eyebrow">BD / ПРОСМОТР РЕЗУЛЬТАТА</span><b>Результат уже сохранён</b><small>Кадры не влияют на выпадение или баланс.</small></div><button className="ghost" onClick={()=>setStep(frames.length)}>Показать итог</button></div>
  <div className="presentation-track" aria-hidden="true">{frames.map((_,i)=><span key={i} className={i<=step?'presentation-track-active':''}/>)}</div>
  <div className="presentation-stage" key={step} data-frame-kind={frame.kind}>
   <div className="presentation-stage-head"><div><span className="muted">Кадр {step+1} из {frames.length}</span><h2>{frame.title}</h2><p>{frame.subtitle}</p></div>{frame.outcome&&<span className="presentation-outcome">{frame.outcome}</span>}</div>
   <div className={'presentation-cards '+(frame.entries.length===1?'presentation-single':'')}>{frame.entries.map((entry,i)=><div key={i} className="presentation-card-wrap"><SnapshotCard item={entry.item} caption={entry.label}/>{entry.total!==undefined&&<div className="presentation-total"><small>Сумма до этого раунда включительно</small><b>{rub(entry.total)}</b></div>}</div>)}</div>
   {frame.kind==='upgrade'&&<div className="presentation-facts"><span>Шанс: <b>{frame.chance?.toFixed(2)??'—'}%</b></span><span>Показание генератора: <b>{frame.roll?.toFixed(2)??'—'}%</b></span></div>}
  </div>
  <div className="presentation-controls"><button className="ghost" onClick={()=>setPaused(v=>!v)} aria-pressed={paused}>{paused?'Продолжить':'Пауза'}</button><span role="status" className="muted">Кадр {step+1} / {frames.length}</span><button className="ghost" onClick={()=>setStep(s=>s+1)}>{step+1===frames.length?'К итогам':'Следующий кадр'}</button></div>
 </section>
}
