// node sheet.mjs out.png a.png b.png ... : junta capturas de 2 en 2
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
import fs from 'fs';
const [out, ...list] = process.argv.slice(2);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: Math.ceil(list.length / 2) * 452 } });
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;gap:2px;background:#000">${list.map(f => `<img style="width:100%" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">`).join('')}`);
await p.waitForTimeout(300); await p.screenshot({ path: out, fullPage: true }); await b.close();
