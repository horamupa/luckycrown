// Exact video poker maths. No DOM: the same text runs in the page, in a Worker, in odds.ts and in the test.
// Card: rank * 4 + suit, rank 0 = deuce … 12 = ace, suits s h d c. 52 and 53 are jokers.
// A "row" is a 1-based position in the game's pay table; 0 means no win.
const RANKS = "23456789TJQKA";
const SUITS = "shdc";
const SUIT_NAMES = ["spades", "hearts", "diamonds", "clubs"];
const RANK_NAMES = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "jack", "queen", "king", "ace"];
const CATS = ["pair", "two", "three", "straight", "flush", "full", "quads", "sf", "wildRoyal", "five", "fourDeuces", "royal"];
const PAIR = 0, TWO = 1, THREE = 2, STRAIGHT = 3, FLUSH = 4, FULL = 5, QUADS = 6, SF = 7, WROYAL = 8, FIVE = 9, FOUR2 = 10, ROYAL = 11;

// For a set of distinct ranks: 0 = no straight possible, 1 = fits a straight, 2 = fits ten to ace.
const WINDOWS = [0x100f];
for (let i = 0; i < 9; i++) WINDOWS.push(31 << i);
const FITS = new Uint8Array(8192);
for (let m = 0; m < 8192; m++) for (const w of WINDOWS) if ((m & ~w) === 0) FITS[m] = w === 0x1f00 ? 2 : Math.max(FITS[m], 1);

const CHOOSE = Array.from({ length: 6 }, (_, k) => Float64Array.from({ length: 55 }, (_, n) => {
  let r = 1;
  for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1);
  return n < k ? 0 : Math.round(r);
}));

function compileGame(game) {
  const rb = new Int32Array(54), sb = new Int32Array(54), wild = new Uint8Array(54);
  for (let c = 0; c < 54; c++) {
    if (c > 51 || (game.deuces && c < 4)) wild[c] = 1;
    else { rb[c] = 1 << (c >> 2); sb[c] = 1 << (c & 3); }
  }
  const cat = new Uint8Array(CATS.length), quads = new Uint8Array(169);
  game.rows.forEach(([id, , ranks, kickers], i) => {
    if (id !== "quads") { cat[CATS.indexOf(id)] = i + 1; return; }
    for (let r = 0; r < 13; r++) for (let k = 0; k < 13; k++) {
      if ((!ranks || ranks.includes(RANKS[r])) && (!kickers || kickers.includes(RANKS[k])) && !(quads[r * 13 + k] && !kickers)) quads[r * 13 + k] = i + 1;
    }
  });
  return { deck: game.deck, deuces: !!game.deuces, rows: game.rows.length, rb, sb, wild, cat, quads, minPair: game.minPair ? 1 << RANKS.indexOf(game.minPair) : 8192 };
}

function rowOf(s, a, b, c, d, e) {
  const rb = s.rb, sb = s.sb, wild = s.wild, cat = s.cat;
  let m1 = rb[a], m2, m3, m4, x = rb[b];
  m2 = m1 & x; m1 |= x;
  x = rb[c]; m3 = m2 & x; m2 |= m1 & x; m1 |= x;
  x = rb[d]; m4 = m3 & x; m3 |= m2 & x; m2 |= m1 & x; m1 |= x;
  x = rb[e]; m4 |= m3 & x; m3 |= m2 & x; m2 |= m1 & x; m1 |= x;
  const suits = sb[a] | sb[b] | sb[c] | sb[d] | sb[e];
  const flush = (suits & (suits - 1)) === 0;
  const w = wild[a] + wild[b] + wild[c] + wild[d] + wild[e];
  if (w === 0) {
    if (m2 === 0) {
      const f = FITS[m1];
      if (flush) return f === 2 ? cat[ROYAL] : f ? cat[SF] : cat[FLUSH];
      return f ? cat[STRAIGHT] : 0;
    }
    if (m4) return s.quads[(31 - Math.clz32(m4)) * 13 + 31 - Math.clz32(m1 ^ m4)];
    if (m3) return m2 === m3 ? cat[THREE] : cat[FULL];
    if (m2 & (m2 - 1)) return cat[TWO];
    return m2 >= s.minPair ? cat[PAIR] : 0;
  }
  if (w > 3) return cat[FOUR2];
  const same = (m4 ? 4 : m3 ? 3 : m2 ? 2 : 1) + w;
  if (same > 4) return cat[FIVE];
  const fits = m2 ? 0 : FITS[m1];
  if (flush && fits) return fits === 2 ? cat[WROYAL] : cat[SF];
  if (same === 4) return s.quads[0];
  if (m2 & (m2 - 1)) return cat[FULL];
  if (flush) return cat[FLUSH];
  if (fits) return cat[STRAIGHT];
  if (same === 3) return cat[THREE];
  return m1 >= s.minPair ? cat[PAIR] : 0;
}

