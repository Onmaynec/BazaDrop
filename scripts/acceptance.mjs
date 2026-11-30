import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {dataDir,readLock,pidAlive} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {bulkCoverage,readBulkReport} from '../lib/bulk-prices.mjs';
import {steamCoverage,readSync} from '../lib/steam-sync.mjs';
import {catalogImages,inspectCached} from '../lib/image-cache.mjs';

const args=process.argv.slice(2),json=args.includes('--json'),offline=args.includes('--offline'),scope=args.includes('--case-contents')?'contents':'cases';
if(args.includes('--help')){console.log('npm run acceptance -- [--offline] [--case-contents] [--json]');process.exit(0)}
if(args.some(a=>!['--offline','--case-contents','--json'].includes(a)))throw Error('Неизвестный параметр. Используйте --help.');
const root=dataDir(),pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')),checks=[];
const add=(id,status,message,details)=>checks.push({id,status,message,...(details?{details}:{})});
let catalog=null,stats=null;
try{
 const bytes=await readFile(join(root,'catalog.json')),value=JSON.parse(bytes.toString('utf8'));stats=validateCatalog(value);catalog=value;
 const sha256=createHash('sha256').update(bytes).digest('hex');
 add('catalog','pass','Снимок каталога прошёл проверку',{...stats,sha256});
 add('cases',stats.incomplete?'warn':'pass',stats.incomplete?'Часть кейсов недоступна: неполный состав.':'Составы всех кейсов прошли проверку.');
 const steam=steamCoverage(catalog).catalog,bulk=bulkCoverage(catalog),coverage={total:steam.total,fresh:steam.fresh+bulk.fresh+bulk.ordersFresh,stale:steam.stale+bulk.stale+bulk.ordersStale,missing:steam.missing,other:bulk.other};
 add('prices',coverage.fresh===coverage.total?'pass':'warn',coverage.fresh===coverage.total?'Все записи имеют рыночную котировку, полученную менее суток назад.':'Покрытие свежих котировок неполное: отсутствие или старые данные не подменяются.',{priced:stats.prices,total:stats.items,status:catalog.priceStatus||'legacy',...coverage});
 try{const sync=await readSync(root);add('steam-sync','pass','Отчёт импорта Steam доступен.',{batch:sync.batch,cooldownUntil:sync.cooldownUntil,cooldownReason:sync.cooldownReason})}catch(e){add('steam-sync','warn',e.message)}
 try{const bulkReport=await readBulkReport(root);add('bulk-prices',bulkReport?.state==='failed'?'warn':'pass','Покрытие массовых цен Market.CSGO.',{...bulk,report:bulkReport})}catch(e){add('bulk-prices','warn',e.message)}
 const urls=catalogImages(catalog,scope),counts={valid:0,missing:0,corrupt:0,unreadable:0};
 for(const url of urls){const info=await inspectCached(root,url);counts[info.status]++}
 add('images',!urls.length||counts.valid!==urls.length?'warn':'pass','Проверка структуры локальных файлов, без сети и декодирования пикселей.',{scope,total:urls.length,...counts});
}catch(e){add('catalog','fail','Каталог недоступен или повреждён: '+e.message)}
for(const kind of ['database','catalog','images']){
 try{
  const lock=await readLock(root,kind),alive=lock&&!lock.invalid?pidAlive(lock.pid):null;
  add('lock-'+kind,!lock||alive===true?'pass':'warn',!lock?'Блокировка отсутствует.':alive===true?'Процесс с блокировкой активен.':'Блокировка требует проверки через npm run doctor; не изменена.')
 }catch(e){add('lock-'+kind,'warn','Не удалось проверить блокировку: '+e.message)}
}
try{const info=await stat(join(root,'db'));add('db',info.isDirectory()?'pass':'fail',info.isDirectory()?'Папка БД найдена (без открытия и изменения).':'Вместо папки БД найден другой объект.')}
catch(e){add('db',e.code==='ENOENT'?'warn':'fail',e.code==='ENOENT'?'База будет создана при первом запуске.':'База недоступна.')}
if(!offline){
 const port=Number(process.env.BAZA_PORT||8766);
 try{
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Некорректный порт');
  const response=await fetch('http://127.0.0.1:'+port+'/api/health',{signal:AbortSignal.timeout(3500),redirect:'error',cache:'no-store'});
  const health=await response.json();
  if(!response.ok||health.status!=='ok'||health.local!==true||health.version!==pkg.version)throw Error('Сервер не подтвердил текущую локальную версию');
  add('server','pass','Локальный сервер отвечает.',{version:health.version,port,items:health.catalog});
  if(stats&&health.catalog!==stats.items)add('server-catalog','warn','Размер каталога на сервере отличается от файла. Проверьте необходимость ADMIN.bat reload.');
 }catch(e){add('server','fail','Локальный сервер не подтверждён. Запустите START.bat или используйте --offline.',{reason:e.message})}
}else add('server','skip','Сетевой запрос пропущен по параметру --offline.');
const report={version:pkg.version,mode:offline?'offline':'live',status:checks.some(c=>c.status==='fail')?'fail':checks.some(c=>c.status==='warn')?'warn':'pass',checks};
if(json)console.log(JSON.stringify(report,null,2));
else{
 console.log('BAZA DROP '+pkg.version+' — локальная приёмка (только чтение)');
 for(const c of checks)console.log(({pass:'OK',warn:'ВНИМАНИЕ',fail:'ОШИБКА',skip:'ПРОПУСК'})[c.status]+' ['+c.id+'] '+c.message,c.details?JSON.stringify(c.details):'');
 console.log('Итог:',report.status,'; предупреждения не означают сбой базы.')
}
process.exitCode=report.status==='fail'?1:0;
