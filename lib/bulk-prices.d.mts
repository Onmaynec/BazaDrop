import type {Catalog,BulkReport,BulkCoverage} from '../server/types';
import type {Quote} from './steam-prices.mjs';
export const BULK_CACHE:string,ORDERS_CACHE:string,ORDERS_URL:string,BULK_REPORT:string,BULK_URL:string,BULK_SOURCE:string;
export function parseBulkPrices(raw:unknown,now?:number,orders?:boolean):{quotes:Map<string,Quote>;asOf:string};
export function mergeBulkPrices(c:Catalog,previous:Catalog|null,quotes:Map<string,Quote>,status?:string,orders?:Map<string,Quote>|null):Catalog;
export function readBulkReport(root:string):Promise<BulkReport|null>;
export function bulkCoverage(c:Catalog,now?:number):BulkCoverage;
