// Writes the 12 video poker guides. Run after odds.ts: node content/tools/video-poker/build.ts
// Never edit content/guides/video-poker.html or *-video-poker.html by hand.
import { readFileSync, writeFileSync } from "node:fs"
import { CHOOSE, RANKS, compileGame, parseHand, rowOf } from "./engine.js"

// The template already sets the canonical tag in <head>. The host checks the source file, so the same address is repeated in the body.
const CANONICAL_IN_BODY = true
const DATE = "2027-01-02"

const text = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8")
const inline = (name: string) => text(name).replace(/^export \{.*\};?\n?/m, "").trim()
const engine = inline("./engine.js")
const view = inline("./view.js")
const { suitSvg, bigCard, miniCards, group, payRows } = new Function(`${engine}\n${view}\nreturn { suitSvg, bigCard, miniCards, group, payRows }`)()

const data = JSON.parse(text("./games.json"))
const odds = JSON.parse(text("./odds.json"))
const own = data.games.filter((g: any) => !g.same)
const jacks = own[0]
const byId = (id: string) => data.games.find((g: any) => g.id === id)
const ret = (id: string, i = 0) => `${odds[id].tables[i].ret.toFixed(2)}%`
const oneIn = (n: number) => `1 in ${n >= 100 ? group(Math.round(n)) : n >= 10 ? Math.round(n) : n.toFixed(1)}`
const freq = (id: string, name: string, i = 0) => oneIn(1 / odds[id].tables[i].freq[byId(id).rows.findIndex((r: any) => r[1] === name)])
const cards = (hand: string, deck = 54) => (parseHand(hand, deck) as any).cards as number[]
const value = (list: any[], hand: string) => list.find((h) => h.hand === hand)
const held = (hand: string, mask: number) => (mask ? miniCards(cards(hand).filter((_, i) => (mask >> i) & 1), 31) : "Nothing, draw five")

type Copy = { title: string; sub: string; desc: string; changes: string; near: [string, string][]; faq: [string, string][] }
const H = odds.hands
const hubLink = '<a href="../video-poker/">all 11 video poker games</a>'

