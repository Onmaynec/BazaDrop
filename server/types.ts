export interface Item {id:string;group:string;name:string;english:string;market:string;category:string;rarity:string;rarityId:string;color:string;image:string|null;price:number|null;wear:string|null;stattrak:boolean;souvenir:boolean;minFloat:number|null;maxFloat:number|null;paint:string|null;legacy:boolean;nameSource?:'snapshot'|'tokens'|'partial'|'original';priceOrigin?:'test'|'market'|'unknown';priceAsOf?:string|null}
export interface Drop {group:string;variants:string[];weight:number}
export interface Case {id:string;name:string;description:string;image:string|null;price:number|null;official:boolean;complete:boolean;active:boolean;drops:Drop[];missing?:string[];coverItem?:string|null;probability:string}
export interface Catalog {version:number;importedAt:string;priceSource:string;priceCount:number;items:Item[];cases:Case[];untranslated:number;nameSources?:Record<string,number>;priceStatus?:string;priceAsOf?:string|null;sourceStatus?:Record<string,string>}
export interface User {id:string;login:string;balance:number;owner:boolean;blocked:boolean}
export interface Holding {id:string;item:Item;created:string}
export interface Event {id:string;kind:string;delta:number;details:any;created:string}

export type ActionKind='open'|'sell'|'upgrade'|'contract'|'battle';
export interface OperationReceipt {id:string;kind:ActionKind;created:string;balanceBefore:number;balanceAfter:number;priceMode:'test'|'reference'}
export interface HistoryPage {total:number;offset:number;limit:number;events:Event[];kinds:string[]}

export interface AuditEvent extends Event {uid:string|null;login:string|null}
export interface AuditPage {total:number;offset:number;limit:number;events:AuditEvent[];kinds:string[]}
export interface AdminDiagnostics {
 version:string;checkedAt:string;testPrices:boolean;
 catalog:{items:number;prices:number;official:number;custom:number;drafts:number;incomplete:number;importedAt:string;priceStatus:string;priceAsOf:string|null;sourceStatus:Record<string,string>;nameSources:Record<string,number>|null};
 database:{profiles:number;blocked:number;inventory:number;unpriced:number;events:number;requests:number;historicalImages:number;absentFromCatalog:number};
 media:{total:number;allowed:number;cached:number;pending:number;temporarilyFailed:number};
}
