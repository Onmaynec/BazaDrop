export class ApiError extends Error{
 constructor(message:string,public type:'http'|'transport'|'protocol',public status?:number){super(message);this.name='ApiError'}
}
export function uncertainError(error:unknown){return !(error instanceof ApiError)||error.type!=='http'||error.status===undefined||![400,403,404].includes(error.status)}
export async function requestJson<T>(path:string,{token='',body,requestId,signal,timeout=15000}:{token?:string;body?:unknown;requestId?:string;signal?:AbortSignal;timeout?:number}={}):Promise<T>{
 const controller=new AbortController(),abort=()=>controller.abort();
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,timeout);
 try{
  let response:Response;
  try{response=await fetch('/api/'+path,{headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(requestId?{'X-Request-Id':requestId}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{}),signal:controller.signal,cache:'no-store'})}
  catch{throw new ApiError('Связь с локальным сервером потеряна. Проверьте запуск сервера.','transport')}
  let data:any;
  try{data=await response.json()}catch{throw new ApiError('Сервер вернул некорректный ответ. Проверьте локальную версию.','protocol',response.status)}
  if(!response.ok)throw new ApiError(Array.isArray(data?.message)?data.message.join(', '):typeof data?.message==='string'?data.message:'Ошибка запроса','http',response.status);
  if(!data||typeof data!=='object')throw new ApiError('Некорректные данные сервера.','protocol',response.status);
  return data as T
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
