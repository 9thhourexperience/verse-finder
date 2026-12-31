'use strict';
{
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const BOOKS = 'Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation|Tobit|Judith|Wisdom|Sirach|Baruch|1 Maccabees|2 Maccabees|Prayer of Manasseh|1 Esdras|2 Esdras|Psalm 151|3 Maccabees|Prayer of Azariah|Susanna|Bel and the Dragon|Laodiceans|4 Maccabees|Letter of Jeremiah|Psalms of Solomon|1 Enoch|Odes|Esther (Greek)|Additions to Esther|Additions to Daniel'.split('|');
const TRY = [['For God so loved the world', 'phrase'], ['wings like eagles', 'a few words'], ['be still and know', 'half a verse'], ['first Corinthians thirteen', 'reference'], ['what verse says money is the root of all evil', 'question']];
const DAILY = [[19,23,1],[43,3,16],[24,29,11],[20,3,5],[50,4,13],[45,8,28],[23,41,10],[6,1,9],[40,11,28],[19,46,1],[46,13,4],[45,12,2],[50,4,6],[19,119,105],[55,1,7],[58,11,1],[43,14,27],[23,40,31],[48,5,22],[49,2,8],[40,6,33],[19,27,1],[25,3,22],[33,6,8],[62,4,19],[59,1,5],[60,5,7],[43,8,12],[19,121,1],[66,21,4],[47,5,17]];
// the first choice per language: what is searched, and [0] is what is read
const PREFER = {en:['WEB','KJV','BSB'],es:['SpaRV','VBL','PDDPT'],pt:['ARC1911','ONBV','BPM'],fr:['FreCrampon','FreJND'],de:['Luther1912','GerMenge'],nl:['DutSVV'],fi:['FinPR'],ja:['JapKougo'],sv:['Swe1917'],da:['Dan1931'],'zh-Hans':['CUVS'],'zh-Hant':['ChiUn'],ru:['RusSynodal'],sr:['SrKDEkavski'],sl:['SloChraska']};
const VOICE = {en:'en-US',es:'es-ES',pt:'pt-BR',fr:'fr-FR',de:'de-DE',nl:'nl-NL',it:'it-IT',ja:'ja-JP',ko:'ko-KR','zh-Hans':'zh-CN','zh-Hant':'zh-TW',lzh:'zh-TW',nb:'nb-NO',nn:'nb-NO',da:'da-DK',sv:'sv-SE',fi:'fi-FI',ru:'ru-RU',pl:'pl-PL',cs:'cs-CZ',hu:'hu-HU',ro:'ro-RO',el:'el-GR',vi:'vi-VN',tl:'fil-PH',ceb:'fil-PH',sw:'sw-KE',ml:'ml-IN',my:'my-MM',hbo:'he-IL',sq:'sq-AL',hy:'hy-AM',sr:'sr-RS',sl:'sl-SI',lv:'lv-LV'};

/* ---- what this device remembers ---- */
const store = {read: '', set: [], saved: [], at: [43, 3], size: 20, recent: []};
try { Object.assign(store, JSON.parse(localStorage.getItem('versefinder') || '{}')); } catch {}
const keep = () => { try { localStorage.setItem('versefinder', JSON.stringify(store)); } catch {} };

let versions = [], byId = new Map(), names = {}, part = 'all', view = 'find', shown = [], sheetBack = null, on = null, toc = {};

/* ---- worker ---- */
const worker = new Worker('worker.js'), waiting = new Map(), loading = new Map();
let seq = 0;
const call = (what, d = {}) => new Promise((ok, no) => { const n = ++seq; waiting.set(n, [ok, no]); worker.postMessage({do: what, n, ...d}); });
worker.onmessage = ({data: d}) => {
  if (d.load) { d.f < 1 ? loading.set(d.load, d.f) : loading.delete(d.load); progress(); return; }
  const w = waiting.get(d.n); waiting.delete(d.n); if (w) d.err ? w[1](new Error(d.err)) : w[0](d.ok);
};
worker.onerror = () => { $('status').textContent = 'The search could not start in this browser. Try updating it.'; };
function progress() {
  const l = [...loading].map(([id, f]) => `${name(id)} ${Math.round(f * 100)}%`).join(', ');
  if (l) $('status').textContent = 'Opening ' + l; else if (/^Opening/.test($('status').textContent)) $('status').textContent = $('q').value ? 'Searching…' : '';
}

/* ---- small helpers ---- */
const V = id => byId.get(id);
const SHORT = {SpaRV:'RV 1909',SpaRV1865:'RV 1865',Luther1912:'Luther 1912',FreCrampon:'Crampon',FreJND:'Darby (FR)',GerMenge:'Menge',ARC1911:'ARC 1911',ChiUn:'CUV',Geneva1599:'Geneva 1599'};
const name = id => SHORT[id] || (/^[A-Z]{2,7}$/.test(id) ? id : V(id)?.title || id);
const nameList = l => l.length < 3 ? l.map(name).join(' and ') : l.slice(0, -1).map(name).join(', ') + ' and ' + name(l.at(-1));
const book = (b, ver) => (names[V(ver)?.lang] || [])[b - 1] || BOOKS[b - 1];
const split = k => [Math.floor(k / 1e6), Math.floor(k / 1e3) % 1e3, k % 1e3];
const one = (b, ver) => b === 19 && !names[V(ver)?.lang] ? 'Psalm' : book(b, ver);          // Psalms, but Psalm 23
const title = (key, end, ver) => { const [b, c, v] = split(key); return `${one(b, ver)} ${c}:${v}${end && end !== key ? '–' + end % 1e3 : ''}`; };
let toastT; const toast = t => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 1800); };
const dress = (e, ver) => { const v = V(ver); if (v) { e.lang = v.lang; if (v.rtl) e.dir = 'rtl'; } return e; };
function lit(text, hits, ver) {
  const p = dress(el('p', {className: 'verse'}), ver);
  if (!hits?.length) { p.textContent = text; return p; }
  const cjk = /^(ja|ko|zh|lzh|my)/.test(V(ver)?.lang), set = new Set(hits);
  if (cjk) {
    const m = new Uint8Array(text.length + 2);
    for (const h of hits) for (let i = text.indexOf(h); i >= 0; i = text.indexOf(h, i + 1)) m.fill(1, i, i + h.length);
    for (let i = 0; i < text.length;) { let j = i; while (j < text.length && m[j] === m[i]) j++; p.append(m[i] ? el('mark', {}, text.slice(i, j)) : text.slice(i, j)); i = j; }
  } else for (const w of text.split(/([\p{L}\p{M}\p{N}'’]+)/u)) p.append(set.has(w) ? el('mark', {}, w) : w);
  return p;
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); toast('Copied'); }
  catch { const a = el('textarea', {value: t}); ($('sheet').open ? $('sheet') : document.body).append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? 'Copied' : 'Copying is blocked here'); }
}
const same = r => store.saved.findIndex(s => s.key === r.key && s.ver === r.ver);
function save(r) {
  const i = same(r);
  if (i >= 0) { store.saved.splice(i, 1); toast('Removed from saved'); }
  else { store.saved.unshift({key: r.key, end: r.end, ver: r.ver, text: r.text, t: Date.now()}); toast('Saved'); }
  keep(); return i < 0;
}
const framed = (() => { try { return self !== top; } catch { return true; } })();
function actions(r) {
  const ref = title(r.key, r.end, r.ver), txt = `${r.text}\n${ref} (${name(r.ver)})`;
  const s = el('button', {type: 'button', textContent: same(r) >= 0 ? 'Saved' : 'Save', onclick() { s.textContent = save(r) ? 'Saved' : 'Save'; }});
  return el('div', {className: 'acts'},
    el('button', {type: 'button', textContent: 'Read chapter', onclick() { closeSheet(); go(r.key, r.ver); }}),
    el('button', {type: 'button', textContent: 'Compare', onclick() { compare(r); }}), s,
    el('button', {type: 'button', textContent: 'Copy', onclick() { copy(txt); }}),
    !framed && navigator.share ? el('button', {type: 'button', textContent: 'Share', onclick() { navigator.share({text: txt}).catch(() => {}); }}) : null);
}
const go = (key, ver) => { if (ver && V(ver)) store.read = ver; const [b, c, v] = split(key); const h = `#read-${b}-${c}${v ? '-' + v : ''}`; if (location.hash === h) route(); else location.hash = h; };

/* ---- find ---- */
let timer, asked = 0;
const RANGE = {all: {}, ot: {to: 40e6}, nt: {from: 40e6, to: 67e6}};
function ask(partial) {
  clearTimeout(timer);
  const q = $('q').value.trim(), my = ++asked;
  document.body.classList.toggle('busy', !!q);
  $('tools').hidden = !q; $('start').hidden = !!q;
  if (!q) { $('results').replaceChildren(); $('status').textContent = ''; return; }
  $('status').textContent = 'Searching…';
  call('search', {q, set: store.set.map(V), opt: {partial, ...RANGE[part]}}).then(async r => {
    if (my !== asked || r.stale) return;
    const box = [];
    if (r.ref) {
      const {b, c, v, v2} = r.ref, ver = store.read, ch = await call('chapter', {m: V(ver), b, c}).catch(() => null);
      if (my !== asked) return;
      const rows = (ch?.rows || []).filter(x => !v || x[0] >= v && x[0] <= (v2 || v)), n = v ? rows.length : 3;
      if (rows.length) { const base = (b * 1e3 + c) * 1e3, use = rows.slice(0, n), d = {key: base + use[0][0], end: base + use.at(-1)[0], ver, text: use.map(x => x[1]).join(' ')}; box.push(card(d, true, v ? '' : `${one(b, ver)} ${c}`)); }
    }
    const sure = !!box.length; shown = sure ? r.rows.filter(x => x.score > .9) : r.rows;
    const top = shown[0]?.score || 0;
    $('status').textContent = (sure ? (v => v ? 'Found that reference.' : 'Found that chapter.')(r.ref.v) : !shown.length ? 'Nothing matched. Try fewer words, or another version.' :
      !/\s/.test(q) && r.found > 1 && top > .6 ? `${r.found.toLocaleString()} verses use this word. Add another word to narrow it.` :
      top > .86 ? 'This looks like your verse.' : top > .5 ? 'Closest matches first.' : 'No close match. These share some of your words.')
      + (r.failed.length ? ` Could not open ${nameList(r.failed)}. Check your connection.` : '');
    if (shown.length && !sure) box.push(card(shown[0], top > .5));
    $('results').replaceChildren(...box); more(sure ? 0 : 1, 9);
    if (!partial) { store.recent = [q, ...store.recent.filter(x => x !== q)].slice(0, 6); keep(); }
  }).catch(() => { if (my === asked) $('status').textContent = 'Could not open the Bible text. Check your connection and search again.'; });
}
function more(from, n) {
  $('results').querySelector('.wide')?.remove();
  $('results').append(...shown.slice(from, from + n).map(r => card(r)));
  if (shown.length > from + n) $('results').append(el('button', {type: 'button', className: 'wide', textContent: 'Show more matches', onclick() { more(from + n, 20); }}));
}
function card(r, best, head) {
  return el('section', {className: 'hit' + (best ? ' best' : '')},
    el('h2', {}, el('button', {type: 'button', textContent: head || title(r.key, r.end, r.ver), onclick() { go(r.key, r.ver); }}), el('small', {textContent: name(r.ver)})),
    lit(r.text, r.hits, r.ver), actions(r));
}
function start() {
  const rows = l => el('div', {className: 'tries'}, ...l.map(([q, k]) => el('button', {type: 'button', onclick() { $('q').value = q; ask(); scrollTo(0, 0); }}, el('span', {textContent: q}), k ? el('small', {textContent: k}) : null)));
  const day = el('div'), box = [];
  box.push(day);
  if (store.recent.length) box.push(el('h2', {textContent: 'Your recent searches'}), rows(store.recent.map(q => [q])));
  if (V(store.set[0]).lang === 'en') box.push(el('h2', {textContent: 'Ways to ask'}), rows(TRY));
  box.push(el('h2', {textContent: 'Going live?'}), el('p', {}, el('a', {href: 'live.html', className: 'link', textContent: 'Show verses on your stream with OBS'})));
  $('start').replaceChildren(...box);
  const d = new Date(), [b, c, v] = DAILY[Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) % DAILY.length], ver = store.read;
  call('chapter', {m: V(ver), b, c}).then(r => { const x = r.rows?.find(x => x[0] === v); if (x) { const k = (b * 1e3 + c) * 1e3 + v; day.replaceChildren(el('h2', {textContent: "Today's verse"}), card({key: k, end: k, ver, text: x[1]})); day.style.marginBottom = '26px'; } }).catch(() => {});
}
function scope() { $('scope').textContent = 'Searching ' + nameList(store.set); }
$('ask').onsubmit = e => { e.preventDefault(); ask(); $('q').blur(); };
$('q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => ask(true), 260); if (!$('q').value) { ask(); start(); } };
$('clear').onclick = () => { $('q').value = ''; ask(); start(); $('q').focus(); };
$('scope').onclick = () => { location.hash = 'versions'; };
document.querySelectorAll('[data-part]').forEach(b => b.onclick = () => { part = b.dataset.part; document.querySelectorAll('[data-part]').forEach(x => x.setAttribute('aria-pressed', x === b)); ask(); });

/* ---- voice ---- */
const Rec = self.SpeechRecognition || self.webkitSpeechRecognition;
const HOW = 'Tap the search box and use the microphone key on your keyboard instead.';
let rec = null, stopping = false;
const say = t => { $('say').textContent = t; };
function endVoice(t) { document.body.classList.remove('live'); $('mic').setAttribute('aria-label', 'Speak a verse'); $('speak').lastChild.textContent = 'Speak a verse'; rec = null; if (t) { say(t); document.body.classList.remove('busy'); } }
$('mic').onclick = () => {
  if (rec) { stopping = true; rec.stop(); return; }
  if (!Rec) { say('This browser cannot listen. ' + HOW); toast('Voice is not available here'); document.body.classList.remove('busy'); $('q').focus(); return; }
  const lang = V(store.set[0]).lang, android = /Android/i.test(navigator.userAgent);
  const base = VOICE[lang] || lang, mine = navigator.languages?.find(l => l.split('-')[0] === base.split('-')[0] && l.includes('-'));
  const r = rec = new Rec(); let text = '', failed = '';
  r.lang = mine || base; r.interimResults = true; r.continuous = !android; stopping = false;   // Android repeats words in continuous mode
  r.onresult = e => {
    text = [...e.results].map(x => x[0].transcript.trim()).join(' ').replace(/\s+/g, ' ').trim();
    say(text); $('q').value = text; clearTimeout(timer); timer = setTimeout(() => ask(true), 350);
  };
  r.onerror = e => { failed = e.error; };
  r.onend = () => {
    if (rec !== r) return;
    const why = {'not-allowed': 'Voice is not allowed here. ' + HOW, 'service-not-allowed': 'Voice is not available in this app. ' + HOW, 'audio-capture': 'No microphone was found.', network: 'Voice needs an internet connection.', 'language-not-supported': `Your browser cannot listen in ${V(store.set[0]).langName}. ` + HOW}[failed];
    endVoice(text ? '' : why || 'I did not catch that. Tap Speak a verse and try again.');
    if (text) { say('Tap Speak a verse to try again.'); $('q').value = text; ask(); }
  };
  try { r.start(); } catch { endVoice('Voice could not start. ' + HOW); return; }
  document.body.classList.add('live'); $('mic').setAttribute('aria-label', 'Stop listening'); $('speak').lastChild.textContent = 'Stop and search';
  say(`Listening in ${V(store.set[0]).langName}. Tap again when you finish.`);
};
$('speak').onclick = () => $('mic').click();
addEventListener('visibilitychange', () => { if (document.hidden && rec) rec.stop(); });

/* ---- read ---- */
async function read(b, c, v) {
  const ver = store.read, my = on = {}, box = $('chapter');
  $('pickBook').textContent = `${one(b, ver)} ${c}`; $('pickVer').textContent = name(ver);
  if (box.dataset.at !== [ver, b, c].join()) box.replaceChildren(el('p', {className: 'by', textContent: `Opening ${V(ver).title}…`}));
  let r; try { r = await call('chapter', {m: V(ver), b, c}); } catch { if (my === on) box.replaceChildren(el('p', {className: 'by', textContent: 'Could not open this version. Check your connection.'}), el('button', {type: 'button', className: 'wide', textContent: 'Try again', onclick() { read(b, c, v); }})); return; }
  if (my !== on) return;
  toc = r.toc; store.at = [b, c]; keep(); box.dataset.at = [ver, b, c].join();
  dress(box, ver); if (!V(ver).rtl) box.removeAttribute('dir');
  const base = (b * 1e3 + c) * 1e3, kept = new Set(store.saved.filter(s => s.ver === ver).map(s => s.key));
  box.replaceChildren(el('h2', {textContent: `${one(b, ver)} ${c}`}), ...(r.rows || []).map(([n, t]) => {
    const p = el('p', {tabIndex: 0, id: 'verse-' + n, className: (n === v ? 'on' : '') + (kept.has(base + n) ? ' kept' : '')}, el('b', {textContent: n}), t);
    p.setAttribute('role', 'button');
    p.onclick = () => { if (String(getSelection()).length > 1) return; const d = {key: base + n, end: base + n, ver, text: t}; sheet(title(d.key, 0, ver), [lit(t, 0, ver), actions(d)]); };
    p.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.click(); } };
    return p;
  }), r.rows ? '' : el('p', {className: 'by', textContent: `${V(ver).title} does not contain ${book(b, ver)} ${c}. Choose another book or version above.`}),
    el('p', {className: 'by', lang: 'en', dir: 'ltr', textContent: `${V(ver).title}. ${V(ver).licence}. ${V(ver).credit}`}));
  $('prev').disabled = !step(-1); $('next').disabled = !step(1);
  const t = v && $('verse-' + v); t ? t.scrollIntoView({block: 'center'}) : scrollTo(0, 0);
}
function step(d) {
  const all = Object.keys(toc).map(Number).sort((a, b) => a - b).flatMap(b => toc[b].map(c => b * 1000 + c)), cur = store.at[0] * 1000 + store.at[1];
  return d > 0 ? all.find(x => x > cur) : all.filter(x => x < cur).at(-1);
}
$('prev').onclick = () => go(step(-1) * 1000); $('next').onclick = () => go(step(1) * 1000);
const setSize = () => document.documentElement.style.setProperty('--fs', store.size + 'px');
$('size').onclick = () => { const s = [17, 20, 24, 29]; store.size = s[(s.indexOf(store.size) + 1) % s.length]; setSize(); keep(); };
$('pickBook').onclick = () => {
  const group = (h, a, z) => { const l = Object.keys(toc).map(Number).filter(b => b >= a && b <= z).sort((x, y) => x - y); return l.length ? [el('h3', {textContent: h}), el('div', {className: 'pick'}, ...l.map(b => { const x = el('button', {type: 'button', textContent: book(b, store.read), onclick() { chapters(b); }}); if (b === store.at[0]) x.setAttribute('aria-current', 'true'); return x; }))] : []; };
  sheet('Choose a book', [...group('Old Testament', 1, 39), ...group('New Testament', 40, 66), ...group('Apocrypha and others', 67, 99)]);
};
function chapters(b) {
  if (toc[b].length === 1) { closeSheet(); go((b * 1e3 + toc[b][0]) * 1e3); return; }
  sheet(book(b, store.read), [el('div', {className: 'nums'}, ...toc[b].map(c => { const x = el('button', {type: 'button', textContent: c, onclick() { closeSheet(); go((b * 1e3 + c) * 1e3); }}); if (b === store.at[0] && c === store.at[1]) x.setAttribute('aria-current', 'true'); return x; }))]);
}
function options(skip = []) {
  const g = Object.groupBy ? Object.groupBy(versions, v => v.langName) : versions.reduce((o, v) => ((o[v.langName] ||= []).push(v), o), {});
  return Object.entries(g).map(([l, vs]) => { const o = el('optgroup', {label: l}, ...vs.filter(v => !skip.includes(v.id)).map(v => el('option', {value: v.id, textContent: v.title}))); return o; }).filter(o => o.children.length);
}
$('pickVer').onclick = () => {
  const s = el('select', {id: 'readSel', ariaLabel: 'Version to read'}, ...options()); s.value = store.read;
  s.onchange = () => { store.read = s.value; keep(); closeSheet(); read(...store.at); };
  sheet('Read in', [el('div', {}, ...store.set.map(id => el('button', {type: 'button', className: 'wide', textContent: V(id).title, onclick() { store.read = id; keep(); closeSheet(); read(...store.at); }}))), el('h3', {textContent: 'All versions', style: 'margin:20px 0 8px'}), s]);
};