// Adds every possible final hand of one hold to out[row].
function countHold(s, hand, mask, out) {
  const h = [], rest = [];
  for (let i = 0; i < 5; i++) if (mask >> i & 1) h.push(hand[i]);
  for (let c = 0; c < s.deck; c++) if (!hand.includes(c)) rest.push(c);
  const n = rest.length, [p, q, r, t] = h;
  if (h.length === 5) out[rowOf(s, p, q, r, t, h[4])]++;
  else if (h.length === 4) for (let a = 0; a < n; a++) out[rowOf(s, p, q, r, t, rest[a])]++;
  else if (h.length === 3) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) out[rowOf(s, p, q, r, rest[a], rest[b])]++;
  else if (h.length === 2) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) out[rowOf(s, p, q, rest[a], rest[b], rest[c])]++;
  else if (h.length === 1) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) out[rowOf(s, p, rest[a], rest[b], rest[c], rest[d])]++;
  else for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) out[rowOf(s, rest[a], rest[b], rest[c], rest[d], rest[e])]++;
}

function analyse(s, hand) {
  return Array.from({ length: 32 }, (_, mask) => {
    const out = new Array(s.rows + 1).fill(0);
    countHold(s, hand, mask, out);
    return out;
  });
}

// Coins paid per coin bet, by row. The royal flush pays its full prize only with five coins in.
function coinPays(pays, royalShort, bet) {
  return [0, bet === 5 ? pays[0] : royalShort, ...pays.slice(1)];
}

function average(counts, coin) {
  let sum = 0, total = 0;
  for (let i = 0; i < counts.length; i++) { sum += counts[i] * coin[i]; total += counts[i]; }
  return sum / total;
}

// Best holds from analyse(). Holds that are equal to the last digit are all best.
function rate(counts, coin) {
  const ev = counts.map((c) => average(c, coin)), top = Math.max(...ev);
  const best = ev.flatMap((v, m) => (top - v < 1e-9 ? [m] : []));
  const size = (m) => m.toString(2).split("1").length;
  return { ev, top, best, hold: best.reduce((a, b) => (size(b) > size(a) ? b : a)) };
}

const PARTS = Array.from({ length: 32 }, (_, m) => [0, 1, 2, 3, 4].filter((i) => m >> i & 1));

// Sum of value[row] over every completion of any hold, by inclusion and exclusion over card subsets.
function subsetSums(s, value, progress) {
  const w = [0, 1, 2, 3, 4].map((k) => new Float64Array(CHOOSE[k][s.deck])), h = [0, 0, 0, 0, 0];
  const index = (m) => {
    const p = PARTS[m];
    let at = 0;
    for (let k = 0; k < p.length; k++) at += CHOOSE[k + 1][h[p[k]]];
    return at;
  };
  for (let e = 4; e < s.deck; e++) {
    h[4] = e;
    for (let d = 3; d < e; d++) {
      h[3] = d;
      for (let c = 2; c < d; c++) {
        h[2] = c;
        for (let b = 1; b < c; b++) {
          h[1] = b;
          for (let a = 0; a < b; a++) {
            const v = value[rowOf(s, a, b, c, d, e)];
            if (!v) continue;
            h[0] = a;
            for (let m = 0; m < 31; m++) w[PARTS[m].length][index(m)] += v;
          }
        }
      }
    }
    if (progress) progress(CHOOSE[5][e + 1] / CHOOSE[5][s.deck]);
  }
  return (hand, f) => {
    for (let i = 0; i < 5; i++) h[i] = hand[i];
    for (let m = 0; m < 31; m++) f[m] = w[PARTS[m].length][index(m)];
    f[31] = value[rowOf(s, h[0], h[1], h[2], h[3], h[4])];
    for (let bit = 1; bit < 32; bit <<= 1) for (let m = 0; m < 32; m++) if (!(m & bit)) f[m] -= f[m | bit];
  };
}

