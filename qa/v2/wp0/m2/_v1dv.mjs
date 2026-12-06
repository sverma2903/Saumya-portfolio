import fs from 'node:fs';
import { parse } from 'node-html-parser';
const page = process.argv[2];
const raw = fs.readFileSync(`/home/user/v2-wt/v1-ref/dist/${page}.html`, 'utf8');
const root = parse(raw, { comment: false, blockTextElements: { script: true, style: true, noscript: true } });
const dec = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;| /g,' ').replace(/\s+/g,' ').trim();
const out = new Set();
for (const el of root.querySelectorAll('[data-v]')) {
  const sub = parse(el.outerHTML); const self = sub.firstChild;
  for (const c of self.querySelectorAll('[data-chrome]')) c.replaceWith(c.hasAttribute('data-join') ? '\u0001' : '');
  for (const p of dec(self.innerHTML).split('\u0001').map(s=>s.trim()).filter(Boolean)) out.add(p);
}
for (const s of out) console.log(s.slice(0,140));
