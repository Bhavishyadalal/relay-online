// Direct signaling with a bounded, TLS-protected WebSocket fallback.
export const RELAY_LIMIT=256*1024*1024, RELAY_CHUNK=32*1024;
const CONTROL_TYPES=new Set(['offer','accept','ack','end','complete','cancel','text']);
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
      server.serializeAttachment({accepted:true,start:Date.now(),count:0,mode:'direct',bytes:0,frames:0,controls:0,controlBytes:0});
      this.send(server,{type:'joined'});
      const peers=this.peers(); if(peers.length===2){for(const p of peers){const a=p.deserializeAttachment();p.serializeAttachment({...a,mode:'direct'});}this.send(peers[0],{type:'ready',offer:true});this.send(peers[1],{type:'ready',offer:false});}
    }
    return new Response(null,{status:101,webSocket:client});
  }
  webSocketMessage(ws,raw){
    let a=ws.deserializeAttachment(); if(!a?.accepted)return;
    const peers=this.peers(); const peer=peers.find(p=>p!==ws);
    if(raw instanceof ArrayBuffer){
      if(a.mode!=='relay'||!peer||peer.deserializeAttachment()?.mode!=='relay')return;
      if(raw.byteLength<1||raw.byteLength>RELAY_CHUNK){ws.close(1009,'Invalid relay chunk');return;}
      if((a.bytes||0)+raw.byteLength>RELAY_LIMIT||(a.frames||0)>=16384){this.send(ws,{type:'relay-limit'});ws.close(1008,'Relay session limit');return;}
      a.bytes=(a.bytes||0)+raw.byteLength;a.frames=(a.frames||0)+1;ws.serializeAttachment(a);
      try{peer.send(raw);}catch{ws.close(1011,'Relay disconnected');}return;
    }
    if(typeof raw!=='string'||raw.length>104000){ws.close(1009,'Message too large');return;}
    let m;try{m=JSON.parse(raw);}catch{return;}
    if(m?.type==='relay-request'){
      if(peers.length!==2||a.mode==='relay')return;
      for(const p of peers){const b=p.deserializeAttachment();p.serializeAttachment({...b,mode:'relay'});}
      for(const p of peers)this.send(p,{type:'relay-ready',remaining:Math.max(0,RELAY_LIMIT-(p.deserializeAttachment().bytes||0))});return;
    }
    if(m?.type==='relay-data'){
      if(a.mode!=='relay'||!peer||peer.deserializeAttachment()?.mode!=='relay'||!m.payload||!CONTROL_TYPES.has(m.payload.type))return;
      if((a.controls||0)>=8192||(a.controlBytes||0)+raw.length>8*1024*1024){this.send(ws,{type:'relay-limit'});ws.close(1008,'Relay control limit');return;}
      a.controls=(a.controls||0)+1;a.controlBytes=(a.controlBytes||0)+raw.length;ws.serializeAttachment(a);
      this.send(peer,{type:'relay-data',payload:m.payload});return;
    }
    if(a.mode==='relay')return;
    if(raw.length>52000){ws.close(1009,'Signal too large');return;}
    const now=Date.now(); if(now-a.start>10000){a.start=now;a.count=0;}if(++a.count>100){ws.close(1008,'Too many signals');return;}ws.serializeAttachment(a);
    if(!validSignal(m))return;
    const clean=m.type==='description'?{type:m.type,description:{type:m.description.type,sdp:m.description.sdp}}:{type:m.type,candidate:m.candidate===null?null:{candidate:m.candidate.candidate,sdpMid:m.candidate.sdpMid??null,sdpMLineIndex:m.candidate.sdpMLineIndex??null}};
    if(peer)this.send(peer,clean);
  }
  webSocketClose(ws){if(ws.deserializeAttachment()?.accepted){ws.serializeAttachment({accepted:false});for(const peer of this.peers())this.send(peer,{type:'left'});}try{ws.close(1000,'Closed');}catch{}}
  webSocketError(ws){this.webSocketClose(ws);}
}
