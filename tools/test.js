// node tools/test.js : checks recognition against the real texts
const fs = require('fs'), path = require('path'), E = require('../engine.js');
const root = path.join(__dirname, '..'), vs = JSON.parse(fs.readFileSync(root + '/versions.json'));
E.addNames(JSON.parse(fs.readFileSync(root + '/booknames.json')));
const V = id => new E.Version(id, vs.find(v => v.id === id).lang, fs.readFileSync(`${root}/data/${id}.txt`, 'utf8'));
let bad = 0;
const ref = r => r && `${E.BOOKS[Math.floor(r.key / 1e6) - 1]} ${Math.floor(r.key / 1e3) % 1e3}:${r.key % 1e3}${r.end !== r.key ? '-' + r.end % 1e3 : ''}`;
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
function group(ids, cases, opt) {
  const set = ids.map(V); let t = performance.now(); set.forEach(v => v.index()); const ti = performance.now() - t; let worst = 0;
  for (const [q, want, top = 1] of cases) {
    t = performance.now(); const r = E.merge(set.map(v => v.search(E.ask(q), opt))); worst = Math.max(worst, performance.now() - t);
    const got = r.slice(0, top).map(ref); ok(got.some(g => want.split('|').includes(g)), `${q.slice(0, 70)} -> ${got.join(', ')} [${r[0]?.ver} ${r[0]?.score.toFixed(2)}]${got.some(g => want.split('|').includes(g)) ? '' : '  wanted ' + want}`);
  }
  console.log(`   ${ids}: index ${ti | 0} ms, slowest search ${worst | 0} ms`);
}
for (const [q, want] of [
  ['turn with me to John 3:16 for God so loved the world', '43 3 16'], ['first john four four says greater is he', '62 4 4'],
  ['open to romans chapter eight verse twenty eight and we know', '45 8 28'], ['in Psalm 119 verse 105', '19 119 105'],
  ['1 Corinthians 13:4-7', '46 13 4 7'], ['john 3:16 and then romans 5:8 but god', '45 5 8'], ['philippians four verses six to seven', '50 4 6 7'],
  ['I am 5 30 minutes late', ''], ['mark said there were two of them', ''], ['we are in john chapter three', ''], ['i have a job for one or two people', ''],
]) { const r = E.heard(q), got = r ? [r.b, r.c, r.v, r.v2].filter(Boolean).join(' ') : ''; ok(got === want, `heard: ${q} -> ${got || 'nothing'}`); }
group(['KJV', 'WEB', 'BSB'], [
  ['For God so loved the world', 'John 3:16'],
  ['the lord is my shepherd i shall not want', 'Psalms 23:1'],
  ['love is patient love is kind', '1 Corinthians 13:4'],
  ['Jesus wept', 'John 11:35'],
  ['I can do all things through christ', 'Philippians 4:13'],
  // wording of modern translations that are not in the app
  ['for I know the plans I have for you declares the lord plans to prosper you and not to harm you plans to give you hope and a future', 'Jeremiah 29:11'],
  ['be strong and courageous do not be afraid do not be discouraged for the lord your god will be with you wherever you go', 'Joshua 1:9'],
  ['trust in the lord with all your heart and lean not on your own understanding', 'Proverbs 3:5'],
  ['do not be anxious about anything but in every situation by prayer and petition', 'Philippians 4:6'],
  ['those who hope in the lord will renew their strength they will soar on wings like eagles', 'Isaiah 40:31'],
  ['they will soar on wings like eagles', 'Isaiah 40:31'], ['wings like eagles', 'Isaiah 40:31'], ['be still and know', 'Psalms 46:10'], ['his mercies are new every morning', 'Lamentations 3:23|Lamentations 3:22'], ['iron sharpens iron', 'Proverbs 27:17'], ['faith without works is dead', 'James 2:26|James 2:20|James 2:17'], ['greater love has no one than this to lay down ones life for his friends', 'John 15:13'], ['god is our refuge and strength an ever present help in trouble', 'Psalms 46:1'], ['he who is in you is greater than he who is in the world', '1 John 4:4'], ['we walk by faith not by sight', '2 Corinthians 5:7'],
  // misspelt or misheard
  ['the lord is my sheperd', 'Psalms 23:1'], ['blessed are the peecemakers', 'Matthew 5:9'],
  ['no weapon formed against me shall prosper', 'Isaiah 54:17'],
  ['fear knot for i am with you', 'Isaiah 41:10|Isaiah 43:5|Genesis 26:24', 3],
  // asked as a question
  ["what's the verse that says the wages of sin is death", 'Romans 6:23'],
  ['which verse talks about the armor of god', 'Ephesians 6:11|Ephesians 6:13', 2],
  ['where in the bible does it say money is the root of all evil', '1 Timothy 6:10'],
  // over several verses
  ['in the beginning god created the heavens and the earth now the earth was formless and void and darkness was over the surface of the deep', 'Genesis 1:1-2'],
  ['yea though i walk through the valley of the shadow of death thou preparest a table before me', 'Psalms 23:4-5'],
  ['"in the beginning"', 'John 1:1|Genesis 1:1|John 1:2|Hebrews 1:10', 4],
  ['nebuchadnezzar furnace', 'Daniel 3:19|Daniel 3:26|Daniel 3:6|Daniel 3:15|Daniel 3:24|Daniel 3:20|Daniel 3:22', 3],
]);
group(['SpaRV', 'VBL'], [['de tal manera amo dios al mundo', 'John 3:16'], ['jehova es mi pastor nada me faltara', 'Psalms 23:1']]);
group(['Luther1912'], [['also hat gott die welt geliebt', 'John 3:16']]);
group(['CUVS'], [['神爱世人', 'John 3:16'], ['耶和华是我的牧者', 'Psalms 23:1']]);
group(['KorRV'], [['하나님이 세상을 이처럼 사랑하사', 'John 3:16']]);
group(['Swahili'], [['Maana Mungu aliupenda ulimwengu hivi hata', 'John 3:16']]);
group(['WLC'], [['בראשית ברא אלהים', 'Genesis 1:1']]);
group(['StatResGNT'], [['εν αρχη ην ο λογος', 'John 1:1']]);
group(['RusSynodal'], [['ибо так возлюбил бог мир', 'John 3:16']]);
group(['Mal1910'], [['ദൈവം ലോകത്തെ സ്നേഹിച്ചു', 'John 3:16', 3]]);
group(['BurJudson'], [['ယေရှုသည် မျက်ရည်ကျ', 'John 11:35', 3]]);
for (const [q, want] of Object.entries({'John 3:16': '43 3 16', 'john three sixteen': '43 3 16', 'John chapter 3 verse 16': '43 3 16', 'john 316': '43 3 16', 'first corinthians thirteen four to seven': '46 13 4 7', '1 Cor 13:4-7': '46 13 4 7', 'Psalm 23': '19 23', 'psalm one hundred nineteen verse eleven': '19 119 11', 'Second Timothy 3:16': '55 3 16', 'Jude 3': '65 1 3', 'gen 1:1': '1 1 1', 'Rev 21 4': '66 21 4', 'Juan 3:16': '43 3 16', '约翰福音3章16节': '43 3 16', 'ps 119:105': '19 119 105', 'phillipians 4:13': '50 4 13', 'Song of Songs 2:1': '22 2 1', 'one john four eight': '62 4 8', 'mark': '41 1', 'the lord is my shepherd': '', 'love is patient': '', 'seventy times seven': '', 'faith': '', 'in the beginning': ''})) {
  const r = E.parseRef(q), got = r ? [r.b, r.c, r.v, r.v2].filter(x => x !== undefined).join(' ') : ''; ok(got === want, `ref "${q}" -> ${got || 'not a reference'}${got === want ? '' : ' wanted ' + want}`);
}
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
