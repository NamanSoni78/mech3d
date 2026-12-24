import sys,shutil,json
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':1150,'height':850});errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda m: print(m.text[:500]) if m.type=='error' else None)
 p.goto('http://127.0.0.1:8080/',wait_until='commit');p.wait_for_function('!!window.__mech3d');p.context.set_offline(True)
 p.click('[data-sex=female]');p.click('#grid');p.evaluate('__mech3d.view("Front")');p.wait_for_timeout(300)
 p.locator('#viewport canvas').screenshot(path='/tmp/body.png')
 p.click('#import');u=p.locator('#portraitFile');u.set_input_files({'name':'x.jpg','mimeType':'image/jpeg','buffer':b'bad'})
 p.wait_for_function('faceResult.textContent.includes("No clear")');assert p.is_disabled('#apply')
 u.set_input_files(sys.argv[1]);p.wait_for_function('!faceResult.textContent.includes("Measuring")'); print(p.inner_text('#faceResult'),p.inner_text('#result'),errors,flush=True)
 assert '478' in p.inner_text('#faceResult');p.check('#matchExpr');p.click('#apply');p.wait_for_timeout(450);p.screenshot(path='/tmp/fitted.png')
 a=p.evaluate('__mech3d.getParams()');print({k:a[k] for k in ['faceLength','noseLength','lipColor','eyeColor','exprSmile','customSkinHex','jawWidth']},flush=True);assert a['facePreset']=='Photo' and a['height']==170
 p.click('#undo');assert p.evaluate('__mech3d.getParams().facePreset')!='Photo';p.click('#redo');p.click('#import');p.locator('[data-slot=front] input').set_input_files('/tmp/body.png');p.wait_for_function('!document.querySelector(".mv-badge").classList.contains("busy")');print(p.inner_text('#result'),errors,flush=True)
 assert not p.is_disabled('#apply'); p.click('#apply');p.wait_for_timeout(450);p.screenshot(path='/tmp/bodyfit.png');assert p.evaluate('__mech3d.getParams().preset')=='Photo';assert not errors
