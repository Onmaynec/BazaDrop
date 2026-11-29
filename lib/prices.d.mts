import type {Catalog} from '../server/types';
export interface Quotes {quotes:Map<string,number>;rows:number;ignored:number}
export function parsePrices(raw:unknown):Quotes;
export function validPrices(raw:unknown):boolean;
export function mergePrices(c:Catalog,previous:Catalog|null,parsed:Quotes|null,status:string,asOf:string|null,options?:{requireMatch?:boolean}):Catalog;
