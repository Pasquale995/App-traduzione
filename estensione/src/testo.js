// Pulizia del testo letto e raggruppamento delle righe in balloon.
// È la stessa logica di TextCleaner.kt e ComicOcr.kt dell'app Android, riportata in JavaScript.

const SOUNDS = {
  whoosh: "spostamento d'aria", woosh: "spostamento d'aria", swoosh: 'fruscio veloce',
  fwoosh: 'fiammata', swish: 'fruscio', zoom: 'sfreccia', vroom: 'rombo di motore',
  boom: 'esplosione', kaboom: 'esplosione', bam: 'colpo', bang: 'sparo',
  pow: 'pugno', wham: 'colpo forte', whack: 'botta', bonk: 'botta in testa',
  smack: 'schiaffo', slap: 'schiaffo', punch: 'pugno', kick: 'calcio',
  crash: 'schianto', smash: 'fracasso', crack: 'crepa', snap: 'schiocco',
  thud: 'tonfo', thump: 'tonfo', slam: 'sbattuta', stomp: 'passo pesante',
  clang: 'clangore metallico', clank: 'rumore metallico', click: 'clic',
  creak: 'scricchiolio', crunch: 'scricchiolio', rumble: 'rombo', roar: 'ruggito',
  growl: 'ringhio', grr: 'ringhio', hiss: 'sibilo', buzz: 'ronzio', zap: 'scarica',
  splash: "schizzo d'acqua", drip: 'gocciolio', sizzle: 'sfrigolio', flash: 'lampo',
  slash: 'fendente', shing: 'lama sguainata', stab: 'pugnalata', slice: 'taglio',
  gasp: 'sussulto', sigh: 'sospiro', huff: 'sbuffo', hmph: 'sbuffo',
  pant: 'affanno', gulp: 'deglutisce', sniff: 'annusa', argh: 'urlo',
  aargh: 'urlo', ugh: 'disgusto', tch: 'schiocco di lingua', shh: 'silenzio',
  haha: 'risata', hahaha: 'risata', heh: 'risatina', hehe: 'risatina',
  boing: 'rimbalzo', poof: 'sparisce', pop: 'scoppio', ding: 'campanello',
  ring: 'squillo', knock: 'bussare', beep: 'bip', rustle: 'fruscio',
  flap: "battito d'ali", thwip: 'lancio', fwip: 'lancio', tremble: 'tremito',
  shake: 'scossa', grab: 'afferra', grip: 'stretta',
};

const COMMON = new Set(('room rush push wish fish dish bash cash wash pant bring thing king sing wing string boat boot ' +
  'book look took cook shock stuck luck back pack sack trick stick black slip stop shop drop crop top cap map rap grap ' +
  'this his miss kiss bus but mum hum ham bad ban bat pot pod now how cow row low slow show who why what when dash ' +
  'flesh fresh fang hang gang sang ding ring').split(' '));

const TWO_LETTER = new Set('of to in is it on be as at by we he or an my do if me up so no go us am oh'.split(' '));
/**
 * Parole brevi che il lettore attacca spesso alla vicina ("FORA", "LIKEA", "ISINGOOD", "IDON'T").
 * Una parola sconosciuta si spezza solo se dentro c'è almeno una di queste: così "HANEDA" o "ESPERION"
 * (nomi) restano interi invece di diventare "HANED A" o "ESPER ION".
 */
const GLUE = new Set(('a i an the and or but of to in on at by for is it as be we he me my so no do if up us am oh ' +
  'are was his her its our you your not too all this that what with from also just yet still then than ' +
  "don can won isn didn doesn wasn couldn wouldn shouldn aren haven hadn weren ain").split(' '));
const COMMON_RANK = 6000; // le altre parti devono essere parole comuni
const CJK = /[぀-ヿ㐀-䶿一-鿿ｦ-ﾟ]/;
const MAX_RANK_FIX = 4000;
const MAX_RANK_SEGMENT = 15000;

/** Parole inglesi in ordine di frequenza: parola -> posizione. */
let words = new Map();

export function loadWords(text) {
  const m = new Map();
  text.split(/\r?\n/).forEach((w, i) => { w = w.trim(); if (w && !m.has(w)) m.set(w, i); });
  words = m;
}

