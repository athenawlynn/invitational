// The draw rules, shared by the practice page (draw.html) and the official draw on the server
// (netlify/functions/draw-official.mjs), so both always give the same result.

// Clubs with a 2027 date. Area: 0 = Palm Beach Gardens, 1 = Jupiter, 2 = Stuart / Palm City.
// spots/alts are defaults; "real" marks numbers confirmed by the club. pop only shapes the demo's sample members.
export const CLUBS = [
  { id: "JL", name: "Jonathan's Landing", date: "Jan 20", area: 1, spots: 4, alts: 2, pop: 5 },
  { id: "FR", name: "Frenchman's Reserve", date: "Jan 21", area: 0, spots: 6, alts: 2, pop: 9, real: true },
  { id: "PL", name: "Piper's Landing", date: "Jan 27", area: 2, spots: 4, alts: 2, pop: 4 },
  { id: "HR", name: "Harbour Ridge", date: "Feb 2", area: 2, spots: 4, alts: 4, pop: 3, real: true },
  { id: "AC", name: "Admirals Cove", date: "Feb 10", area: 1, spots: 6, alts: 6, pop: 10, real: true },
  { id: "WB", name: "Willoughby", date: "Feb 11", area: 2, spots: 4, alts: 2, pop: 3 },
  { id: "JC", name: "Jupiter Country Club", date: "Feb 18", area: 1, spots: 5, alts: 3, pop: 6, real: true },
  { id: "MO", name: "Monarch", date: "Feb 23", area: 2, spots: 4, alts: 2, pop: 2 },
  { id: "MS", name: "Mariner Sands", date: "Mar 2", area: 2, spots: 4, alts: 2, pop: 2 },
  { id: "PG", name: "PGA National", date: "Mar 18", area: 0, spots: 8, alts: 3, pop: 5 },
  { id: "BI", name: "Ballen Isles", date: "Apr 8", area: 0, spots: 6, alts: 3, pop: 4, real: true }
];
export const AREAS = ["Palm Beach Gardens only", "Up to Jupiter", "Up to Stuart and Palm City"];

// Seeded random numbers, so a draw code always gives the same order.
export const hash = (s) => { let h = 1779033703 ^ s.length; for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); } return h >>> 0; };
export const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Turn one survey answer into a draw entry.
export const toMember = (a) => ({
  name: `${a.first} ${a.last}`, home: a.home, ranks: a.ranks,
  area: a.drive === "" || a.drive == null ? 2 : +a.drive, want: +a.count || 1, alt: a.alt || "No"
});

// members: [{name, home, ranks, area, want, alt}]; clubs: [{id, area, spots, alts}].
export function runDraw(members, clubs, code) {
  const r = rng(hash(code));
  const group = (m) => (m.home === "Yes" ? 0 : 1); // Queen Bee players first, everyone else after
  // Random order within each priority group.
  const shuffled = members.map((m) => ({ m, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.m);
  const order = [0, 1].map((g) => shuffled.filter((m) => group(m) === g));
  const drawNo = new Map(); order.flat().forEach((m, i) => drawNo.set(m, i + 1));
  const left = Object.fromEntries(clubs.map((c) => [c.id, c.spots]));
  const got = new Map(members.map((m) => [m, []])); // [{club, how}]
  const roster = Object.fromEntries(clubs.map((c) => [c.id, []]));
  const place = (m, id, how) => { got.get(m).push({ club: id, how }); roster[id].push({ m, how }); left[id]--; };
  const maxWant = Math.max(0, ...members.map((m) => m.want));
  for (let round = 1; round <= maxWant; round++) {
    // Snake order: reverse within each group on even rounds; groups keep their priority.
    const rounds = order.map((g) => (round % 2 ? g : [...g].reverse()));
    for (const m of rounds.flat()) {
      if (got.get(m).length >= m.want || got.get(m).length >= round) continue;
      const mine = got.get(m).map((x) => x.club);
      const i = m.ranks.findIndex((id) => left[id] > 0 && !mine.includes(id));
      if (i >= 0) place(m, m.ranks[i], i + 1);
    }
  }
  // Leftover spots: members who'll take an alternate club in their drive area.
  let moved = true;
  while (moved) {
    moved = false;
    for (const m of order.flat()) {
      if (m.alt === "No" || got.get(m).length >= m.want) continue;
      const mine = got.get(m).map((x) => x.club);
      const c = clubs.find((c) => left[c.id] > 0 && c.area <= m.area && !mine.includes(c.id));
      if (c) { place(m, c.id, m.alt === "Maybe" ? "check" : "alt"); moved = true; }
    }
  }
  // Alternates: everyone who ranked the club but isn't in, in draw order.
  const alternates = Object.fromEntries(clubs.map((c) => [c.id, order.flat().filter((m) => m.ranks.includes(c.id) && !got.get(m).some((x) => x.club === c.id))]));
  return { order: order.flat(), drawNo, got, roster, left, alternates, group };
}

// A plain, saveable copy of a draw result (names only, never member numbers).
export function summarize(res, clubs) {
  return {
    clubs: clubs.map((c) => ({
      id: c.id, name: c.name, date: c.date, spots: c.spots, alts: c.alts, open: res.left[c.id],
      playing: res.roster[c.id].map((x) => ({ name: x.m.name, how: x.how })),
      alternates: res.alternates[c.id].slice(0, c.alts).map((m) => m.name),
      moreInterested: Math.max(0, res.alternates[c.id].length - c.alts)
    })),
    members: res.order.map((m) => ({
      drawNo: res.drawNo.get(m), name: m.name, home: m.home, ranks: m.ranks, want: m.want, area: m.area, alt: m.alt,
      placed: res.got.get(m).map((x) => ({ club: x.club, how: x.how }))
    }))
  };
}
