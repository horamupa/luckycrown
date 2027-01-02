import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as vp from "./engine.js"

const data = JSON.parse(readFileSync(new URL("./games.json", import.meta.url), "utf8"))
const game = (id: string) => data.games.find((g: any) => g.id === id)
const coin = (pays: number[], bet = 5) => vp.coinPays(pays, data.royalShort, bet)

const check = (id: string, text: string, pays = game(id).tables[0].pays, bet = 5) => {
  const g = game(id)
  const { cards } = vp.parseHand(text, g.deck) as { cards: number[] }
  const counts = vp.analyse(vp.compileGame(g), cards)
  const r = vp.rate(counts, coin(pays, bet))
  const name = (m: number) => cards.filter((_, i) => (m >> i) & 1).map((c) => (c > 51 ? "joker" : vp.RANKS[c >> 2] + vp.SUITS[c & 3])).join(" ")
  const mask = (hold: string) => cards.reduce((m, c, i) => (hold.split(" ").includes(name(1 << i)) ? m | (1 << i) : m), 0)
  return { hold: name(r.hold), top: r.top, ev: (hold: string) => r.ev[mask(hold)], best: r.best.map(name), counts }
}

const near = (a: number, b: number, digits = 2) => assert.equal(a.toFixed(digits), b.toFixed(digits))

const RETURNS: [string, number, number][] = [
  ["jacks", 0, 99.5439], ["bonus", 0, 99.166], ["deluxe", 0, 99.6417], ["double", 0, 100.1725],
  ["ddb", 0, 98.9808], ["tdb", 0, 99.5778], ["aces8", 0, 99.7818], ["deuces", 0, 100.762],
  ["deuces", 1, 99.7283], ["joker", 0, 100.6463], ["djoker", 0, 99.9704],
]
for (const [id, table, expected] of RETURNS) {
  test(`return of ${id} table ${table}`, () => {
    const g = game(id)
    near(100 * vp.tableReturn(vp.compileGame(g), coin(g.tables[table].pays)), expected, 4)
  })
}

test("a full house cut to 8 drops Jacks or Better to 98.39%", () => {
  near(100 * vp.tableReturn(vp.compileGame(game("jacks")), coin([800, 50, 25, 8, 6, 4, 3, 2, 1])), 98.39)
})

test("four to a royal beats a made flush at five coins", () => {
  const r = check("jacks", "Ah Kh Qh Jh 3h")
  assert.equal(r.hold, "Ah Kh Qh Jh")
  near(r.top, 18.43)
  near(r.ev("Ah Kh Qh Jh 3h"), 6)
})

test("the coach uses the short royal below five coins", () => {
  const r = check("jacks", "Ah Kh Qh Jh 3h", undefined, 1)
  near(r.ev("Ah Kh Qh Jh"), 18.43 - 550 / 47, 1)
})

test("untidy input still reads as a hand", () => {
  const r = check("jacks", " ks, QD jc JH 5s ")
  assert.equal(r.hold, "Jc Jh")
  near(r.top, 1.54)
  near(r.ev("Ks Jc Jh"), 1.42)
})

test("three aces: drop the kicker in Double Double, keep it in Triple Double", () => {
  const ddb = check("ddb", "As Ad Ah 3c 9d")
  assert.equal(ddb.hold, "As Ad Ah")
  near(ddb.top, 12.49)
  near(ddb.ev("As Ad Ah 3c"), 11.83)
  const tdb = check("tdb", "As Ad Ah 3c 9d")
  assert.equal(tdb.hold, "As Ad Ah 3c")
  near(tdb.top, 19.43)
  near(tdb.ev("As Ad Ah"), 15.66)
})

test("a deuce goes with the pair", () => {
  const r = check("deuces", "2c 7h 7d 9s Kc")
  assert.equal(r.hold, "2c 7h 7d")
  near(r.top, 2.02)
})

test("brute force and subset sums agree", () => {
  for (const [id, text] of [["tdb", "As Ad 3h 3c 9d"], ["deuces", "2c 2h 7d 8d Kc"], ["djoker", "joker 9s 9d Ac Kh"], ["joker", "4s 5s 6s Kh Kd"]]) {
    const g = game(id), s = vp.compileGame(g), pays = coin(g.tables[0].pays)
    const cards = (vp.parseHand(text, g.deck) as any).cards.sort((a: number, b: number) => a - b)
    const f = new Float64Array(32)
    vp.subsetSums(s, pays)(cards, f)
    vp.analyse(s, cards).forEach((counts, m) => assert.equal(counts.reduce((sum, n, i) => sum + n * pays[i], 0), f[m]))
  }
})

test("equal holds are all right", () => {
  const r = check("jacks", "As Ks Qs Js Ts")
  assert.deepEqual(r.best, ["As Ks Qs Js Ts"])
  assert.ok(check("djoker", "3s 3h 3d 3c 9s").best.length >= 1)
})

test("input errors say what to change", () => {
  const error = (t: string, deck = 52) => (vp.parseHand(t, deck) as any).error
  assert.match(error("As As Kh 7d 2c"), /ace of spades is in there twice/)
  assert.match(error("As Kh 7d 2c"), /4 cards\. A hand needs five/)
  assert.match(error(""), /Type five cards/)
  assert.match(error("As Kh 7d 2c 1x"), /not a card/)
  assert.match(error("joker Kh 7d 2c 3c"), /no joker/)
  assert.match(error("joker joker 7d 2c 3c", 53), /only one joker/)
  assert.deepEqual((vp.parseHand("A♠ K♥️ 10♦ j of clubs joker", 54) as any).cards, [48, 45, 34, 39, 52])
  assert.deepEqual((vp.parseHand("joker JOKER 7d 2c 3c", 54) as any).cards.slice(0, 2), [52, 53])
})