export const isJapanese = t => CJK.test(t);

export function clean(raw) {
  if (isJapanese(raw)) return raw.trim();
  let t = raw.replace(/\|/g, 'I').replace(/[’‘]/g, "'")
    .replace(/[^A-Za-z0-9 .,!?'"\-…:;()]/g, ' ');
  t = t.replace(/\?[lLI1](?=\s|$)/g, '?!'); // "ASHITO?L": il "!" letto come una L
  // Il lettore a volte attacca la punteggiatura e i numeri alle parole: "CENTER,SO", "FOR4DAYS".
  t = t.replace(/(\.\.\.|…|[,!?;:])(?=[A-Za-z])/g, '$1 ')
    // "TOKYO.IT", "MATCH.WE": il punto tra due parole vuole lo spazio (le sigle "U.S." restano).
    .replace(/([A-Za-z]{2,})\.(?=[A-Za-z]{2,})/g, '$1. ')
    .replace(/([A-Za-z]{2,})(\d+)(?=[A-Za-z]{2,}|\b)/g, '$1 $2')
    .replace(/(\d)([A-Za-z]{2,})/g, '$1 $2');
  t = fixDigits(t);
  t = splitContractions(t);
  t = t.replace(/([A-Za-z])\1+[lI1]+(?=[!?.]*(\s|$))/g, (_, c) => c + c + '!');
  t = t.replace(/!+[lI1]+(?=\s|$)/g, '!!');
  t = t.replace(/([A-Za-z])\1{2,}/g, '$1');
  t = t.replace(/([AaIiUuYyHhWw])\1(?=[!?.,]*(\s|$))/g, '$1');
  // "?!" resta "?!"; "!!!!" diventa "!!".
  t = t.replace(/[!?]{2,}/g, m => (m.includes('?') && m.includes('!') ? '?!' : m.slice(0, 2))).replace(/\s+/g, ' ').trim();

  t = fixWords(t);
  return sound(t) ?? t;
}

function fixDigits(t) {
  return t.replace(/[A-Za-z0-9]+/g, w => {
    const letters = [...w].filter(c => /[A-Za-z]/.test(c)).length;
    if (letters && /\d/.test(w) && letters >= w.length / 2) {
      return w.replace(/[015 84]/g, c => ({ 0: 'O', 1: 'I', 5: 'S', 8: 'B', 4: 'A' }[c] ?? c));
    }
    return w;
  });
}

/** "ISN'TA" -> "ISN'T A", "I'MALSO" -> "I'M ALSO", "THAT'SSIX" -> "THAT'S SIX". */
function splitContractions(t) {
  if (!words.size) return t;
  return t.replace(/([A-Za-z]'(?:t|s|m|ll|re|ve|d))([A-Za-z]+)/gi, (all, head, rest) => {
    const r = rest.toLowerCase();
    return GLUE.has(r) || (words.get(r) ?? Infinity) < COMMON_RANK ? head + ' ' + rest : all;
  });
}

function fixWords(text) {
  if (!words.size) return text;
  const re = /[A-Za-z]+/g;
  const tokens = [...text.matchAll(re)];
  let out = '', last = 0;
  tokens.forEach((m, idx) => {
    out += text.slice(last, m.index);
    const end = m.index + m[0].length;
    // "!!" letto come "il"/"ll" solo in fondo e senza punteggiatura dopo ("JURI." è un nome, non "JURY!!").
    const isLast = idx === tokens.length - 1 && !/[A-Za-z0-9.,?!]/.test(text.slice(end));
    out += fixWord(m[0], isLast);
    last = end;
  });
  return out + text.slice(last);
}

/** Parola conosciuta, anche al plurale o con -ers/-ing/-ed (es. "rankers"). */
function rank(w) {
  if (words.has(w)) return words.get(w);
  for (const suf of ['s', 'es', 'ers', 'er', 'ing', 'ed', 'd']) {
    if (w.length - suf.length >= 3 && w.endsWith(suf)) {
      const r = words.get(w.slice(0, -suf.length));
      if (r !== undefined) return r + 2000;
    }
  }
  return undefined;
}

function fixWord(token, atEnd) {
  const low = token.toLowerCase();
  if (low.length < 3 || rank(low) !== undefined || GLUE.has(low)) return token; // "AIN'T" non è "A IN'T"
  if (low.length === 3) { const p = segment(low); return p ? styled(p.join(' '), token) : token; } // "INA" -> "IN A"
  const fixed = repair(low);
  if (fixed) return styled(fixed, token);
  if (atEnd) {
    for (let cut = 3; cut >= 1; cut--) {
      if (low.length - cut < 3) continue;
      const tail = low.slice(-cut);
      if ([...tail].some(c => !'il1'.includes(c))) continue;
      const base = low.slice(0, -cut);
      const f = rank(base) !== undefined ? base : repair(base);
      if (f) return styled(f, token) + '!!';
    }
  }
  return token;
}

function repair(low) {
  // Le parole attaccate (manca lo spazio) sono il caso più comune con questo lettore.
  const parts = segment(low);
  if (parts) return parts.join(' ');
  // Una lettera tagliata sul bordo: solo se ne esce una parola comune, e mai una -s/-d in fondo
  // (una parola giusta che manca dal dizionario, "INJURE", diventava "INJURED").
  let best = null, bestRank = MAX_RANK_FIX;
  for (let i = 0; i < 26; i++) {
    const c = String.fromCharCode(97 + i);
    for (const cand of c === 's' || c === 'd' ? [c + low] : [c + low, low + c]) {
      const r = words.get(cand);
      if (r !== undefined && r < bestRank) { best = cand; bestRank = r; }
    }
  }
  return best;
}

function segment(s) {
  const n = s.length;
  const cost = new Array(n + 1).fill(Infinity);
  const from = new Array(n + 1).fill(-1);
  cost[0] = 0;
  for (let end = 1; end <= n; end++) {
    for (let start = Math.max(0, end - 20); start < end; start++) {
      if (cost[start] === Infinity) continue;
      const w = s.slice(start, end);
      let r;
      if (w.length === 1) { if (w !== 'a' && w !== 'i') continue; r = 5; }
      else if (w.length === 2) { if (!TWO_LETTER.has(w)) continue; r = 20; }
      else { r = rank(w); if (r === undefined || r >= MAX_RANK_SEGMENT) continue; }
      const c = cost[start] + 1 + Math.log(r + 2) / 4;
      if (c < cost[end]) { cost[end] = c; from[end] = start; }
    }
  }
  if (from[n] < 0) return null;
  const parts = [];
  for (let i = n; i > 0; i = from[i]) parts.unshift(s.slice(from[i], i));
  if (parts.length < 2 || parts.length > 3) return null;
  // Almeno una parolina "colla"; le altre parole comuni; con tre pezzi al massimo una parola "piena".
  const full = parts.filter(p => !GLUE.has(p));
  if (full.length === parts.length) return null;
  if (full.some(p => (rank(p) ?? Infinity) >= COMMON_RANK)) return null;
  if (parts.length === 3 && full.length > 1) return null; // "TENACITY" non è "TEN A CITY"
  return parts;
}

function styled(fixed, original) {
  const letters = [...original].filter(c => /[A-Za-z]/.test(c));
  if (letters.length > 1 && letters.filter(c => c === c.toUpperCase()).length >= letters.length * 0.7) return fixed.toUpperCase();
  if (original[0] === original[0].toUpperCase()) return fixed[0].toUpperCase() + fixed.slice(1);
  return fixed;
}

function sound(t) {
  const ws = t.split(' ').map(w => w.replace(/^[!?.,\-'"…]+|[!?.,\-'"…]+$/g, '')).filter(Boolean);
  if (!ws.length || ws.length > 2) return null;
  const found = [];
  for (const w of ws) { const s = matchSound(w); if (!s) return null; found.push(s); }
  const meaning = [...new Set(found.map(f => SOUNDS[f]))].join(', ');
  return found.map(f => f.toUpperCase()).join(' ') + (t.includes('!') ? '!' : '') + ` (${meaning})`;
}

function matchSound(word) {
  const base = word.toLowerCase().replace(/[lir1]+$/, '');
  const cands = [...new Set([word.toLowerCase(), base])].filter(c => c.length >= 2);
  for (const c of cands) {
    if (COMMON.has(c)) return null;
    if (SOUNDS[c]) return c;
  }
  for (const c of cands) {
    if (c.length < 5) continue;
    const limit = c.length >= 7 ? 2 : 1;
    let best = null, bd = Infinity;
    for (const k of Object.keys(SOUNDS)) {
      if (k.length < 5) continue;
      const d = distance(c, k);
      if (d < bd) { bd = d; best = k; }
    }
    if (best && bd <= limit) return best;
  }
  return null;
}

const SIMILAR = new Set(['mw', 'wm', 'nh', 'hn', 'oa', 'ao', 'ce', 'ec', 'il', 'li', 'uv', 'vu', 'rn']);

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) d[i][0] = i;
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const sub = a[i - 1] === b[j - 1] ? 0 : SIMILAR.has(a[i - 1] + b[j - 1]) ? 0.5 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + sub);
  }
  return Math.ceil(d[a.length][b.length]);
}

// ---------- Raggruppamento ----------

/** Unisce le righe una sotto l'altra e vicine: di solito sono lo stesso balloon. */
export function group(lines) {
  // Le colonne verticali (giapponese) si raggruppano di lato, le righe orizzontali una sotto l'altra.
  const pieces = lines.map(l => {
    const vertical = l.box.h > l.box.w * 1.6 && isJapanese(l.text);
    return { ...l, vertical, lh: Math.max(1, vertical ? l.box.w : l.box.h) };
  });
  const parent = pieces.map((_, i) => i);
  const find = i => { while (parent[i] !== i) i = parent[i]; return i; };
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    if (close(pieces[i], pieces[j])) parent[find(i)] = find(j);
  }
  const groups = new Map();
  pieces.forEach((p, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); });
  return [...groups.values()].map(members => {
    const vertical = members.every(m => m.vertical);
    // Colonne giapponesi: si leggono da destra a sinistra.
    members.sort(vertical ? (a, b) => b.box.x - a.box.x : (a, b) => a.box.y - b.box.y);
    const x0 = Math.min(...members.map(m => m.box.x)), y0 = Math.min(...members.map(m => m.box.y));
    const x1 = Math.max(...members.map(m => m.box.x + m.box.w)), y1 = Math.max(...members.map(m => m.box.y + m.box.h));
    return {
      box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
      text: joinLines(members.map(m => m.text)),
      conf: members.reduce((s, m) => s + m.conf, 0) / members.length,
    };
  }).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
}