const COPY: Record<string, Copy> = {
  jacks: {
    title: "Jacks or Better Video Poker: Free Game and Hold Coach",
    sub: "Play the 9/6 game free: a pair of jacks gets your bet back, and the coach checks every hold.",
    desc: `Play Jacks or Better video poker free with a coach that checks every hold. Full 9/6 pay table, ${ret("jacks")} return, five cut tables to compare. Virtual coins, 18+.`,
    changes: "",
    near: [["bonus", "pays more for four aces and less for flushes"], ["triple", "plays this pay table on three hands at once"]],
    faq: [
      ["What does 9/6 mean in Jacks or Better?", `The coins paid per coin bet for a full house (9) and a flush (6). With perfect play the 9/6 table returns ${ret("jacks")}, and 8/5 returns ${ret("jacks", 3)}.`],
      ["Should I keep a kicker with a high pair?", `No. A pair of jacks alone returns ${value(H.jacks, "Ks Qd Jc Jh 5s").nowValue.toFixed(2)} per coin, and with a king beside it ${value(H.jacks, "Ks Qd Jc Jh 5s").wasValue.toFixed(2)}.`],
      ["Why bet five coins?", "The royal flush pays 250 per coin on bets of 1 to 4 and 800 per coin on a bet of 5. No other hand gets a better rate."],
    ],
  },
  bonus: {
    title: "Bonus Poker Video Poker: Free Game and Hold Coach",
    sub: "Jacks or Better with bigger prizes for four of a kind: 80 per coin for aces, 40 for 2s, 3s and 4s.",
    desc: "Play Bonus Poker video poker free: four aces pay 80 per coin, 2s to 4s pay 40. A coach checks each hold on the 8/5 table. Virtual coins only, for adults 18+.",
    changes: "The flush drops from 6 to 5 and the full house from 9 to 8, so the differences are few and small.",
    near: [["deluxe", "pays 80 for any four of a kind, but only 1 for two pair"], ["aces8", "gives the top four of a kind prize to 8s as well"]],
    faq: [
      ["What is 8/5 Bonus Poker?", `The version that pays 8 per coin for a full house and 5 for a flush. It returns ${ret("bonus")} with perfect play.`],
      ["Is Bonus Poker better than Jacks or Better?", `By return, no: ${ret("bonus")} on 8/5 Bonus Poker against ${ret("jacks")} on 9/6 Jacks or Better. It does beat 8/5 Jacks or Better, which returns ${ret("jacks", 3)}.`],
      ["How often do four aces come?", `About ${freq("bonus", "Four aces")} hands with perfect play on this table.`],
    ],
  },
  deluxe: {
    title: "Bonus Poker Deluxe Video Poker: Free Game and Hold Coach",
    sub: "Any four of a kind pays 80 per coin. Two pair pays only 1, and that changes which draws are worth it.",
    desc: "Play Bonus Poker Deluxe video poker free: every four of a kind pays 80 per coin and two pair pays 1. A coach checks each hold. Virtual coins only, 18+.",
    changes: "Two pair pays 1 instead of 2, which makes pairs weaker and straights worth a second look.",
    near: [["bonus", "keeps two pair at 2 and sorts four of a kind by rank"], ["double", "raises the full house, flush and straight"]],
    faq: [
      ["What is the difference between Bonus Poker and Bonus Poker Deluxe?", "Deluxe pays the same 80 per coin for every four of a kind, where Bonus Poker pays 80, 40 or 25 by rank. In exchange two pair pays 1 instead of 2."],
      ["Should I still hold two pair when it pays only 1?", `Yes. Two pair returns about ${odds.deluxe.strategy.rows.find((r: any) => r.hold === "Two pair").value.toFixed(2)} per coin here because the draw can make a full house.`],
      ["Which Bonus Poker Deluxe pay table is best?", `9/6 returns ${ret("deluxe")}, 8/6 returns ${ret("deluxe", 1)} and 8/5 returns ${ret("deluxe", 2)}. Look at the full house and flush lines.`],
    ],
  },
  double: {
    title: "Double Bonus Video Poker: Free Game and Hold Coach",
    sub: "The 10/7 table: 160 per coin for four aces, 10 for a full house, 7 for a flush and 5 for a straight.",
    desc: `Play Double Bonus video poker free on the 10/7 table: ${ret("double")} return with perfect play, 160 per coin for four aces and a coach for every hold. 18+.`,
    changes: "Straights pay 5 and flushes 7. Draws you would throw away in Jacks or Better are often the best hold here.",
    near: [["ddb", "adds a kicker prize on top of four aces"], ["deluxe", "pays one flat prize for four of a kind"]],
    faq: [
      ["What does 10/7 Double Bonus mean?", `A full house pays 10 per coin and a flush 7. This table returns ${ret("double")} with perfect play, a long-run average at five coins that leaves no room for mistakes.`],
      ["Do you break a full house with three aces?", "With aces over 9s, yes, by a hair: three aces alone return 10.11 per coin and the full house pays 10."],
      ["Why is the strategy list so long?", `Flushes and straights pay more, so more weak draws are worth keeping. The ${odds.double.strategy.rows.length} lines above still miss a small share of deals.`],
    ],
  },
  ddb: {
    title: "Double Double Bonus Video Poker: Free Game, Hold Coach",
    sub: "Four aces with a 2, 3 or 4 beside them pay 400 per coin. Learn when that kicker is worth a hold.",
    desc: "Play Double Double Bonus video poker free: four aces with a 2, 3 or 4 pay 400 per coin. A coach shows when to hold the kicker. Virtual coins only, 18+.",
    changes: "Two pair pays 1 and aces pay a lot, so a pair of aces gains on almost everything.",
    near: [["tdb", "doubles the kicker prizes, and then the kicker is worth holding"], ["double", "has no kicker and pays more for straights and flushes"]],
    faq: [
      ["What is a kicker in Double Double Bonus?", "The fifth card beside four of a kind. Four aces with a 2, 3 or 4 pay 400 per coin instead of 160. Four 2s, 3s or 4s with an ace, 2, 3 or 4 pay 160 instead of 80."],
      ["Do you hold the kicker with three aces?", "No. With an ace, ace, ace, 3 and 9, three aces alone return 12.49 per coin and three aces with the 3 return 11.83. Hold the kicker only when all four aces are there."],
      ["What does 9/6 Double Double Bonus return?", `${ret("ddb")} with perfect play at five coins.`],
    ],
  },
  tdb: {
    title: "Triple Double Bonus Video Poker: Free Game, Hold Coach",
    sub: "Four aces with a 2, 3 or 4 pay 800 per coin, as much as a royal flush. Three of a kind pays only 2.",
    desc: "Play Triple Double Bonus video poker free: four aces with a 2, 3 or 4 pay 800 per coin, like a royal flush. A coach checks every hold. Virtual coins, 18+.",
    changes: "The kicker prizes are big enough to hold a kicker with three of a kind, which no other game here asks for.",
    near: [["ddb", "has smaller kicker prizes and pays 3 for three of a kind"], ["double", "pays four aces without any kicker rule"]],
    faq: [
      ["What is the difference between Double Double and Triple Double Bonus?", "Triple Double pays 800 instead of 400 for four aces with a kicker, and 400 instead of 160 for four 2s, 3s or 4s with one. Three of a kind drops from 3 to 2."],
      ["When do you hold the kicker?", "With three aces and a 2, 3 or 4, or with three 2s, 3s or 4s and an ace, 2, 3 or 4. Three aces with a 3 return 19.43 per coin, three aces alone 15.66."],
      ["How much does a cut pay table cost?", `9/7 returns ${ret("tdb")}, 9/6 returns ${ret("tdb", 1)} and 8/5 returns ${ret("tdb", 2)}.`],
    ],
  },
  aces8: {
    title: "Aces and Eights Video Poker: Free Game and Hold Coach",
    sub: "Four aces or four 8s pay 80 per coin, four 7s pay 50 and any other four of a kind pays 25.",
    desc: "Play Aces and Eights video poker free: four aces or 8s pay 80 per coin and four 7s pay 50. A coach checks each hold on this table. Virtual coins only, 18+.",
    changes: "The flush and full house pay one less. Pairs of 8s gain a little, and nearly everything else stays as you know it.",
    near: [["bonus", "pays extra for 2s, 3s and 4s instead of 7s and 8s"], ["jacks", "pays 25 for every four of a kind and more for a flush"]],
    faq: [
      ["Which hands pay more in Aces and Eights?", "Four aces and four 8s pay 80 per coin, and four 7s pay 50. The 8/5 full house and flush pay for that."],
      ["Is a pair of 8s worth more than other low pairs?", `Yes. It returns 0.97 per coin, where a low pair in Jacks or Better returns ${odds.jacks.strategy.rows.find((r: any) => r.hold.startsWith("Low pair")).value.toFixed(2)}.`],
      ["What does Aces and Eights return?", `${ret("aces8")} with perfect play at five coins.`],
    ],
  },
  deuces: {
    title: "Deuces Wild Video Poker: Free Game and Hold Coach",
    sub: "All four 2s are wild and the lowest win is three of a kind. Full pay and Not So Ugly Ducks tables.",
    desc: `Play Deuces Wild video poker free with full pay (${ret("deuces")}) and Not So Ugly Ducks tables. 2s are wild, a coach checks every hold. Virtual coins, 18+.`,
    changes: "High cards and pairs of jacks are worth nothing on their own, because no single pair pays.",
    near: [["joker", "has one wild card and pays a pair of kings"], ["djoker", "has two jokers and pays from two pair"]],
    faq: [
      ["What is Not So Ugly Ducks?", `A Deuces Wild pay table that pays 4 for four of a kind and a full house, 3 for a flush, 10 for a straight flush and 16 for five of a kind. It returns ${ret("deuces", 1)}, against ${ret("deuces")} for full pay.`],
      ["Should I ever throw away a deuce?", "No. Every deuce stays in every best hold. The only question is which cards to keep beside it."],
      ["How often do you get four deuces?", `About ${freq("deuces", "Four deuces")} hands with perfect play on the full pay table. They pay 200 per coin.`],
    ],
  },
  joker: {
    title: "Joker Poker Video Poker: Free Game and Hold Coach",
    sub: "A 53-card deck with one wild joker. Kings or better pay, and five of a kind pays 200 per coin.",
    desc: `Play Joker Poker video poker free: 53 cards, one wild joker, kings or better and a ${ret("joker")} return with perfect play. A coach checks every hold. 18+.`,
    changes: "Queens and jacks no longer pay, so only aces and kings count as high cards.",
    near: [["djoker", "adds a second joker and drops the paying pair"], ["deuces", "makes four cards wild instead of one"]],
    faq: [
      ["What pair pays in Joker Poker?", "Kings or aces on this table. A joker with a king or an ace counts as the pair."],
      ["How often are you dealt the joker?", "In 5 of 53 deals, which is 9.4%. Each replacement card adds another chance."],
      ["Does a royal flush with a joker pay the top prize?", "No. A royal with a joker pays 100 per coin. The natural royal pays 800 per coin at five coins."],
    ],
  },
  djoker: {
    title: "Double Joker Video Poker: Free Game and Hold Coach",
    sub: "Two wild jokers in a 54-card deck. No single pair pays: wins start at two pair.",
    desc: `Play Double Joker video poker free: 54 cards, two wild jokers, wins from two pair and a ${ret("djoker")} return with perfect play. A coach checks holds. 18+.`,
    changes: "No pair pays by itself. A lone ace, king, queen or jack goes, and suited low cards beat them.",
    near: [["joker", "has one joker and pays kings or better"], ["deuces", "has four wild cards and starts at three of a kind"]],
    faq: [
      ["How often are you dealt a joker?", `At least one in ${(100 * (1 - CHOOSE[5][52] / CHOOSE[5][54])).toFixed(1)}% of deals.`],
      ["What is the lowest winning hand?", "Two pair, which pays your bet back. With a joker and any pair you already have three of a kind."],
      ["What does Double Joker return?", `${ret("djoker")} with perfect play at five coins on this table.`],
    ],
  },
  triple: {
    title: "Triple Play Video Poker: Free Game and Hold Coach",
    sub: "One deal, one choice of holds, three hands. Each hand then draws from its own deck. Switch up to 100 hands.",
    desc: "Play Triple Play video poker free: one deal, three hands, each drawn from its own deck. Switch to 5, 10 or 100 hands and get every hold checked. 18+.",
    changes: "",
    near: [["jacks", "is the same pay table on a single hand"], ["ddb", "swings harder, and the Hands menu runs it on three hands too"]],
    faq: [
      ["How does Triple Play video poker work?", "You get five cards and choose what to hold once. The held cards are copied to all three hands, and each hand draws its missing cards from its own deck."],
      ["Does playing three hands change the odds?", `No. The return stays ${ret("jacks")} on the 9/6 table. Three hands share the same dealt cards, so a good or bad deal counts three times.`],
      ["Can I play 100 hands for free?", "Yes. Choose 100 in the Hands menu. A bet of five coins then costs 500 virtual coins a deal, and refills are free."],
    ],
  },
}

