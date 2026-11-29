import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {dir} from './catalog';
const [cmd,...args]=process.argv.slice(2);
const help='Команды (сервер должен быть запущен):\n  ADMIN.bat owner ЛОГИН\n  ADMIN.bat credit ЛОГИН СУММА_РУБ\n  ADMIN.bat test-prices on|off\n  ADMIN.bat reload';
try{
 if(!cmd||cmd==='help'){console.log(help);process.exit(0)}
 let data:any={};
 if(cmd==='owner'){if(!args[0])throw Error('Укажите логин');const rl=createInterface({input:process.stdin,output:process.stdout});try{data={login:args[0],password:await rl.question('Пароль (не менее 10 символов, ввод виден в локальной консоли): ')}}finally{rl.close()}}
 else if(cmd==='credit'){const n=Number(args[1]);if(!args[0]||!Number.isFinite(n)||!Number.isSafeInteger(Math.round(n*100))||!n)throw Error('Укажите логин и ненулевую сумму в рублях');data={login:args[0],amount:Math.round(n*100)}}
 else if(cmd==='test-prices'){if(!['on','off'].includes(args[0]))throw Error('Укажите on или off');data={enabled:args[0]==='on'}}
 else if(cmd!=='reload')throw Error(help);
 const token=await readFile(join(dir(),'console.token'),'utf8');
 const res=await fetch('http://127.0.0.1:'+(process.env.BAZA_PORT||8766)+'/api/console/'+cmd,{method:'POST',headers:{'Content-Type':'application/json','X-Local-Admin':token},body:JSON.stringify(data)});
 const result=await res.json();if(!res.ok)throw Error(result.message||'Ошибка команды');console.log(JSON.stringify(result,null,2));
}catch(e){console.error((e as Error).message);process.exitCode=1}
