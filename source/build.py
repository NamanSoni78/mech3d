from pathlib import Path as P
import base64,gzip,subprocess,os
def b64(d):return base64.b64encode(d).decode()
subprocess.run(['node_modules/.bin/esbuild','app.js','--bundle','--minify','--legal-comments=inline','--outfile=studio.js'],check=True)
src=P('studio.html').read_text()
font=b64(P('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').read_bytes())
src=src.replace('__STYLE__',P('studio.css').read_text().replace('__FONT__',font))
data={'morphs':P('body.gz').read_bytes(),'legacyCode':P('legacy.html').read_bytes(),'licenses':P('LICENSES.txt').read_bytes()}
if not os.getenv('QUICK'):
 data.update(faceModel=P('face.task').read_bytes(),poseModel=P('pose.task').read_bytes())
 for k,ext in [('loader','js'),('wasm','wasm')]:
  data[k]=gzip.compress(P('node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.'+ext).read_bytes(),mtime=0)
if not os.getenv('QUICK') and not os.getenv('LITE'):
 assets=P('depth-assets')
 for key,name in [('onnxRuntime','ort.wasm.min.mjs'),('onnxLoader','ort-wasm-simd-threaded.mjs'),
                  ('onnxWasm','ort-wasm-simd-threaded.wasm'),('depthModelWeights','da3small.onnx')]:
  data[key]=gzip.compress((assets/name).read_bytes(),compresslevel=3,mtime=0)
 for name in ['LICENSE-ORT.txt','ThirdPartyNotices.txt']:
  data['licenses']+=b'\n'+(assets/name).read_bytes()
 src=src.replace('Depth Anything V3 Small (29 MB)','Depth Anything V3 Small (offline)')
src=src.replace('__DATA__','\n'.join(f'<script id="{k}" type="application/octet-stream">{b64(v)}</script>' for k,v in data.items()))
P('../index.html').write_text(src.replace('__SCRIPT__',P('studio.js').read_text().replace('</script','<\\/script')))
