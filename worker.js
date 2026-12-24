'use strict';
importScripts('engine.js');
const loaded = new Map();                 // id -> Promise<Version>, least recently used first
const KEEP = 8;

function load(m) {
  let p = loaded.get(m.id);
  if (p) loaded.delete(m.id);
  else p = fetchText(m).then(t => new Version(m.id, m.lang, t)).catch(e => { loaded.delete(m.id); throw e; });
  loaded.set(m.id, p);
  while (loaded.size > KEEP) loaded.delete(loaded.keys().next().value);
  return p;
}
async function fetchText(m) {
  const r = await fetch('data/' + m.id + '.txt');
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (!r.body) return r.text();
  const rd = r.body.getReader(), dec = new TextDecoder(), parts = []; let got = 0, shown = 0;
  for (;;) {
    const {done, value} = await rd.read(); if (done) break;
    got += value.length; parts.push(dec.decode(value, {stream: true}));
    const f = Math.min(1, got / m.bytes);
    if (f - shown > .04) { shown = f; postMessage({load: m.id, f}); }
  }
  parts.push(dec.decode());
  postMessage({load: m.id, f: 1});
  return parts.join('');
}
let newest = 0;
const act = {
  names: d => addNames(d.names),
  async load(d) { (await load(d.m)).index(); },
  async search(d) {
    newest = d.n;
    const lists = [], failed = [];
    for (const m of d.set) {
      try {
        const v = await load(m);
        await new Promise(r => setTimeout(r));            // let a newer query overtake this one
        if (d.n !== newest) return {stale: true};
        lists.push(v.search(ask(d.q), d.opt));
      } catch (e) { failed.push(m.id); }
    }
    if (failed.length === d.set.length) throw new Error('load');
    return {rows: merge(lists), found: Math.max(0, ...lists.map(l => l.found || 0)), ref: parseRef(d.q), failed};
  },
  async chapter(d) { const v = await load(d.m); return {rows: v.chapter(d.b, d.c), toc: v.toc()}; },
  async verses(d) {                       // the same passage in several versions
    return Promise.all(d.set.map(m => load(m).then(v => {
      const out = []; for (let k = d.key; k <= d.end; k++) { const i = v.at.get(k); if (i !== undefined) out.push(v.texts[i]); }
      return {id: m.id, text: out.join(' ')};
    }, () => ({id: m.id, failed: true}))));
  },
};
onmessage = async ({data: d}) => {
  try { postMessage({n: d.n, ok: await act[d.do](d)}); }
  catch (e) { postMessage({n: d.n, err: String(e.message || e)}); }
};
