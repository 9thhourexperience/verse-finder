/* Verse recognition. Runs in the search worker, and in Node for the tests.
   A version is indexed word by word; a query is scored by how many of its
   (rare-weighted) words a verse holds, whether they come in the same order,
   and whether they sit side by side. */
'use strict';

const BIGRAM = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Myanmar}]/u;
const MARKS = /[\u0300-\u036f\u0483-\u0487\u0591-\u05bd\u05bf-\u05c7\u064b-\u065f\u0670\u0730-\u074a\u200b-\u200f]/g;

const OLD = {thee:'you',thou:'you',ye:'you',thy:'your',thine:'your',hath:'have',has:'have',hast:'have',doth:'do',does:'do',dost:'do',doeth:'do',
  unto:'to',shall:'will',shalt:'will',wilt:'will',art:'are',saith:'say',said:'say',says:'say',sayeth:'say',spake:'speak',spoke:'speak',
  whosoever:'whoever',whatsoever:'whatever',wherefore:'therefore',yea:'yes',verily:'truly',begat:'beget',
  dont:'not',cannot:'not',cant:'not',wont:'not',didnt:'not',isnt:'not',ill:'will',im:'am',havent:'not',doesnt:'not',shouldnt:'not'};

function stemEn(w) {
  if (OLD[w]) return OLD[w];
  if (w.length < 4) return w;
  const s = w.replace(/(ieth|iest|ied|ies)$/, 'y').replace(/(eth|ing|edst|ed|es)$/, '').replace(/([^s])s$/, '$1');
  const r = s.replace(/e$/, '');
  return r.length >= 3 ? r : w;
}

