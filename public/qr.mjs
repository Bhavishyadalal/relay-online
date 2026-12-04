// Dependency-free QR, version 6-L, byte mode, mask 0, two RS blocks.
export function qrMatrix(text){
 const data=new TextEncoder().encode(text);if(data.length>134)throw Error('Link too long for QR; copy it instead');
 let bits='0100'+data.length.toString(2).padStart(8,'0')+Array.from(data,x=>x.toString(2).padStart(8,'0')).join('');bits+='0'.repeat(Math.min(4,1088-bits.length));bits+='0'.repeat((8-bits.length%8)%8);
 const words=bits.match(/.{8}/g).map(x=>parseInt(x,2));for(let i=0;words.length<136;i++)words.push(i%2?17:236);
 function mul(a,b){let v=0;while(b){if(b&1)v^=a;a<<=1;if(a&256)a^=285;b>>=1}return v}
 let g=[1],root=1;for(let j=0;j<18;j++){const h=Array(g.length+1).fill(0);g.forEach((v,i)=>{h[i]^=v;h[i+1]^=mul(v,root)});g=h;root=mul(root,2)}
 const blocks=[words.slice(0,68),words.slice(68)];const ecc=blocks.map(w=>{const r=[...w,...Array(18).fill(0)];for(let i=0;i<68;i++){const f=r[i];g.forEach((v,j)=>r[i+j]^=mul(v,f))}return r.slice(-18)});
 const inter=[];for(const arr of [blocks,ecc])for(let i=0;i<arr[0].length;i++)for(const b of arr)inter.push(b[i]);
 const stream=inter.map(x=>x.toString(2).padStart(8,'0')).join('')+'0000000';const n=41,m=Array.from({length:n},()=>Array(n).fill(null));const put=(x,y,v)=>{if(x>=0&&x<n&&y>=0&&y<n)m[y][x]=Number(Boolean(v))};
 for(const [cx,cy] of [[3,3],[37,3],[3,37]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++)put(cx+dx,cy+dy,![2,4].includes(Math.max(Math.abs(dx),Math.abs(dy))));
 for(let i=8;i<n-8;i++){put(i,6,i%2===0);put(6,i,i%2===0)}for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)put(34+dx,34+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
 const fmt=0x77c4;for(let i=0;i<6;i++)put(8,i,(fmt>>i)&1);put(8,7,(fmt>>6)&1);put(8,8,(fmt>>7)&1);put(7,8,(fmt>>8)&1);for(let i=9;i<15;i++)put(14-i,8,(fmt>>i)&1);for(let i=0;i<8;i++)put(n-1-i,8,(fmt>>i)&1);for(let i=8;i<15;i++)put(8,n-15+i,(fmt>>i)&1);put(8,n-8,1);
 let pos=0,up=true;for(let right=n-1;right>0;right-=2){if(right===6)right--;for(let k=0;k<n;k++){const y=up?n-1-k:k;for(const x of [right,right-1])if(m[y][x]===null)put(x,y,Number(stream[pos++])^Number((x+y)%2===0))}up=!up}if(pos!==stream.length)throw Error('QR size mismatch');return m;
}
export function qrSVG(text){const m=qrMatrix(text);return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 49 49" shape-rendering="crispEdges" aria-label="Scan to join room"><rect width="49" height="49" fill="white"/><path fill="black" d="'+m.flatMap((r,y)=>r.map((v,x)=>v?`M${x+4} ${y+4}h1v1h-1z`:'' )).join('')+'"/></svg>'}
