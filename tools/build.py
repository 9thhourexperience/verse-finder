#!/usr/bin/env python3
"""Build data/*.txt and versions.json from two open collections.

usage: build.py OPEN_BIBLES_DIR SCROLLMAPPER_JSON_DIR KEEP_TSV OUT_DIR
  OPEN_BIBLES_DIR   clone of github.com/seven1m/open-bibles
  SCROLLMAPPER_JSON formats/json/*.json of github.com/scrollmapper/bible_databases
  KEEP_TSV          "ID<TAB>licence" lines: the scrollmapper texts to include

Text file format: "#<book> <chapter>" starts a chapter, then "<verse> <text>" lines.
"""
import json, re, sys, os, html
from multiprocessing import Pool

BOOKS = """GEN Genesis|EXO Exodus|LEV Leviticus|NUM Numbers|DEU Deuteronomy|JOS Joshua|JDG Judges|RUT Ruth|1SA I Samuel|2SA II Samuel|1KI I Kings|2KI II Kings|1CH I Chronicles|2CH II Chronicles|EZR Ezra|NEH Nehemiah|EST Esther|JOB Job|PSA Psalms|PRO Proverbs|ECC Ecclesiastes|SNG Song of Solomon|ISA Isaiah|JER Jeremiah|LAM Lamentations|EZK Ezekiel|DAN Daniel|HOS Hosea|JOL Joel|AMO Amos|OBA Obadiah|JON Jonah|MIC Micah|NAM Nahum|HAB Habakkuk|ZEP Zephaniah|HAG Haggai|ZEC Zechariah|MAL Malachi|MAT Matthew|MRK Mark|LUK Luke|JHN John|ACT Acts|ROM Romans|1CO I Corinthians|2CO II Corinthians|GAL Galatians|EPH Ephesians|PHP Philippians|COL Colossians|1TH I Thessalonians|2TH II Thessalonians|1TI I Timothy|2TI II Timothy|TIT Titus|PHM Philemon|HEB Hebrews|JAS James|1PE I Peter|2PE II Peter|1JN I John|2JN II John|3JN III John|JUD Jude|REV Revelation of John|TOB Tobit|JDT Judith|WIS Wisdom|SIR Sirach|BAR Baruch|1MA I Maccabees|2MA II Maccabees|MAN Prayer of Manasses|1ES I Esdras|2ES II Esdras|PS2 Additional Psalm|3MA III Maccabees|S3Y Prayer of Azariah|SUS Susanna|BEL Bel and the Dragon|LAO Laodiceans|4MA IV Maccabees|LJE Epistle of Jeremiah|PSS Psalms of Solomon|ENO I Enoch|ODA Odes|ESG Esther (Greek)|ADE Additions to Esther|DAG Additions to Daniel""".split('|')
CODE = {b.split(' ', 1)[0]: i + 1 for i, b in enumerate(BOOKS)}
NAME = {b.split(' ', 1)[1]: i + 1 for i, b in enumerate(BOOKS)}
OSIS = {n: i + 1 for i, n in enumerate("Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev Tob Jdt Wis Sir Bar 1Macc 2Macc PrMan 1Esd 2Esd AddPs 3Macc PrAzar Sus Bel EpLao 4Macc EpJer PssSol 1En Odes EsthGr AddEsth AddDan".split())}