const symbols = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
  <symbol id="vp-s" viewBox="0 0 32 32"><path d="M16 2C12 9 3 13 3 20a6.500 6.500 0 0 0 11 4.700C13.800 27 12.500 29 10.500 30h11C19.500 29 18.200 27 18 24.700A6.500 6.500 0 0 0 29 20C29 13 20 9 16 2z"/></symbol>
  <symbol id="vp-h" viewBox="0 0 32 32"><path d="M16 29C8 22 3 17.500 3 11a7 7 0 0 1 13-3.600A7 7 0 0 1 29 11c0 6.500-5 11-13 18z"/></symbol>
  <symbol id="vp-d" viewBox="0 0 32 32"><path d="M16 2l10 14-10 14L6 16z"/></symbol>
  <symbol id="vp-c" viewBox="0 0 32 32"><path d="M16 3a6.500 6.500 0 0 0-5.700 9.600A6.500 6.500 0 1 0 14 23.400C13.800 26 12.500 29 10.500 30h11c-2-1-3.300-4-3.500-6.600a6.500 6.500 0 1 0 3.700-10.800A6.500 6.500 0 0 0 16 3z"/></symbol>
  <symbol id="vp-j" viewBox="0 0 32 32"><path d="M16 2l4 9.500L30 12l-7.700 6.500L25 29l-9-5.700L7 29l2.700-10.500L2 12l10-.5z"/></symbol>