// Visits one hand per suit pattern with the number of deals it stands for.
function eachDeal(s, visit) {
  const hand = [0, 0, 0, 0, 0];
  for (let a = 0; a < s.deck; a++) for (let b = a + 1; b < s.deck; b++) for (let c = b + 1; c < s.deck; c++) for (let d = c + 1; d < s.deck; d++) for (let e = d + 1; e < s.deck; e++) {
    const u = [0, 0, 0, 0];
    hand[0] = a; hand[1] = b; hand[2] = c; hand[3] = d; hand[4] = e;
    for (let i = 0; i < 5; i++) if (hand[i] < 52) u[hand[i] & 3] |= 1 << (hand[i] >> 2);
    if (u[0] < u[1] || u[1] < u[2] || u[2] < u[3]) continue;
    let weight = 24, run = 1;
    for (let i = 1; i < 4; i++) { run = u[i] === u[i - 1] ? run + 1 : 1; weight /= run; }
    visit(hand, weight);
  }
}

// Return of a whole pay table with every hold played right.
function tableReturn(s, coin, progress) {
  const fill = subsetSums(s, coin, progress), f = new Float64Array(32);
  let sum = 0;
  eachDeal(s, (hand, weight) => {
    fill(hand, f);
    let best = 0;
    for (let m = 0; m < 32; m++) best = Math.max(best, f[m] / CHOOSE[5 - PARTS[m].length][s.deck - 5]);
    sum += best * weight;
  });
  return sum / CHOOSE[5][s.deck];
}

function cardName(c) {
  return c > 51 ? "joker" : RANK_NAMES[c >> 2] + " of " + SUIT_NAMES[c & 3];
}

// "As Kh 10d jc 7s" → { cards } or { error } that says what to change.
function parseHand(text, deck) {
  const cards = [], left = String(text).toUpperCase().replace(/\uFE0F/g, "")
    .replace(/(JOKER)|(10|[2-9TJQKA])\s*(?:OF\s+)?(SPADES?|HEARTS?|DIAMONDS?|CLUBS?|[SHDC♠♥♦♣])/g, (_, joker, rank, suit) => {
      if (joker) cards.push(cards.includes(52) ? 53 : 52);
      else cards.push(RANKS.indexOf(rank === "10" ? "T" : rank) * 4 + ("♠♥♦♣".includes(suit) ? "♠♥♦♣".indexOf(suit) : "SHDC".indexOf(suit[0])));
      return " ";
    }).replace(/[\s,;.|/-]+/g, " ").trim();
  if (!cards.length && !left) return { error: "Type five cards, for example As Kh 10d Jc 7s." };
  if (left) return { error: "“" + left.toLowerCase() + "” is not a card. Write a rank and a suit letter: As, Kh, 10d, Jc." };
  const jokers = cards.filter((c) => c > 51).length;
  if (jokers > deck - 52) return { error: deck === 52 ? "This game has no joker. Replace it with another card." : deck === 53 ? "This game has only one joker. Replace the other one." : "This game has only two jokers. Replace one." };
  const twice = cards.find((c, i) => cards.indexOf(c) !== i);
  if (twice !== undefined) return { error: "The " + cardName(twice) + " is in there twice. Change one of them." };
  if (cards.length !== 5) return { error: "That is " + cards.length + (cards.length === 1 ? " card" : " cards") + ". A hand needs five." };
  return { cards };
}

export { RANKS, SUITS, CATS, CHOOSE, FITS, WINDOWS, PARTS, compileGame, rowOf, countHold, analyse, coinPays, average, rate, subsetSums, eachDeal, tableReturn, cardName, parseHand };