function words(text, lang) {
  let t = text.toLowerCase().normalize('NFD').replace(MARKS, '').normalize('NFC');
  const en = lang === 'en';
  if (en) t = t.replace(/['’‘](?=\p{L})/gu, '');
  const out = [];
  for (const w of t.match(/[\p{L}\p{M}\p{N}]+/gu) || []) {
    if (BIGRAM.test(w)) {
      const c = [...w];
      if (c.length === 1) out.push(w);
      for (let i = 0; i + 1 < c.length; i++) out.push(c[i] + c[i + 1]);
    } else out.push(en ? stemEn(w) : w);
  }
  return out;
}

const keyOf = (b, c, v) => b * 1e6 + c * 1e3 + v;

class Version {
  constructor(id, lang, text) {
    this.id = id; this.lang = lang;
    const keys = [], texts = [];
    this.chapters = new Map();            // book*1000+chapter -> [first, end)
    let base = 0, cur = null;
    for (let p = 0; p < text.length;) {
      let e = text.indexOf('\n', p); if (e < 0) e = text.length;
      if (text.charCodeAt(p) === 35) {
        const [b, c] = text.slice(p + 1, e).split(' ').map(Number);
        base = b * 1e6 + c * 1e3; cur = [keys.length, keys.length];
        this.chapters.set(b * 1000 + c, cur);
      } else if (e > p && cur) {
        const s = text.indexOf(' ', p);
        keys.push(base + +text.slice(p, s)); texts.push(text.slice(s + 1, e)); cur[1]++;
      }
      p = e + 1;
    }
    this.keys = keys; this.texts = texts;
    this.at = new Map(keys.map((k, i) => [k, i]));
  }

  index() {
    if (this.vocab) return;
    const n = this.texts.length, vocab = new Map(), flat = [], start = new Int32Array(n + 1), df = [], last = [];
    for (let i = 0; i < n; i++) {
      for (const w of words(this.texts[i], this.lang)) {
        let id = vocab.get(w);
        if (id === undefined) { id = vocab.size; vocab.set(w, id); df.push(0); last.push(-1); }
        if (last[id] !== i) { last[id] = i; df[id]++; }
        flat.push(id);
      }
      start[i + 1] = flat.length;
    }
    const pStart = new Int32Array(vocab.size + 1);
    for (let i = 0; i < df.length; i++) pStart[i + 1] = pStart[i] + df[i];
    const fill = pStart.slice(), post = new Int32Array(pStart[df.length]); last.fill(-1);
    for (let i = 0; i < n; i++) for (let j = start[i]; j < start[i + 1]; j++) {
      const id = flat[j]; if (last[id] !== i) { last[id] = i; post[fill[id]++] = i; }
    }
    Object.assign(this, {vocab, terms: [...vocab.keys()], df, flat: Int32Array.from(flat), start, pStart, post});
    this.idf = Float32Array.from(df, d => Math.log(1 + n / d));
  }

  /* vocabulary entries a query word may stand for: Map(term id -> closeness) */
  match(w, prefix) {
    const hit = new Map(), id = this.vocab.get(w);
    if (id !== undefined) hit.set(id, 1);
    if (prefix && w.length > 1) {
      const c = [];
      for (let i = 0; i < this.terms.length; i++) if (i !== id && this.terms[i].startsWith(w)) c.push(i);
      c.sort((a, b) => this.df[b] - this.df[a]).slice(0, 40).forEach(i => hit.set(i, .85));
    }
    if (!hit.size || (id !== undefined && this.df[id] < 3 && !prefix)) {
      const max = BIGRAM.test(w) || w.length < 4 ? 0 : w.length < 8 ? 1 : 2;
      if (max) for (let i = 0; i < this.terms.length; i++) {
        const t = this.terms[i];
        if (Math.abs(t.length - w.length) > max || hit.has(i)) continue;
        const d = distance(w, t, max);
        if (d <= max) hit.set(i, d === 1 ? .75 : .55);
      }
    }
    return hit;
  }

  search(query, {partial = false, from = 0, to = 1e9, limit = 100} = {}) {
    this.index();
    const exact = /^\s*["“”«].+["“”»]\s*$/.test(query);
    const q = words(query, this.lang).slice(0, 90);
    if (!q.length) return [];
    const n = this.texts.length, score = new Float32Array(n), best = new Float32Array(n), stamp = new Int32Array(n).fill(-1);
    const uniq = [...new Set(q)], info = new Map();
    let total = 0;
    uniq.forEach((w, k) => {
      const hit = this.match(w, partial && !exact && w === q[q.length - 1]);
      let idf = 0;
      if (hit.size) hit.forEach((c, id) => idf = Math.max(idf, c * this.idf[id])); else idf = 4;
      info.set(w, {hit, idf}); total += idf;
      for (const [id, c] of [...hit].sort((a, b) => b[1] - a[1])) {
        const s = idf * c;
        for (let j = this.pStart[id]; j < this.pStart[id + 1]; j++) {
          const v = this.post[j];
          if (stamp[v] !== k) { stamp[v] = k; best[v] = s; score[v] += s; }
        }
      }
    });
    let top = [];
    for (let v = 0; v < n; v++) if (score[v] > 0 && this.keys[v] >= from && this.keys[v] < to) top.push(v);
    const found = top.length;
    // between equal scores prefer the shorter verse, before the finer look below
    top.sort((a, b) => score[b] - score[a] || (this.start[a + 1] - this.start[a]) - (this.start[b + 1] - this.start[b]) || a - b);
    top = top.slice(0, Math.max(limit, 160));
    const qs = q.map(w => info.get(w));
    let res = top.map(v => ({a: v, b: v, ...this.grade(qs, uniq, info, total, v, v)}));
    if (exact) res = res.filter(r => r.adj > .999);
    res.sort((x, y) => y.score - x.score);
    if (!exact && q.length >= 7) {        // a quotation may run over several verses
      for (const r of res.slice(0, 12)) for (let grew = true; grew && r.b - r.a < 7;) {
        grew = false;
        for (const [a, b] of [[r.a, r.b + 1], [r.a - 1, r.b]]) {
          if (a < 0 || b >= n || Math.floor(this.keys[a] / 1000) !== Math.floor(this.keys[b] / 1000)) continue;
          const g = this.grade(qs, uniq, info, total, a, b);
          if (g.score > r.score + .035) { Object.assign(r, g, {a, b}); grew = true; break; }
        }
      }
      res.sort((x, y) => y.score - x.score);
      const used = new Set();
      res = res.filter(r => { for (let v = r.a; v <= r.b; v++) if (used.has(v)) return false; for (let v = r.a; v <= r.b; v++) used.add(v); return true; });
    }
    res = res.slice(0, limit).map(r => ({ver: this.id, key: this.keys[r.a], end: this.keys[r.b], score: r.score,
      text: this.texts.slice(r.a, r.b + 1).join(' '), hits: this.surface(r.a, r.b, info)}));
    res.found = found;
    return res;
  }

  grade(qs, uniq, info, total, a, b) {
    const s = this.start[a], e = this.start[b + 1], m = e - s, L = qs.length;
    let cov = 0;
    for (const w of uniq) {
      const {hit, idf} = info.get(w); let c = 0;
      for (let j = s; j < e; j++) { const x = hit.get(this.flat[j]); if (x > c) c = x; }
      cov += idf * c;
    }
    let sum = 0; for (const x of qs) sum += x.idf;
    // longest common run of words in order, by weight; and neighbours kept together
    let prev = new Float32Array(m + 1), pair = 0, pairs = 0;
    for (let i = 0; i < L; i++) {
      const row = new Float32Array(m + 1), {hit, idf} = qs[i]; let near = 0;
      for (let j = 0; j < m; j++) {
        const c = hit.get(this.flat[s + j]) || 0;
        row[j + 1] = Math.max(prev[j + 1], row[j], c ? prev[j] + idf * c : 0);
        if (c && i && j) near = Math.max(near, Math.min(c, qs[i - 1].hit.get(this.flat[s + j - 1]) || 0));
      }
      if (i) { const w = idf + qs[i - 1].idf; pairs += w; pair += w * near; }
      prev = row;
    }
    cov /= total;
    const lcs = prev[m] / sum, adj = pairs ? pair / pairs : cov;
    return {adj, score: .35 * cov + .25 * lcs + .35 * adj + .05 * Math.min(1, L / m)};
  }

  /* the words, as printed, that matched: for highlighting */
  surface(a, b, info) {
    const ok = new Set(); info.forEach(({hit}) => hit.forEach((c, id) => ok.add(id)));
    const out = new Set();
    for (let v = a; v <= b; v++) for (const w of this.texts[v].match(/[\p{L}\p{M}\p{N}'’]+/gu) || [])
      for (const t of words(w, this.lang)) if (ok.has(this.vocab.get(t))) { out.add(BIGRAM.test(w) ? t : w); }
    return [...out];
  }

  chapter(b, c) {
    const r = this.chapters.get(b * 1000 + c); if (!r) return null;
    const out = []; for (let i = r[0]; i < r[1]; i++) out.push([this.keys[i] % 1000, this.texts[i]]);
    return out;
  }
  toc() { const t = {}; for (const k of this.chapters.keys()) (t[Math.floor(k / 1000)] ||= []).push(k % 1000); return t; }
}

function distance(a, b, max) {
  let p = Array.from({length: b.length + 1}, (_, i) => i), pp;
  for (let i = 1; i <= a.length; i++) {
    const r = [i]; let lo = i;
    for (let j = 1; j <= b.length; j++) {
      r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      if (pp && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], pp[j - 2] + 1);
      if (r[j] < lo) lo = r[j];
    }
    if (lo > max) return max + 1;
    pp = p; p = r;
  }
  return p[b.length];
}

/* Merge the answers of several versions: one row per passage, best wording shown,
   with a small lift for passages that several versions agree on. */
function merge(lists, limit = 100) {
  const by = new Map();
  for (const l of lists) for (const r of l) {
    const m = by.get(r.key);
    if (!m) by.set(r.key, {...r, agree: 1});
    else { const agree = m.agree + 1; if (r.score > m.score) Object.assign(m, r); m.agree = agree; }
  }
  return [...by.values()].map(r => ({...r, rank: r.score + .015 * (r.agree - 1)}))
    .sort((a, b) => b.rank - a.rank || a.key - b.key).slice(0, limit);
}

/* Leave out how people ask, keep what they quote. */
function ask(q) {
  return q.replace(/^\s*(?:(?:hey|ok|okay|um|uh|so|please)[ ,]+)*(?:(?:can|could|would) you )?(?:(?:please )?(?:find|show|give|tell|search|look up|look for)(?: me)?(?: for)?|what(?:'s|’s| is| was)?|which|where(?:'s|’s| is| in the bible)?|who said|i(?:'m|’m| am) looking for)\b.{0,45}?\b(?:says?|said|about|talks? about|goes|mentions?|like|with the words?|where it says)\b[ ,:]*(?:that |something like )?(?=\S+\s+\S+|\S{4,})/i, '')
    .replace(/^\s*(?:the |a )?(?:bible )?verse (?:that says|about|where)\s+/i, '');
}

/* ---- "John 3:16", "first corinthians thirteen four", "psalm 23" ---- */
const BOOKS = 'Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation|Tobit|Judith|Wisdom|Sirach|Baruch|1 Maccabees|2 Maccabees|Prayer of Manasseh|1 Esdras|2 Esdras|Psalm 151|3 Maccabees|Prayer of Azariah|Susanna|Bel and the Dragon|Laodiceans|4 Maccabees|Letter of Jeremiah|Psalms of Solomon|1 Enoch|Odes|Esther (Greek)|Additions to Esther|Additions to Daniel'.split('|');
const CH = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22,14,16,19,51,6,16,15,1,9,16,1,7,1,1,1,1,18,1,18,108,14,16,16,3];
const ABBR = {gn:1,gen:1,ex:2,exo:2,lv:3,nm:4,nb:4,dt:5,jos:6,jsh:6,jdg:7,jg:7,rt:8,ezr:15,neh:16,est:17,jb:18,ps:19,psa:19,psalm:19,pss:19,pslm:19,prv:20,pr:20,prov:20,ecc:21,eccl:21,qoheleth:21,song:22,sos:22,'song of songs':22,canticles:22,is:23,isa:23,jr:24,jer:24,lam:25,ezk:26,eze:26,dn:27,dan:27,hos:28,jl:29,am:30,ob:31,jon:32,mic:33,mi:33,na:34,nah:34,hab:35,zep:36,zeph:36,hg:37,hag:37,zec:38,zech:38,mal:39,ml:39,mt:40,matt:40,mat:40,mk:41,mrk:41,mr:41,lk:42,luk:42,jn:43,jhn:43,joh:43,act:44,'acts of the apostles':44,rom:45,rm:45,ro:45,gal:48,eph:49,phil:50,php:50,col:51,tit:56,phm:57,phlm:57,heb:58,jas:59,jm:59,jud:65,rev:66,rv:66,revelations:66,apocalypse:66,'revelation of john':66,ecclesiasticus:70,
  '1 sam':9,'2 sam':10,'1 sm':9,'2 sm':10,'1 kgs':11,'2 kgs':12,'1 kin':11,'2 kin':12,'1 chr':13,'2 chr':14,'1 chron':13,'2 chron':14,'1 cor':46,'2 cor':47,'1 th':52,'2 th':53,'1 thess':52,'2 thess':53,'1 tim':54,'2 tim':55,'1 tm':54,'2 tm':55,'1 pet':60,'2 pet':61,'1 pt':60,'2 pt':61,'1 jn':62,'2 jn':63,'3 jn':64,'1 jhn':62,'1 mac':72,'2 mac':73};
const plain = s => s.toLowerCase().normalize('NFD').replace(MARKS, '').normalize('NFC').replace(/[.’']/g, '').replace(/\s+/g, ' ').trim();
const NAMES = new Map(Object.entries(ABBR));
BOOKS.forEach((n, i) => NAMES.set(plain(n), i + 1));
function addNames(lists) { for (const l in lists) lists[l].forEach((n, i) => { if (n && !NAMES.has(plain(n))) NAMES.set(plain(n), i + 1); }); }

const NUM = {}; 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').forEach((w, i) => NUM[w] = i + 1);
const TENS = {}; 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w, i) => TENS[w] = (i + 2) * 10);
function digits(s) {
  const t = s.split(' '), out = [];
  for (let i = 0; i < t.length;) {
    let n = 0, any = false;
    if (t[i + 1] === 'hundred' && (NUM[t[i]] === 1 || t[i] === 'a')) { n = 100; any = true; i += 2; if (t[i] === 'and') i++; }
    else if (t[i] === 'hundred') { n = 100; any = true; i++; }
    if (TENS[t[i]]) { n += TENS[t[i++]]; any = true; if (NUM[t[i]] < 10) n += NUM[t[i++]]; }
    else if (NUM[t[i]]) { n += NUM[t[i++]]; any = true; }
    out.push(any ? n : t[i++]);
  }
  return out.join(' ');
}

function parseRef(input) {
  let s = plain(input).replace(/[?!,;"“”]/g, ' ').replace(/[–—]/g, '-').replace(/(\p{L})(\d)/gu, '$1 $2').replace(/(\d)(\p{L})/gu, '$1 $2').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:the )?(?:book|gospel|letter) (?:of|according to) (?:saint |st )?/, '').replace(/^(?:first|1 st|i)(?= \p{L})/u, '1').replace(/^(?:second|2 nd|ii)(?= \p{L})/u, '2').replace(/^(?:third|3 rd|iii)(?= \p{L})/u, '3').replace(/^(one|two|three)(?= (?:sam|kin|chr|cor|thes|tim|pet|joh|mac|esd))/, m => NUM[m]);
  const m = digits(s).match(/^((?:[1-4] )?\p{L}[\p{L}\p{M}]*(?: \p{L}[\p{L}\p{M}]*)*?)(?: (?:chapter|chapters|capitulo|chapitre|kapitel|ch|cap))?(?: ?(\d[\d\s:.\-]*(?:(?:verses?|vv?|and|to|through|versiculos?|versets?|vers|章|节|節|篇)[\d\s:.\-]*)*))?$/u);
  if (!m) return null;
  const name = m[1].trim(); let b = NAMES.get(name);
  if (!b && name.length >= 3 && m[2]) for (const [n, i] of NAMES) if (n.startsWith(name)) { b = i; break; }
  if (!b && m[2] && name.length >= 5) for (const [n, i] of NAMES) if (n[0] === name[0] && distance(name, n, 2) <= (name.length > 6 ? 2 : 1)) { b = i; break; }
  if (!b) return null;
  let [c, v, v2] = (m[2] || '').match(/\d+/g)?.map(Number) || [];
  const max = CH[b - 1];
  if (c && c > max && v === undefined) {            // speech often writes "John 316"
    const d = String(c);
    for (let i = d.length - 1; i > 0; i--) if (+d.slice(0, i) <= max && d[i] !== '0') { c = +d.slice(0, i); v = +d.slice(i); break; }
  }
  if (max === 1 && c > 1 && v === undefined) { v = c; c = 1; }
  if (c !== undefined && (c < 1 || c > max)) return null;
  if (v2 !== undefined && v2 <= v) v2 = undefined;
  return {b, c: c || 1, v, v2, whole: c === undefined};
}

/* The last full reference inside running speech: "turn with me to first John four four, it says..."
   Only whole book names count, and a verse number is required, so ordinary talk does not set it off. */
const SPOKEN = /^(?:\d[\d:.\-]*|chapters?|verses?|and|to|through|hundred|a)$/;
function heard(text) {
  const full = new Set([...BOOKS.map(plain), ...[...NAMES.keys()].filter(n => !(n in ABBR)), 'psalm', 'revelations', 'song of songs']);
  const t = plain(text).replace(/[–—]/g, '-').replace(/[^\p{L}\p{M}\p{N}:\-]+/gu, ' ').trim().split(' ');
  const nth = {first: '1', '1st': '1', one: '1', second: '2', '2nd': '2', two: '2', third: '3', '3rd': '3', three: '3'};
  let found = null;
  for (let i = 0; i < t.length; i++) for (let n = 4; n; n--) {
    if (i + n >= t.length) continue;
    const name = [nth[t[i]] || t[i], ...t.slice(i + 1, i + n)].join(' ');
    if (!full.has(name)) continue;
    let j = i + n;
    while (j < t.length && (SPOKEN.test(t[j]) || NUM[t[j]] || TENS[t[j]])) j++;
    while (j > i + n && !(/^\d/.test(t[j - 1]) || NUM[t[j - 1]] || TENS[t[j - 1]] || t[j - 1] === 'hundred')) j--;
    const r = j > i + n && parseRef(name + ' ' + t.slice(i + n, j).join(' '));
    if (r && r.v) found = {...r, after: t.slice(j).join(' ')};
    i = j - 1; break;
  }
  return found;
}

if (typeof module !== 'undefined') module.exports = {heard, Version, merge, parseRef, ask, words, BOOKS, addNames, keyOf};