function close(a, b) {
  if (a.vertical !== b.vertical) return false;
  if (a.vertical) {
    const lw = Math.min(a.lh, b.lh);
    const hGap = Math.max(a.box.x, b.box.x) - Math.min(a.box.x + a.box.w, b.box.x + b.box.w);
    const vOverlap = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
    const short = Math.min(a.box.h, b.box.h);
    return Math.max(a.lh, b.lh) <= 2 * lw && hGap < 0.9 * lw && vOverlap > 0.3 * short;
  }
  const lh = Math.min(a.lh, b.lh);
  const vGap = Math.max(a.box.y, b.box.y) - Math.min(a.box.y + a.box.h, b.box.y + b.box.h);
  const hOverlap = Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x);
  const narrow = Math.min(a.box.w, b.box.w);
  return Math.max(a.lh, b.lh) <= 2.5 * lh && vGap < 0.9 * lh && hOverlap > 0.3 * narrow;
}

const HONORIFIC = /^(san|kun|chan|sama|senpai|sensei|dono|nii|nee)\b/i;

/** La fine di una riga e l'inizio della dopo formano una parola che da sole non sono? */
function joinsWord(s, line) {
  if (!words.size) return false;
  const a = (s.match(/[A-Za-z]+$/) || [''])[0].toLowerCase(), b = (line.match(/^[A-Za-z]+/) || [''])[0].toLowerCase();
  if (a.length < 2 || b.length < 2) return false;
  const whole = rank(a + b);
  return rank(a) === undefined && whole !== undefined && (rank(b) ?? Infinity) > whole;
}

