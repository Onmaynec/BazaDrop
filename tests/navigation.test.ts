import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {routeFromLocation,routeHref,parsePublicView} from '../src/navigation';
import {normalizeOperation,parsePending} from '../src/operation-recovery';
import {ApiError,uncertainError,requestJson} from '../src/local-api';
import {fixture} from './fixture';
const run=promisify(execFile);
test('Навигация: допустимые маршруты, /admin и безопасный fallback',()=>{
 assert.equal(routeFromLocation('/','#catalog'),'catalog');assert.equal(routeFromLocation('/admin',''),'admin');
 assert.equal(routeFromLocation('/','#admin'),'admin');assert.equal(routeFromLocation('/','#garbage'),'home');
 assert.equal(routeFromLocation('/bad','#catalog'),'home');assert.equal(routeHref('admin'),'/admin');
 assert.equal(routeHref('home'),'/');assert.equal(routeHref('upgrade'),'/#upgrade');
});
test('Состояние вкладки: проверка структуры, раздельные фильтры, ограничение черновика',()=>{
 const raw=JSON.stringify({filters:{catalog:{query:'AK',offset:83,quality:'normal'},upgrade:{query:'AWP',sort:'invalid'},admin:{offset:-3}},caseFilter:'unknown',battleCases:['a','b',{},'a','c','d','e','f'],battleFormat:'2v2'});
 const v=parsePublicView(raw);
 assert.equal(v.filters.catalog.offset,80);assert.equal(v.filters.catalog.query,'AK');assert.equal(v.filters.upgrade.query,'AWP');
 assert.equal(v.filters.upgrade.sort,'');assert.equal(v.filters.admin.offset,0);assert.equal(v.caseFilter,'all');
 assert.deepEqual(v.battleCases,['a','b','a','c','d']);assert.equal(v.battleFormat,'2v2');
 assert.deepEqual(parsePublicView('{bad'),parsePublicView(null));
});
test('Восстановление: изоляция профиля, нормализованный запрос с прежним порядком ключей',()=>{
 const body=normalizeOperation('open',{quantity:3,case:'case-test',token:'do-not-persist'});
 assert.deepEqual(body,{case:'case-test',quantity:3});
 const op={profileId:'profile-a',requestId:'same-request-id-123456',kind:'open',body,createdAt:'2026-01-01T00:00:00Z'};
 assert.deepEqual(parsePending(JSON.stringify(op),'profile-a'),op);
 assert.equal(parsePending(JSON.stringify(op),'profile-b'),null);
 assert.equal(parsePending(JSON.stringify({...op,kind:'admin/reload'}),'profile-a'),null);
 assert.equal(parsePending(JSON.stringify({...op,requestId:'short'}),'profile-a'),null);
 assert.equal(normalizeOperation('contract',{ids:['a','a','a']}),null);
 assert.equal(normalizeOperation('battle',{cases:['a','a'],format:'2v2'})?.format,'2v2');
});
test('Сетевые и протокольные ошибки не считаются подтверждённым отклонением',async()=>{
 assert.equal(uncertainError(new ApiError('невалидный запрос','http',400)),false);
 for(const status of [401,408,409,429,500,503])assert.equal(uncertainError(new ApiError('неизвестно','http',status)),true);
 assert.equal(uncertainError(new ApiError('HTML','protocol',200)),true);
 const original=globalThis.fetch;let attempts=0;
 try{
  globalThis.fetch=async()=>{attempts++;throw Error('network')};
  await assert.rejects(requestJson('play/open',{body:{case:'case-test',quantity:1},requestId:'same-request-id-123456'}),{type:'transport'});
  assert.equal(attempts,1,'не должно быть неявной повторной отправки');
  globalThis.fetch=async()=>new Response('<html></html>',{status:200});
  await assert.rejects(requestJson('health'),{type:'protocol'});
 }finally{globalThis.fetch=original}
});
test('Приёмка: офлайн-проверка без изменения файлов и отклонение повреждённого каталога',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bd-acceptance-'));
 try{
  const path=join(root,'catalog.json'),env={...process.env,BAZA_DATA_DIR:root},original=JSON.stringify(fixture());
  await writeFile(path,original);
  const r=await run(process.execPath,['scripts/acceptance.mjs','--offline','--json'],{env});
  const result=JSON.parse(r.stdout);assert.equal(result.version,'0.10.0');
  assert.equal(result.status,'warn');assert.equal(result.checks.find((x:any)=>x.id==='catalog').status,'pass');
  assert.equal(result.checks.find((x:any)=>x.id==='server').status,'skip');
  assert.equal(await readFile(path,'utf8'),original);assert.deepEqual(await readdir(root),['catalog.json']);
  await writeFile(path,'{bad');await assert.rejects(run(process.execPath,['scripts/acceptance.mjs','--offline','--json'],{env}));
 }finally{await rm(root,{recursive:true,force:true})}
});
