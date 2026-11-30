import React,{useEffect,useRef} from 'react';
import {mechanicalTick,soundAllowed} from './case-audio';
import type {Item} from '../server/types';
import {Picture} from './item-inspector';
import {rub} from './mode-model';

export const REEL_DURATION=2400;
export const REEL_STOP=17;
// Decorative, deterministic sequence. The stop is always the actual receipt item.
export function buildReel(pool:Item[],winner:Item,offset=0){
 const candidates=pool.length?pool:[winner];
 return Array.from({length:25},(_,i)=>i===REEL_STOP?winner:candidates[(i+offset)%candidates.length]);
}
function ReelItem({item}:{item:Item}){
 return <div className="reel-cell" style={{'--reel-rarity':/^#[0-9a-f]{6}$/i.test(item.color)?item.color:'#9298a2'} as React.CSSProperties}><div className="reel-cell-inner"><Picture src={item.image} alt=""/><b>{item.name}</b><small>{rub(item.price)}</small></div></div>
}
export function CasePreview({items}:{items:Item[]}){
 return items.length?<div className="case-preview"><div className="case-preview-label"><span>СОДЕРЖИМОЕ КЕЙСА</span><span>{items.length} групп</span></div><div className="case-preview-strip" aria-hidden="true">{items.slice(0,8).map((item,i)=><ReelItem key={i} item={item}/>)}</div></div>:null;
}
export function CaseReel({pool,winner,index,paused,onDone,sound=false}:{pool:Item[];winner:Item;index:number;paused:boolean;onDone?:()=>void;sound?:boolean}){
 const sequence=buildReel(pool,winner,index);
 const viewport=useRef<HTMLDivElement>(null),track=useRef<HTMLDivElement>(null),last=useRef<number|null>(null);
 useEffect(()=>{
  if(!sound||paused)return;
  let frame=0;last.current=null;
  const update=()=>{
   const v=viewport.current,t=track.current,cell=t?.firstElementChild;
   if(v&&t&&cell){
    const vr=v.getBoundingClientRect(),pos=t.getBoundingClientRect(),width=cell.getBoundingClientRect().width;
    if(width>0){const current=Math.floor((vr.left+vr.width/2-pos.left)/width);
     if(last.current!==null&&current!==last.current&&soundAllowed(sound,true,false,paused,document.hidden))mechanicalTick();
     last.current=current;
    }
    // Stop evaluating once the reel is aligned; never emit further clicks on the result.
    if(last.current!==REEL_STOP)frame=requestAnimationFrame(update);
   }
  };
  frame=requestAnimationFrame(update);return()=>cancelAnimationFrame(frame);
 },[sound,paused]);

 return <div className="reel-row"><span className="reel-label">Кейс {index+1}</span><div ref={viewport} className="reel-viewport" data-winner-id={winner.id} aria-hidden="true"><div ref={track} className="reel-track" onAnimationEnd={()=>{if(sound&&soundAllowed(sound,true,false,paused,document.hidden))mechanicalTick(true);onDone?.()}} style={{'--reel-stop':-REEL_STOP-.5,'--reel-duration':REEL_DURATION+'ms',animationPlayState:paused?'paused':'running'} as React.CSSProperties}>{sequence.map((item,i)=><div className="reel-segment" key={i} data-stop={i===REEL_STOP?'true':undefined} data-item-id={item.id}><ReelItem item={item}/></div>)}</div><span className="reel-pointer"/></div></div>
}
