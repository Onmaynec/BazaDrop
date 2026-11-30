import {mkdir,readFile,writeFile,rename,stat,copyFile,rm,cp,lstat} from 'node:fs/promises';
import {join,dirname,resolve,relative,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {dataDir,acquireLock,hashFile,treeFiles,treeEntries,atomicWrite} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
const args=process.argv.slice(2),cmd=args[0],root=dataDir();
const exists=async p=>{try{await lstat(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}};
const safe=(p)=>typeof p==='string'&&p.length>0&&!p.includes('\\')&&!p.includes(':')&&!p.split('/').some(s=>s===''||s==='.'||s==='..');
const steamFiles=['steam-rub.json','steam-sync.json','steam-attempts.json','market-csgo-rub.json','market-csgo-orders-rub.json','bulk-price-report.json'];
const bounded=(p)=>p==='catalog.json'||steamFiles.includes(p)||p.startsWith('db/')||p.startsWith('catalog-history/');
async function verify(folder){
 const m=JSON.parse(await readFile(join(folder,'manifest.json'),'utf8'));
 if(m.format!==2||!Array.isArray(m.files)||!m.files.length||!Array.isArray(m.directories))throw Error('Некорректный манифест');
 const paths=new Set;
 for(const f of m.files){
  if(!safe(f.path)||!bounded(f.path)||paths.has(f.path)||!/^[a-f0-9]{64}$/.test(f.sha256)||!Number.isSafeInteger(f.size)||f.size<0)throw Error('Некорректная запись резервной копии');
  paths.add(f.path);
 }
 const tree=await treeEntries(folder);
 const directories=new Set(m.directories);if(directories.size!==m.directories.length||m.directories.some(p=>!safe(p)||!(p==='db'||p==='catalog-history'||p.startsWith('db/')||p.startsWith('catalog-history/')))||tree.directories.length!==directories.size||tree.directories.some(p=>!directories.has(p)))throw Error('Структура папок не соответствует манифесту');
 const actual=tree.files.filter(p=>p!=='manifest.json');
 if(actual.length!==paths.size||actual.some(p=>!paths.has(p)))throw Error('Состав копии не соответствует манифесту');
 for(const f of m.files){const p=join(folder,f.path);if((await stat(p)).size!==f.size||await hashFile(p)!==f.sha256)throw Error('Нарушена целостность: '+f.path)}
 if(!paths.has('catalog.json')||!actual.some(p=>p.startsWith('db/')))throw Error('В копии нет базы данных или каталога');
 validateCatalog(JSON.parse(await readFile(join(folder,'catalog.json'),'utf8')));
 return m
}
function outside(parent,child){const rel=relative(parent,child);return rel==='..'||rel.startsWith('..'+sep)||resolve(parent,rel)!==child}
async function create(){
 const dest=resolve(args[1]||join('backups','baza-'+new Date().toISOString().replace(/[:.]/g,'-')));
 if(!outside(root,dest)||!outside(dest,root))throw Error('Копия должна находиться отдельно от хранилища');
 if(await exists(dest))throw Error('Папка назначения уже существует');
 const release=await acquireLock(root),releaseCatalog=await acquireLock(root,'catalog').catch(async e=>{await release();throw e});
 const stage=dest+'.tmp-'+randomUUID();
 try{
  await mkdir(stage,{recursive:true});
  const catalog=join(root,'catalog.json');validateCatalog(JSON.parse(await readFile(catalog,'utf8')));
  await copyFile(catalog,join(stage,'catalog.json'));
  // Preserve Steam checkpoints and cooldowns together with the catalog under the same lock.
  for(const name of steamFiles){
   const from=join(root,name);
   if(await exists(from)){
    if(!(await lstat(from)).isFile())throw Error('Некорректный файл '+name);
    await copyFile(from,join(stage,name))
   }
  }
  for(const name of ['db','catalog-history']){
   const from=join(root,name);
   if(await exists(from)){
    if(!(await lstat(from)).isDirectory())throw Error('Некорректная папка '+name);
    const tree=await treeEntries(from);await mkdir(join(stage,name),{recursive:true});for(const d of tree.directories)await mkdir(join(stage,name,d),{recursive:true});
    for(const f of tree.files){const to=join(stage,name,f);await mkdir(dirname(to),{recursive:true});await copyFile(join(from,f),to)}
   }
  }
  const files=[];for(const path of await treeFiles(stage)){const p=join(stage,path);files.push({path,size:(await stat(p)).size,sha256:await hashFile(p)})}
  await atomicWrite(join(stage,'manifest.json'),JSON.stringify({format:2,created:new Date().toISOString(),directories:(await treeEntries(stage)).directories,files},null,2));
  await verify(stage);if(await exists(dest))throw Error('Папка назначения уже существует');await rename(stage,dest);
  console.log('Копия создана и проверена:',dest)
 }finally{await rm(stage,{recursive:true,force:true});await releaseCatalog();await release()}
}
async function restore(){
 if(!args[1]||!args[2])throw Error('Укажите исходную копию и новую папку данных');
 const from=resolve(args[1]),dest=resolve(args[2]);
 if(!outside(from,dest)||!outside(dest,from))throw Error('Папки копии и восстановления должны быть раздельными');
 if(await exists(dest))throw Error('Восстановление разрешено только в новую папку: существующие данные не изменяются');
 const m=await verify(from);
 const release=await acquireLock(dest);const stage=dest+'.tmp-'+randomUUID();
 try{await mkdir(stage,{recursive:true});for(const d of m.directories)await mkdir(join(stage,d),{recursive:true});for(const f of m.files){const to=join(stage,f.path);await mkdir(dirname(to),{recursive:true});await copyFile(join(from,f.path),to);if(await hashFile(to)!==f.sha256)throw Error('Ошибка копирования '+f.path)}
  if(await exists(dest))throw Error('Папка назначения уже существует');await rename(stage,dest);console.log('Восстановлено:',dest,'\nУкажите BAZA_DATA_DIR при запуске.');
 }finally{await rm(stage,{recursive:true,force:true});await release()}
}
try{if(cmd==='create')await create();else if(cmd==='verify'&&args[1])console.log('Копия исправна:',(await verify(resolve(args[1]))).files.length,'файлов');else if(cmd==='restore')await restore();else throw Error('npm run backup -- create [папка] | verify ПАПКА | restore ПАПКА_КОПИИ НОВАЯ_ПАПКА')}
catch(e){console.error(e.message);process.exitCode=1}