/* ---- compare ---- */
function compare(r) {
  const list = el('div'), had = [];
  const add = async ids => {
    const rows = ids.map(id => el('div', {className: 'cmp'}, el('h3', {textContent: V(id).title}), el('p', {className: 'empty', textContent: 'Opening…'})));
    had.push(...ids); list.append(...rows);
    ids.forEach(async (id, i) => { const [x] = await call('verses', {key: r.key, end: r.end, set: [V(id)]}).catch(() => [{failed: true}]); rows[i].lastChild.replaceWith(x.text ? lit(x.text, 0, id) : el('p', {className: 'empty', textContent: x.failed ? 'Could not open this version.' : 'This version does not have this verse.'})); });
  };
  const s = el('select', {id: 'cmpSel', ariaLabel: 'Add a version'});
  const fill = () => s.replaceChildren(el('option', {value: '', textContent: 'Add another version'}), ...options(had));
  s.onchange = () => { if (s.value) { add([s.value]); fill(); } };
  sheet(title(r.key, r.end, r.ver), [list, s, el('p', {className: 'empty', style: 'margin-top:12px;font-size:14px', textContent: 'Some traditions number Psalms and a few other chapters differently, so a neighbouring verse may appear.'})]);
  add([...new Set([r.ver, store.read, ...store.set])]); fill();
}