function joinLines(lines) {
  let s = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (s && isJapanese(s.slice(-1)) && isJapanese(line[0])) {
      // in giapponese le righe si attaccano senza spazio
    } else if (s) {
      if (s.length > 1 && s.endsWith('-') && /[A-Za-z]/.test(s[s.length - 2])) {
        // "FUKUDA-" + "SAN": il trattino dei suffissi giapponesi resta.
        if (!HONORIFIC.test(line)) s = s.slice(0, -1);
      } else if (joinsWord(s, line)) {
        // Il lettore ha perso il trattino: "REMEM" + "BERING".
      } else s += ' ';
    }
    s += line;
  }
  return s;
}

/** Dalla lettura grezza ai balloon da tradurre: righe affidabili, raggruppate e ripulite. */
const KANA = /[぀-ヿ]/;

/** Giapponese credibile: con kana, oppure in colonna verticale (solo kanji in orizzontale di solito è rumore). */
const goodJapanese = l => l.text.length >= 2 && (KANA.test(l.text) || l.box.h > l.box.w * 1.6);

export function balloons(lines) {
  const good = lines.filter(l => l.conf >= 0.6 && ((isJapanese(l.text) && goodJapanese(l)) || (l.text.match(/[A-Za-z]/g) || []).length >= 2));
  return group(good)
    .map(b => ({ ...b, text: clean(b.text) }))
    .filter(b => isJapanese(b.text) || (b.text.match(/[A-Za-z]/g) || []).length >= 2);
}

