export const CHUNK=32*1024, WINDOW=2*1024*1024, ACK_STEP=256*1024, MAX_FILE=100*1024**3, MEMORY_MAX=128*1024**2;
export const idPattern=/^[a-f0-9]{32}$/;
export function randomId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')}
export function validOffer(m){return idPattern.test(m?.id||'')&&typeof m.name==='string'&&m.name.length>0&&m.name.length<=240&&Number.isSafeInteger(m.size)&&m.size>=0&&m.size<=MAX_FILE&&typeof m.relative==='string'&&m.relative.length<=500}
export function safeName(s){return String(s).replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g,'_').replace(/^[ .]+|[ .]+$/g,'').slice(0,180)||'file'}
export function parseRoom(s){s=String(s).trim();if(idPattern.test(s))return s;try{const u=new URL(s);const id=u.hash.slice(1);return idPattern.test(id)?id:null}catch{return null}}
export function formatBytes(n){let i=0;while(n>=1024&&i<4){n/=1024;i++}return n.toFixed(i?1:0)+' '+['B','KiB','MiB','GiB','TiB'][i]}
