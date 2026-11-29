import React from 'react';
import type {PendingOperation} from './operation-recovery';
import {resultTitles} from './operation-recovery';
export type Connection='checking'|'ready'|'offline';
export function ConnectionPanel({connection,live,checkedAt,error,onRefresh}:{connection:Connection;live:boolean;checkedAt:string|null;error:string;onRefresh:()=>void}){
 const title=connection==='checking'?'Проверка подключения':connection==='offline'?'Нет подтверждённой связи':live?'Локальный сервер подключён':'HTTP доступен · автообновление не подключено';
 return <section className={'connection-strip connection-'+connection} aria-label="Состояние подключения">
  <span className="connection-dot" aria-hidden="true"/><div className="connection-copy" aria-live="polite"><b>{title}</b><small>{connection==='offline'?'Отображаются последние полученные данные. Изменяющие состояние операции приостановлены. '+error:checkedAt?'Последняя синхронизация: '+new Date(checkedAt).toLocaleTimeString('ru-RU'):'Получаем актуальный каталог и профиль…'}</small></div><button className="ghost" onClick={onRefresh} disabled={connection==='checking'}>Проверить связь</button>
 </section>
}
export function RecoveryPanel({operation,checked,connected,busy,onCheck,onRetry}:{operation:PendingOperation;checked:boolean;connected:boolean;busy:boolean;onCheck:()=>void;onRetry:()=>void}){
 return <section className="recovery-panel" aria-label="Восстановление операции"><div className="recovery-content"><span className="eyebrow">BD / ВОССТАНОВЛЕНИЕ</span><h2>Результат операции не подтверждён</h2><p>{resultTitles[operation.kind]} · {new Date(operation.createdAt).toLocaleString('ru-RU')}</p><p>{checked?'Квитанция пока не найдена. Можно проверить снова или явно повторить тот же запрос с прежним идентификатором.':'Проверь сохранённую квитанцию. Новые игровые операции заблокированы до подтверждения; проверка не меняет баланс.'}</p><code>{operation.requestId}</code></div><div className="recovery-actions"><button className="ghost" disabled={!connected||busy} onClick={onCheck}>Проверить операцию</button>{checked&&<button className="ghost" disabled={!connected||busy} onClick={onRetry}>Повторить тот же запрос</button>}</div></section>
}
