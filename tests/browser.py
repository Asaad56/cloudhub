from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
import base64, os
root=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root/'docs')))
Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)+'/'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.getenv('CHROME_BIN','/usr/bin/chromium'),args=['--no-sandbox'])
 for width,theme in [(1366,'light'),(768,'dark'),(360,'light')]:
  p=browser.new_page(viewport={'width':width,'height':850},color_scheme=theme)
  p.set_default_timeout(3500)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.on('console',lambda e:errors.append(e.text) if 'Content Security Policy' in e.text else None)
  p.goto(url)
  def click(name): p.get_by_role('button',name=name,exact=True).click()
  click('Projects')
  click('Ideas.txt')
  p.locator('textarea').fill('updated')
  q=['yes']
  def answer(d):
   a=q.pop(0)
   if a=='cancel':d.dismiss()
   else:d.accept(a if d.type=='prompt' else None)
  p.on('dialog',answer)
  click('Save')
  click('Ideas.txt')
  assert p.locator('textarea').input_value()=='updated'
  click('Close');click('My files')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  q.append('Work')
  click('New folder')
  click('Work')
  q.append('note.txt');click('New text')
  p.locator('textarea').fill('<img src=x onerror=alert(1)>')
  click('Save')
  click('Actions for note.txt');q.append('<b>note.txt');click('Rename')
  assert p.locator('#rows b').count()==0
  click('Actions for <b>note.txt');q.append('cancel');click('Delete')
  with p.expect_download() as info:click('Download')
  assert info.value.path().read_text().startswith('<img')
  q.append('yes');click('Delete')
  p.locator('.empty').wait_for()
  p.locator('#picker').set_input_files({'name':'tiny.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')})
  click('tiny.png')
  assert p.locator("#viewer img").evaluate("img=>img.decode().then(()=>img.naturalWidth)") == 1
  click('Close')
  p.evaluate("""()=>{const t=new DataTransfer();t.items.add(new File(['dropped'],'dropped.txt'));window.dispatchEvent(new DragEvent('drop',{dataTransfer:t}))}""")
  click('dropped.txt');assert p.locator('textarea').input_value()=='dropped';click('Close')
  p.locator('#filter').fill('tiny');assert p.locator('#rows .row').count()==1
  click('Switch theme')
  click('Blomp');click('Connect');p.locator('#notice.error').wait_for()
  click('Demo drive');q.append('yes');click('Disconnect');click('Connect')
  p.get_by_text('Welcome.txt',exact=True).wait_for()
  assert p.evaluate('localStorage.length===0&&sessionStorage.length===0')
  assert not errors,errors
  print(width,theme,'passed')
  p.close()
 browser.close()
server.shutdown()

# Optional real local Worker handshake test. See README.
if os.getenv('CHECK_WORKER'):
 server=ThreadingHTTPServer(('127.0.0.1',8765),partial(Handler,directory=str(root/'docs')))
 Thread(target=server.serve_forever,daemon=True).start()
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROME_BIN','/usr/bin/chromium'),args=['--no-sandbox'])
  p=browser.new_page()
  p.set_default_timeout(6000)
  helper='http://127.0.0.1:8787'
  p.route('**/config.js',lambda route:route.fulfill(body=(root/'docs/config.js').read_text().replace('helper = ""','helper = "'+helper+'"'),content_type='text/javascript'))
  p.goto('http://127.0.0.1:8765/')
  for a in ['Blomp','MEGA']:
   p.get_by_role('button',name=a,exact=True).click()
   with p.expect_popup() as opened:p.locator('#connect').click()
   page=opened.value
   page.locator('form').wait_for(timeout=6000)
   assert page.locator('h1').inner_text()=='Connect '+a
   if a=='MEGA':
    assert page.evaluate("async()=>typeof (await import('/megajs-1.3.10.mjs')).Storage")=='function'
   page.close()
   p.locator('#notice.error').wait_for()
   print(a,'popup handshake passed')
  browser.close()
 server.shutdown()
