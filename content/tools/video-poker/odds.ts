// Works out everything the pages print and writes odds.json. Run: node content/tools/video-poker/odds.ts
import { readFileSync, writeFileSync } from "node:fs"
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"
import { availableParallelism } from "node:os"
import { CHOOSE, FITS, PARTS, RANKS, SUITS, WINDOWS, coinPays, compileGame, eachDeal, parseHand, rate, analyse, rowOf, subsetSums } from "./engine.js"

const data = JSON.parse(readFileSync(new URL("./games.json", import.meta.url), "utf8"))
const text = (cards: number[]) => cards.map((c) => (c > 51 ? "joker" : RANKS[c >> 2] + SUITS[c & 3])).join(" ")
const size = (m: number) => PARTS[m].length
const round = (v: number, d: number) => Number(v.toFixed(d))

const names = (ranks: number[]) => {
  const one = (r: number) => ({ 8: "10s", 9: "jacks", 10: "queens", 11: "kings", 12: "aces" })[r] ?? `${RANKS[r]}s`
  const runs: number[][] = []
  for (const r of ranks) (runs.at(-1)?.at(-1) === r - 1 ? runs.at(-1)! : (runs.push([]), runs.at(-1)!)).push(r)
  return runs.map((r) => (r.length > 1 ? `${one(r[0])} to ${one(r.at(-1)!)}` : one(r[0]))).join(", ")
}

type Spec = ReturnType<typeof compileGame>

