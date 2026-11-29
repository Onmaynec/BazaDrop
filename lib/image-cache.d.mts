export const MAX_IMAGE:number;
export const mediaKey:(url:string)=>string;
export class MediaError extends Error {code:string;constructor(code:string,message:string)}
export function validImage(b:Buffer):boolean;
export function inspectCached(root:string,url:string):Promise<{status:string;bytes:number}>;
export function catalogImages(c:import('../server/types').Catalog,scope?:string):string[];
export interface MediaStatus {total:number;allowed:number;cached:number;pending:number;temporarilyFailed:number;active:number;queued:number;failureCodes:Record<string,number>}
export class ImageCache {
 constructor(root:string,options?:{concurrency?:number;maxPending?:number;clock?:()=>number;transport?:any});
 get(url:string):Promise<Buffer>;
 status(media:Map<string,string>):Promise<MediaStatus>;
}
export function downloadImage(root:string,url:string,options?:any):Promise<{bytes:Buffer;cached:boolean}>;
