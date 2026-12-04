// Signaling only. File contents never pass through the Worker.
const ROOM = /^[a-f0-9]{32}$/;
const headers = { 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY', 'Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self' wss: ws:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" };
export function validSignal(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
  if (m.type === 'description') return ['offer','answer'].includes(m.description?.type) && typeof m.description.sdp === 'string' && m.description.sdp.length <= 48000;
  if (m.type === 'candidate') return m.candidate === null || (typeof m.candidate?.candidate === 'string' && m.candidate.candidate.length <= 2048 && (m.candidate.sdpMid == null || typeof m.candidate.sdpMid === 'string') && (m.candidate.sdpMLineIndex == null || Number.isInteger(m.candidate.sdpMLineIndex)));
  return false;
}
export default { async fetch(req, env) {
  const u = new URL(req.url);
  if (u.pathname.startsWith('/signal/')) {
    const id=u.pathname.slice(8);
    if (!ROOM.test(id) || req.method !== 'GET' || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Invalid request',{status:400});
    if(req.headers.get('Origin') !== u.origin) return new Response('Forbidden',{status:403});
    return env.ROOMS.get(env.ROOMS.idFromName(id)).fetch(req);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed',{status:405});
  const res=await env.ASSETS.fetch(req); const h=new Headers(res.headers); for(const [k,v] of Object.entries(headers))h.set(k,v);
  return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h});
}};
export class Room {
  constructor(ctx) { this.ctx=ctx; }
  peers(){return this.ctx.getWebSockets().filter(s=>s.readyState===1 && s.deserializeAttachment()?.accepted === true);}
  send(ws,msg){try{ws.send(JSON.stringify(msg));}catch{}}
  async fetch(req){
    const pair=new WebSocketPair(); const [client,server]=Object.values(pair);
    this.ctx.acceptWebSocket(server);
    if(this.peers().length>=2){ server.serializeAttachment({accepted:false});this.send(server,{type:'full'});server.close(1008,'Room full'); }
    else {
      server.serializeAttachment({accepted:true,start:Date.now(),count:0});
      this.send(server,{type:'joined'});
      const peers=this.peers(); if(peers.length===2){this.send(peers[0],{type:'ready',offer:true});this.send(peers[1],{type:'ready',offer:false});}
    }
    return new Response(null,{status:101,webSocket:client});
  }
  webSocketMessage(ws,raw){
    if(!ws.deserializeAttachment()?.accepted)return;
    if(typeof raw!=='string'||raw.length>52000){ws.close(1009,'Signal too large');return;}
    const now=Date.now(); let a=ws.deserializeAttachment()||{accepted:true,start:now,count:0};if(now-a.start>10000)a={accepted:true,start:now,count:0};if(++a.count>100){ws.close(1008,'Too many signals');return;}ws.serializeAttachment(a);
    let m;try{m=JSON.parse(raw);}catch{return;}if(!validSignal(m))return;
    const clean=m.type==='description'?{type:m.type,description:{type:m.description.type,sdp:m.description.sdp}}:{type:m.type,candidate:m.candidate===null?null:{candidate:m.candidate.candidate,sdpMid:m.candidate.sdpMid??null,sdpMLineIndex:m.candidate.sdpMLineIndex??null}};
    for(const peer of this.peers())if(peer!==ws)this.send(peer,clean);
  }
  webSocketClose(ws){if(ws.deserializeAttachment()?.accepted){ws.serializeAttachment({accepted:false});for(const peer of this.peers())this.send(peer,{type:'left'});}try{ws.close(1000,'Closed');}catch{}}
  webSocketError(ws){this.webSocketClose(ws);}
}
