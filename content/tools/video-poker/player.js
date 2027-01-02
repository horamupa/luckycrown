(() => {
  const root = document.getElementById("vp");
  if (!root) return;
  const DATA = JSON.parse(document.getElementById("vp-data").textContent);
  const $ = (k) => root.querySelector('[data-vp="' + k + '"]');
  const KEY = "videoPoker", START = 5000, HANDS = [1, 3, 5, 10, 100];
  const games = DATA.games.map((g) => (g.same ? { ...DATA.games.find((x) => x.id === g.same), ...g } : g));
  const byId = (id) => games.find((g) => g.id === id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");

  // ---- saved state ----
  const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const goodTable = (g, t) => t && Array.isArray(t.pays) && t.pays.length === g.rows.length && t.pays.every((v) => isInt(v, 0, 10000)) && isInt(t.short, 0, 10000);
  const load = () => {
    const s = { coins: START, bet: 5, mode: "after", fast: false, table: {}, own: {}, score: {}, mistakes: [] };
    let old = null;
    try { old = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* storage is off or broken */ }
    if (!old || typeof old !== "object") return s;
    if (isInt(old.coins, 0, 1e12)) s.coins = old.coins;
    if (isInt(old.bet, 1, 5)) s.bet = old.bet;
    if (["after", "before", "off"].includes(old.mode)) s.mode = old.mode;
    s.fast = old.fast === true;
    for (const g of games) {
      const own = old.own && old.own[g.id], t = old.table && old.table[g.id], sc = old.score && old.score[g.id];
      if (goodTable(g, own)) s.own[g.id] = own;
      if (t === "own" ? s.own[g.id] : isInt(t, 0, g.tables.length - 1)) s.table[g.id] = t;
      if (sc && isInt(sc.n, 0, 1e9) && isInt(sc.right, 0, sc.n) && sc.lost >= 0) s.score[g.id] = sc;
    }
    if (Array.isArray(old.mistakes)) s.mistakes = old.mistakes.filter((m) => m && byId(m.g) && goodTable(byId(m.g), m) && isInt(m.bet, 1, 5) && isInt(m.hold, 0, 31) && m.cost >= 0 &&
      Array.isArray(m.cards) && m.cards.length === 5 && new Set(m.cards).size === 5 && m.cards.every((c) => isInt(c, 0, byId(m.g).deck - 1))).slice(0, 50);
    return s;
  };
  const S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage is off */ } };

  // ---- this hand ----
  // kind: opening (paid on Draw), deal (paid on Deal), own and replay (practice, no coins)
  const V = { game: byId(root.dataset.game), hands: Number(root.dataset.hands), phase: "dealt", kind: "opening", cards: [], held: 0, finals: [], paid: 0, judged: false, helped: false, override: null, replay: null, editing: false, seen: {} };

  const baseTable = () => {
    const t = S.table[V.game.id];
    return t === "own" ? S.own[V.game.id] : { pays: V.game.tables[t || 0].pays, short: DATA.royalShort };
  };
  const table = () => V.override || baseTable();
  const coin = (t = table(), bet = S.bet) => coinPays(t.pays, t.short, bet);
  const cost = () => S.bet * V.hands;
  const practice = () => V.kind === "own" || V.kind === "replay";

  // ---- counting all 32 holds, off the main thread when the browser allows ----
  const engineText = document.getElementById("vp-engine").textContent;
  const spawn = (body) => {
    const url = URL.createObjectURL(new Blob([engineText + "\n" + body], { type: "text/javascript" }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    return w;
  };
  let worker = null, ticket = 0, analysis = Promise.resolve(null);
  const waiting = new Map();
  const startWorker = () => {
    try {
      worker = spawn("onmessage = (e) => postMessage({ id: e.data.id, counts: analyse(compileGame(e.data.game), e.data.cards) });");
      worker.onmessage = (e) => { const ok = waiting.get(e.data.id); waiting.delete(e.data.id); if (ok) ok.done(e.data.counts); };
      worker.onerror = (e) => {
        e.preventDefault();
        worker = null;
        $("calc").hidden = true;
        for (const job of waiting.values()) slowCount(job.game, job.cards).then(job.done);
        waiting.clear();
      };
    } catch (e) { worker = null; $("calc").hidden = true; }
  };
  const slowCount = (game, cards) => new Promise((done) => {
    const s = compileGame(game), out = [];
    const step = () => {
      const row = new Array(s.rows + 1).fill(0);
      countHold(s, cards, out.length, row);
      out.push(row);
      if (out.length < 32) setTimeout(step, 0); else done(out);
    };
    setTimeout(step, 30);
  });
  const count = (game, cards) => {
    const rules = { deck: game.deck, deuces: game.deuces, minPair: game.minPair, rows: game.rows };
    if (!worker) return slowCount(rules, cards);
    return new Promise((done) => { const id = ++ticket; waiting.set(id, { done, game: rules, cards }); worker.postMessage({ id, game: rules, cards }); });
  };

  // ---- dealing ----
  const pick = (n) => {
    const box = new Uint32Array(1), limit = Math.floor(4294967296 / n) * n;
    do crypto.getRandomValues(box); while (box[0] >= limit);
    return box[0] % n;
  };
  const drawFrom = (pool, n) => {
    const deck = pool.slice(), out = [];
    for (let i = 0; i < n; i++) out.push(deck.splice(pick(deck.length), 1)[0]);
    return out;
  };
  const fullDeck = () => Array.from({ length: V.game.deck }, (_, i) => i);

  const setHand = (kind, cards) => {
    Object.assign(V, { kind, cards, held: 0, finals: [], phase: "dealt", paid: 0, judged: false, warned: false, helped: false, serial: (V.serial || 0) + 1 });
    if (kind !== "replay") { V.override = null; V.replay = null; }
    analysis = count(V.game, cards);
  };
  const broke = () => {
    if (S.coins >= cost()) return false;
    say("You need " + group(cost()) + " coins for this bet. Take a free refill.");
    $("refill").hidden = false;
    return true;
  };
  const deal = () => {
    if (broke()) return;
    setHand("deal", drawFrom(fullDeck(), 5));
    V.paid = cost();
    S.coins -= V.paid;
    save();
    paint(true);
    coachIdle();
  };
  const giveBack = () => { if (V.phase === "dealt" && V.paid) { S.coins += V.paid; V.paid = 0; } };

  const judge = (counts, held) => {
    const r = rate(counts, coin());
    return { r, held, counts, right: r.best.includes(held), loss: Math.max(0, r.top - r.ev[held]), coin: coin(), cards: V.cards };
  };
  const record = (j) => {
    V.judged = true;
    if (V.helped) return;
    if (V.kind === "replay") {
      if (j.right) V.replay.fixed = true;
    } else {
      const s = S.score[V.game.id] || (S.score[V.game.id] = { n: 0, right: 0, lost: 0 });
      s.n++;
      if (j.right) s.right++;
      else {
        s.lost += j.loss * cost();
        const t = table();
        S.mistakes.unshift({ g: V.game.id, pays: t.pays, short: t.short, bet: S.bet, cards: V.cards, hold: j.held, cost: j.loss, fixed: false });
        S.mistakes.length = Math.min(S.mistakes.length, 50);
      }
    }
    save();
    paintScore();
  };

  let busy = false;
  const draw = async () => {
    if (busy || V.phase !== "dealt") return;
    if (!practice() && !V.paid && broke()) return;
    const gate = (V.kind === "replay" && !V.helped) || (S.mode === "before" && !V.judged && !V.helped);
    if (gate) {
      busy = true;
      say("Checking your hold");
      const serial = V.serial, counts = await analysis;
      busy = false;
      if (serial !== V.serial) return;
      const j = judge(counts, V.held);
      if (V.kind !== "replay" || j.right) record(j);
      if (!j.right) {
        say("There is a better hold.");
        if (V.kind === "replay") $("coach").innerHTML = '<p class="vp-verdict vp-bad">Not yet</p><p>That hold returns ' + num(j.r.ev[j.held]) + " per coin. Another one returns more. Change your hold and draw again.</p>";
        else coachResult(j, true);
        return;
      }
      coachResult(j);
    }
    if (V.kind === "opening" && !V.paid) { V.paid = cost(); S.coins -= V.paid; }
    V.seen[V.game.id] = true;
    const rest = fullDeck().filter((c) => !V.cards.includes(c)), spec = compileGame(V.game), pays = coin(), hits = {};
    let win = 0;
    V.finals = Array.from({ length: V.hands }, () => {
      const fresh = drawFrom(rest, 5 - PARTS[V.held].length);
      const cards = V.cards.map((c, i) => (V.held >> i & 1 ? c : fresh.shift()));
      const row = rowOf(spec, ...cards);
      if (row && pays[row]) { hits[row] = (hits[row] || 0) + 1; win += pays[row] * S.bet; }
      return { cards, row: pays[row] ? row : 0 };
    });
    V.phase = "done";
    V.hits = hits;
    if (!practice()) S.coins += win;
    save();
    paint(true);
    const names = Object.keys(hits).map((r) => V.game.rows[r - 1][1]);
    const what = names.length === 1 ? names[0] : names.length + " different wins";
    say(!names.length ? "No win this time." : practice() ? what + ". Practice hand, no coins at stake." : what + (V.hands > 1 ? " on " + Object.values(hits).reduce((a, b) => a + b) + " of " + V.hands + " hands" : "") + (names.length === 1 && V.hands === 1 ? " pays " : ", total ") + group(win) + (win === 1 ? " coin." : " coins."), names.length > 0);
    if (S.mode === "off") return;
    const serial = V.serial, counts = await analysis;
    if (serial !== V.serial) return;
    const j = judge(counts, V.held);
    if (!V.judged) record(j);
    coachResult(j);
    sayVerdict(j);
  };

  // ---- coach ----
  const num = (v) => (Math.round(v * 100) / 100).toFixed(2);
  const pct = (v) => (v === 0 ? "0%" : v >= 0.01 ? (v * 100).toFixed(1) + "%" : v >= 0.0001 ? (v * 100).toFixed(2) + "%" : "under 0.01%");
  const held = (cards, mask) => (mask ? miniCards(cards.filter((_, i) => mask >> i & 1), 31) : "<span>Nothing, five new cards</span>");
  const coachIdle = () => {
    $("coach").innerHTML = S.mode === "off" ? "<p>The coach is off. Hands are not scored.</p>"
      : V.kind === "replay" ? "<p>Same five cards, same pay table. Find the hold that returns more.</p>"
      : "<p>" + (S.mode === "before" ? "Press Draw: a wrong hold is stopped first, so you can fix it." : "Hold, then draw. The coach compares your hold with all 32.") + "</p>";
  };
  const coachResult = (j, stopped) => {
    const total = (c) => c.reduce((a, b) => a + b, 0), best = j.r.hold;
    let html = '<p class="vp-verdict ' + (j.right ? "vp-good" : "vp-bad") + '">' + (V.helped ? "Best hold shown, not scored" : j.right ? "Right hold" : stopped ? "There is a better hold" : "A better hold was there") + "</p>" +
      '<table class="vp-compare"><thead><tr><th scope="col">Hold</th><th scope="col">Returns per coin</th></tr></thead><tbody>' +
      '<tr><th scope="row"><small>You held</small>' + held(j.cards, j.held) + "</th><td>" + num(j.r.ev[j.held]) + "</td></tr>" +
      (j.right ? "" : '<tr class="vp-best"><th scope="row"><small>Best hold</small>' + held(j.cards, best) + "</th><td>" + num(j.r.top) + "</td></tr>") + "</tbody></table>";
    if (!j.right) {
      const a = j.counts[j.held], b = j.counts[best], ta = total(a), tb = total(b);
      const gap = a.map((_, i) => ({ i, a: a[i] / ta, b: b[i] / tb, d: Math.abs(a[i] / ta - b[i] / tb) * j.coin[i] })).filter((x) => x.i && x.d > 0).sort((x, y) => y.d - x.d).slice(0, 3);
      html += "<p>The mistake costs " + num(j.loss) + " per coin, " + num(j.loss * cost()) + " coins at this bet.</p>" +
        '<table class="vp-why"><thead><tr><th scope="col">What makes the difference</th><th scope="col">Yours</th><th scope="col">Best</th></tr></thead><tbody>' +
        gap.map((x) => '<tr><th scope="row">' + V.game.rows[x.i - 1][1] + "</th><td>" + pct(x.a) + "</td><td>" + pct(x.b) + "</td></tr>").join("") + "</tbody></table>";
    }
    if (stopped) html += '<p class="vp-row"><button type="button" class="vp-btn vp-solid" data-do="fix">Use the best hold</button><button type="button" class="vp-btn" data-do="anyway">Draw with mine</button></p>';
    $("coach").innerHTML = html;
  };
  const showBest = async () => {
    if (V.phase !== "dealt") return;
    const serial = V.serial, counts = await analysis;
    if (serial !== V.serial || V.phase !== "dealt") return;
    const j = judge(counts, rate(counts, coin()).hold);
    if (!V.judged) V.helped = true;
    V.held = j.held;
    paint();
    coachResult(j);
  };

  // ---- painting ----
  const say = (text, won) => { const m = $("msg"); m.textContent = text; m.classList.toggle("vp-won", !!won); };
  // The coach's verdict in one line under the cards, where a phone shows it without scrolling.
  const sayVerdict = (j) => {
    const best = j.cards.filter((_, i) => j.r.hold >> i & 1).map((c) => { const p = cardParts(c); return "<span>" + p.rank + (c > 51 ? "" : suitSvg(p.suit)) + "</span>"; }).join(" ");
    $("msg").insertAdjacentHTML("beforeend", ' <span class="vp-say ' + (j.right ? "vp-good" : "vp-bad") + '">' +
      (!j.right ? "Better hold: " + (best || "none, five new cards") + ", mistake cost " + num(j.loss * cost()) + " coins." : V.helped ? "Best hold shown, not scored." : "Right hold.") + "</span>");
  };
  const wildCard = (c) => c > 51 || (V.game.deuces && c < 4);
  const paintTable = () => {
    const t = table(), hits = V.phase === "done" ? V.hits : V.cards.length ? { [rowOf(compileGame(V.game), ...V.cards)]: 1 } : {};
    $("pays").innerHTML = '<caption class="vp-sr">' + V.game.name + " pay table</caption>" + payRows(V.game.rows, t.pays, t.short, S.bet, hits);
    $("pays").hidden = V.editing;
    $("edit").hidden = !V.editing;
    $("editBtn").textContent = V.editing ? "Done" : "Edit pay table";
    const now = S.table[V.game.id] || 0;
    $("table").innerHTML = V.game.tables.map((x, i) => '<option value="' + i + '"' + (i === now ? " selected" : "") + ">" + x.name + " (" + x.ret.toFixed(2) + "%)</option>").join("") +
      (S.own[V.game.id] ? '<option value="own"' + (now === "own" ? " selected" : "") + ">Your pay table</option>" : "");
    const own = S.own[V.game.id];
    $("ret").textContent = V.override ? "Pay table of the replayed hand"
      : now !== "own" ? V.game.tables[now].ret.toFixed(2) + "% return with perfect play at 5 coins"
      : own.ret ? "Your pay table: " + own.ret.toFixed(2) + "% return with perfect play at " + own.retBet + (own.retBet === 1 ? " coin" : " coins") : "Your pay table: return not calculated yet";
  };
  const paintExtra = () => {
    const box = $("extra"), n = V.hands - 1;
    box.hidden = !n;
    box.dataset.n = V.hands;
    if (!n) { box.innerHTML = ""; return; }
    const done = V.phase === "done";
    const list = done ? V.finals.slice(1) : Array.from({ length: n }, () => ({ cards: V.cards.map((c, i) => (V.held >> i & 1 ? c : -1)), row: 0 }));
    if (done && n > 4) list.sort((a, b) => (a.row || 99) - (b.row || 99));
    box.innerHTML = list.map((f) => '<div class="vp-line' + (f.row ? " vp-hit" : "") + '">' + miniCards(f.cards, 31) + "</div>").join("");
  };
  const paint = (fresh) => {
    const cards = V.phase === "done" ? V.finals[0].cards : V.cards;
    const keep = V.phase === "done" ? V.held : 0;
    const at = root.contains(document.activeElement) && document.activeElement.dataset.i;
    $("cards").innerHTML = cards.map((c, i) => bigCard(c, i, !!(V.held >> i & 1), wildCard(c), fresh && !S.fast && !(keep >> i & 1))).join("");
    $("cards").classList.toggle("vp-done", V.phase === "done");
    if (at) $("cards").children[at].focus({ preventScroll: true });
    paintExtra();
    paintTable();
    $("coins").textContent = group(S.coins);
    $("go").textContent = V.phase === "done" ? "Deal" : "Draw";
    $("best").disabled = V.phase === "done";
    const locked = V.phase === "dealt" && V.paid > 0;
    root.querySelectorAll("[data-bet]").forEach((b) => { b.setAttribute("aria-pressed", Number(b.dataset.bet) === S.bet); b.disabled = locked; });
    $("hands").value = V.hands;
    $("hands").disabled = locked;
    $("cost").textContent = V.hands > 1 ? group(cost()) + " coins a deal" : "";
    $("fast").checked = S.fast;
    $("refill").hidden = locked || S.coins >= cost();
    root.querySelectorAll("[data-pick]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.pick === V.game.id));
    root.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === S.mode));
    if (V.phase === "dealt") {
      const row = rowOf(compileGame(V.game), ...V.cards);
      say((V.kind === "opening" ? "Opening hand" : V.kind === "own" ? "Your hand" : V.kind === "replay" ? "Replay" : "Your deal") + (row ? ": " + V.game.rows[row - 1][1].toLowerCase() + " already. " : ". ") + "Tap the cards to hold, then draw.");
    }
  };
  const paintScore = () => {
    const s = S.score[V.game.id] || { n: 0, right: 0, lost: 0 };
    $("scoreName").textContent = V.game.name;
    $("played").textContent = group(s.n);
    $("right").textContent = s.n ? Math.round(100 * s.right / s.n) + "%" : "–";
    $("lost").textContent = num(s.lost);
    $("mistakes").hidden = !S.mistakes.length;
    $("list").innerHTML = S.mistakes.map((m, i) => "<li><div>" + miniCards(m.cards, m.hold) + "<small>" + byId(m.g).name + ", cost " + num(m.cost) + " per coin</small></div>" +
      '<button type="button" class="vp-btn" data-replay="' + i + '">' + (m.fixed ? "Fixed, replay" : "Replay") + "</button></li>").join("");
  };

  // ---- pay table editor ----
  const paintEditor = () => {
    const t = baseTable();
    const field = (i, name, v) => "<label><span>" + name + '</span><input type="text" inputmode="numeric" autocomplete="off" data-pay="' + i + '" value="' + group(v) + '"></label>';
    $("fields").innerHTML = V.game.rows.map((r, i) => field(i, i ? r[1] : r[1] + ", 5 coins", t.pays[i]) + (i ? "" : field("short", r[1] + ", 1 to 4 coins", t.short))).join("");
    $("editErr").textContent = "";
    $("calcOut").textContent = "";
  };
  let calc = null;
  const stopCalc = () => { if (calc) calc.terminate(); calc = null; $("calc").textContent = "Calculate return"; $("bar").hidden = true; };
  const readEditor = () => {
    const pays = [], bad = [];
    let short = 0;
    $("fields").querySelectorAll("input").forEach((el) => {
      const raw = el.value.replace(/[\s,]/g, ""), v = Number(raw), ok = /^\d+$/.test(raw) && v <= 10000;
      el.setAttribute("aria-invalid", !ok);
      if (!ok) bad.push(el.previousSibling.textContent);
      if (el.dataset.pay === "short") short = v; else pays[el.dataset.pay] = v;
    });
    stopCalc();
    $("calcOut").textContent = "";
    $("editErr").textContent = bad.length ? bad[0] + ": type a whole number from 0 to 10,000." : "";
    if (bad.length) return false;
    V.override = null;
    S.own[V.game.id] = { pays, short };
    S.table[V.game.id] = "own";
    save();
    paintTable();
    return true;
  };
  const runCalc = () => {
    if (calc) { stopCalc(); return; }
    if ($("editErr").textContent) return;
    const t = baseTable(), id = V.game.id, bet = S.bet;
    const done = (e) => {
      if (e.data.part !== undefined) { $("bar").value = e.data.part; return; }
      stopCalc();
      const text = (100 * e.data.ret).toFixed(2) + "%";
      const now = S.table[id];
      if (now === "own") { S.own[id].ret = 100 * e.data.ret; S.own[id].retBet = bet; save(); }
      if (V.game.id === id) { $("calcOut").textContent = "Return with perfect play at " + bet + (bet === 1 ? " coin: " : " coins: ") + text; paintTable(); }
    };
    calc = spawn("onmessage = (e) => postMessage({ ret: tableReturn(compileGame(e.data.game), e.data.coin, (part) => postMessage({ part })) });");
    calc.onmessage = done;
    calc.onerror = (e) => { e.preventDefault(); stopCalc(); $("calcOut").textContent = "This browser could not finish the calculation."; };
    $("calc").textContent = "Cancel";
    $("bar").value = 0;
    $("bar").hidden = false;
    calc.postMessage({ game: { deck: V.game.deck, deuces: V.game.deuces, minPair: V.game.minPair, rows: V.game.rows }, coin: coin(t, bet) });
  };

  // ---- actions ----
  const refresh = (fresh) => { paint(fresh); coachIdle(); paintScore(); };
  const choose = (id) => {
    if (id === V.game.id) return;
    giveBack();
    stopCalc();
    const next = byId(id), same = V.kind === "own" && V.cards.every((c) => c < next.deck) ? V.cards : null;
    if (next.hands) V.hands = next.hands;
    else if (V.game.hands) V.hands = 1;
    V.game = next;
    V.editing = false;
    V.override = null;
    if (same) setHand("own", same);
    else setHand("opening", V.seen[id] ? drawFrom(fullDeck(), 5) : parseHand(next.opening, next.deck).cards);
    save();
    refresh(true);
  };
  const toggle = (i) => {
    if (V.phase !== "dealt" || busy) return;
    V.held ^= 1 << i;
    const b = $("cards").children[i];
    b.setAttribute("aria-pressed", !!(V.held >> i & 1));
    paintExtra();
  };
  const go = () => (V.phase === "done" ? deal() : draw());
  const replay = (i) => {
    const m = S.mistakes[i];
    giveBack();
    stopCalc();
    if (V.game.id !== m.g) { V.game = byId(m.g); V.hands = V.game.hands || 1; }
    V.editing = false;
    S.bet = m.bet;
    setHand("replay", m.cards);
    V.replay = m;
    V.override = { pays: m.pays, short: m.short };
    save();
    refresh(true);
    $("cards").scrollIntoView({ block: "center", behavior: "smooth" });
  };

  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    // After a mouse click the keyboard belongs to the game again.
    if (e.detail && !d.i) b.blur();
    if (d.i) toggle(Number(d.i));
    else if (d.pick) choose(d.pick);
    else if (d.bet) { S.bet = Number(d.bet); save(); paint(); }
    else if (d.mode) { S.mode = d.mode; save(); paint(); if (V.phase === "dealt") coachIdle(); }
    else if (d.replay) replay(Number(d.replay));
    else if (d.do === "fix") { showBest().then(draw); }
    else if (d.do === "anyway") draw();
    else if (d.vp === "go") go();
    else if (d.vp === "best") showBest();
    else if (d.vp === "refill") { S.coins += START; save(); paint(); say(group(START) + " free coins added."); }
    else if (d.vp === "editBtn") { V.editing = !V.editing; if (V.editing) paintEditor(); else stopCalc(); paintTable(); }
    else if (d.vp === "calc") runCalc();
    else if (d.vp === "resetTable") {
      stopCalc();
      delete S.own[V.game.id];
      S.table[V.game.id] = 0;
      V.override = null;
      save();
      paintEditor();
      paintTable();
    }
    else if (d.vp === "resetScore") { delete S.score[V.game.id]; S.mistakes = S.mistakes.filter((m) => m.g !== V.game.id); save(); paintScore(); }
    else if (d.vp === "full") { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen(); }
  });
  $("fields").addEventListener("input", readEditor);
  $("table").addEventListener("change", (e) => { S.table[V.game.id] = e.target.value === "own" ? "own" : Number(e.target.value); V.override = null; stopCalc(); save(); if (V.editing) paintEditor(); paintTable(); });
  $("hands").addEventListener("change", (e) => { V.hands = Number(e.target.value); paint(); });
  $("fast").addEventListener("change", (e) => { S.fast = e.target.checked; save(); });
  $("try").addEventListener("submit", (e) => {
    e.preventDefault();
    const r = parseHand($("tryText").value, V.game.deck);
    $("tryErr").textContent = r.error || "";
    $("tryText").setAttribute("aria-invalid", !!r.error);
    if (r.error) return;
    giveBack();
    setHand("own", r.cards);
    save();
    refresh(true);
    $("tryText").blur();
    $("cards").scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const t = e.target, card = t.closest && t.closest(".vp-card");
    if (!card && t.closest && t.closest("a, button, input, select, textarea, summary")) {
      if (!(t.closest("#vp") && t.closest("button") && /^[1-5]$/.test(e.key))) return;
    }
    const box = $("cards").getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    if (/^[1-5]$/.test(e.key)) { toggle(Number(e.key) - 1); e.preventDefault(); }
    else if (e.key === "Enter" || (e.key === " " && !(card && card.matches(":focus-visible")))) { go(); e.preventDefault(); }
  });
  if (root.requestFullscreen && document.fullscreenEnabled) {
    $("full").hidden = false;
    document.addEventListener("fullscreenchange", () => { $("full").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"; });
  }

  const row = root.querySelector(".vp-picks"), mine = row.querySelector("[aria-pressed=true]");
  row.scrollLeft = mine.offsetLeft - (row.clientWidth - mine.offsetWidth) / 2;
  startWorker();
  setHand("opening", parseHand(root.dataset.opening, V.game.deck).cards);
  refresh();
})();