// Names the kind of hold a set of cards is, in the words the strategy table uses. null = nobody holds this.
const holdNamer = (game: any, s: Spec) => {
  const wildWord = game.deuces ? "deuce" : "joker"
  const high = (r: number) => 1 << r >= s.minPair
  const usable = RANKS.split("").map((_, r) => r).filter((r) => !(game.deuces && r === 0))
  const group = (r: number, withHigh: boolean) => {
    const key = (x: number) => `${RANKS.split("").map((_, k) => s.quads[x * 13 + k]).filter((_, k) => k !== x).sort().join()}${withHigh && high(x)}`
    const g = usable.filter((x) => key(x) === key(r))
    return g.length === usable.length ? "" : `: ${names(g)}`
  }
  const kickers = game.rows.some((r: any) => r[3])

  return (cards: number[]): string | null => {
    const w = cards.filter((c) => s.wild[c]).length
    const nat = cards.filter((c) => !s.wild[c])
    const ranks = nat.map((c) => c >> 2).sort((a, b) => b - a)
    const mask = ranks.reduce((m, r) => m | (1 << r), 0)
    const distinct = new Set(ranks).size
    const suited = new Set(nat.map((c) => c & 3)).size <= 1
    const n = cards.length
    const wild = w === 0 ? "" : w === 1 ? `One ${wildWord}, ` : w === 2 ? `Two ${wildWord}s, ` : `Three ${wildWord}s, `
    const cap = (t: string) => (wild ? wild + t : t[0].toUpperCase() + t.slice(1))

    if (n === 0) return "Nothing: draw five new cards"
    if (nat.length === 0) return { 1: `One ${wildWord} alone`, 2: `Two ${wildWord}s alone`, 3: `Three ${wildWord}s alone`, 4: "Four deuces" }[n] ?? null
    if (n === 5) {
      const row = rowOf(s, cards[0], cards[1], cards[2], cards[3], cards[4])
      if (!row) return null
      const [id, name, , k] = game.rows[row - 1]
      if (id === "quads") return k ? name : null
      return ["pair", "two", "three"].includes(id) ? null : name
    }
    const same = Math.max(...ranks.map((r) => ranks.filter((x) => x === r).length))
    if (distinct === 1 && same + w === n && n > 1) {
      const g = group(ranks[0], n === 2)
      if (n === 4) return w ? cap("four of a kind") : `Four of a kind${g}`
      if (n === 3) return w ? cap("three of a kind") : `Three of a kind${g}`
      if (w) return s.minPair < 8192 && high(ranks[0]) ? cap(`and a${ranks[0] === 12 ? "n" : ""} ${names([ranks[0]]).slice(0, -1)}`).replace(", and", " and") : w === 1 && n === 2 && game.deck > 52 && ranks[0] > 2 && ranks[0] < 9 ? cap("and a card from 5 to 10").replace(", and", " and") : null
      return s.minPair < 8192 ? `${high(ranks[0]) ? "High" : "Low"} pair${g || `: ${names(usable.filter((x) => high(x) === high(ranks[0])))}`}`.replace(/^High pair: (?!.*to)|^Low pair: (?!.*to)/, "Pair: ") : `Pair${g}`
    }
    if (distinct < nat.length) {
      if (w === 0 && n === 4 && distinct === 2 && same === 2) return "Two pair"
      if (kickers && w === 0 && n === 4 && same === 3) {
        const trip = ranks.filter((r) => ranks.filter((x) => x === r).length === 3)[0]
        const kick = ranks.find((r) => r !== trip)!
        const a = s.quads[trip * 13 + kick]
        return game.rows[a - 1][3] ? `Three ${trip === 12 ? "aces with a 2, 3 or 4" : "2s, 3s or 4s with an ace, 2, 3 or 4"}` : null
      }
      return null
    }
    const ways = WINDOWS.filter((x: number) => (mask & ~x) === 0).length
    const highs = ranks.filter(high).length
    const tail = game.minPair === "K" ? ` (${highs ? "with a" : "no"} king or ace)` : ` (${highs === 0 ? "no" : highs} high card${highs === 1 ? "" : "s"})`
    const note = s.minPair < 8192 ? tail : ""
    if (suited && nat.length > 1) {
      if (FITS[mask] === 2) {
        if (n === 4) return cap("four to a royal flush")
        if (n === 3) return cap("three to a royal flush")
        if (n === 2) return highs === 2 ? `Two suited high cards${ranks[0] === 12 ? ", one an ace" : ""}` : `Two to a royal flush: ${game.minPair === "J" ? "10 with " : ""}${["", "a jack", "a queen", "a king", "an ace"][ranks[0] - 8].slice(game.minPair === "J" ? 0 : 2).trim()}${game.minPair === "J" ? "" : " high"}`
      }
      if (ways && n >= 3) return cap(`${n === 4 ? "four" : "three"} to a straight flush, ${ways} way${ways > 1 ? "s" : ""}`) + (n === 3 && !w ? note : "")
      if (n === 4) return cap("four to a flush")
      if (n === 3 && w === 0) return "Three to a flush" + note
      if (n === 2 && ways && game.minPair !== "J") return `Two to a straight flush, ${ways} way${ways > 1 ? "s" : ""}`
      return null
    }
    if (ways && n === 4) return cap(`four to a straight, ${ways > 1 ? (w ? `${ways} ways` : "open at both ends") : "one gap"}`) + (w ? "" : note)
    if (w === 0 && highs === nat.length && n <= 3 && s.minPair < 8192) {
      if (n === 3) return ranks[0] === 12 ? null : "King, queen and jack, mixed suits"
      if (n === 2) return ranks[0] === 12 ? "Ace and one high card, mixed suits" : "Two high cards below an ace, mixed suits"
      return ranks[0] === 12 ? "One ace" : "One high card: " + names(usable.filter((r) => high(r) && r < 12))
    }
    return null
  }
}

const solve = (game: any, pays: number[]) => {
  const s = compileGame(game)
  const coin = coinPays(pays, data.royalShort, 5)
  const fill = subsetSums(s, coin)
  const f = new Float64Array(32)
  const deals = CHOOSE[5][s.deck]
  const unit = PARTS.map((p) => 1 / CHOOSE[5 - p.length][s.deck - 5])
  const evs = (hand: number[]) => { fill(hand, f); return Array.from(f, (v, m) => v * unit[m]) }
  return { s, coin, deals, unit, evs }
}

