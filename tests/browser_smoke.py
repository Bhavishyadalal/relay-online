"""Local two-browser WebRTC integration test, using an aiohttp signaling stand-in.
Requires aiohttp, playwright and Chromium; not used in deployed app."""
import asyncio, hashlib, pathlib, tempfile, json, os, shutil
from aiohttp import web
from playwright.async_api import async_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
rooms={}
async def signal(req):
    peers=rooms.setdefault(req.match_info['room'],[]); ws=web.WebSocketResponse();await ws.prepare(req)
    if len(peers)>=2:
        await ws.send_json({'type':'full'});await ws.close();return ws
    peers.append(ws);await ws.send_json({'type':'joined'})
    if len(peers)==2:
        await peers[0].send_json({'type':'ready','offer':True});await peers[1].send_json({'type':'ready','offer':False})
    try:
        async for m in ws:
            if m.type==web.WSMsgType.TEXT:
                for p in peers[:]:
                    if p is not ws and not p.closed:await p.send_str(m.data)
    finally:
        if ws in peers:peers.remove(ws)
        for p in peers[:]:
            if not p.closed:await p.send_json({'type':'left'})
    return ws
async def main():
    app=web.Application();app.router.add_get('/signal/{room}',signal);app.router.add_get('/',lambda r:web.FileResponse(ROOT/'public/index.html'));app.router.add_static('/',ROOT/'public');runner=web.AppRunner(app);await runner.setup();site=web.TCPSite(runner,'127.0.0.1',0);await site.start();port=site._server.sockets[0].getsockname()[1]
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage']);ctx=await browser.new_context(accept_downloads=True);a=await ctx.new_page();b=await ctx.new_page();errors=[]
        for page in [a,b]:page.on('pageerror',lambda err:errors.append(str(err)))
        await a.goto(f'http://127.0.0.1:{port}/');await a.locator('#create').click();await b.goto(a.url);await a.locator('#choose').wait_for();await a.wait_for_function("!document.querySelector('#choose').disabled",timeout=35000);await b.wait_for_function("!document.querySelector('#choose').disabled",timeout=35000)
        async def transfer(sender,receiver,name,content):
            await sender.locator('#files').set_input_files({'name':name,'mimeType':'application/octet-stream','buffer':content});entry=receiver.locator('#incoming .entry').filter(has_text=name);await entry.get_by_role('button',name='Accept',exact=True).click();await entry.get_by_role('button',name='Download',exact=True).wait_for(timeout=45000)
            async with receiver.expect_download() as d:await entry.get_by_role('button',name='Download',exact=True).click()
            path=await (await d.value).path();assert pathlib.Path(path).read_bytes()==content;await sender.locator('#outgoing .entry').filter(has_text=name).get_by_text('Complete',exact=False).wait_for();print('PASS byte-exact',name,len(content),flush=True)
        await transfer(a,b,'large.bin',os.urandom(5*1024*1024+123));await transfer(b,a,'return.bin',os.urandom(71323));await transfer(a,b,'empty.bin',b'')
        await a.locator('#note').fill('Hello from device A');await a.locator('#sendnote').click();await b.locator('#notes').get_by_text('Hello from device A').wait_for();print('PASS text',flush=True)
        await a.locator('#files').set_input_files({'name':'decline.bin','mimeType':'application/octet-stream','buffer':b'no'});await b.locator('#incoming .entry').filter(has_text='decline.bin').get_by_role('button',name='Decline').click();await a.locator('#outgoing .entry').filter(has_text='decline.bin').get_by_text('Declined',exact=False).wait_for();print('PASS decline',flush=True)
        await b.set_viewport_size({'width':390,'height':844});await b.screenshot(path='/tmp/relay-mobile.png',full_page=True);await a.screenshot(path='/tmp/relay-desktop.png',full_page=True);assert not errors,errors;await browser.close()
    await runner.cleanup()
asyncio.run(main())
