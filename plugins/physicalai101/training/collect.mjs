// node training/collect.mjs <episodes> <out folder> [tag]   Records demonstrations with the same renderer the app uses.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const [, , n = '20', out = 'demos', tag = 'a'] = process.argv, here = path.dirname(fileURLToPath(import.meta.url)), p = (await import(process.env.PUPPETEER || 'puppeteer-core')).default;
fs.mkdirSync(out, { recursive: true }); const b = await p.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 3600000, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--disable-background-timer-throttling'] });
const g = await b.newPage(); g.on('pageerror', (e) => console.log('PAGE', e.message)); await g.goto(process.env.STUDIO || 'http://127.0.0.1:7878/'); let k = 0;
await g.exposeFunction('save', (s) => { fs.writeFileSync(path.join(out, `${tag}-${k++}.bin`), Buffer.from(s, 'base64')); });
const code = fs.readFileSync(path.join(here, 'record.js'), 'utf8').replace(/from '\//g, "from 'http://127.0.0.1:7878/"), t = Date.now();
const r = await g.evaluate(async (code, n) => {
  const { record } = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))), { loadArm } = await import('/js/runtime.js'), { RobotView } = await import('/js/stage.js'), { Eyes } = await import('/js/eyes.js'), THREE = await import('three');
  const R = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }), w = await loadArm(), eyes = new Eyes(R, new RobotView(w)), gl = R.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
  const send = async (u) => { const s = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(new Blob([u])); }); await window.save(s); };
  return { gpu: gl.getParameter(x.UNMASKED_RENDERER_WEBGL), ...(await record({ sim: w.sim, eyes, episodes: n, send })) };
}, code, +n);
console.log(JSON.stringify(r), ((Date.now() - t) / 1000).toFixed(1) + 's'); await b.close();