</svg>`

const player = (g: any, opening: string) => {
  const rules = g.same ? byId(g.same) : g
  const t = rules.tables[0]
  const hand = cards(opening, rules.deck)
  const spec = compileGame(rules)
  const row = rowOf(spec, hand[0], hand[1], hand[2], hand[3], hand[4])
  const hands = g.hands ?? 1
  const wild = (c: number) => c > 51 || (rules.deuces && c < 4)
  const coins = hands > 1 ? `${5 * hands} coins a deal` : ""
  const payload = { royalShort: data.royalShort, games: data.games.map((x: any) => (x.same ? x : { ...x, tables: x.tables.map((y: any, i: number) => ({ ...y, ret: odds[x.id].tables[i].ret })) })) }
  return `${symbols}
<div class="vp-wide" id="vp" data-game="${g.id}" data-hands="${hands}" data-opening="${opening}">
  <div class="vp-picks" role="group" aria-label="Choose a game">
    ${data.games.map((x: any) => `<button type="button" data-pick="${x.id}" aria-pressed="${x.id === g.id}">${x.name}</button>`).join("\n    ")}
  </div>
  <div class="vp-floor">
    <div class="vp-cab">
      <table class="vp-pays" data-vp="pays"><caption class="vp-sr">${g.name} pay table</caption>${payRows(rules.rows, t.pays, data.royalShort, 5, row ? { [row]: 1 } : {})}</table>
      <div class="vp-edit" data-vp="edit" hidden>
        <div class="vp-fields" data-vp="fields"></div>
        <p class="vp-err" data-vp="editErr" role="alert"></p>
        <p class="vp-row"><button type="button" class="vp-btn vp-solid" data-vp="calc">Calculate return</button><button type="button" class="vp-btn" data-vp="resetTable">Reset table</button><progress data-vp="bar" max="1" value="0" hidden aria-label="Calculating"></progress><output data-vp="calcOut"></output></p>
      </div>
      <div class="vp-tools"><label>Pay table <select data-vp="table">${rules.tables.map((x: any, i: number) => `<option value="${i}">${x.name} (${odds[rules.id].tables[i].ret.toFixed(2)}%)</option>`).join("")}</select></label><button type="button" class="vp-btn" data-vp="editBtn">Edit pay table</button><output data-vp="ret">${ret(rules.id)} return with perfect play at 5 coins</output></div>
      <div class="vp-extra" data-vp="extra" data-n="${hands}"${hands > 1 ? "" : " hidden"}>${Array.from({ length: hands - 1 }, () => `<div class="vp-line">${miniCards([-1, -1, -1, -1, -1], 31)}</div>`).join("")}</div>
      <div class="vp-cards" data-vp="cards" role="group" aria-label="Your cards">${hand.map((c, i) => bigCard(c, i, false, wild(c), false)).join("")}</div>
      <p class="vp-msg" data-vp="msg" role="status" aria-live="polite">Opening hand${row ? `: ${rules.rows[row - 1][1].toLowerCase()} already` : ""}. Tap the cards to hold, then draw.</p>
      <div class="vp-refill" data-vp="refill" hidden><button type="button" class="vp-btn vp-solid" data-vp="refill">Get 5,000 free coins</button></div>
      <div class="vp-controls">
        <div class="vp-coins"><span>Coins</span><output data-vp="coins">5,000</output></div>
        <div class="vp-bet"><span>Bet per hand</span><div class="vp-seg" role="group" aria-label="Bet per hand">${[1, 2, 3, 4, 5].map((b) => `<button type="button" data-bet="${b}" aria-pressed="${b === 5}">${b}</button>`).join("")}</div></div>
        <label class="vp-bet"><span>Hands</span><select data-vp="hands">${[1, 3, 5, 10, 100].map((n) => `<option${n === hands ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <button type="button" class="vp-go" data-vp="go">Draw</button>
      </div>
      <div class="vp-more"><label><input type="checkbox" data-vp="fast"> Fast</label><button type="button" class="vp-btn" data-vp="best">Show best hold</button><button type="button" class="vp-btn" data-vp="full" hidden>Full screen</button><span data-vp="cost">${coins}</span><span class="vp-keys">Keys: 1 to 5 hold, Enter draws</span></div>
    </div>
    <div class="vp-side">
      <div class="vp-head"><h2>Coach</h2><div class="vp-seg" role="group" aria-label="When the coach checks your hold"><button type="button" data-mode="after" aria-pressed="true">After draw</button><button type="button" data-mode="before" aria-pressed="false">Before draw</button><button type="button" data-mode="off" aria-pressed="false">Off</button></div></div>
      <div class="vp-coach" data-vp="coach" aria-live="polite"><p>Hold, then draw. The coach compares your hold with all 32.</p></div>
      <h3>Your score: <span data-vp="scoreName">${g.name}</span></h3>
      <dl class="vp-score"><dt>Hands played</dt><dd data-vp="played">0</dd><dt>Right holds</dt><dd data-vp="right">–</dd><dt>Coins lost to mistakes</dt><dd data-vp="lost">0.00</dd></dl>
      <p class="vp-row"><button type="button" class="vp-btn" data-vp="resetScore">Reset score</button></p>
      <h3><label for="vp-try">Try a hand</label></h3>
      <form class="vp-try" data-vp="try"><input type="text" id="vp-try" data-vp="tryText" placeholder="As Kh 10d Jc 7s" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="120"><button type="submit" class="vp-btn">Deal it</button></form>
      <p class="vp-err" data-vp="tryErr" role="alert"></p>
      <div data-vp="mistakes" hidden><h3>Your mistakes</h3><ol class="vp-list" data-vp="list"></ol></div>
    </div>
  </div>
  <p class="vp-foot">Virtual coins only, no real-money gambling, for adults 18+.</p>
</div>
<script type="application/json" id="vp-data">${JSON.stringify(payload)}</script>
<script id="vp-engine">
${engine}
</script>
<script>
${view}
${text("./player.js").trim()}
</script>`
}

const site = JSON.parse(text("../../../site.json"))

const product = `<section class="vp-product">
  <div class="watch tilt" style="max-width:220px;margin:0 auto 1.6rem">
    <img src="${site.baseUrl}/shots/en/02-wild-diamonds.webp" alt="A 3×3 slot on a watch: diamond, wild crown, diamond across the top row pays 175 coins" width="422" height="514" loading="lazy">
  </div>
  <h2>Got a watch? Play slots on your wrist</h2>
  <p>88 Blessings is a 3×3 slot you spin with the Digital Crown on Apple Watch. Lucky Crown puts 3 reels and 5 paylines on Wear OS watches. On the watch you play slots, not video poker: free to download, no ads, no phone needed nearby.</p>
  <p class="stores">
    <a class="btn" href="{{appstore}}" rel="noopener">&#63743; 88 Blessings for Apple Watch</a>
    <a class="btn btn-ghost" href="{{googleplay}}" rel="noopener"><svg class="play-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3l13 9-13 9V3zm14.7 6.6L21 12l-2.3 2.4L16 12l2.7-2.4z"/></svg> Lucky Crown for Wear OS</a>
  </p>
</section>`

const faq = (list: [string, string][]) =>
  `<section class="faq">\n${list.map(([q, a]) => `  <details><summary>${q}</summary><p>${a}</p></details>`).join("\n")}\n</section>`

const example = (h: any, was: string, now: string) => `<article class="vp-ex">
${h.title ? `  <h3>${h.title}</h3>\n` : ""}  <p style="margin:0 0 0.8rem">${miniCards(cards(h.hand), 31)}</p>
  <dl><div><dt>${was}</dt><dd>${held(h.hand, h.was)} ${h.wasValue.toFixed(2)}</dd></div><div class="vp-win"><dt>${now}</dt><dd>${held(h.hand, h.now)} ${h.nowValue.toFixed(2)}</dd></div></dl>
  <p>${h.why}</p>
</article>`

const strategySection = (g: any) => {
  const s = odds[g.id].strategy
  const wilds = g.deuces || g.deck > 52
  const kicker = g.rows.some((r: any) => r[3])
  const notes = [
    "Start at the top and hold the first line your five cards fit. If two holds fit the same line, keep the higher cards.",
    wilds ? "" : `A royal flush, a straight flush and four of a kind always stay${kicker ? ", together with a kicker that pays" : ""}, so the list starts below them.`,
    g.minPair === "K" ? "High cards are aces and kings." : g.minPair ? "High cards are jacks to aces." : "",
    "“3 ways” means the cards fit three different straights or straight flushes.",
  ]
  return `<h2>${g.name} strategy: the right holds in order</h2>
<p>${notes.filter(Boolean).join(" ")}</p>
<p>This list picks the best hold on ${s.share.toFixed(1)}% of deals and returns ${s.ret.toFixed(2)}%. Perfect play returns ${ret(g.id)}.</p>
<div class="vp-scroll"><table class="vp-num vp-list2"><thead><tr><th scope="col">Hold</th><th scope="col">Comes up</th><th scope="col">Returns per coin</th></tr></thead><tbody>
${s.rows.map((r: any) => `<tr><td>${r.mask ? miniCards(cards(r.hand).filter((_, i) => (r.mask >> i) & 1), 31) : ""}<span>${r.hold}</span></td><td>${oneIn(r.every)}</td><td>${r.value.toFixed(2)}</td></tr>`).join("\n")}
</tbody></table></div>`
}

const tablesSection = (g: any) => {
  const o = odds[g.id].tables
  const differ = g.rows.map((_: any, i: number) => i).filter((i: number) => g.tables.some((t: any) => t.pays[i] !== g.tables[0].pays[i]))
  const compare = g.tables.length < 2 ? "" : `<div class="vp-scroll"><table class="vp-num"><thead><tr><th scope="col">Pay table</th>${differ.map((i: number) => `<th scope="col">${g.rows[i][1]}</th>`).join("")}<th scope="col">Return</th></tr></thead><tbody>
${g.tables.map((t: any, k: number) => `<tr><td>${t.name}</td>${differ.map((i: number) => `<td>${t.pays[i]}</td>`).join("")}<td>${o[k].ret.toFixed(2)}%</td></tr>`).join("\n")}
</tbody></table></div>\n`
  const coin = g.tables[0].pays
  const win = o[0].freq.reduce((a: number, b: number) => a + b, 0)
  return `<h2>Pay tables and returns</h2>
<p>Returns are with perfect play at five coins. ${g.tables.length > 1 ? "To check a machine with other numbers, type them in with Edit pay table and press Calculate return." : `This table returns ${ret(g.id)}. Machines with other numbers return something else: type them in with Edit pay table and press Calculate return.`}</p>
${compare}<p>${g.tables.length > 1 ? `On the ${g.tables[0].name.toLowerCase()} table` : "Here"} ${(win * 100).toFixed(1)}% of hands win something. This is where the return comes from:</p>
<div class="vp-scroll"><table class="vp-num"><thead><tr><th scope="col">Final hand</th><th scope="col">Pays</th><th scope="col">How often</th><th scope="col">Share of return</th></tr></thead><tbody>
${g.rows.map((r: any, i: number) => `<tr><td>${r[1]}</td><td>${coin[i]}</td><td>${oneIn(1 / o[0].freq[i])}</td><td>${((10000 * o[0].freq[i] * coin[i]) / o[0].ret).toFixed(1)}%</td></tr>`).join("\n")}
</tbody></table></div>`
}

const page = (slug: string, title: string, description: string, body: string) => {
  const html = `<!--
title: ${title}
description: ${description}
date: ${DATE}
-->
${CANONICAL_IN_BODY ? `<link rel="canonical" href="https://luckycrown.vip/guides/${slug}/">\n` : ""}${body}
`
  if (title.length > 60) throw new Error(`${slug}: title is ${title.length} characters`)
  if (description.length < 120 || description.length > 160) throw new Error(`${slug}: description is ${description.length} characters`)
  if (html.includes("\u2014")) throw new Error(`${slug}: em dash`)
  if (/undefined|NaN|Infinity(?!\w)/.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) throw new Error(`${slug}: a value is missing`)
  writeFileSync(new URL(`../../guides/${slug}.html`, import.meta.url), html)
}

const style = `<style>\n${text("./player.css").trim()}\n</style>`
const names = (g: any) => `${g.name} Video Poker`

for (const g of data.games) {
  const c = COPY[g.id]
  const near = c.near.map(([id, why]) => `<a href="../${byId(id).slug}/">${byId(id).name}</a> ${why}`)
  const parts = [`<h1>${names(g)}</h1>`, `<p class="sub">${c.sub}</p>`, style, player(g, g.opening), product, '<div class="vp-play">']
  if (g.same) {
    const t = odds.triple.hands
    parts.push(
      "<h2>Why the hold stays the same on three hands</h2>",
      `<p>Every hand draws from its own full set of 47 unseen cards, so each one has the same average return for the same hold. What is best for one hand is best for 3, 10 or 100. The <a href="../${jacks.slug}/">Jacks or Better strategy list</a> works here line by line.</p>`,
      "<p>What changes is the spread. One good deal is copied three times, and so is one bad deal. You also bet three times as much: 15 coins a deal at five coins a hand.</p>",
      "<h2>Chance of a flush from four to a flush</h2>",
      `<p style="margin-bottom:0.8rem">${miniCards(cards(g.opening), 15)}</p>`,
      "<p>Hold the four diamonds. Nine of the 47 unseen cards complete the flush, on every hand separately.</p>",
      `<table class="vp-num"><thead><tr><th scope="col">Hands</th><th scope="col">At least one flush</th><th scope="col">Flushes on average</th></tr></thead><tbody>\n${t.map((x: any) => `<tr><td>${x.n}</td><td>${x.n === 100 ? "over 99.9%" : `${x.flush.toFixed(1)}%`}</td><td>${x.expected.toFixed(1)}</td></tr>`).join("\n")}\n</tbody></table>`,
      "<h2>Three hands on other games and pay tables</h2>",
      `<p>The Hands menu works with every game in the player, so you can run three hands of any of them. On Jacks or Better the pay table decides the return, whatever the number of hands.</p>`,
      `<table class="vp-num"><thead><tr><th scope="col">Pay table</th><th scope="col">Full house</th><th scope="col">Flush</th><th scope="col">Return</th></tr></thead><tbody>\n${jacks.tables.map((x: any, i: number) => `<tr><td>${x.name}</td><td>${x.pays[3]}</td><td>${x.pays[4]}</td><td>${ret("jacks", i)}</td></tr>`).join("\n")}\n</tbody></table>`,
    )
  } else {
    parts.push(strategySection(g))
    if (g.id === "jacks") parts.push("<h2>Four common Jacks or Better mistakes</h2>", "<p>The number beside each hold is its average return per coin bet.</p>", ...H.jacks.map((h: any) => example(h, "Tempting", "Best hold")))
    else parts.push("<h2>Hands that change from Jacks or Better</h2>", `<p>${c.changes} The number beside each hold is its average return per coin in ${g.name}.</p>`, ...H[g.id].map((h: any) => example(h, h.wrong ? "Without the kicker" : "Jacks or Better hold", `${g.name} hold`)))
    parts.push(tablesSection(g))
  }
  parts.push(
    `<h2>${g.name} questions</h2>`, faq(c.faq),
    "<h2>Play another game</h2>",
    `<p>${near[0]}. ${near[1]}. Compare returns and royal flush odds of ${hubLink}.</p>`,
    "</div>",
  )
  page(g.slug, c.title, c.desc, parts.join("\n"))
}

const hubRows = data.games.map((g: any) => {
  const r = g.same ? byId(g.same) : g
  const quads = r.rows.flatMap((x: any, i: number) => (x[0] === "quads" ? [r.tables[0].pays[i]] : []))
  const low = Math.min(...quads), high = Math.max(...quads)
  const cells: [string, string][] = [
    ["Deck", g.same ? "52 per hand" : `${r.deck} cards`],
    ["Wild cards", r.deuces ? "Four 2s" : r.deck === 54 ? "Two jokers" : r.deck === 53 ? "One joker" : "None"],
    ["Lowest win", r.rows.at(-1)[1]],
    ["Four of a kind pays", low === high ? `${low}` : `${low} to ${high}`],
    ["Return", `${ret(r.id)}${r.tables.length > 1 || /^\d/.test(r.tables[0].name) ? ` (${r.tables[0].name.toLowerCase()})` : ""}`],
    ["Royal flush", oneIn(odds[r.id].tables[0].royal)],
  ]
  return { g, cells }
})

page(
  "video-poker",
  "Free Video Poker: Play Online With a Strategy Coach",
  "Play free video poker online with virtual coins: 11 games, full pay tables and a coach that checks every hold. No sign-up, no ads, for adults 18+.",
  [
    "<h1>Free Video Poker</h1>",
    '<p class="sub">Eleven games, free coins without limit, and a coach that tells you when another hold was better and what it cost.</p>',
    style,
    player(jacks, "Ah Kh Qh Jh 3h"),
    product,
    '<div class="vp-play">',
    `<section class="vp-hub"><h2>Video poker games compared</h2>
<p>Returns and royal flush odds are for perfect play at five coins on the pay table each game opens with.</p>
<table><thead><tr><th scope="col">Game</th>${hubRows[0].cells.map(([k]: any) => `<th scope="col">${k}</th>`).join("")}</tr></thead><tbody>
${hubRows.map(({ g, cells }: any) => `<tr><td><a href="../${g.slug}/">${g.name}</a></td>${cells.map(([k, v]: any) => `<td data-label="${k}">${v}</td>`).join("")}</tr>`).join("\n")}
</tbody></table></section>`,
    "<h2>How to play video poker</h2>",
    `<ol style="margin:0 0 1rem 1.2rem">
<li>Bet one to five coins. Five is the only bet that pays the full royal flush prize.</li>
<li>Look at your five cards and tap the ones to keep. You can keep all five or none.</li>
<li>Press Draw. The other cards are replaced from the same deck.</li>
<li>The final hand is paid by the table above the cards. There is no dealer to beat.</li>
</ol>`,
    "<h2>Video poker strategy in five holds</h2>",
    "<p>These are for Jacks or Better. The number beside each hold is its average return per coin bet, also called expected value or EV: what it pays over every possible draw.</p>",
    ...H.hub.map((h: any) => example(h, "Tempting", "Best hold")),
    `<p>The <a href="../${jacks.slug}/">full Jacks or Better list</a> puts every hold in order. Each game above has its own list.</p>`,
    "<h2>Video poker questions</h2>",
    faq([
      ["How often does a video poker machine hit a royal flush?", `About once in ${group(odds.jacks.tables[0].royal)} hands on 9/6 Jacks or Better with perfect play. Every deal starts from a fresh shuffle here, so a long wait does not make one due.`],
      ["Is video poker better odds than slots?", `You can check video poker. The cards come from a known deck, so the pay table gives the return: ${ret("jacks")} for 9/6 Jacks or Better with perfect play, ${ret("jacks", 5)} for 6/5. A slot does not show its reel odds. The <a href="../slot-machine-odds-calculator/">slot machine odds calculator</a> shows what you would need to know.`],
      ["Can I win real money here?", 'No. The coins are virtual, cost nothing and cannot be cashed out. More on that in <a href="../slots-without-real-money/">slot games without real money</a>.'],
      ["Does it work offline?", "Once the page is open you can keep playing without a connection. Loading it again needs the internet."],
      ["Are the cards random?", "Yes. After the opening hand every card is drawn with your browser’s cryptographic random number generator from a full deck."],
    ]),
    "</div>",
  ].join("\n"),
)
console.log(`Wrote ${data.games.length + 1} video poker guides`)
