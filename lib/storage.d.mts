export function dataDir():string;
export function acquireLock(root:string,kind?:string):Promise<()=>Promise<void>>;
export function readLock(root:string,kind?:string):Promise<any>;
export function pidAlive(pid:number):boolean|null;
export function clearDeadLock(root:string,kind?:string):Promise<boolean>;
export function atomicWrite(path:string,contents:string|Buffer):Promise<void>;
