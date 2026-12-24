"""Run against localhost:8080. Clothed synthetic references, no downloads."""
import shutil,tempfile
from playwright.sync_api import sync_playwright
with sync_playwright() as pw,tempfile.TemporaryDirectory() as td:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1150,'height':850});errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda m:errors.append(m.text[:400]) if 'Shader Error' in m.text else None)
 p.goto('http://127.0.0.1:8080/',wait_until='commit');p.wait_for_function('!!window.__mech3d');p.context.set_offline(True)
 p.click('[data-sex=female]');p.click('#grid')
 for name,yaw in [('front',0),('right',1.57)]:
  p.evaluate('yaw=>__mech3d.setCamera({yaw,pitch:0,zoom:1.05})',yaw);p.wait_for_timeout(350)
  p.locator('#viewport canvas').screenshot(path=td+'/'+name+'.png')
 p.click('#import');p.click('[data-count="2"]');p.select_option('#clothTransferMode','palette')
 slot=lambda n:p.locator(f'[data-slot={n}] input')
 slot('front').set_input_files({'name':'x.jpg','mimeType':'image/jpeg','buffer':b'bad'})
 p.wait_for_function('result.textContent.includes("Could not read")');assert p.is_disabled('#apply')
 for n in ['front','right']:
  slot(n).set_input_files(td+'/'+n+'.png');p.wait_for_function('!document.querySelector(".mv-badge.busy")');print(p.inner_text('#result'),errors,flush=True)
 assert 'Profile ·' in p.inner_text('#result');p.click('#apply');p.wait_for_timeout(400)
 assert p.evaluate('__mech3d.getParams().preset')=='Photo';assert not errors,errors
 p.click('#undo');assert p.evaluate('__mech3d.getParams().preset')!='Photo'
