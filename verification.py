"""Run with Playwright for Python and a Chromium binary. Writes to the chosen output folder."""
import argparse,functools,http.server,threading,shutil,json,struct
from pathlib import Path
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser()
parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parent)
parser.add_argument('--out',type=Path,default=Path('verification'))
args=parser.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(args.root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1140,'height':860})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(160000)
    page.goto('http://127.0.0.1:%d/index.html'%server.server_port,wait_until='commit')
    page.wait_for_function('!!window.__mech3d')
    page.context.set_offline(True)
    assert page.evaluate('studio.classList.contains("active") && __mech3d.getParams().anatomyDetail==="mannequin" && __mech3d.getParams().sex==="male"')
    page.evaluate('__mech3d.switchStudio()')
    page.wait_for_timeout(350)
    for f in sorted((args.root/'Examples').glob('*.json')):
        page.evaluate('data=>__mech3d.loadBodyJson(data)',json.loads(f.read_text()))
        page.screenshot(path=str(args.out/(f.stem+'.png')))
    page.evaluate("""()=>{
      __mech3d.loadBodyJson({studio:"Mech3D Body 3",body:{sex:"female",hairStyle:"Low Chignon",turn:0,clothTopColor:"#287884",clothBottomColor:"#364366"}})
      document.querySelector('#grid').click()
      window.uploads=[]
    }""")
    for name,yaw,pitch in [('front',0,0),('back',3.14159,0),('left',1.571,0),('right',-1.571,0),('top',0,1.54),('bottom',0,-1.54)]:
        page.evaluate("""async ([name,yaw,pitch])=>{
          __mech3d.setCamera({yaw,pitch,zoom:1.05})
          const c=document.querySelector('#viewport canvas')
          const blob=await new Promise(resolve=>c.toBlob(resolve))
          uploads.push(new File([blob],name+'.png',{type:'image/png'}))
        }""",[name,yaw,pitch])
        page.screenshot(path=str(args.out/(name+'.png')))
    page.evaluate('__mech3d.view("Home")')
    for n in (1,2,4,6):
        result=page.evaluate("""async n=>{
          const r=await __mech3d.applyClothImageFile(uploads.slice(0,n),n===6?'da3small':'none','Full body')
          return [r.sourceLabel,Object.values(r.depths).map(d=>[d.width,d.height,d.backend,d.data.reduce((a,b)=>a+b,0)])]
        }""",n)
        print(n,result)
        assert ('· %d view'%n) in result[0]
        if n==6:
            assert len(result[1])==6 and all(0<d[3]<d[0]*d[1] for d in result[1])
        page.screenshot(path=str(args.out/('transfer-%d.png'%n)))
    page.evaluate("document.querySelector('[data-jump=\"Face expressions\"]').click()")
    page.evaluate("document.querySelectorAll('#expressionPresets button')[1].click()")
    page.screenshot(path=str(args.out/'smile.png'))
    for label in ['Rigged','Color model','JSON']:
        with page.expect_download() as dl:
            page.evaluate('label=>{document.getElementById("export").click();[...document.querySelectorAll("#menu button")].find(b=>b.textContent.includes(label)).click()}',label)
        file=args.out/dl.value.suggested_filename
        dl.value.save_as(str(file))
        if label=='JSON':
            assert page.evaluate("""data=>{let a=__mech3d.loadBodyJson(data);return Object.keys(data.body).every(k=>JSON.stringify(data.body[k])===JSON.stringify(a[k]))}""",json.loads(file.read_text()))
        else:
            buf=file.read_bytes()
            doc=json.loads(buf[20:20+struct.unpack('<I',buf[12:16])[0]])
            print(label,len(doc['meshes']),len(doc['materials']),len(doc.get('images',[])))
            assert doc.get('images') and len(doc['meshes'])>=6
            parts={n.get("name"):doc["meshes"][n["mesh"]]["primitives"][0] for n in doc["nodes"] if "mesh" in n}
            body=parts["Body"]
            assert "TEXCOORD_0" in body["attributes"] and "metallicRoughnessTexture" in doc["materials"][body["material"]]["pbrMetallicRoughness"]
            assert len(doc["images"])>=2
            assert all("COLOR_0" in parts[k]["attributes"] for k in ["Body","Cloth_Top","Cloth_Bottom"])
            assert all("baseColorTexture" in doc["materials"][parts[k]["material"]]["pbrMetallicRoughness"] for k in ["Cloth_Top","Cloth_Bottom"])
            if label=='Rigged':
                assert all(len(s['joints'])==16 for s in doc['skins'])
                assert all('WEIGHTS_0' in m['primitives'][0]['attributes'] for m in doc['meshes'])
    assert not errors,errors
    browser.close()
server.shutdown()
print('Passed')
