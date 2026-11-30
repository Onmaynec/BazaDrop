import {PGlite} from '@electric-sql/pglite';
import {randomBytes,randomInt,randomUUID,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpException} from '@nestjs/common';
import {dir,draw,loadCatalog,publicCase,publicItem,mediaKey,allowedMedia,mediaStatus} from './catalog';
import {CatalogIndex,pagination} from './catalog-query';
import type {Catalog,Case,Item,User,Holding,Event,HistoryPage,ActionKind,OperationReceipt,AuditEvent,AuditPage,AdminDiagnostics} from './types';
export const fail=(message:string,status=400):never=>{throw new HttpException(message,status)};
export const int=(v:any,min:number,max:number):number=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('Недопустимое целое число');return v};
const nonempty=(v:any,max:number)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Некорректный текст');return v.trim() as string};
export const hashPassword=(password:string,salt=randomBytes(16).toString('hex'))=>salt+':'+scryptSync(password,salt,64).toString('hex');
export const verifyPassword=(password:string,stored:string)=>{const [salt,hex]=stored.split(':');return !!salt&&hex?.length===128&&timingSafeEqual(Buffer.from(hex,'hex'),Buffer.from(hashPassword(password,salt).split(':')[1],'hex'))};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const MAX=100_000_000_000;
type DB=Pick<PGlite,'query'|'exec'>;
type Row={id:string;login:string;password:string;balance:string|number;owner:boolean;blocked:boolean};
export class Service {
 db!:PGlite; catalog!:Catalog; items=new Map<string,Item>(); cases=new Map<string,Case>(); media=new Map<string,string>(); testPrices=false; index=new CatalogIndex([]);
 async init(db?:PGlite,catalog?:Catalog){
  await mkdir(dir(),{recursive:true});this.db=db||new PGlite(join(dir(),'db'));await this.db.waitReady;
  await this.db.exec(`
   CREATE TABLE IF NOT EXISTS users(id text PRIMARY KEY,login text UNIQUE NOT NULL,password text NOT NULL,balance bigint NOT NULL DEFAULT 0 CHECK(balance>=0),owner boolean NOT NULL DEFAULT false,blocked boolean NOT NULL DEFAULT false);
   CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON users(owner) WHERE owner;
   CREATE TABLE IF NOT EXISTS sessions(token text PRIMARY KEY,uid text NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires timestamptz NOT NULL);
   CREATE TABLE IF NOT EXISTS inventory(id text PRIMARY KEY,uid text NOT NULL REFERENCES users(id),item text NOT NULL,snapshot jsonb NOT NULL,created timestamptz NOT NULL DEFAULT now());
   CREATE TABLE IF NOT EXISTS events(id text PRIMARY KEY,uid text REFERENCES users(id),kind text NOT NULL,delta bigint NOT NULL,details jsonb NOT NULL,created timestamptz NOT NULL DEFAULT now());
   CREATE TABLE IF NOT EXISTS custom_cases(id text PRIMARY KEY,payload jsonb NOT NULL);
   CREATE TABLE IF NOT EXISTS settings(key text PRIMARY KEY,value jsonb NOT NULL);
   CREATE TABLE IF NOT EXISTS requests(uid text NOT NULL REFERENCES users(id),request_id text NOT NULL,payload_hash text NOT NULL,response jsonb NOT NULL,created timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(uid,request_id));
   CREATE INDEX IF NOT EXISTS inventory_user ON inventory(uid,created DESC);
   CREATE INDEX IF NOT EXISTS events_user ON events(uid,created DESC);
   CREATE INDEX IF NOT EXISTS events_history ON events(uid,created DESC,id DESC);
   CREATE INDEX IF NOT EXISTS events_history_kind ON events(uid,kind,created DESC,id DESC);
   CREATE TABLE IF NOT EXISTS history_media(id text PRIMARY KEY,url text NOT NULL);
  `);
  const setting=await this.one<any>(this.db,"SELECT value FROM settings WHERE key='testPrices'");
  this.testPrices=setting?.value===true;
  await this.reload(catalog);return this
 }
 async reload(catalog?:Catalog){
  // Подготовить целиком новую версию, затем заменить ссылки одним шагом.
  const next=catalog||await loadCatalog(),items=new Map(next.items.map(i=>[i.id,i])),cases=new Map(next.cases.map(c=>[c.id,c]));
  const rows=await this.db.query<{payload:Case}>('SELECT payload FROM custom_cases');
  for(const {payload} of rows.rows){
   const missing=payload.drops.flatMap(d=>d.variants.filter(id=>!items.has(id)));
   cases.set(payload.id,{...payload,complete:!missing.length,missing});
  }
  const media=new Map<string,string>(); for(const item of [...items.values(),...cases.values()])if(item.image)media.set(mediaKey(item.image),item.image);
  const held=await this.db.query<{snapshot:Item}>('SELECT DISTINCT snapshot FROM inventory');
  for(const {snapshot} of held.rows)if(snapshot.image)media.set(mediaKey(snapshot.image),snapshot.image);
  const historical=await this.db.query<{id:string;url:string}>('SELECT id,url FROM history_media');
  for(const {id,url} of historical.rows)if(allowedMedia(url)&&mediaKey(url)===id)media.set(id,url);
  this.index=new CatalogIndex(next.items);this.catalog=next;this.items=items;this.cases=cases;this.media=media;
 }
 async one<T>(db:DB,q:string,params:any[]=[]):Promise<T|undefined>{return (await db.query<T>(q,params)).rows[0]}
 async log(db:DB,uid:string|null,kind:string,delta=0,details:any={}){await db.query('INSERT INTO events(id,uid,kind,delta,details) VALUES($1,$2,$3,$4,$5)',[randomUUID(),uid,kind,delta,JSON.stringify(details)])}
 user(row:Row):User{return {id:row.id,login:row.login,balance:Number(row.balance),owner:row.owner,blocked:row.blocked}}
 // Values from imported reference prices remain intact. Fixture values have no monetary meaning and exist only in opt-in local test mode.
 value(i:Item){return this.testPrices?10000+(parseInt(createHash('sha256').update(i.id).digest('hex').slice(0,6),16)%100000):i.price}
 casePrice(c:Case){return this.testPrices&&c.official?10000:c.price}
 caseView(c:Case):Case{
  const variants=[...new Set(c.drops.flatMap(d=>d.variants))];
  return {...c,price:this.casePrice(c),priceProvider:this.testPrices&&c.official?undefined:c.priceProvider,priceAsOf:this.testPrices&&c.official?null:c.priceAsOf,pricedVariants:variants.filter(id=>{const item=this.items.get(id);return item&&this.value(item)!==null}).length,totalVariants:variants.length};
 }
 async register(login:any,password:any,owner=false):Promise<User>{
  login=nonempty(login,32).toLowerCase();if(!/^[a-zа-яё0-9_-]{3,32}$/iu.test(login))fail('Логин: 3–32 буквы, цифры, _ или -');
  if(typeof password!=='string'||password.length<10||password.length>128)fail('Пароль: от 10 до 128 символов');
  return this.db.transaction(async tx=>{
   if(await this.one(tx,'SELECT id FROM users WHERE login=$1',[login]))fail('Логин уже занят',409);
   if(owner&&await this.one(tx,'SELECT id FROM users WHERE owner'))fail('Владелец уже существует',409);
   const id=randomUUID();await tx.query('INSERT INTO users(id,login,password,owner) VALUES($1,$2,$3,$4)',[id,login,hashPassword(password),owner]);
   await this.log(tx,id,owner?'owner_created':'register');return {id,login,balance:0,owner,blocked:false}
  })
 }
 async login(login:any,password:any){
  if(typeof login!=='string'||typeof password!=='string'||password.length>128)fail('Неверный логин или пароль',401);
  const row=await this.one<Row>(this.db,'SELECT * FROM users WHERE login=$1',[login.toLowerCase()]);
  if(!row||!verifyPassword(password,row.password)||row.blocked)fail('Неверный логин или пароль либо профиль заблокирован',401);
  const u=row!;const token=randomBytes(32).toString('base64url');await this.db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')",[digest(token),u.id]);return {token,user:this.user(u)}
 }
 async auth(token?:string):Promise<User>{
  const r=token&&await this.one<Row>(this.db,'SELECT u.* FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=$1 AND s.expires>now() AND NOT u.blocked',[digest(token)]);
  if(!r)fail('Войдите в аккаунт',401);return this.user(r as Row)
 }
 async logout(token:string){await this.db.query('DELETE FROM sessions WHERE token=$1',[digest(token)])}
 requireOwner(u:User){if(!u.owner)fail('Только владелец',403)}
 async getUser(db:DB,id:string){const r=await this.one<Row>(db,'SELECT * FROM users WHERE id=$1 FOR UPDATE',[id]);if(!r||r.blocked)fail('Профиль недоступен',403);return this.user(r!)}
 async change(db:DB,id:string,delta:number){
  const u=await this.getUser(db,id);const b=u.balance+delta;if(!Number.isSafeInteger(b)||b<0||b>MAX)fail(b<0?'Недостаточно тестового баланса':'Лимит тестового баланса');
  await db.query('UPDATE users SET balance=$1 WHERE id=$2',[b,id]);return b
 }
 async credit(login:any,amount:any,actor:string|null=null){
  const n=int(amount,-MAX,MAX);if(!n)fail('Сумма не должна быть нулевой');
  return this.db.transaction(async tx=>{const row=await this.one<Row>(tx,'SELECT * FROM users WHERE login=$1',[nonempty(login,32).toLowerCase()]);if(!row)fail('Пользователь не найден',404);
   const balance=await this.change(tx,row!.id,n);await this.log(tx,row!.id,'admin_balance',n,{actor});return {balance}
  })
 }
 getItem(id:any):Item{if(typeof id!=='string'||!this.items.has(id))fail('Предмет не найден');return this.items.get(id)!}
 getCase(id:any):Case{if(typeof id!=='string'||!this.cases.has(id))fail('Кейс не найден');const c=this.cases.get(id)!;if(!c.active||!c.complete||!c.drops.length||c.drops.some(d=>!d.variants.length||d.variants.some(id=>!this.items.has(id))||!Number.isFinite(d.weight)||d.weight<=0))fail('Кейс пока недоступен');return c}
 snapshot(item:Item):Item{const {priceProvider,...base}=item;return {...base,...(!this.testPrices&&priceProvider?{priceProvider}:{}),price:this.value(item),priceOrigin:this.testPrices?'test':item.price===null?'unknown':'market',priceAsOf:this.testPrices||item.price===null?null:item.priceAsOf!==undefined?item.priceAsOf:this.catalog.priceAsOf||this.catalog.importedAt}}
 async grant(db:DB,uid:string,itemId:string):Promise<Holding>{
  const snapshot=this.snapshot(this.getItem(itemId));const id=randomUUID();await db.query('INSERT INTO inventory(id,uid,item,snapshot) VALUES($1,$2,$3,$4)',[id,uid,itemId,JSON.stringify(snapshot)]);return {id,item:publicItem(snapshot),created:new Date().toISOString()}
 }
 async held(db:DB,uid:string,ids:any,min:number,max:number){
  if(!Array.isArray(ids)||ids.length<min||ids.length>max||ids.some(x=>typeof x!=='string')||new Set(ids).size!==ids.length)fail('Выберите допустимое количество разных предметов');
  const rows=[];for(const id of ids){const r=await this.one<{id:string;snapshot:Item}>(db,'SELECT id,snapshot FROM inventory WHERE id=$1 AND uid=$2 FOR UPDATE',[id,uid]);if(!r)fail('Предмет уже использован или не принадлежит вам');rows.push(r!)}return rows
 }
 async remove(db:DB,uid:string,rows:{id:string}[]){for(const r of rows)await db.query('DELETE FROM inventory WHERE uid=$1 AND id=$2',[uid,r.id])}
 total(rows:{snapshot:Item}[]){if(rows.some(r=>r.snapshot.price===null))fail('У выбранного предмета нет справочной цены');return rows.reduce((a,r)=>a+r.snapshot.price!,0)}
 async state(uid:string){
  return this.db.transaction(async tx=>{
  const u=await this.one<Row>(tx,'SELECT * FROM users WHERE id=$1',[uid]);
  if(!u)fail('Профиль не найден',404);
  const inv=await tx.query<{id:string;snapshot:Item;created:string}>('SELECT id,snapshot,created FROM inventory WHERE uid=$1 ORDER BY created DESC',[uid]);
  const events=await tx.query<any>('SELECT id,kind,delta,details,created FROM events WHERE uid=$1 ORDER BY created DESC,id DESC LIMIT 100',[uid]);
  return {user:this.user(u!),inventory:inv.rows.map(r=>({id:r.id,item:publicItem(r.snapshot),created:r.created})),events:events.rows.map(e=>({...e,delta:Number(e.delta)})),testPrices:this.testPrices}
  })
 }
 // Исторические снимки неизменяемы, доступны только соответствующему профилю.
 async history(uid:string,q:Record<string,unknown>):Promise<HistoryPage>{
  const {offset,limit:requested}=pagination(q),limit=Math.min(50,requested);
  const kind=q.kind===undefined||q.kind===''?null:q.kind;
  if(kind!==null&&(typeof kind!=='string'||kind.length>40||! /^[a-z_]+$/.test(kind)))fail('Некорректный тип операции');
  return this.db.transaction(async tx=>{
   const params=[uid,kind];
   const where='uid=$1 AND ($2::text IS NULL OR kind=$2)';
   const count=await this.one<{count:string|number}>(tx,'SELECT count(*) AS count FROM events WHERE '+where,params);
   const entries=await tx.query<Event>(`SELECT id,kind,delta,created,jsonb_strip_nulls(jsonb_build_object('case',details->'case','success',details->'success','count',details->'count','quantity',details->'quantity','format',details->'format','receipt',details->'receipt','winner',details->'winner')) AS details FROM events WHERE ${where} ORDER BY created DESC,id DESC LIMIT $3 OFFSET $4`,[...params,limit,offset]);
   const kinds=await tx.query<{kind:string}>('SELECT DISTINCT kind FROM events WHERE uid=$1 ORDER BY kind',[uid]);
   return {total:Number(count?.count||0),limit,offset,events:entries.rows.map(e=>({...e,delta:Number(e.delta)})),kinds:kinds.rows.map(e=>e.kind)}
  })
 }
 async historyDetail(uid:string,id:string):Promise<Event>{
  const row=await this.one<Event>(this.db,'SELECT id,kind,delta,details,created FROM events WHERE uid=$1 AND id=$2',[uid,id]);
  if(!row)fail('Операция не найдена',404);return {...row!,delta:Number(row!.delta)};
 }
 async recordAction<T extends object>(tx:DB,u:User,route:ActionKind,result:T,priceMode:OperationReceipt['priceMode']){
  const after=await this.getUser(tx,u.id),receipt:OperationReceipt={id:randomUUID(),kind:route,created:new Date().toISOString(),balanceBefore:u.balance,balanceAfter:after.balance,priceMode};
  const details={...result,receipt};
  // Храним URL отдельно от публичного результата, чтобы старые карточки
  // не теряли изображения после обмена предмета или обновления каталога.
  const keys=new Set<string>();
  const visit=(v:unknown)=>{if(!v||typeof v!=='object')return;if(Array.isArray(v)){v.forEach(visit);return}for(const [key,value] of Object.entries(v)){if(key==='image'&&typeof value==='string'&&/^\/api\/media\/[a-f0-9]{64}$/.test(value))keys.add(value.slice(11));else visit(value)}};
  visit(result);
  for(const key of keys){const url=this.media.get(key);if(url&&allowedMedia(url))await tx.query('INSERT INTO history_media(id,url) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',[key,url])}
  await tx.query('INSERT INTO events(id,uid,kind,delta,details,created) VALUES($1,$2,$3,$4,$5,$6)',[receipt.id,u.id,route,after.balance-u.balance,JSON.stringify(details),receipt.created]);
  return details;
 }
 async operationStatus(u:User,requestId:string){
  if(typeof requestId!=='string'||! /^[a-zA-Z0-9_-]{16,80}$/.test(requestId))fail('Некорректный идентификатор операции');
  const row=await this.one<{response:unknown}>(this.db,'SELECT response FROM requests WHERE uid=$1 AND request_id=$2',[u.id,requestId]);
  return row?{found:true,result:row.response}:{found:false}
 }
 async act(u:User,route:string,d:any,requestId?:string){
  if(!d||typeof d!=='object'||Array.isArray(d))fail('Некорректный запрос');
  if(requestId!==undefined&&(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)))fail('Некорректный идентификатор операции');
  const payloadHash=digest(route+':'+JSON.stringify(d));
  return this.db.transaction(async tx=>{
   const current=await this.getUser(tx,u.id);
   if(requestId){
    const old=await this.one<{payload_hash:string;response:Awaited<ReturnType<Service['executeAction']>>&{receipt?:OperationReceipt}}>(tx,'SELECT payload_hash,response FROM requests WHERE uid=$1 AND request_id=$2',[u.id,requestId]);
    if(old){if(old.payload_hash!==payloadHash)fail('Идентификатор уже использован для другого запроса',409);return old.response}
   }
   const priceMode=this.testPrices?'test':'reference';
   const action=await this.executeAction(tx,current,route,d);
   const result=await this.recordAction(tx,current,route as ActionKind,action,priceMode);
   if(requestId)await tx.query('INSERT INTO requests(uid,request_id,payload_hash,response) VALUES($1,$2,$3,$4)',[u.id,requestId,payloadHash,JSON.stringify(result)]);
   return result
  })
 }
 async executeAction(tx:DB,u:User,route:string,d:any){
   if(route==='open'){
    const c=this.getCase(d.case),qty=int(d.quantity,1,5),price=this.casePrice(c);if(price===null)fail('Импортируйте справочные цены');
    await this.change(tx,u.id,-price!*qty);const items=[];for(let i=0;i<qty;i++)items.push(await this.grant(tx,u.id,draw(c)));
    return {case:c.name,quantity:qty,unitPrice:price,items};
   }
   if(route==='sell'){
    const rows=await this.held(tx,u.id,d.ids,1,100),amount=this.total(rows);await this.remove(tx,u.id,rows);await this.change(tx,u.id,amount);return {amount,count:rows.length,inputs:rows.map(r=>publicItem(r.snapshot))};
   }
   if(route==='upgrade'){
    const rows=await this.held(tx,u.id,d.ids,1,5),sum=this.total(rows),target=this.getItem(d.target),price=this.value(target);
    if(price===null||price<=sum||sum<=0)fail('Цель должна иметь справочную цену выше стоимости выбранных предметов');
    const chance=Math.min(9500,Math.floor(sum*10000/price!)),roll=randomInt(10000);
    if(chance<1)fail('Вероятность слишком мала для тестовой модели');
    await this.remove(tx,u.id,rows);const item=roll<chance?await this.grant(tx,u.id,target.id):null;
    return {success:!!item,item,chance:chance/100,roll:roll/100,inputs:rows.map(r=>publicItem(r.snapshot)),target:publicItem(this.snapshot(target))};
   }
   if(route==='contract'){
    const rows=await this.held(tx,u.id,d.ids,3,10),total=this.total(rows),min=Math.floor(total/2),max=Math.floor(total*1.5);
    const pool=[...this.items.values()].filter(i=>{const p=this.value(i);return p!==null&&p>=min&&p<=max});
    if(!pool.length)fail('Нет предметов в диапазоне контракта');await this.remove(tx,u.id,rows);
    const item=await this.grant(tx,u.id,pool[randomInt(pool.length)].id);return {item,min,max,inputs:rows.map(r=>publicItem(r.snapshot))};
   }
   if(route==='battle'){
    if(!Array.isArray(d.cases)||d.cases.length<1||d.cases.length>5)fail('Выберите 1–5 кейсов');
    const cs:Case[]=d.cases.map((id:any)=>this.getCase(id));
    const fmt=d.format,players=({'1v1':2,'1v1v1':3,'1v1v1v1':4,'2v2':4} as Record<string,number>)[fmt];if(![2,3,4].includes(players))fail('Неизвестный формат');
    if(cs.some(c=>this.casePrice(c)===null))fail('Не хватает справочных цен кейсов');
    if(cs.some(c=>c.drops.some(x=>x.variants.some(id=>this.value(this.getItem(id))===null))))fail('Для сравнения раундов необходимо импортировать все цены выбранных кейсов или включить тестовые цены');
    const price=cs.reduce((s,c)=>s+this.casePrice(c)!,0);await this.change(tx,u.id,-price);
    const rounds=cs.map(c=>({case:c.name,price:this.casePrice(c),items:Array.from({length:players},()=>this.getItem(draw(c)))}));
    const scores=Array.from({length:players},(_,i)=>rounds.reduce((sum,r)=>sum+this.value(r.items[i])!,0));
    const totals=fmt==='2v2'?[scores[0]+scores[1],scores[2]+scores[3]]:scores;
    const tied=totals.map((x,i)=>x===Math.max(...totals)?i:-1).filter(x=>x>=0),winner=tied[randomInt(tied.length)];
    const reward=[];if(winner===0){const all=rounds.flatMap(r=>r.items);const awarded=fmt==='2v2'?all.filter((_,i)=>i%2===0):all;for(const i of awarded)reward.push(await this.grant(tx,u.id,i.id))}
    const result={rounds:rounds.map(r=>({...r,items:r.items.map(i=>publicItem(this.snapshot(i)))})),scores,winner,format:fmt,items:reward};
    return result
   }
   return fail('Неизвестная операция',404)
 }
 async saveCase(u:User,d:any){
  this.requireOwner(u);if(!d||typeof d!=='object'||Array.isArray(d))fail('Некорректный кейс');const name=nonempty(d.name,80),desc=typeof d.description==='string'?d.description.slice(0,500):'';
  const price=int(d.price,1,MAX);if(!Array.isArray(d.drops)||d.drops.length<2||d.drops.length>100)fail('Нужно 2–100 предметов');
  const drops=d.drops.map((x:any)=>{if(!x||typeof x!=='object')fail('Некорректный предмет кейса');const i=this.getItem(x.id);return {group:i.id,variants:[i.id],weight:int(x.weight,1,100000)}});
  if(new Set(drops.map((x:any)=>x.group)).size!==drops.length||drops.reduce((s:number,x:any)=>s+x.weight,0)!==100000)fail('Шансы уникальных предметов должны суммироваться до 100%');
  if(d.id&&(!this.cases.has(d.id)||this.cases.get(d.id)?.official))fail('Оригинальные кейсы нельзя изменять');
  if(d.coverItem!=null&&!drops.some((x:any)=>x.group===d.coverItem))fail('Обложка должна быть предметом из состава кейса');
  const c:Case={id:d.id||'custom-'+randomUUID(),name,description:desc,image:d.coverItem?this.getItem(d.coverItem).image:null,coverItem:d.coverItem||null,price,official:false,active:d.active===true,complete:true,drops,probability:'Авторская таблица'};
  await this.db.transaction(async tx=>{await tx.query('INSERT INTO custom_cases VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload',[c.id,JSON.stringify(c)]);await this.log(tx,u.id,'case_saved',0,{case:c.id,active:c.active})});this.cases.set(c.id,c);if(c.image)this.media.set(mediaKey(c.image),c.image);return publicCase(c)
 }
 async testMode(enabled:boolean,actor:string|null){
  await this.db.transaction(async tx=>{await tx.query("INSERT INTO settings VALUES('testPrices',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[JSON.stringify(enabled)]);await this.log(tx,actor,'test_prices',0,{enabled})});
  this.testPrices=enabled;return {enabled}
 }
 async block(u:User,login:string,blocked:boolean){this.requireOwner(u);const r=await this.one<Row>(this.db,'SELECT * FROM users WHERE login=$1',[login]);if(!r||r.owner)fail('Нельзя изменить этот профиль');await this.db.transaction(async tx=>{await tx.query('UPDATE users SET blocked=$1 WHERE id=$2',[blocked,r!.id]);if(blocked)await tx.query('DELETE FROM sessions WHERE uid=$1',[r!.id]);await this.log(tx,u.id,'user_block',0,{login,blocked})});return {blocked}}
 async audit(u:User,q:Record<string,unknown>):Promise<AuditPage>{
  this.requireOwner(u);
  const {offset,limit:requested}=pagination(q),limit=Math.min(50,requested);
  const kind=q.kind===undefined||q.kind===''?null:q.kind,uid=q.uid===undefined||q.uid===''?null:q.uid;
  if(kind!==null&&(typeof kind!=='string'||kind.length>40||! /^[a-z_]+$/.test(kind)))fail('Некорректный тип операции');
  if(uid!==null&&(typeof uid!=='string'||uid.length>80))fail('Некорректный профиль');
  return this.db.transaction(async tx=>{
   const where="($1::text IS NULL OR e.kind=$1) AND ($2::text IS NULL OR ($2='system' AND e.uid IS NULL) OR e.uid=$2)";
   const params=[kind,uid];
   const total=await this.one<{count:string|number}>(tx,'SELECT count(*) count FROM events e WHERE '+where,params);
   const entries=await tx.query<AuditEvent>(`SELECT e.id,e.uid,u.login,e.kind,e.delta,e.created,jsonb_strip_nulls(jsonb_build_object('case',e.details->'case','success',e.details->'success','count',e.details->'count','quantity',e.details->'quantity','format',e.details->'format','receipt',e.details->'receipt','winner',e.details->'winner')) AS details FROM events e LEFT JOIN users u ON u.id=e.uid WHERE ${where} ORDER BY e.created DESC,e.id DESC LIMIT $3 OFFSET $4`,[...params,limit,offset]);
   const kinds=await tx.query<{kind:string}>('SELECT DISTINCT kind FROM events ORDER BY kind');
   return {total:Number(total?.count||0),offset,limit,events:entries.rows.map(e=>({...e,delta:Number(e.delta)})),kinds:kinds.rows.map(e=>e.kind)}
  })
 }
 async auditDetail(u:User,id:string):Promise<AuditEvent>{
  this.requireOwner(u);const row=await this.one<AuditEvent>(this.db,'SELECT e.id,e.uid,u.login,e.kind,e.delta,e.details,e.created FROM events e LEFT JOIN users u ON u.id=e.uid WHERE e.id=$1',[id]);
  if(!row)fail('Операция не найдена',404);return {...row!,delta:Number(row!.delta)}
 }
 async diagnostics(u:User):Promise<AdminDiagnostics>{
  this.requireOwner(u);
  const report=async (name:string)=>{try{return JSON.parse(await readFile(join(dir(),name),'utf8'))}catch{return null}};
  const [database,media,lastSourceReport,lastImageReport]=await Promise.all([this.db.transaction(async tx=>{
   const counts=await this.one<Record<string,string|number>>(tx,`SELECT (SELECT count(*) FROM users) profiles,(SELECT count(*) FROM users WHERE blocked) blocked,(SELECT count(*) FROM inventory) inventory,(SELECT count(*) FROM inventory WHERE snapshot->>'price' IS NULL) unpriced,(SELECT count(*) FROM events) events,(SELECT count(*) FROM requests) requests,(SELECT count(*) FROM history_media) AS "historicalImages"`);
   const held=await tx.query<{item:string;count:string|number}>('SELECT item,count(*) count FROM inventory GROUP BY item');
   return {profiles:Number(counts!.profiles),blocked:Number(counts!.blocked),inventory:Number(counts!.inventory),unpriced:Number(counts!.unpriced),events:Number(counts!.events),requests:Number(counts!.requests),historicalImages:Number(counts!.historicalImages),absentFromCatalog:held.rows.filter(h=>!this.items.has(h.item)).reduce((total,h)=>total+Number(h.count),0)}
  }),mediaStatus(this.media),report('catalog-source-report.json'),report('image-cache-report.json')]);
  const cases=[...this.cases.values()],catalog=this.catalog;
  return {version:'0.10.0',checkedAt:new Date().toISOString(),testPrices:this.testPrices,catalog:{items:catalog.items.length,prices:catalog.priceCount,official:cases.filter(c=>c.official).length,custom:cases.filter(c=>!c.official).length,drafts:cases.filter(c=>!c.official&&!c.active).length,incomplete:cases.filter(c=>!c.complete).length,importedAt:catalog.importedAt,priceStatus:catalog.priceStatus||'legacy',priceAsOf:catalog.priceAsOf||null,sourceStatus:catalog.sourceStatus||{},sourceDetails:catalog.sourceDetails,priceCoverage:catalog.priceCoverage,nameSources:catalog.nameSources||null},database,media,lastSourceReport,lastImageReport}
 }
 async admin(u:User,summaryOnly=false){this.requireOwner(u);const users=await this.db.query<Row>('SELECT * FROM users ORDER BY login');const events=summaryOnly?{rows:[]}:await this.db.query<any>('SELECT id,uid,kind,delta,details,created FROM events ORDER BY created DESC,id DESC LIMIT 200');const counts=await this.db.query<{kind:string;count:string|number}>('SELECT kind,count(*) AS count FROM events GROUP BY kind ORDER BY kind');const inventory=await this.one<{count:string|number}>(this.db,'SELECT count(*) AS count FROM inventory');return {users:users.rows.map(r=>this.user(r)),events:events.rows.map(e=>({...e,delta:Number(e.delta)})),testPrices:this.testPrices,summary:{inventory:Number(inventory?.count||0),operations:counts.rows.map(x=>({kind:x.kind,count:Number(x.count)}))}}}
}
