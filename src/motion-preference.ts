import {useSyncExternalStore} from 'react';

const query='(prefers-reduced-motion: reduce)';
const snapshot=()=>window.matchMedia(query).matches;
function subscribe(onChange:()=>void){
 const media=window.matchMedia(query);
 media.addEventListener('change',onChange);
 return ()=>media.removeEventListener('change',onChange)
}
// В отличие от одноразового чтения, учитывает изменение системной настройки в открытом окне.
export function useSystemReducedMotion(){return useSyncExternalStore(subscribe,snapshot,()=>true)}