/**
 * Ordine di lettura: a righe dall'alto in basso; dentro la riga da destra a sinistra (manga)
 * o da sinistra a destra. Conta per il contesto: il traduttore deve leggere le battute in ordine.
 */
export function readingOrder(items, rtl) {
  const rows = [];
  for (const it of [...items].sort((a, b) => a.box.y - b.box.y)) {
    const row = rows.find(r => {
      const top = Math.max(r.y0, it.box.y), bottom = Math.min(r.y1, it.box.y + it.box.h);
      return bottom - top > 0.4 * Math.min(r.y1 - r.y0, it.box.h);
    });
    if (row) { row.items.push(it); row.y0 = Math.min(row.y0, it.box.y); row.y1 = Math.max(row.y1, it.box.y + it.box.h); }
    else rows.push({ y0: it.box.y, y1: it.box.y + it.box.h, items: [it] });
  }
  return rows.sort((a, b) => a.y0 - b.y0)
    .flatMap(r => r.items.sort((a, b) => rtl ? (b.box.x + b.box.w) - (a.box.x + a.box.w) : a.box.x - b.box.x));
}

/**
 * "TUTTO MAIUSCOLO" -> "Tutto maiuscolo": i traduttori lo gestiscono meglio.
 * I nomi già visti nella serie restano con la maiuscola ("sunraku" -> "Sunraku"), così il modello non li traduce.
 */
export function sentenceCase(text, names = []) {
  const letters = [...text].filter(c => /[A-Za-z]/.test(c));
  if (!letters.length || letters.filter(c => c === c.toUpperCase()).length < letters.length * 0.7) return text;
  let cap = true, out = '';
  for (const c of text.toLowerCase()) {
    if (cap && /[a-z]/.test(c)) { out += c.toUpperCase(); cap = false; }
    else { out += c; if ('.!?'.includes(c)) cap = true; }
  }
  out = out.replace(/\bi\b/g, 'I').replace(/\bi'/g, "I'");
  if (names.length) {
    const set = new Set(names.map(n => n.toLowerCase()));
    out = out.replace(/[a-z][a-z'-]*/gi, w => set.has(w.toLowerCase()) ? w[0].toUpperCase() + w.slice(1) : w);
  }
  return out;
}

const known = w => words.has(w) || ['s', 'es', 'ed', 'd', 'ing', 'ly', 'er', 'est', "'s"].some(suf => w.endsWith(suf) && words.has(w.slice(0, -suf.length)));

/** Parole che non sono nel dizionario inglese: probabili nomi di personaggi, luoghi, tecniche. */
export function nameCandidates(texts) {
  if (!words.size) return [];
  const out = new Set();
  for (const t of texts) {
    if (isJapanese(t)) continue;
    for (const w of t.match(/[A-Za-z][A-Za-z'-]{2,}/g) || []) {
      const lw = w.toLowerCase().replace(/'s$/, '');
      if (lw.length >= 3 && !known(lw) && !/(.)\1\1/.test(lw)) out.add(lw[0].toUpperCase() + lw.slice(1)); // "AAAH" è un verso, non un nome
    }
  }
  return [...out];
}
