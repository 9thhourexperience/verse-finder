'use strict';
{
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const read = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
const app = read('versefinder');                                     // versions and saved verses chosen in the app
const set = Object.assign({ver: '', look: 'blue', place: 'middle', size: 'medium', secs: '0', auto: false, port: '4455', pass: '', join: false}, read('versefinder-live'));
const keep = () => { try { localStorage.setItem('versefinder-live', JSON.stringify(set)); } catch {} };
let toastT; const toast = t => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2200); };

/* ---- texts ---- */
let byId = new Map(), names = {}, search = [];
const worker = new Worker('worker.js'), waiting = new Map(); let seq = 0;
const call = (what, d = {}) => new Promise((ok, no) => { const n = ++seq; waiting.set(n, [ok, no]); worker.postMessage({do: what, n, ...d}); });
worker.onmessage = ({data: d}) => { const w = waiting.get(d.n); if (!w) return; waiting.delete(d.n); d.err ? w[1](new Error(d.err)) : w[0](d.ok); };
const V = id => byId.get(id), split = k => [Math.floor(k / 1e6), Math.floor(k / 1e3) % 1e3, k % 1e3];
const title = (key, end, ver) => { const [b, c, v] = split(key), l = names[V(ver)?.lang]; return `${l?.[b - 1] || (b === 19 ? 'Psalm' : BOOKS[b - 1])} ${c}:${v}${end > key ? '–' + end % 1e3 : ''}`; };
const short = id => /^[A-Z]{2,7}$/.test(id) ? id : V(id).title;

/* the passage in the version chosen for the stream, or in the one that matched if it lacks it */
async function passage(r) {
  for (const ver of new Set([set.ver, r.ver || set.ver])) {
    const [b, c, v] = split(r.key), ch = await call('chapter', {m: V(ver), b, c}).catch(() => null);
    let rows = (ch?.rows || []).filter(x => x[0] >= v && x[0] <= Math.max(v, r.end % 1e3 || v));
    if (!rows.length) continue;
    while (rows.length > 1 && rows.map(x => x[1]).join(' ').length > 600) rows.pop();     // the rest is one tap on Next away
    const base = (b * 1e3 + c) * 1e3;
    return {ver, key: base + rows[0][0], end: base + rows.at(-1)[0], text: rows.map(x => x[1]).join(' ')};
  }
  return null;
}

/* ---- on stream ---- */
let air = null, turn = 0, airT;
const wire = () => air ? {text: air.text, ref: title(air.key, air.end, air.ver), version: short(air.ver), lang: V(air.ver).lang, rtl: !!V(air.ver).rtl, look: set.look, place: set.place, size: set.size, secs: +set.secs} : {hide: true};
let radio = null; try { radio = new BroadcastChannel('versefinder'); radio.onmessage = e => { if (e.data === 'hello' && air) radio.postMessage(wire()); }; } catch {}
function send() {
  const d = wire(); radio?.postMessage(d);
  if (obs.ready) obs.ask('CallVendorRequest', {vendorName: 'obs-browser', requestType: 'emit_event', requestData: {event_name: 'versefinder', event_data: d}})
    .catch(e => note('OBS did not pass the verse on: ' + e.message));
  clearTimeout(airT); if (air && +set.secs) airT = setTimeout(hide, set.secs * 1000);
  $('air').classList.toggle('on', !!air);
  $('airTitle').textContent = air ? d.ref : 'Nothing on stream'; $('airText').textContent = air ? air.text : '';
  for (const b of ['prev', 'next', 'hide']) $(b).disabled = !air;
}
async function show(r) {
  const my = ++turn, p = await passage(r); if (my !== turn) return;
  if (!p) { toast('That verse could not be opened'); return; }
  air = p; send();
  if (!obs.ready) toast('Shown in the preview only. OBS is not connected.');
}
function hide() { turn++; air = null; send(); }
async function step(d) {
  const from = air; if (!from) return;
  const edge = d > 0 ? from.end : from.key, [b, c, v] = split(edge), ch = await call('chapter', {m: V(from.ver), b, c}).catch(() => null);
  if (!ch || from !== air) return;
  let x = d > 0 ? ch.rows.find(r => r[0] > v) : ch.rows.filter(r => r[0] < v).at(-1), at = b * 1e3 + c;
  if (!x) {
    const all = Object.keys(ch.toc).map(Number).sort((p, q) => p - q).flatMap(k => ch.toc[k].map(n => k * 1e3 + n));
    at = d > 0 ? all.find(k => k > at) : all.filter(k => k < at).at(-1); if (!at) return;
    const other = await call('chapter', {m: V(from.ver), b: Math.floor(at / 1e3), c: at % 1e3}).catch(() => null);
    if (!other || from !== air) return;
    x = d > 0 ? other.rows[0] : other.rows.at(-1);
  }
  const key = at * 1e3 + x[0]; show({key, end: key, ver: from.ver});
}
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('hide').onclick = hide;
addEventListener('keydown', e => { if (e.key === 'Escape' && air) hide(); });