PD, SA, BY = 'Public domain', 'CC BY-SA 4.0', 'CC BY 4.0'
# open-bibles: file -> id, language code, title, licence, credit
OB = {
 'eng-kjv.osis.xml': ('KJV','en','King James Version',PD,''),
 'eng-web.usfx.xml': ('WEB','en','World English Bible',PD,''),
 'eng-gb-webbe.usfx.xml': ('WEBBE','en','World English Bible, British Edition',PD,''),
 'eng-dra.usfx.xml': ('DRA','en','Douay-Rheims, 1899 American Edition',PD,''),
 'eng-darby.zefania.xml': ('Darby','en','Darby Bible',PD,''),
 'chi-cuv-simp.usfx.xml': ('CUVS','zh-Hans','Chinese Union Version, simplified (和合本)',PD,''),
 'dan-danish.osis.xml': ('Dan1931','da','Danish Bible (OT 1931, NT 1907)',PD,''),
 'deu-luther1912.osis.xml': ('Luther1912','de','Lutherbibel 1912',PD,''),
 'ita-riveduta.osis.xml': ('Riveduta','it','La Bibbia Riveduta (Luzzi, 1924)',PD,''),
 'por-arc1911.usfx.xml': ('ARC1911','pt','Almeida Revista e Corrigida (1911)',PD,''),
 'por-bdl.usfx.xml': ('BDL','pt','Bíblia Desbloqueada Literal',SA,'Wycliffe Associates / Door43'),
 'por-blt.usfx.xml': ('BLT','pt','Bíblia Livre Para Todos',SA,'© 2022 Free Bible Ministry, Inc.'),
 'por-bpm.usfx.xml': ('BPM','pt','Bíblia Portuguesa Mundial (draft)',PD,''),
 'por-onbv.usfx.xml': ('ONBV','pt','Biblica® Open Nova Bíblia Viva 2007',SA,'© 2007, 2010 Biblica, Inc.'),
 'por-tftp.usfx.xml': ('TfTP','pt','Tradução para Tradutores',SA,'© 2018 Ellis W. Deibler, Jr.'),
 'ron-rccv.usfx.xml': ('RCCV','ro','Corrected Cornilescu Version',PD,''),
 'spa-bes.usfx.xml': ('BES','es','La Biblia en Español Sencillo',BY,'© 2018 AudioBiblia.org / Irma Flores'),
 'spa-pddpt.usfx.xml': ('PDDPT','es','Palabra de Dios para ti',SA,'© 2017-2022 Asociación Bíblica Latinoamericana'),
 'spa-vbl.usfx.xml': ('VBL','es','Versión Biblia Libre',SA,'© 2018-2020 Jonathan Gallagher, Shelly Barrios de Avila'),
 'swa-swahili.osis.xml': ('Swahili','sw','Swahili New Testament',PD,''),
}
LANG = dict(l.split('=') for l in """en=English|enm=Middle English|sq=Albanian|hy=Armenian|bea=Beaver (Danezaa)|my=Burmese|ceb=Cebuano|chr=Cherokee|zh-Hant=Chinese, traditional|zh-Hans=Chinese, simplified|lzh=Chinese, classical|cu=Church Slavonic|cop=Coptic|cs=Czech|da=Danish|nl=Dutch|vls=West Flemish|eo=Esperanto|fi=Finnish|fr=French|de=German|got=Gothic|el=Greek, modern|grc=Greek, ancient|ht=Haitian Creole|hbo=Hebrew|hu=Hungarian|it=Italian|ja=Japanese|tlh=Klingon|ko=Korean|la=Latin|lv=Latvian|mg=Malagasy|ml=Malayalam|gv=Manx|nb=Norwegian Bokmål|nn=Norwegian Nynorsk|pon=Pohnpeian|pl=Polish|pt=Portuguese|ro=Romanian|ru=Russian|sr=Serbian|sl=Slovenian|es=Spanish|sw=Swahili|sv=Swedish|syr=Syriac|tl=Tagalog|vi=Vietnamese""".split('|'))
FIXL = {'zh-hant': 'zh-Hant', 'zh-hans': 'zh-Hans', 'cop-sa': 'cop'}
TITLE = {'SloChraska':'Chráska Bible','KJVPCE':'King James, Pure Cambridge Edition','KJVA':'King James with Apocrypha','JapBungo':'Bungo-yaku, classical (文語訳)','JapKougo':'Kougo-yaku, colloquial (口語訳)','JapDenmo':'Denmo (電網聖書)','ChiUn':'Chinese Union Version (和合本)','ChiUnL':'Union Version, Wenli (文理和合)','KorRV':'Korean Revised Version (개역성경)','MapM':'Miqra according to the Masorah (מקרא על פי המסורה)','RLT':'Revised Literal Translation (2018)','BBE':'Bible in Basic English','DutSVVA':'Statenvertaling with Apocrypha','DutSVV':'Statenvertaling','RusMakarij':'Makarij Pentateuch','RusSynodal':'Synodal Translation (Синодальный перевод)','CSlElizabeth':'Elizabeth Bible (1757)','TagAngBiblia':'Ang Biblia (1905)','GreVamvas':'Vamvas Bible (1850)','Che1860':'Cherokee New Testament (1860)','GerElb1871':'Elberfelder (1871)','GerElb1905':'Elberfelder (1905)','GerBoLut':'Luther 1545, modern spelling (Bolsinger)','CopSahBible2':'Sahidic Bible','SrKDEkavski':'Daničić-Karadžić, Ekavian','SrKDIjekav':'Daničić-Karadžić, Ijekavian','SpaRV':'Reina-Valera (1909)','SpaRV1865':'Reina-Valera (1865)','VulgConte':'Clementine Vulgate, Conte edition','VulgHetzenauer':'Clementine Vulgate, Hetzenauer edition','VulgSistine':'Sistine Vulgate','KLV':'Klingon Language Version','Haitian':'Haitian Creole Bible','FreLXX':'Septuagint in French (Giguet, 1872), edition A','FreLXXGiguet':'Septuagint in French (Giguet, 1872), edition B','FreJND':'Bible J.N. Darby','GerOffBiSt':'Offene Bibel, Studienfassung','Vulgate':'Latin Vulgate (Jerome)','HunKar':'Károli Biblia (1908)','Norsk':'Bibelen på Norsk (1930)','Viet':'Kinh Thánh Tiếng Việt (1934)','CzeBKR':'Bible kralická'}
RTL = {'hbo', 'syr'}
WS = re.compile(r'\s+')

