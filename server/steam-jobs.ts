import {spawn,type ChildProcess} from 'node:child_process';
import {join} from 'node:path';
import {bulkCoverage,readBulkReport} from '../lib/bulk-prices.mjs';
import {readLock} from '../lib/storage.mjs';
import {readSync,emptySync,cooling,steamCoverage,parseBatchOptions} from '../lib/steam-sync.mjs';
import type {Catalog,SteamBatchOptions,SteamStatus} from './types';
import {fail} from './service';

// A single managed child, shared by START.bat and the owner API. The disk lock also protects CLI imports.
export class SteamJobs {
 private worker:ChildProcess|null=null;
 private starting=false;
 private stopping=false;
 private closing=false;
 constructor(private root:string,private catalog:()=>Catalog,private reload:()=>Promise<void>,private testPrices:()=>boolean,private launch:typeof spawn=spawn){}
 async status():Promise<SteamStatus>{
  let sync=emptySync(),reportError:string|null=null;
  try{sync=await readSync(this.root)}catch(e){reportError=(e as Error).message}
  const lock=await readLock(this.root,'catalog'),active=!!this.worker||this.starting||!!lock;
  if(!active&&sync.batch?.state==='running')sync={...sync,batch:{...sync.batch,state:'paused',current:null,message:'Предыдущий процесс не завершил отчёт. Сохранённые котировки можно перечитать.'}};
  let bulkReport=await readBulkReport(this.root).catch(()=>null);
  if(!active&&bulkReport?.state==='running')bulkReport={...bulkReport,state:'paused',message:'Процесс не завершил отчёт'};
  return {...steamCoverage(this.catalog()),bulk:bulkCoverage(this.catalog()),bulkReport,sync,active,managed:!!this.worker,stopping:this.stopping,reportError,testPrices:this.testPrices(),checkedAt:new Date().toISOString()}
 }
 async start(input:unknown){
  let options:SteamBatchOptions;
  try{options=parseBatchOptions(input)}catch(e){return fail((e as Error).message)}
  if(options.caseName&&!this.catalog().cases.some(k=>k.official&&k.id===options.caseName))return fail('Выберите официальный кейс из списка');
  if(this.closing||this.worker||this.starting)return fail('Импорт уже выполняется',409);
  this.starting=true;
  try{
   if(await readLock(this.root,'catalog'))return fail('Каталог занят другим импортом или требует диагностики',409);
   const sync=await readSync(this.root).catch(e=>fail((e as Error).message,409));
   if(cooling(sync))return fail('Steam: пауза до '+sync.cooldownUntil+' ('+sync.cooldownReason+')',409);
   if(this.closing)return fail('Сервер завершает работу',409);
   const args=[join(process.cwd(),'scripts','import-steam-prices.mjs'),'--scope='+options.scope,'--limit='+options.limit,...(options.caseName?['--case='+options.caseName]:[])];
   this.runWorker(args);
   return {started:true};
  }finally{this.starting=false}
 }
 async startBulk(){
  if(this.closing||this.worker||this.starting)return fail('Импорт уже выполняется',409);
  this.starting=true;
  try{
   if(await readLock(this.root,'catalog'))return fail('Каталог занят другим импортом',409);
   const report=await readBulkReport(this.root).catch(e=>fail((e as Error).message,409));
   if(report?.cooldownUntil&&Date.parse(report.cooldownUntil)>Date.now())return fail('Market.CSGO: пауза до '+report.cooldownUntil,409);
   if(this.closing)return fail('Сервер завершает работу',409);
   this.runWorker([join(process.cwd(),'scripts','import-bulk-prices.mjs')]);
   return {started:true};
  }finally{this.starting=false}
 }
 private runWorker(args:string[]){
   const child=this.launch(process.execPath,args,{env:{...process.env,BAZA_DATA_DIR:this.root},stdio:['ignore','inherit','inherit','ipc'],windowsHide:true});
   this.worker=child;this.stopping=false;
   child.on('error',e=>console.warn('Импорт: процесс:',e.message));
   child.on('close',async code=>{
    if(this.worker!==child)return;
    try{if(code===0&&!this.closing)await this.reload()}catch(e){console.warn('Импорт: перечитывание каталога:',(e as Error).message)}
    finally{this.worker=null;this.stopping=false}
   });
 }
 stop(){
  if(!this.worker||!this.worker.connected)return fail('Нет управляемого импорта. Консольный пакет остановите в его консоли.',409);
  if(this.stopping)return {stopping:true};
  this.stopping=true;
  this.worker.send({type:'stop'},e=>{if(e)console.warn('Steam: остановка:',e.message)});
  return {stopping:true}
 }
 close(){
  this.closing=true;
  if(this.worker?.connected)this.worker.send({type:'stop'},()=>{});
 }
}
