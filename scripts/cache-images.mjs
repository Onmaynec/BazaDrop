import {readFile,writeFile,mkdir,rename,stat,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile),dir=resolve(process.env.BAZA_DATA_DIR||'.local');
const c=JSON.parse(await readFile(join(dir,'catalog.json'),'utf8'));
const urls=[...new Set([...c.cases,...(process.argv.includes('--all')?c.items:[])].map(x=>x.image).filter(x=>typeof x==='string'&&/^https:\/\/(?:community\.akamai\.steamstatic\.com|community\.cloudflare\.steamstatic\.com|steamcdn-a\.akamaihd\.net|cdn\.steamstatic\.com|raw\.githubusercontent\.com)\//.test(x)))];
const images=join(dir,'images');await mkdir(images,{recursive:true});let index=0,ok=0,failed=0;
async function worker(){for(;;){const i=index++;if(i>=urls.length)return;const u=urls[i],p=join(images,createHash('sha256').update(u).digest('hex'));
 try{await stat(p);ok++;continue}catch{}
 const tmp=p+'.'+randomUUID()+'.tmp';
 try{await run('curl',['--fail','--silent','--show-error','--max-time','25','--max-filesize','10000000',u,'-o',tmp]);const b=await readFile(tmp);if(!(b[0]===0x89||b[0]===0xff||b.subarray(0,4).toString()==='RIFF'||b.subarray(0,3).toString()==='GIF'))throw Error('Не изображение');await rename(tmp,p);ok++}catch{failed++}finally{await unlink(tmp).catch(()=>{})}
 if((ok+failed)%100===0)console.log(ok+failed+'/'+urls.length)
}}
await Promise.all(Array.from({length:4},worker));console.log('Локальные изображения: '+ok+'/'+urls.length+'; недоступны: '+failed);if(failed)process.exitCode=1;
