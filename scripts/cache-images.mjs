import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {dataDir,atomicWrite,acquireLock} from '../lib/storage.mjs';
import {catalogImages,inspectCached,downloadImage} from '../lib/image-cache.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
const root=dataDir(),args=process.argv.slice(2);
const scope=args.includes('--all')?'all':args.includes('--case-contents')?'contents':'cases';
const verify=args.includes('--verify'),limitArg=args.find(a=>a.startsWith('--limit=')),limit=limitArg?Number(limitArg.slice(8)):Infinity;
if((limitArg&&(!Number.isSafeInteger(limit)||limit<1||limit>100000))||args.some(a=>!['--all','--cases','--case-contents','--verify','--help'].includes(a)&&!a.startsWith('--limit=')))throw Error('Допустимые параметры: --cases, --case-contents, --all, --verify, --limit=N');
if(args.includes('--help')){console.log('npm run catalog:images -- [--cases | --case-contents | --all] [--verify] [--limit=N]');process.exit(0)}
const release=await acquireLock(root,'images');let stopped=false;
const stop=()=>{stopped=true;console.log('Остановка после текущих запросов. Проверенные файлы останутся в кэше.')};
process.once('SIGINT',stop);process.once('SIGTERM',stop);
try{
 const c=JSON.parse(await readFile(join(root,'catalog.json'),'utf8'));validateCatalog(c);
 const urls=catalogImages(c,scope);
 const report={version:1,scope,mode:verify?'verify':'download',startedAt:new Date().toISOString(),finishedAt:null,total:urls.length,checked:0,valid:0,missing:0,corrupt:0,unreadable:0,downloaded:0,failed:0,skipped:0,attempted:0,errors:{},stopped:false};
 const save=()=>atomicWrite(join(root,'image-cache-report.json'),JSON.stringify(report,null,2));
 // Сохраняется отчёт каждые 100 проверок, а сами изображения — после каждого успешного запроса.
 let index=0,lastSave=0,consecutive=0,circuit=false;let reportWrites=Promise.resolve();
 const progress=()=>{if(report.checked-lastSave>=100){lastSave=report.checked;console.log('Проверено '+report.checked+'/'+report.total+'; доступны '+report.valid+'; ошибок '+report.failed);reportWrites=reportWrites.then(save)}};
 async function worker(){
  while(!stopped&&!circuit){
   const i=index++;if(i>=urls.length)return;const url=urls[i],existing=await inspectCached(root,url);
   report.checked++;
   if(existing.status==='valid'){report.valid++;progress();continue}
   if(existing.status==='missing')report.missing++;else if(existing.status==='corrupt')report.corrupt++;else report.unreadable++;
   if(verify||report.attempted>=limit){report.skipped++;progress();continue}
   report.attempted++;
   try{const result=await downloadImage(root,url);report.valid++;if(!result.cached)report.downloaded++;consecutive=0}
   catch(e){report.failed++;const code=e.code||'unknown';report.errors[code]=(report.errors[code]||0)+1;consecutive++;if(consecutive>=12){circuit=true;console.warn('12 ошибок подряд: загрузка приостановлена. Повторите позже; успешные файлы сохранены.')}}
   progress()
  }
 }
 await save();await Promise.all(Array.from({length:4},worker));await reportWrites;
 report.stopped=stopped||circuit;report.finishedAt=new Date().toISOString();await save();
 console.log(JSON.stringify(report,null,2));console.log('Для продолжения повторите команду: проверенные файлы не скачиваются повторно.');
 if(report.failed||report.stopped||(verify&&(report.missing||report.corrupt||report.unreadable)))process.exitCode=1
}finally{await release()}
