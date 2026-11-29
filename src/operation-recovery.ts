import type {ActionKind} from '../server/types';
import {readSession,writeSession,removeSession} from './navigation';

export type PendingOperation={profileId:string;requestId:string;kind:ActionKind;body:Record<string,unknown>;createdAt:string};
export const resultTitles:Record<ActionKind,string>={open:'Результат открытия',sell:'Обмен выполнен',upgrade:'Результат апгрейда',contract:'Результат контракта',battle:'Итоги кейс-батла'};
const key=(id:string)=>'bd-pending-operation-v1:'+id;
const isText=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=180;
const list=(v:unknown,min:number,max:number):v is string[]=>Array.isArray(v)&&v.length>=min&&v.length<=max&&v.every(isText);
export function normalizeOperation(kind:string,body:unknown):Record<string,unknown>|null{
 if(!body||typeof body!=='object'||Array.isArray(body))return null;
 const b=body as Record<string,unknown>;
 switch(kind){
  case 'open':return isText(b.case)&&typeof b.quantity==='number'&&Number.isInteger(b.quantity)&&b.quantity>=1&&b.quantity<=5?{case:b.case,quantity:b.quantity}:null;
  case 'sell':return list(b.ids,1,100)&&new Set(b.ids).size===b.ids.length?{ids:b.ids}:null;
  case 'upgrade':return list(b.ids,1,5)&&new Set(b.ids).size===b.ids.length&&isText(b.target)?{ids:b.ids,target:b.target}:null;
  case 'contract':return list(b.ids,3,10)&&new Set(b.ids).size===b.ids.length?{ids:b.ids}:null;
  case 'battle':return list(b.cases,1,5)&&typeof b.format==='string'&&['1v1','1v1v1','1v1v1v1','2v2'].includes(b.format)?{cases:b.cases,format:b.format}:null;
  default:return null
 }
}
export function parsePending(raw:string|null,profileId:string):PendingOperation|null{
 try{
  if(!raw||raw.length>50000)return null;const x=JSON.parse(raw);
  if(!x||x.profileId!==profileId||typeof x.requestId!=='string'||! /^[a-zA-Z0-9_-]{16,80}$/.test(x.requestId)||typeof x.createdAt!=='string'||!Number.isFinite(Date.parse(x.createdAt)))return null;
  const body=normalizeOperation(x.kind,x.body);if(!body)return null;
  return {profileId,requestId:x.requestId,kind:x.kind,body,createdAt:x.createdAt}
 }catch{return null}
}
export const loadPending=(profileId:string)=>parsePending(readSession(key(profileId)),profileId);
export const savePending=(op:PendingOperation)=>writeSession(key(op.profileId),JSON.stringify(op));
export function clearPending(op:PendingOperation){
 if(loadPending(op.profileId)?.requestId===op.requestId)removeSession(key(op.profileId))
}
