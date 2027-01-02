// Markup shared by the page generator and the player, so the first render and every later one match.
const SUIT_IDS = ["s", "h", "d", "c", "j"];

function cardParts(c) {
  if (c > 51) return { rank: "JOKER", suit: "j", red: false, label: "Joker" };
  const r = RANKS[c >> 2];
  const name = cardName(c);
  return { rank: r === "T" ? "10" : r, suit: SUIT_IDS[c & 3], red: (c & 3) === 1 || (c & 3) === 2, label: name[0].toUpperCase() + name.slice(1) };
}

function suitSvg(id) {
  return '<svg viewBox="0 0 32 32" aria-hidden="true"><use href="#vp-' + id + '"/></svg>';
}

// A full-size card in the player.
function bigCard(c, i, held, wild, fresh) {
  const p = cardParts(c);
  return '<button type="button" class="vp-card' + (p.red ? " vp-red" : "") + (c > 51 ? " vp-joker" : "") + (fresh ? " vp-in" : "") + '" data-i="' + i + '" style="--i:' + i + '" aria-pressed="' + held + '" aria-label="' + p.label + (wild && c < 52 ? ", wild" : "") + '">' +
    '<span class="vp-held" aria-hidden="true">Held</span><span class="vp-face"><b>' + p.rank + "</b>" + (wild ? '<i class="vp-wild">Wild</i>' : "") + suitSvg(p.suit) + "</span></button>";
}

// A row of small cards. mask marks the held ones, the rest are dimmed.
function miniCards(cards, mask, cls) {
  return '<span class="vp-minis' + (cls ? " " + cls : "") + '">' + cards.map((c, i) => {
    if (c < 0) return '<i class="vp-mini vp-back"></i>';
    const p = cardParts(c);
    return '<i class="vp-mini' + (p.red ? " vp-red" : "") + (mask >> i & 1 ? "" : " vp-dim") + '" title="' + p.label + '"><b>' + (c > 51 ? "JK" : p.rank) + "</b>" + suitSvg(p.suit) + "</i>";
  }).join("") + "</span>";
}

function group(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// hits[row] counts the hands that landed on a row of the table.
function payRows(rows, pays, royalShort, bet, hits) {
  return "<thead><tr><th scope=\"col\">Hand</th>" + [1, 2, 3, 4, 5].map((b) => '<th scope="col"' + (b === bet ? ' class="vp-on"' : "") + ">" + b + (b === 1 ? " coin" : "") + "</th>").join("") + "</tr></thead><tbody>" +
    rows.map((r, i) => "<tr" + (hits && hits[i + 1] ? ' class="vp-hit"' : "") + '><th scope="row">' + r[1] + (hits && hits[i + 1] > 1 ? " <em>×" + hits[i + 1] + "</em>" : "") + "</th>" +
      [1, 2, 3, 4, 5].map((b) => "<td" + (b === bet ? ' class="vp-on"' : "") + ">" + group((i === 0 && b < 5 ? royalShort : pays[i]) * b) + "</td>").join("") + "</tr>").join("") + "</tbody>";
}

export { suitSvg, bigCard, miniCards, group, payRows };
