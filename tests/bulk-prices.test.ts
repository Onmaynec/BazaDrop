import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fixture} from './fixture';
import {parseBulkPrices,mergeBulkPrices,bulkCoverage} from '../lib/bulk-prices.mjs';
import {soundAllowed} from '../src/case-audio';
import {mergeSteamPrices} from '../lib/steam-prices.mjs';
const now=Date.now(),raw={success:true,currency:'RUB',time:Math.floor(now/1000),items:[{market_hash_name:'Test a',price:'21.73',volume:2},{market_hash_name:'Test Case',price:'5.10',volume:1}]};
test('bulk quotes use literal ruble price, vendor timestamp and exact hash name',()=>{
 const {quotes,asOf}=parseBulkPrices(raw,now);assert.equal(quotes.get('Test a')?.price,2173);assert.equal(quotes.get('Test Case')?.price,510);assert.equal(asOf,new Date(raw.time*1000).toISOString());
 assert.throws(()=>parseBulkPrices({...raw,currency:'USD'},now));
 assert.throws(()=>parseBulkPrices({...raw,time:raw.time-86401},now),/старше/);
 assert.throws(()=>parseBulkPrices({...raw,items:[...raw.items,{market_hash_name:'Test a',price:'5.00'}]},now),/Неоднозначная/);
});
test('bulk snapshot preserves exact price sources, and Steam does not erase bulk prices',()=>{
 const c=fixture(),{quotes,asOf}=parseBulkPrices(raw,now);c.items.push({...c.items[0],id:'case-test',market:'Test Case'});c.priceCount++;
 const next=mergeBulkPrices(c,c,quotes);
 assert.equal(next.items[0].price,2173);assert.equal(next.items[0].priceProvider,'market-csgo');assert.equal(next.cases[0].price,510);
 assert.equal(bulkCoverage(next,now).fresh,2);
 const merged=mergeSteamPrices(next,next,new Map([['Test b',{price:199,asOf}]]),'fresh',{requireMatch:true});
 assert.equal(merged.items[0].price,2173);assert.equal(merged.items[1].priceProvider,'steam');assert.equal(merged.items[0].priceProvider,'market-csgo');
 assert.throws(()=>mergeBulkPrices(next,next,new Map([['unknown',{price:1,asOf}]])),/совпадений/);
});

test('sound is suppressed in fast/reduced/paused/hidden modes',()=>{assert.equal(soundAllowed(true,true,false,false,false),true);for(const flags of [[false,true,false,false,false],[true,false,false,false,false],[true,true,true,false,false],[true,true,false,true,false],[true,true,false,false,true]] as const)assert.equal(soundAllowed(flags[0],flags[1],flags[2],flags[3],flags[4]),false)});

test('buy orders add only missing estimates and never replace a verified sell quote',()=>{
 const c=fixture(),ask=parseBulkPrices(raw,now),orders=parseBulkPrices({...raw,items:[{market_hash_name:'Test a',price:0.01,volume:3},{market_hash_name:'Test b',price:19.99,volume:1}]},now,true);
 const next=mergeBulkPrices(c,c,ask.quotes,'fresh',orders.quotes);
 assert.equal(next.items[0].price,2173);assert.equal(next.items[1].price,1999);assert.equal(next.items[1].priceProvider,'market-csgo-order');
 assert.equal(bulkCoverage(next,now).ordersFresh,1);assert.equal(next.priceCoverage?.ordersMatched,1);
 const fresh=mergeSteamPrices(next,next,new Map([['Test b',{price:3000,asOf:ask.asOf}]]),'fresh',{requireMatch:true});
 assert.equal(fresh.items[1].priceProvider,'steam');assert.equal(fresh.items[1].price,3000);
});
