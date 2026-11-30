export interface Item {id:string;group:string;name:string;english:string;market:string;category:string;rarity:string;rarityId:string;color:string;image:string|null;price:number|null;wear:string|null;stattrak:boolean;souvenir:boolean;minFloat:number|null;maxFloat:number|null;paint:string|null;legacy:boolean;nameSource?:'snapshot'|'tokens'|'partial'|'original';priceOrigin?:'test'|'market'|'unknown';priceAsOf?:string|null;priceProvider?:'steam'|'skinport'|'market-csgo'|'market-csgo-order'}
export interface Drop {group:string;variants:string[];weight:number}
export interface Case {id:string;name:string;description:string;image:string|null;price:number|null;official:boolean;complete:boolean;active:boolean;drops:Drop[];missing?:string[];coverItem?:string|null;probability:string;priceAsOf?:string|null;priceProvider?:'steam'|'skinport'|'market-csgo'|'market-csgo-order';pricedVariants?:number;totalVariants?:number}
export interface PriceCoverage {matched:number;retained:number;missing:number;casesMatched:number;casesRetained:number;casesMissing:number;rows:number;ignored:number;ordersRows?:number;ordersMatched?:number}
export interface SourceDetail {status:string;checkedAt:string;cachedAt:string|null;networkError?:string;cacheError?:string}
export interface Catalog {version:number;importedAt:string;priceSource:string;priceCount:number;items:Item[];cases:Case[];untranslated:number;nameSources?:Record<string,number>;priceStatus?:string;priceAsOf?:string|null;sourceStatus?:Record<string,string>;sourceDetails?:Record<string,SourceDetail>;priceCoverage?:PriceCoverage;priceUpdatedAt?:string}
export interface User {id:string;login:string;balance:number;owner:boolean;blocked:boolean}
export interface Holding {id:string;item:Item;created:string}
export interface Event {id:string;kind:string;delta:number;details:any;created:string}

export type ActionKind='open'|'sell'|'upgrade'|'contract'|'battle';
export interface OperationReceipt {id:string;kind:ActionKind;created:string;balanceBefore:number;balanceAfter:number;priceMode:'test'|'reference'}
export interface HistoryPage {total:number;offset:number;limit:number;events:Event[];kinds:string[]}

export interface AuditEvent extends Event {uid:string|null;login:string|null}
export interface AuditPage {total:number;offset:number;limit:number;events:AuditEvent[];kinds:string[]}
export interface ImageReport {scope:string;mode:string;total:number;checked:number;valid:number;missing:number;corrupt:number;unreadable:number;downloaded:number;failed:number;stopped:boolean;finishedAt:string|null}
export interface AdminDiagnostics {
 version:string;checkedAt:string;testPrices:boolean;
 catalog:{items:number;prices:number;official:number;custom:number;drafts:number;incomplete:number;importedAt:string;priceStatus:string;priceAsOf:string|null;sourceStatus:Record<string,string>;nameSources:Record<string,number>|null;priceCoverage?:PriceCoverage;sourceDetails?:Record<string,SourceDetail>};
 database:{profiles:number;blocked:number;inventory:number;unpriced:number;events:number;requests:number;historicalImages:number;absentFromCatalog:number};
 media:import('../lib/image-cache.mjs').MediaStatus;
 lastSourceReport?:{checkedAt:string;sources:Record<string,SourceDetail>}|null;lastImageReport?:ImageReport|null;
}

export type SteamScope='cases'|'case-contents'|'all';
export interface SteamBatchOptions {scope:SteamScope;limit:number;caseName?:string}
export interface SteamBatch {id:string;state:'running'|'complete'|'partial'|'paused'|'failed'|'no-change';mode:'network'|'cached'|'file';scope:SteamScope;caseName:string|null;limit:number;startedAt:string;finishedAt:string|null;total:number;attempted:number;updated:number;missing:number;errors:number;current:string|null;message:string|null}
export interface SteamSync {version:1;cooldownUntil:string|null;cooldownReason:string|null;batch:SteamBatch|null}
export interface QuoteCoverage {total:number;fresh:number;stale:number;missing:number;other:number}
export interface SteamCoverage {catalog:QuoteCoverage;cases:({id:string;name:string;container:'fresh'|'stale'|'missing'|'other'}&QuoteCoverage)[]}
export interface BulkReport {state:'running'|'complete'|'paused'|'failed';startedAt:string;finishedAt:string|null;asOf:string|null;rows:number;ordersRows?:number;ordersMatched?:number;matched:number;retained:number;missing:number;message:string|null;cooldownUntil:string|null}
export interface BulkCoverage {total:number;fresh:number;ordersFresh:number;ordersStale:number;stale:number;steam:number;missing:number;other:number;casesTotal:number;casesPriced:number;casesComplete:number}
export interface SteamStatus extends SteamCoverage {bulk:BulkCoverage;bulkReport:BulkReport|null;sync:SteamSync;active:boolean;managed:boolean;stopping:boolean;reportError:string|null;testPrices:boolean;checkedAt:string}