def tidy(t):
    t = WS.sub(' ', t).strip()
    return re.sub(r' +([,.;:!?])(?=\s|$)', r'\1', t)

def fix(i, t):
    """Remove file-format leftovers (never words of the translation)."""
    if i == 'Alb': t = t.split('#THE UNBOUND')[0]
    if i == 'KLV': t = re.sub(r'\{[^}]*\}?', '', t)
    if i == 'FinPR': t = re.sub(r'\{\d+:\d+\}', '', t)
    if i in ('DutSVVA', 'NorSMB', 'Swe1917'): t = re.sub(r'\[[\d:–-]+\]', '', t)
    if i.startswith('PorBLivre'): t = t.split('/fn/')[0]
    t = re.sub(r'<ref>.*?</ref>|</?\w+[^>]*>', '', t)
    return tidy(t.replace('*', '').replace('\\', '').replace('|', ''))

def strip(x, drop):
    for d in drop:
        x = re.sub(r'<%s\b[^>]*/>' % d, ' ', x)
        x = re.sub(r'<%s\b[^>]*>.*?</%s>' % (d, d), '', x, flags=re.S)
    return x

def usfx(s):
    s = strip(s, ['f', 'x', 's', 'd', 'cl', 'rq', 'id', 'toc', 'ide', 'fl', 'vp', 'ref', 'ca', 'cp'])
    heads = {}
    b = c = v = None; tag_h = False; out = {}
    for m in re.finditer(r'<(/?)([a-zA-Z]+)([^>]*)>|([^<]+)', s):
        end, tag, at, txt = m.groups()
        if txt is not None:
            if tag_h: heads[b] = tidy(html.unescape(txt))
            elif b and c and v: out[(b, c, v)] = out.get((b, c, v), '') + txt
            continue
        tag_h = tag == 'h' and not end
        i = re.search(r'\bid="([^"]+)"', at or '')
        if tag == 'book': b = None if end else CODE.get(i.group(1)); c = v = None
        elif tag == 'c' and i: c = int(re.match(r'\d+', i.group(1)).group()); v = None
        elif tag == 'v' and i: v = int(re.match(r'\d+', i.group(1)).group())
        elif tag == 've': v = None
        elif v and tag in ('p', 'q', 'b'): out[(b, c, v)] = out.get((b, c, v), '') + ' '
    return out, heads

def osis(s):
    s = strip(s, ['note', 'title', 'header'])
    out = {}; k = None
    for m in re.finditer(r'<(/?)(\w+)([^>]*)>|([^<]+)', s):
        end, tag, at, txt = m.groups()
        if txt is not None:
            if k: out[k] = out.get(k, '') + txt
        elif tag == 'verse':
            i = re.search(r'osisID=["\'](\w+)\.(\d+)\.(\d+)', at)
            k = (OSIS[i.group(1)], int(i.group(2)), int(i.group(3))) if i and not end and i.group(1) in OSIS else None
        elif k and tag in ('l', 'p', 'lg'): out[k] = out.get(k, '') + ' '
    return out

