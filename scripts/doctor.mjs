import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {dataDir,readLock,pidAlive,clearDeadLock} from '../lib/storage.mjs';
import {validateCatalog} from '../lib/catalog-validation.mjs';
const root=dataDir();
console.log('BAZA DROP — диагностика');
console.log('Node.js:',process.version,'; каталог данных:',root);
for(const kind of ['database','catalog']){
 const l=await readLock(root,kind);
 if(!l){console.log(kind+': свободно');continue}
 console.log(kind+':',l.invalid?'повреждённая блокировка':`PID ${l.pid}, процесс: ${pidAlive(l.pid)===true?'активен':pidAlive(l.pid)===false?'не найден':'неизвестно'}`);
 if(process.argv.includes('--unlock-dead'))try{if(await clearDeadLock(root,kind))console.log('Снята подтверждённая мёртвая блокировка')}catch(e){console.warn(e.message);process.exitCode=1}
}
try{const c=JSON.parse(await readFile(join(root,'catalog.json'),'utf8'));console.log('Каталог:',validateCatalog(c),'снимок',c.importedAt,'источник цен',c.priceSource,c.priceStatus||'старый формат')}
catch(e){console.error('Каталог:',e.message);process.exitCode=1}
try{await stat(join(root,'db'));console.log('База данных: найдена')}catch{console.log('База данных: будет создана при запуске')}
