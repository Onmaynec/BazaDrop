// Validate the complete file signature and bound the size, not merely its first byte.
export function imageType(b){
 if(!b||b.length<12||b.length>10_000_000)return null;
 if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return 'image/webp';
 if(['GIF87a','GIF89a'].includes(b.subarray(0,6).toString()))return 'image/gif';
 return null;
}
export function allowedMedia(url){
 try{const u=new URL(url);return u.protocol==='https:'&&['community.akamai.steamstatic.com','community.cloudflare.steamstatic.com','steamcdn-a.akamaihd.net','cdn.steamstatic.com','raw.githubusercontent.com','steamcommunity-a.akamaihd.net'].includes(u.hostname)&&!u.username&&!u.password&&!u.port}
 catch{return false}
}