/* ---- find ---- */
let asked = 0, timer;
const item = r => el('div', {className: 'item'}, el('h3', {textContent: title(r.key, r.end, r.ver)}), el('p', {textContent: r.text, lang: V(r.ver).lang, dir: V(r.ver).rtl ? 'rtl' : 'ltr'}), el('button', {type: 'button', textContent: 'Show', ariaLabel: 'Show ' + title(r.key, r.end, r.ver) + ' on stream', onclick() { show(r); }}));
function list(rows, head) { $('listTitle').hidden = !head; $('listTitle').textContent = head || ''; $('list').replaceChildren(...rows.map(item)); }
const fromRef = ({b, c, v, v2}) => { const base = (b * 1e3 + c) * 1e3; return passage({key: base + (v || 1), end: base + (v2 || v || 1)}); };
async function find(partial) {
  clearTimeout(timer); const q = $('q').value.trim(), my = ++asked;
  if (!q) { $('status').textContent = ''; idle(); return; }
  $('status').textContent = 'Searching…';
  try {
    const r = await call('search', {q, set: search.map(V), opt: {partial, limit: 12}}); if (my !== asked || r.stale) return;
    const ref = r.ref && await fromRef(r.ref); if (my !== asked) return;
    const rows = ref ? [ref, ...r.rows.filter(x => x.score > .9)] : r.rows;
    $('status').textContent = rows.length ? '' : 'Nothing matched. Try fewer words.';
    list(rows.slice(0, 8));
  } catch { if (my === asked) $('status').textContent = 'Could not open the Bible text. Check your connection and search again.'; }
}
function idle() { const s = (app.saved || []).filter(r => V(r.ver)); list(s, s.length ? 'Your saved verses' : ''); }
$('ask').onsubmit = e => { e.preventDefault(); find(); };
$('q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => find(true), 260); };

/* ---- listen ---- */
const Rec = self.SpeechRecognition || self.webkitSpeechRecognition;
const TONGUE = {en: 'en-US', es: 'es-ES', pt: 'pt-BR', fr: 'fr-FR', de: 'de-DE', nl: 'nl-NL', it: 'it-IT', ja: 'ja-JP', ko: 'ko-KR', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', nb: 'nb-NO', tl: 'fil-PH', hbo: 'he-IL'};
const FATAL = {'not-allowed': 'The microphone is blocked. Allow it for this page in the browser, then start again.', 'service-not-allowed': 'This browser does not offer speech recognition. Open this page in Chrome.', 'audio-capture': 'No microphone was found.', 'language-not-supported': 'This browser cannot listen in that language.'};
let rec = null, on = false, past = '', lastAuto = 0, hearT, hearing = 0, slips = 0;
function listening(yes, t) { on = yes; $('listen').setAttribute('aria-pressed', yes); $('listen').textContent = yes ? 'Stop listening' : 'Start listening'; if (t) $('heard').textContent = t; }
function listen() {
  const lang = V(search[0]).lang, base = TONGUE[lang] || lang, r = rec = new Rec();
  r.lang = navigator.languages?.find(l => l.includes('-') && l.split('-')[0] === base.split('-')[0]) || base; r.continuous = true; r.interimResults = true;
  let now = '', bad = '';
  r.onresult = e => {
    slips = 0; now = [...e.results].map(x => x[0].transcript.trim()).join(' ');
    const t = (past + ' ' + now).trim().split(/\s+/).slice(-40).join(' ');
    $('heard').textContent = '…' + t.split(' ').slice(-24).join(' ');
    clearTimeout(hearT); hearT = setTimeout(() => consider(t), 700);      // wait, so "3:1" can become "3:16"
  };
  r.onerror = e => { bad = e.error; };
  r.onend = () => {                                                       // browsers stop after a pause: carry on
    if (rec !== r) return; past = (past + ' ' + now).trim().split(/\s+/).slice(-40).join(' ');
    if (!on) return;
    if (bad === 'network' && ++slips > 3) return listening(false, self.obsstudio ? 'OBS cannot listen. Open this page in Chrome for voice.' : 'Speech recognition could not be reached. It needs an internet connection, and works best in Chrome.');
    if (FATAL[bad]) return listening(false, FATAL[bad]);
    setTimeout(() => { if (on && rec === r) listen(); }, bad === 'network' ? 1500 : 150);
  };
  try { r.start(); } catch { listening(false, 'Voice could not start. Try again.'); }
}
async function consider(t) {
  const my = ++hearing, ref = heard(t);
  if (ref) {
    const p = await fromRef(ref); if (my !== hearing) return;
    if (p && p.key !== lastAuto) return offer(p, true);
    if (p) t = ref.after;                                                 // already dealt with: look at what came next
  }
  const w = t.split(/\s+/).filter(Boolean); if (w.length < 4) return;
  let best = null;
  for (const n of new Set([8, 14, 22].map(n => Math.min(n, w.length)))) {
    const q = w.slice(-n).join(' '), r = await call('search', {q, set: search.map(V), opt: {limit: 5}}).catch(() => null);
    if (my !== hearing || !r || r.stale) return;
    const x = r.rows[0]; if (x && x.score > (best?.score || 0)) best = {...x, n, rows: r.rows};
  }
  if (best && best.score > .6 && best.key !== lastAuto) offer(best, best.score > .86 && best.n >= 7, best.rows);
}
function offer(r, sure, rows = [r]) {
  if (!$('q').value) list(rows.filter(x => x.score === undefined || x.score > .5).slice(0, 4), 'Heard just now');
  if (sure) { lastAuto = r.key; if (set.auto) show(r); }
}
$('listen').onclick = () => {
  if (on) { listening(false, 'Stopped.'); rec?.stop(); return; }
  if (!Rec) { $('heard').textContent = 'This browser cannot listen. Open this page in Chrome for voice, or type below.'; return; }
  past = ''; lastAuto = 0; slips = 0; listening(true, 'Listening…'); listen();
};

/* ---- OBS: its built-in WebSocket server, protocol 5 ---- */
const note = t => { $('obsNote').textContent = t; };
const sha = async s => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
const obs = {
  ws: null, ready: false, n: 0, open: new Map(), again: 0,
  state(ready) { this.ready = ready; $('link').textContent = ready ? 'OBS connected' : 'OBS not connected'; $('link').classList.toggle('on', ready); $('add').disabled = !ready; $('connect').textContent = ready ? 'Disconnect' : 'Connect'; },
  ask(type, data = {}) { return new Promise((ok, no) => { const id = String(++this.n); this.open.set(id, [ok, no]); this.ws.send(JSON.stringify({op: 6, d: {requestType: type, requestId: id, requestData: data}})); }); },
  join(quiet) {
    clearTimeout(this.again); let ws; if (!quiet) note('Connecting…');
    try { ws = this.ws = new WebSocket('ws://127.0.0.1:' + set.port); } catch { note('This browser blocked the connection. Use Chrome on the computer that runs OBS.'); return; }
    ws.onmessage = async ({data}) => {
      const {op, d} = JSON.parse(data);
      if (op === 0) {
        const id = {rpcVersion: 1, eventSubscriptions: 0}, a = d.authentication;
        if (a) id.authentication = await sha(await sha(set.pass + a.salt) + a.challenge);
        ws.send(JSON.stringify({op: 1, d: id}));
      } else if (op === 2) {
        this.state(true); set.join = true; keep(); note('Connected.'); if (air) send();
        const v = await this.ask('GetVideoSettings').catch(() => null);
        if (v && v.baseWidth > v.baseHeight) note(`Connected. Your OBS canvas is ${v.baseWidth} × ${v.baseHeight}, which is sideways. For TikTok, set Settings → Video to 1080 × 1920 first, then add the overlay.`);
      } else if (op === 7) {
        const w = this.open.get(d.requestId); if (!w) return; this.open.delete(d.requestId);
        d.requestStatus.result ? w[0](d.responseData || {}) : w[1](Object.assign(new Error(d.requestStatus.comment || 'code ' + d.requestStatus.code), {code: d.requestStatus.code}));
      }
    };
    ws.onclose = e => {
      if (this.ws !== ws) return; const was = this.ready; this.state(false);
      this.open.forEach(w => w[1](new Error('the connection closed'))); this.open.clear();
      if (e.code === 4009) { set.join = false; keep(); note('OBS did not accept the password. Copy it again from Show Connect Info.'); return; }
      if (was || !quiet) note(was ? 'OBS closed the connection. Trying again…' : 'OBS did not answer. Check that it is open on this computer and the WebSocket server is enabled. Safari blocks this connection, so use Chrome.');
      if (set.join) this.again = setTimeout(() => this.join(true), 4000);
    };
  },
  leave() { clearTimeout(this.again); set.join = false; keep(); const w = this.ws; this.ws = null; w?.close(); this.state(false); this.open.clear(); note('Disconnected.'); },
};
const url = new URL('overlay.html', location.href).href, SOURCE = 'Verse Finder';
$('obs').onsubmit = e => {
  e.preventDefault(); if (obs.ready) { obs.leave(); return; }
  set.pass = $('pass').value; set.port = $('port').value.trim() || '4455'; keep();
  if (!/^\d{1,5}$/.test(set.port)) { note('The port is a number, usually 4455.'); return; }
  const old = obs.ws; obs.ws = null; old?.close(); obs.join();
};
$('add').onclick = async () => {
  try {
    const [v, s] = await Promise.all([obs.ask('GetVideoSettings'), obs.ask('GetCurrentProgramScene')]), sceneName = s.sceneName || s.currentProgramSceneName;
    const inputSettings = {url, width: v.baseWidth, height: v.baseHeight};
    try { await obs.ask('CreateInput', {sceneName, inputName: SOURCE, inputKind: 'browser_source', inputSettings}); }
    catch (e) {
      if (e.code !== 601) throw e;                                        // it exists: refresh it, and make sure it is in this scene
      await obs.ask('SetInputSettings', {inputName: SOURCE, inputSettings});
      await obs.ask('GetSceneItemId', {sceneName, sourceName: SOURCE}).catch(() => obs.ask('CreateSceneItem', {sceneName, sourceName: SOURCE}));
    }
    note(`“${SOURCE}” is in your scene “${sceneName}”. Keep it at the top of the Sources list, then show a verse to test it.`);
  } catch (e) { note('OBS could not add the overlay: ' + e.message); }
};
$('copyUrl').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Copied'), () => prompt('Overlay address', url));
$('pop').onclick = e => { e.preventDefault(); open(e.currentTarget.href, 'verse-overlay', 'popup,width=540,height=960'); };

/* ---- begin ---- */
for (const k of ['look', 'place', 'size', 'secs']) { $(k).value = set[k]; $(k).onchange = () => { set[k] = $(k).value; keep(); if (air) send(); }; }
$('auto').checked = set.auto; $('auto').onchange = () => { set.auto = $('auto').checked; keep(); };
$('pass').value = set.pass; $('port').value = set.port;
(async () => {
  let versions;
  try { [versions, names] = await Promise.all(['versions.json', 'booknames.json'].map(f => fetch(f).then(r => { if (!r.ok) throw 0; return r.json(); }))); }
  catch { $('status').textContent = 'Could not load the list of Bibles. Check your connection and reload the page.'; return; }
  byId = new Map(versions.map(v => [v.id, v])); addNames(names); call('names', {names});
  search = (app.set || []).filter(V); if (!search.length) search = ['WEB', 'KJV', 'BSB'].filter(V);
  if (!V(set.ver)) set.ver = V(app.read) ? app.read : search[0];
  const groups = new Map(); for (const v of versions) { if (!groups.has(v.langName)) groups.set(v.langName, el('optgroup', {label: v.langName})); groups.get(v.langName).append(el('option', {value: v.id, textContent: v.title})); }
  $('ver').append(...groups.values()); $('ver').value = set.ver;
  $('ver').onchange = () => { set.ver = $('ver').value; keep(); if (air) show(air); };
  idle(); if (set.join) obs.join(true);
  for (const id of new Set([set.ver, ...search])) await call('load', {m: V(id)}).catch(() => {});
})();
}