/* ---- saved, versions ---- */
function saved() {
  $('saved').replaceChildren(...(store.saved.length ? store.saved.map(r => card(r)) : [el('p', {className: 'empty', textContent: 'Verses you save stay here on this phone or computer. Find one first, then tap Save.'}), el('button', {type: 'button', className: 'wide', textContent: 'Find a verse', onclick() { location.hash = 'find'; }})]));
}
const MAX = 5;
function library() {
  const f = $('vq').value.toLowerCase().trim(), out = []; let last = '';
  $('vnote').textContent = `${versions.length} open versions in ${new Set(versions.map(v => v.lang)).size} languages. Tick up to ${MAX} to search at once: more wordings means a better chance of recognising your verse.`;
  const vs = [...versions].sort((a, b) => store.set.includes(b.id) - store.set.includes(a.id));
  for (const v of vs) {
    if (f && !`${v.langName} ${v.title} ${v.id}`.toLowerCase().includes(f)) continue;
    const g = store.set.includes(v.id) ? 'Searching now' : v.langName;
    if (g !== last) out.push(el('h2', {textContent: last = g}));
    const c = el('input', {type: 'checkbox', id: 'use-' + v.id, checked: store.set.includes(v.id)});
    c.onchange = () => {
      if (c.checked && store.set.length >= MAX) { c.checked = false; toast(`Untick one first. The limit is ${MAX}.`); return; }
      if (!c.checked && store.set.length === 1) { c.checked = true; toast('Keep at least one version.'); return; }
      store.set = c.checked ? [...store.set, v.id] : store.set.filter(x => x !== v.id); keep(); scope(); library(); $('use-' + v.id)?.focus({preventScroll: true});
      if (store.set.includes(v.id)) call('load', {m: v}).catch(() => {});
      if ($('q').value) ask();
    };
    out.push(el('div', {className: 'ver'}, el('div', {}, el('strong', {textContent: v.title}), el('small', {textContent: [g === 'Searching now' ? v.langName : '', v.scope, v.licence, (v.bytes / 1e6).toFixed(1) + ' MB', v.credit].filter(Boolean).join(' · ')})),
      el('button', {type: 'button', textContent: 'Read', onclick() { const [b, c] = store.at, ok = v.scope.startsWith('Full') || (v.scope.startsWith('New') ? b >= 40 : v.scope.startsWith('Old') ? b < 40 : true); store.read = v.id; keep(); if (ok) go((b * 1e3 + c) * 1e3, v.id); else go(v.scope.startsWith('New') ? 41001e3 : 1001e3, v.id); }}),
      el('label', {}, c, 'Use when searching')));
  }
  $('vlist').replaceChildren(...(out.length ? out : [el('p', {className: 'empty', textContent: 'No version matches that.'})]));
}
$('vq').oninput = library;