def zefania(s):
    s = strip(s, ['NOTE', 'CAPTION', 'REMARK']); out = {}
    for b in re.finditer(r'<BIBLEBOOK bnumber="(\d+)"(.*?)</BIBLEBOOK>', s, re.S):
        for c in re.finditer(r'<CHAPTER cnumber="(\d+)"(.*?)</CHAPTER>', b.group(2), re.S):
            for v in re.finditer(r'<VERS vnumber="(\d+)"[^>]*>(.*?)</VERS>', c.group(2), re.S):
                if int(b.group(1)) <= 66: out[(int(b.group(1)), int(c.group(1)), int(v.group(1)))] = re.sub(r'<[^>]+>', '', v.group(2))
    return out

def write(out_dir, i, verses):
    rows, last, n, chap = [], None, 0, {}
    for (b, c, v), t in sorted(verses.items()):
        t = fix(i, html.unescape(t))
        if not re.search(r'\w', t): continue
        if (b, c) != last: rows.append(f'#{b} {c}'); last = (b, c); chap[b] = chap.get(b, 0) + 1
        rows.append(f'{v} {t}'); n += 1
    s = '\n'.join(rows) + '\n'
    open(f'{out_dir}/data/{i}.txt', 'w', encoding='utf-8').write(s)
    return n, len(s.encode()), sorted(chap)

def job(a):
    kind, src, meta, out = a
    heads = {}
    if kind == 'ob':
        s = open(src, encoding='utf-8-sig').read()
        if 'usfx' in src: vs, heads = usfx(s)
        else: vs = (osis if 'osis' in src else zefania)(s)
    else:
        d = json.load(open(src, encoding='utf-8')); vs = {}
        for b in d['books']:
            for c in b['chapters']:
                for v in c['verses']: vs[(NAME[b['name']], c['chapter'], v['verse'])] = v['text']
        meta['title'] = TITLE.get(meta['id']) or d['translation'].split(':', 1)[-1].strip()
    n, size, books = write(out, meta['id'], vs)
    nt = any(40 <= b <= 66 for b in books); ot = sum(b < 40 for b in books)
    meta.update(verses=n, bytes=size, scope='Full Bible' if nt and ot == 39 else 'New Testament' if nt and not ot else 'Old Testament' if ot == 39 else 'Portions')
    if len([b for b in books if b > 66]) > 3: meta['scope'] += ' + Apocrypha'
    return meta, heads

def main():
    ob, sm, keep, out = sys.argv[1:]
    jobs = []
    for f, (i, l, t, lic, cr) in OB.items():
        jobs.append(('ob', f'{ob}/{f}', dict(id=i, lang=l, title=t, licence=lic, credit=cr, source='open-bibles'), out))
    have = {v[0] for v in OB.values()}
    codes = dict(re.findall(r'^- \*\*(\w+) \(([\w-]+)\)', open(f'{ob}/../sm/README.md').read(), re.M))
    for line in open(keep):
        i, lic = line.rstrip('\n').split('\t')
        if i in have: continue
        lic = PD if 'Public' in lic else 'CC0' if 'CC0' in lic else 'CC BY 3.0 BR' if 'Brazil' in lic else SA if 'SA' in lic else 'CC BY-SA' if 'by-sa' in lic else BY if 'BY' in lic else lic
        l = codes[i]; l = FIXL.get(l, l)
        jobs.append(('sm', f'{sm}/{i}.json', dict(id=i, lang=l, title='', licence=lic, credit='', source='bible_databases'), out))
    with Pool(4) as p: res = p.map(job, jobs, 1)
    names = {}
    for m, h in res:
        if m['lang'] in ('es', 'pt', 'ro', 'zh-Hans') and len(h) >= 66 and m['id'] in ('PDDPT', 'BDL', 'RCCV', 'CUVS'):
            names[m['lang']] = [h.get(b, '') for b in range(1, 67)]
    vs = [m for m, _ in res]
    for m in vs:
        m['langName'] = LANG[m['lang']]
        if m['lang'] in RTL: m['rtl'] = 1
    vs.sort(key=lambda m: (m['lang'] != 'en', m['langName'], m['title']))
    with open(f'{out}/versions.json', 'w', encoding='utf-8') as f:
        f.write('[\n' + ',\n'.join(json.dumps(m, ensure_ascii=False) for m in vs) + '\n]\n')
    json.dump(names, open(f'{out}/booknames.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    for m in vs: print(m['id'], m['lang'], m['title'], m['licence'], m['verses'], round(m['bytes'] / 1e6, 1), m['scope'], sep=' | ')
    print(len(vs), 'versions', len({m['lang'] for m in vs}), 'languages', sum(m['bytes'] for m in vs) / 1e6, 'MB')
main()
