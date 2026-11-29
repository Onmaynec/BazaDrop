import {readFile,writeFile,access,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const hash=createHash('sha256').update(await readFile('package-lock.json')).digest('hex');
const marker='node_modules/.baza-lock';
if(process.argv[2]==='mark'){await writeFile(marker,hash);process.exit(0)}
try{if(await readFile(marker,'utf8')!==hash)process.exit(1);await Promise.all(['vite','tsx','react','@nestjs/core','@electric-sql/pglite'].map(x=>access('node_modules/'+x+'/package.json')))}catch{process.exit(1)}
