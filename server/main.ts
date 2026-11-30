import 'reflect-metadata';
import {NestFactory} from '@nestjs/core';
import {Module,Controller,Get,Post,Param,Query,Body,Req,Res,HttpException} from '@nestjs/common';
import type {Request,Response,NextFunction} from 'express';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {writeFile,readFile,unlink,mkdir} from 'node:fs/promises';
import {acquireLock} from '../lib/storage.mjs';
import {Server} from 'socket.io';
import {Service,fail,int} from './service';
import {dir,localMedia,publicItem,publicCase,mediaStatus} from './catalog';
import {imageType} from '../lib/media.mjs';
import {pagination} from './catalog-query';
import {SteamJobs} from './steam-jobs';
const service=new Service();
const PORT=Number(process.env.BAZA_PORT||8766);
if(!Number.isInteger(PORT)||PORT<1024||PORT>65535)throw Error('Некорректный порт');
const token=randomBytes(32).toString('hex');
const allowed=new Set(['127.0.0.1:'+PORT,'localhost:'+PORT]);
const origins=new Set([...allowed].map(h=>'http://'+h));
const bearer=(r:Request)=>r.headers.authorization?.startsWith('Bearer ')?r.headers.authorization.slice(7):undefined;
let io:Server;
const steamJobs=new SteamJobs(dir(),()=>service.catalog,async()=>{await service.reload();io?.emit('refresh')},()=>service.testPrices);
const rates=new Map<string,{count:number;expires:number}>();
function limit(key:string,max:number){const now=Date.now(),e=rates.get(key);if(!e||e.expires<now){rates.set(key,{count:1,expires:now+60000});return}if(++e.count>max)fail('Слишком много запросов. Подождите минуту.',429)}
function localAdmin(r:Request){const v=r.headers['x-local-admin'];if(typeof v!=='string'||! /^[a-f0-9]{64}$/.test(v)||!timingSafeEqual(Buffer.from(v),Buffer.from(token)))fail('Требуется локальная консоль',403)}
@Controller('api')
class Api {
 @Get('health') health(){return {status:'ok',local:true,version:'0.10.0',catalog:service.catalog.items.length}}
 @Get('catalog') catalog(@Query() q:any){
  const result=service.index.query(q,i=>service.value(i));
  return {...result,items:result.items.map(i=>publicItem(service.snapshot(i))),meta:{importedAt:service.catalog.importedAt,priceSource:service.catalog.priceSource,priceCount:service.catalog.priceCount,priceStatus:service.catalog.priceStatus||'legacy',priceAsOf:service.catalog.priceAsOf||null,priceUpdatedAt:service.catalog.priceUpdatedAt,priceCoverage:service.catalog.priceCoverage,untranslated:service.catalog.untranslated,nameSources:service.catalog.nameSources||null,testPrices:service.testPrices}}
 }
 @Get('catalog/:id/variants') variants(@Param('id') id:string,@Query() q:any){
  const item=service.items.get(id);if(!item)fail('Предмет не найден',404);const list=service.index.variants(item!),{offset,limit}=pagination(q);
  return {total:list.length,items:list.slice(offset,offset+limit).map(i=>publicItem(service.snapshot(i)))};
 }
 private async visibleCase(id:string,r:Request){
  const c=service.cases.get(id);if(!c)fail('Кейс не найден',404);
  if(!c!.official&&!c!.active){const t=bearer(r);if(!t||!(await service.auth(t).catch(()=>({owner:false}))).owner)fail('Кейс не найден',404)}
  return c!;
 }
 @Get('cases') async cases(@Req() r:Request){const t=bearer(r);const owner=t?await service.auth(t).then(u=>u.owner).catch(()=>false):false;return [...service.cases.values()].filter(c=>c.official||c.active||owner).map(c=>publicCase(service.caseView(c)))}
 @Get('cases/:id') async detail(@Param('id') id:string,@Req() r:Request){
  const c=await this.visibleCase(id,r);
  const sum=c!.drops.reduce((s,d)=>s+d.weight,0);
  return {case:publicCase(service.caseView(c!)),drops:c!.drops.filter(d=>service.items.has(d.variants[0])).map(d=>{const i=service.getItem(d.variants[0]);return {group:d.group,item:publicItem(service.snapshot(i)),chance:d.weight/sum*100,variants:d.variants.length}})}
 }
 @Get('cases/:id/variants') async caseVariants(@Param('id') id:string,@Query() q:any,@Req() r:Request){
  const c=await this.visibleCase(id,r),group=c.drops.find(d=>d.group===q.group);
  if(!group)fail('Группа не найдена',404);
  const list=group!.variants.map(id=>service.items.get(id)).filter((i):i is NonNullable<typeof i>=>!!i),{offset,limit}=pagination(q);
  return {total:list.length,missing:group!.variants.length-list.length,items:list.slice(offset,offset+limit).map(i=>publicItem(service.snapshot(i)))};
 }
 @Get('media/status') async imageStatus(){return mediaStatus(service.media)}
 @Get('media/:id') async media(@Param('id') id:string,@Res() r:Response){
  const url=service.media.get(id);if(!url)return r.set('Cache-Control','no-store').status(404).end();
  try {const b=await localMedia(url);const type=imageType(b);if(!type)return r.set('Cache-Control','no-store').set('Retry-After','60').status(503).end();r.set('Cache-Control','private, max-age=86400').type(type).send(b)}catch{return r.set('Cache-Control','no-store').set('Retry-After','60').status(503).end()}
 }
 @Post('register') async register(@Body() d:any){limit('register',8);return service.register(d.login,d.password)}
 @Post('login') async login(@Body() d:any){limit('login',20);return service.login(d.login,d.password)}
 @Post('logout') async logout(@Req() r:Request){await service.auth(bearer(r));await service.logout(bearer(r)!);return {ok:true}}
 @Get('state') async state(@Req() r:Request){const u=await service.auth(bearer(r));return service.state(u.id)}
 @Get('history') async history(@Req() r:Request,@Query() q:any){const u=await service.auth(bearer(r));return service.history(u.id,q)}
 @Get('history/:id') async historyDetail(@Req() r:Request,@Param('id') id:string){const u=await service.auth(bearer(r));return service.historyDetail(u.id,id)}
 @Get('play/status/:requestId') async playStatus(@Req() r:Request,@Param('requestId') requestId:string){
  const u=await service.auth(bearer(r)),result=await service.operationStatus(u,requestId);
  return result.found?{...result,state:await service.state(u.id)}:result
 }
 @Post('play/:mode') async play(@Req() r:Request,@Param('mode') mode:string,@Body() d:any){const u=await service.auth(bearer(r));const result=await service.act(u,mode,d,typeof r.headers['x-request-id']==='string'?r.headers['x-request-id']:undefined);io.emit('refresh');return {result,state:await service.state(u.id)}}
 @Get('admin') async admin(@Req() r:Request,@Query('summary') summary:string){return service.admin(await service.auth(bearer(r)),summary==='1')}
 @Get('admin/audit') async audit(@Req() r:Request,@Query() q:any){return service.audit(await service.auth(bearer(r)),q)}
 @Get('admin/audit/:id') async auditDetail(@Req() r:Request,@Param('id') id:string){return service.auditDetail(await service.auth(bearer(r)),id)}
 @Get('admin/diagnostics') async diagnostics(@Req() r:Request){return service.diagnostics(await service.auth(bearer(r)))}
 @Get('admin/steam') async steam(@Req() r:Request){service.requireOwner(await service.auth(bearer(r)));return steamJobs.status()}
 @Post('admin/prices/bulk') async startBulk(@Req() r:Request){service.requireOwner(await service.auth(bearer(r)));return steamJobs.startBulk()}
 @Post('admin/steam/start') async startSteam(@Req() r:Request,@Body() body:unknown){service.requireOwner(await service.auth(bearer(r)));return steamJobs.start(body)}
 @Post('admin/steam/stop') async stopSteam(@Req() r:Request){service.requireOwner(await service.auth(bearer(r)));return steamJobs.stop()}
 @Post('admin/cases') async save(@Req() r:Request,@Body() d:any){const c=await service.saveCase(await service.auth(bearer(r)),d);io.emit('refresh');return c}
 @Post('admin/balance') async balance(@Req() r:Request,@Body() d:any){const u=await service.auth(bearer(r));service.requireOwner(u);const result=await service.credit(d.login,d.amount,u.id);io.emit('refresh');return result}
 @Post('admin/block') async block(@Req() r:Request,@Body() d:any){if(typeof d.blocked!=='boolean')fail('Некорректный флаг');return service.block(await service.auth(bearer(r)),d.login,d.blocked)}
 @Post('admin/test-prices') async testPrices(@Req() r:Request,@Body() d:any){const u=await service.auth(bearer(r));service.requireOwner(u);if(typeof d.enabled!=='boolean')fail('Некорректный флаг');const result=await service.testMode(d.enabled,u.id);io.emit('refresh');return result}
 @Post('admin/reload') async reload(@Req() r:Request){service.requireOwner(await service.auth(bearer(r)));await service.reload();io.emit('refresh');return {count:service.items.size}}
 @Post('console/:cmd') async console(@Req() r:Request,@Body() d:any,@Param('cmd') cmd:string){
  localAdmin(r);let result;
  if(cmd==='owner')result=await service.register(d.login,d.password,true);
  else if(cmd==='credit')result=await service.credit(d.login,d.amount);
  else if(cmd==='test-prices'){if(typeof d.enabled!=='boolean')fail('Некорректный флаг');result=await service.testMode(d.enabled,null)}
  else if(cmd==='reload'){await service.reload();result={count:service.items.size}}
  else fail('Неизвестная команда',404);
  io.emit('refresh');return result
 }
}
@Module({controllers:[Api]}) class AppModule {}
const release=await acquireLock(dir());
let app:Awaited<ReturnType<typeof NestFactory.create>>|undefined;
try {
await service.init();
app=await NestFactory.create(AppModule,{cors:false});
const expressApp=app.getHttpAdapter().getInstance();
app.use((r:Request,res:Response,next:NextFunction)=>{
 if(!allowed.has(r.headers.host||'')||(r.headers.origin&&!origins.has(r.headers.origin)))return res.status(403).json({message:'Только локальный доступ'});
 res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','no-referrer');res.set('X-Frame-Options','DENY');
 res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'");
 if(r.path.startsWith('/api/')&&!r.path.startsWith('/api/media/'))res.set('Cache-Control','no-store');
 next()
});
const {default:express}=await import('express');
expressApp.disable('x-powered-by');
expressApp.use(express.static(join(process.cwd(),'dist'),{index:false,dotfiles:'deny'}));
expressApp.get('/',(_r:Request,res:Response)=>res.sendFile(join(process.cwd(),'dist/index.html')));
expressApp.get('/admin',(_r:Request,res:Response)=>res.sendFile(join(process.cwd(),'dist/index.html')));
await app.init();
io=new Server(app.getHttpServer(),{allowRequest:(r,cb)=>cb(null,allowed.has(r.headers.host||'')&&(!r.headers.origin||origins.has(r.headers.origin)))});
await app.listen(PORT,'127.0.0.1');await mkdir(dir(),{recursive:true});await writeFile(join(dir(),'console.token'),token,{mode:0o600});
console.log('BAZA DROP · http://127.0.0.1:'+PORT+' · только локальный режим');
if(process.env.BAZA_OPEN_BROWSER==='1'&&process.platform==='win32')spawn('cmd.exe',['/c','start','','http://127.0.0.1:'+PORT],{detached:true,stdio:'ignore'}).unref();
let stopping=false;
// Read-only bulk refresh while the local server runs. No network polling in synthetic mode.
const automatic=process.env.BAZA_BULK_AUTO??process.env.BAZA_STEAM_AUTO;
const autoRefresh=()=>{if(!service.testPrices&&!stopping)void steamJobs.startBulk().catch(e=>console.warn('Market.CSGO: фоновый импорт:',e.message))};
const bulkTimer=automatic==='1'?setInterval(autoRefresh,30*60*1000):null;
if(bulkTimer){bulkTimer.unref();autoRefresh()}

const stop=async()=>{if(stopping)return;stopping=true;if(bulkTimer)clearInterval(bulkTimer);steamJobs.close();try{
 await new Promise<void>(resolve=>io.close(()=>resolve()));await app?.close().catch(()=>{});await service.db.close();await unlink(join(dir(),'console.token')).catch(()=>{});
 }finally{await release();process.exit(0)}};
process.once('SIGINT',stop);process.once('SIGTERM',stop);
}catch(e){await app?.close().catch(()=>{});await service.db?.close().catch(()=>{});await release();throw e}
