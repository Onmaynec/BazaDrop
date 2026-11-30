import {readFile,stat,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {allowedMedia} from '../lib/media.mjs';
import {join} from 'node:path';
import {dataDir,readLock,pidAlive,clearDeadLock} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
import {bulkCoverage,readBulkReport} from '../lib/bulk-prices.mjs';
import {steamCoverage,readSync} from '../lib/steam-sync.mjs';
const root=dataDir();
console.log('BAZA DROP — диагностика');
console.log('Node.js:',process.version,'; каталог данных:',root);
for(const kind of ['database','catalog','images']){
 const l=await readLock(root,kind);
 if(!l){console.log(kind+': свободно');continue}
 console.log(kind+':',l.invalid?'повреждённая блокировка':`PID ${l.pid}, процесс: ${pidAlive(l.pid)===true?'активен':pidAlive(l.pid)===false?'не найден':'неизвестно'}`);
 if(process.argv.includes('--unlock-dead'))try{if(await clearDeadLock(root,kind))console.log('Снята подтверждённая мёртвая блокировка')}catch(e){console.warn(e.message);process.exitCode=1}
}
try{
 const c=JSON.parse(await readFile(join(root,'catalog.json'),'utf8'));console.log('Каталог:',validateCatalog(c),'снимок',c.importedAt,'источник цен',c.priceSource,c.priceStatus||'старый формат');
 if(c.priceCoverage)console.log('Покрытие цен:',c.priceCoverage);
 console.log('Свежесть Steam:',steamCoverage(c).catalog);console.log('Market.CSGO:',bulkCoverage(c));console.log('Отчёт массового импорта:',await readBulkReport(root));
 if(c.nameSources)console.log('Происхождение названий:',c.nameSources);
 if(c.sourceStatus)console.log('Статусы источников:',c.sourceStatus);
 const urls=new Set([...c.items,...c.cases].map(i=>i.image).filter(url=>typeof url==='string'&&allowedMedia(url)));
 const keys=new Set([...urls].map(url=>createHash('sha256').update(url).digest('hex')));
 const images=await readdir(join(root,'images'),{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e});
 console.log('Файлы изображений каталога:',images.filter(e=>e.isFile()&&keys.has(e.name)).length+'/'+keys.size,'(наличие файлов, не проверка декодирования)');
}
catch(e){console.error('Каталог:',e.message);process.exitCode=1}
try{await stat(join(root,'db'));console.log('База данных: найдена')}catch{console.log('База данных: будет создана при запуске')}

for(const name of ['catalog-source-report.json','image-cache-report.json']){
 try{const report=JSON.parse(await readFile(join(root,name),'utf8'));console.log('Последний отчёт '+name+':',JSON.stringify(report))}
 catch(e){if(e.code!=='ENOENT')console.warn('Не удалось прочитать '+name+': '+e.message)}
}

try{console.log('Состояние импорта Steam:',JSON.stringify(await readSync(root)))}catch(e){console.warn(e.message);process.exitCode=1}
