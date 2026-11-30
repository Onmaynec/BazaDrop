import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {PGlite} from '@electric-sql/pglite';
import {Service} from '../server/service';
import {acquireLock,readLock} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {fixture} from './fixture';
import {emptySync,setCooldown,saveSync,readSync} from '../lib/steam-sync.mjs';
import {steamSnapshot} from '../lib/steam-prices.mjs';
const run=promisify(execFile);
test('Проверка каталога отклоняет повторы, отсутствующие предметы и неправильные шансы',()=>{
 assert.equal(validateCatalog(fixture()).items,5);
 let c=fixture();c.items.push(c.items[0]);assert.throws(()=>validateCatalog(c),/повторяющаяся/);
 c=fixture();c.cases[0].drops[0].variants=['missing'];assert.throws(()=>validateCatalog(c),/состав/);
 c=fixture();c.cases[0].drops[0].weight=1;assert.throws(()=>validateCatalog(c),/сумма/);
 c=fixture();c.items[0].price=null;assert.throws(()=>validateCatalog(c),/Число цен/);
});
test('Блокировка исключает параллельный запуск и снимается владельцем',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'bd-lock-')),root=join(folder,'data');
 try{const release=await acquireLock(root);assert.equal((await readLock(root)).pid,process.pid);await assert.rejects(acquireLock(root),/занято/);await release();assert.equal(await readLock(root),null);const newRelease=await acquireLock(root);await newRelease()}
 finally{await rm(folder,{recursive:true,force:true})}
});
test('Резервная копия восстанавливает реальную БД и отвергает повреждения',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'bd-backup-')),root=join(folder,'data'),backup=join(folder,'backup'),restore=join(folder,'restored');
 let db:PGlite|undefined;
 const command=(...args:string[])=>run(process.execPath,['scripts/backup.mjs',...args],{env:{...process.env,BAZA_DATA_DIR:root}});
 try{
  await mkdir(root,{recursive:true});await writeFile(join(root,'catalog.json'),JSON.stringify(fixture()));
  const sync=setCooldown(emptySync(),'HTTP 429');await saveSync(root,sync);
  const quotes=JSON.stringify(steamSnapshot(new Map([['Test a',{price:123,asOf:new Date().toISOString()}]])));
  await writeFile(join(root,'steam-rub.json'),quotes);await writeFile(join(root,'steam-attempts.json'),'{}');
  db=new PGlite(join(root,'db'));const s=await new Service().init(db,fixture());const u=await s.register('recover-test','test-password-123');await s.credit(u.login,2000);await s.act(u,'open',{case:'case-test',quantity:2});const expected=await s.state(u.id);
  const release=await acquireLock(root);await assert.rejects(command('create',backup),/занято/);await release();
  await db.close();db=undefined;await command('create',backup);await command('verify',backup);await command('restore',backup,restore);
  assert.deepEqual(await readSync(restore),sync);assert.equal(await readFile(join(restore,'steam-rub.json'),'utf8'),quotes);assert.equal(await readFile(join(restore,'steam-attempts.json'),'utf8'),'{}');
  db=new PGlite(join(restore,'db'));const restored=await new Service().init(db,fixture());assert.deepEqual(await restored.state(u.id),expected);await db.close();db=undefined;
  await assert.rejects(command('restore',backup,restore),/новую папку/);
  await writeFile(join(backup,'catalog.json'),'{}');await assert.rejects(command('verify',backup),/целостность/);
 }finally{await db?.close();await rm(folder,{recursive:true,force:true})}
});