const table = (game: any, pays: number[]) => {
  const { s, deals, unit, evs } = solve(game, pays)
  const best: number[] = []
  let sum = 0
  eachDeal(s, (hand, weight) => {
    const ev = evs(hand)
    const top = Math.max(...ev)
    best.push(ev.findIndex((v) => top - v < 1e-9))
    sum += top * weight
  })
  const freq = pays.map((_, row) => {
    const value = new Array(pays.length + 1).fill(0)
    value[row + 1] = 1
    const fill = subsetSums(s, value)
    const f = new Float64Array(32)
    let at = 0
    let total = 0
    eachDeal(s, (hand, weight) => {
      fill(hand, f)
      const m = best[at++]
      total += f[m] * unit[m] * weight
    })
    return total / deals
  })
  return { ret: round((100 * sum) / deals, 4), freq: freq.map((v) => Number(v.toPrecision(6))), royal: Math.round(1 / freq[0]) }
}

const strategy = (game: any) => {
  const { s, deals, evs } = solve(game, game.tables[0].pays)
  const name = holdNamer(game, s)
  const ids = new Map<string, number>()
  // Per deal: the hold each row of the list would point at, and whether it is a best hold.
  const kinds: number[][] = [], right: boolean[][] = [], lost: number[][] = [], weights: number[] = [], hands: number[][] = [], masks: number[][] = []
  const tops: number[] = []
  eachDeal(s, (h, weight) => {
    const hand = [...h]
    const ev = evs(hand)
    const top = Math.max(...ev)
    const found = new Map<number, { mask: number; high: number }>()
    for (let m = 0; m < 32; m++) {
      const held = PARTS[m].map((i) => hand[i])
      const key = name(held)
      if (!key) continue
      if (!ids.has(key)) ids.set(key, ids.size)
      const id = ids.get(key)!
      // Two holds of one kind in a hand: the list says to keep the higher cards.
      const high = held.reduce((t, c) => t * 14 + 0, 0) + held.map((c) => c >> 2).sort((a, b) => b - a).reduce((t, r) => t * 14 + r, 0)
      const old = found.get(id)
      if (!old || high > old.high) found.set(id, { mask: m, high })
    }
    const list = [...found]
    kinds.push(list.map(([id]) => id))
    masks.push(list.map(([, x]) => x.mask))
    right.push(list.map(([, x]) => top - ev[x.mask] < 1e-9))
    lost.push(list.map(([, x]) => top - ev[x.mask]))
    weights.push(weight)
    hands.push(hand)
    tops.push(top)
  })

  const total = ids.size
  // Flat copies keep the thousands of score() calls fast.
  const start = new Int32Array(kinds.length + 1)
  kinds.forEach((k, i) => (start[i + 1] = start[i] + k.length))
  const flatKind = Uint8Array.from(kinds.flat())
  const flatLost = Float64Array.from(lost.flat())
  const heavy = Uint8Array.from(weights)
  const score = (order: number[]) => {
    const at = new Uint8Array(total).fill(255)
    order.forEach((id, i) => (at[id] = i))
    let bad = 0
    let loss = 0
    for (let i = 0; i < heavy.length; i++) {
      let pick = start[i]
      let low = at[flatKind[pick]]
      for (let j = pick + 1; j < start[i + 1]; j++) {
        const pos = at[flatKind[j]]
        if (pos < low) { low = pos; pick = j }
      }
      if (flatLost[pick] > 1e-9) { bad += heavy[i]; loss += flatLost[pick] * heavy[i] }
    }
    // The share of right holds, marked down for what the wrong ones cost.
    return 1 - (bad + 3 * loss) / deals
  }

  // Start from the average value of each kind where it is the right hold, then move rows while that helps.
  const sum = new Float64Array(total), count = new Float64Array(total)
  kinds.forEach((k, i) => k.forEach((id, j) => { if (right[i][j]) { sum[id] += tops[i] * weights[i]; count[id] += weights[i] } }))
  let order = [...ids.values()].filter((id) => count[id] > 0).sort((a, b) => sum[b] / count[b] - sum[a] / count[a])
  let now = score(order)
  for (let pass = 0; pass < 4; pass++) {
    const before = now
    for (const id of [...order]) {
      const rest = order.filter((x) => x !== id)
      const from = order.indexOf(id)
      for (const to of [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].map((d) => from + d)) {
        if (to < 0 || to > rest.length) continue
        const next = [...rest.slice(0, to), id, ...rest.slice(to)]
        const value = score(next)
        if (value > now + 1e-9) { now = value; order = next }
      }
    }
    if (now - before < 1e-6) break
  }
  // Drop the rows that matter least while the list stays close to its best, but never a made hand or a royal draw.
  // Without wild cards the top three hands are always kept, so the page says so once instead.
  const wilds = game.deuces || game.deck > 52
  const made = game.rows.map((r: any) => r[1])
  const keep = new Set([...ids].filter(([k]) => /^(Nothing|Four to a royal|Four to a straight flush|Three deuces alone)/.test(k) || (wilds && made.includes(k)) || ["Full house", "Flush", "Straight"].includes(k) || k.startsWith("Three of a kind")).map(([, id]) => id))
  const obvious = new Set(wilds ? [] : [...ids].filter(([k]) => /^(Royal flush|Straight flush|Four of a kind|Four aces|Four 2s)/.test(k)).map(([, id]) => id))
  obvious.forEach((id) => keep.add(id))
  const floor = Math.max(now - 0.02, Math.min(0.952, now - 0.005))
  for (;;) {
    const cuts = order.filter((id) => !keep.has(id)).map((id) => ({ id, value: score(order.filter((x) => x !== id)) })).sort((a, b) => b.value - a.value)
    if (!cuts.length || cuts[0].value < floor) break
    order = order.filter((x) => x !== cuts[0].id)
    now = cuts[0].value
  }

  const at = new Int32Array(total).fill(9999)
  order.forEach((id, i) => (at[id] = i))
  const rows = order.map(() => ({ weight: 0, value: 0, hand: [] as number[], mask: 0, heavy: 0 }))
  let hits = 0
  kinds.forEach((k, i) => {
    let pick = 0
    for (let j = 1; j < k.length; j++) if (at[k[j]] < at[k[pick]]) pick = j
    if (right[i][pick]) hits += weights[i]
    const row = rows[at[k[pick]]]
    row.weight += weights[i]
    row.value += (tops[i] - lost[i][pick]) * weights[i]
    const spread = weights[i] * 1000 + ((i * 2654435761) % 997)
    if (right[i][pick] && spread > row.heavy) Object.assign(row, { heavy: spread, hand: hands[i], mask: masks[i][pick] })
  })
  if (process.env.VP_MISSES) {
    const why = new Map<string, number>()
    kinds.forEach((k, i) => {
      let pick = 0
      for (let j = 1; j < k.length; j++) if (at[k[j]] < at[k[pick]]) pick = j
      if (right[i][pick]) return
      const ev = evs(hands[i])
      const m = ev.indexOf(Math.max(...ev))
      const held = PARTS[m].map((x) => hands[i][x])
      const key = `${[...ids].find(([, v]) => v === k[pick])![0]} -> ${name(held) ?? "unnamed"}`
      if (!why.has(key)) console.log(key, text(hands[i]), "|", text(held))
      why.set(key, (why.get(key) ?? 0) + weights[i])
    })
    console.log([...why].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${((100 * v) / deals).toFixed(2)}% ${k}`).join("\n"))
  }
  const label = new Map([...ids].map(([k, v]) => [v, k]))
  return {
    share: round((100 * hits) / deals, 1),
    ret: round((100 * rows.reduce((t, r) => t + r.value, 0)) / deals, 2),
    rows: rows.map((r, i) => ({ hold: label.get(order[i]), every: round(deals / r.weight, 1), value: round(r.value / r.weight, 2), hand: text(r.hand), mask: r.mask })).filter((_, i) => !obvious.has(order[i])),
  }
}

const discussed = () => {
  // Hands the pages discuss by name.
  const look = JSON.parse(readFileSync(new URL("./hands.json", import.meta.url), "utf8"))
  const jacks = data.games[0]
  const coinsFor = (g: any) => coinPays(g.tables[0].pays, data.royalShort, 5)
  return Object.fromEntries(Object.entries(look).map(([id, list]: any) => {
    const g = data.games.find((x: any) => x.id === id) ?? jacks
    return [id, list.map((x: any) => {
      const cards = (parseHand(x.hand, g.deck) as any).cards
      const r = rate(analyse(compileGame(g), cards), coinsFor(g))
      // The tempting hold: named in hands.json, or the one Jacks or Better 9/6 wants.
      const was = x.wrong
        ? cards.reduce((m: number, _: number, i: number) => (x.wrong.split(" ").includes(x.hand.split(" ")[i]) ? m | (1 << i) : m), 0)
        : rate(analyse(compileGame(jacks), cards), coinsFor(jacks)).hold
      if (r.best.includes(was)) throw new Error(`${id}: ${x.hand} has nothing to correct`)
      return { ...x, was, now: r.hold, wasValue: round(r.ev[was], 2), nowValue: round(r.top, 2) }
    })]
  }))
}

const file = new URL("./odds.json", import.meta.url)
const save = (out: any) => writeFileSync(file, JSON.stringify(out, null, 1) + "\n")

if (isMainThread && process.argv[2] === "hands") {
  // Only hands.json changed.
  save({ ...JSON.parse(readFileSync(file, "utf8")), hands: discussed() })
} else if (isMainThread && process.argv[2]) {
  // Look at one game's list without writing anything: node odds.ts djoker
  const list = strategy(data.games.find((g: any) => g.id === process.argv[2]))
  console.log(list.share, list.rows.length)
  for (const x of list.rows) console.log(x.hold, x.every, x.value, x.hand, x.mask)
} else if (isMainThread) {
  const own = data.games.filter((g: any) => !g.same)
  const jobs = own.flatMap((g: any) => [
    ...g.tables.map((_: any, i: number) => ({ id: g.id, job: "table", i })),
    { id: g.id, job: "strategy" },
  ])
  jobs.sort((a: any, b: any) => (a.job === "strategy" ? 0 : 1) - (b.job === "strategy" ? 0 : 1))
  const out: any = Object.fromEntries(own.map((g: any) => [g.id, { tables: [] }]))
  out.hands = discussed()
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), 8) }, async () => {
    for (let job; (job = jobs.shift()); ) {
      const result: any = await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: job }).once("message", ok).once("error", no))
      if (job.job === "table") out[job.id].tables[job.i] = result
      else out[job.id][job.job] = result
    }
  }))
  // The chance of at least one flush from four to a flush, when every hand draws from its own 47 cards.
  out.triple = { hands: [1, 3, 5, 10, 100].map((n) => ({ n, flush: round(100 * (1 - (38 / 47) ** n), 1), expected: round((n * 9) / 47, 1) })) }
  save(out)
  for (const g of own) console.log(g.id, out[g.id].tables.map((t: any) => t.ret).join(" "), "list", out[g.id].strategy.share, "rows", out[g.id].strategy.rows.length)
} else {
  const { id, job, i } = workerData
  const g = data.games.find((x: any) => x.id === id)
  parentPort!.postMessage(job === "table" ? table(g, g.tables[i].pays) : strategy(g))
}