/* ---- sheet, routing ---- */
function sheet(t, kids) { $('sheetTitle').textContent = t; $('sheetBody').replaceChildren(...kids); $('sheetBody').scrollTop = 0; if (!$('sheet').open) $('sheet').showModal(); }
function closeSheet() { if ($('sheet').open) $('sheet').close(); }
$('close').onclick = closeSheet;
$('sheet').onclick = e => { if (e.target === $('sheet')) closeSheet(); };
function route() {
  const [v, ...n] = (location.hash.slice(1) || 'find').split('-'); view = ['find', 'read', 'saved', 'versions'].includes(v) ? v : 'find';
  closeSheet(); if (rec && view !== 'find') rec.stop();
  for (const s of ['find', 'read', 'saved', 'versions']) $('v-' + s).hidden = s !== view;
  document.querySelectorAll('#tabs a').forEach(a => a.hash === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (view === 'read') { const [b, c, x] = n.map(Number); BOOKS[b - 1] && c ? read(b, c, x) : read(...store.at); return; }
  if (view === 'saved') saved(); if (view === 'versions') library(); if (view === 'find' && !$('q').value) start();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);

/* ---- the rose window ---- */
{
  const at = (r, a) => `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`, T = Math.PI * 2, lead = 'stroke="#0a1a52" stroke-width="5" stroke-linejoin="round"';
  const C = {ruby: '#c2182f', gold: '#f5b92e', sky: '#5aa2ff', deep: '#2450d8', teal: '#12a08c', rose: '#f0647a'};
  let s = `<circle r="196" fill="#0a1a52"/><g class="ring">`;
  for (let i = 0; i < 24; i++) { const a = i * T / 24, z = a + T / 24; s += `<path ${lead} fill="${[C.deep, C.ruby, C.deep, C.gold][i % 4]}" d="M${at(158, a)}L${at(190, a)}A190 190 0 0 1 ${at(190, z)}L${at(158, z)}A158 158 0 0 0 ${at(158, a)}Z"/>`; }
  s += '</g><g class="ring">';
  for (let i = 0; i < 12; i++) {
    const a = i * T / 12, h = T / 24, m = i % 2;
    s += `<path ${lead} fill="${m ? C.sky : C.deep}" d="M${at(76, a - h)}L${at(122, a - h)}A33 33 0 0 1 ${at(122, a + h)}L${at(76, a + h)}Z"/>`;
    s += `<path ${lead} fill="${m ? C.gold : C.ruby}" d="M${at(84, a)}Q${at(112, a - h * .75)} ${at(140, a)}Q${at(112, a + h * .75)} ${at(84, a)}Z"/>`;
    s += `<circle ${lead} fill="${m ? C.teal : C.rose}" cx="${(148 * Math.cos(a + h)).toFixed(1)}" cy="${(148 * Math.sin(a + h)).toFixed(1)}" r="11"/>`;
  }
  $('rose').innerHTML = s + '</g>';
}

/* ---- begin ---- */
function choose() {
  const has = l => versions.some(v => v.lang === l);
  let lang = 'en';
  for (const l of navigator.languages || []) {
    const z = /^zh/.test(l) ? (/TW|HK|MO|Hant/.test(l) ? 'zh-Hant' : 'zh-Hans') : {no: 'nb', fil: 'tl', he: 'hbo'}[l.split('-')[0]] || l.split('-')[0];
    if (has(z)) { lang = z; break; }
  }
  const liked = (PREFER[lang] || []).filter(V);
  return liked.length ? liked : versions.filter(v => v.lang === lang).sort((a, b) => b.verses - a.verses).slice(0, 2).map(v => v.id);
}
const begin = async hot => {
  setSize();
  try { [versions, names] = await Promise.all(['versions.json', 'booknames.json'].map(f => fetch(f).then(r => { if (!r.ok) throw 0; return r.json(); }))); }
  catch { $('status').textContent = 'Could not load the list of Bibles. Check your connection and reload the page.'; return; }
  byId = new Map(versions.map(v => [v.id, v]));
  call('names', {names});
  store.set = store.set.filter(V); if (!store.set.length) store.set = choose(); if (!V(store.read)) store.read = store.set[0];
  if (hot?.q) $('q').value = hot.q;
  scope(); route();
  if ($('q').value) ask(); 
  // open what will be searched ahead of the first question
  store.set.reduce((p, id) => p.then(() => call('load', {m: V(id)})).catch(() => {}), Promise.resolve());
};
const hot = self.claude?.hot;
hot?.snapshot?.(() => ({q: $('q').value}));
hot?.ready ? hot.ready(begin) : begin(hot?.data);
if (!framed && 'serviceWorker' in navigator && /^http/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
}
