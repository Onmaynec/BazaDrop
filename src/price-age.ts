// The timestamp records when a quote was read, not a guarantee it is still available.
export function priceAge(asOf?:string|null,now=Date.now()){
 if(!asOf||!Number.isFinite(Date.parse(asOf)))return 'дата неизвестна';
 return new Date(asOf).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})+(now-Date.parse(asOf)>=24*60*60*1000?' · старше 24 ч':'');
}
export function priceProviderLabel(provider?:'steam'|'skinport'|'market-csgo'|'market-csgo-order'){
 return provider==='market-csgo-order'?'Market.CSGO · заявка покупателя':provider==='market-csgo'?'Market.CSGO':provider==='steam'?'Steam Market':provider==='skinport'?'Skinport':'Справочный источник';
}
