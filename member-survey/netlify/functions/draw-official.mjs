// The official draw: run once on the server, saved permanently, with a log.
// Passcode required. Results hold names only; member numbers never leave the server.
import { getStore } from "@netlify/blobs";
import { PASS_HASH } from "../../private/data.mjs";
import { CLUBS, toMember, runDraw, summarize } from "../../site/draw-core.js";

// Same close time as the survey: the end of Wednesday, December 23, 2026 (Eastern time).
const CLOSES = Date.parse("2026-12-24T05:00:00Z");
const headers = { "cache-control": "no-store" };
const text = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const int = (v) => (Number.isInteger(+v) && +v >= 0 && +v <= 40 ? +v : null);

async function sha256(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const draws = () => getStore({ name: "draw-official", consistency: "strong" });
const pad = (n) => String(n).padStart(4, "0");

async function addLog(store, by, action, detail = "") {
  const at = new Date().toISOString();
  await store.setJSON(`log/${at}-${Math.random().toString(36).slice(2, 8)}`, { at, by, action, detail });
}
async function readAll(store, prefix) {
  const { blobs } = await store.list({ prefix });
  const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  return items.filter(Boolean);
}
async function status(store) {
  const runs = (await readAll(store, "runs/")).sort((a, b) => a.n - b.n);
  const log = (await readAll(store, "log/")).sort((a, b) => b.at.localeCompare(a.at));
  return { closes: new Date(CLOSES).toISOString(), closed: Date.now() >= CLOSES, runs, log };
}

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "bad-request" }, { status: 400 }); }
  if ((await sha256(String(body.passcode || ""))) !== PASS_HASH) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return Response.json({ ok: false, error: "wrong-passcode" }, { status: 401 });
  }
  const store = draws();
  const by = text(body.name, 60);

  if (body.action === "status") return Response.json({ ok: true, ...(await status(store)) }, { headers });

  if (body.action === "logdownload") {
    const n = int(body.run);
    if (!by || n === null) return Response.json({ ok: false, error: "missing" }, { status: 400 });
    await addLog(store, by, "Downloaded results", `Run ${n}`);
    return Response.json({ ok: true }, { headers });
  }

  if (body.action === "run") {
    if (Date.now() < CLOSES) return Response.json({ ok: false, error: "not-closed" }, { status: 403 });
    const code = text(body.code, 20).toUpperCase();
    if (!by || !code) return Response.json({ ok: false, error: "missing" }, { status: 400 });
    // Spots and alternates for every club, as entered on the results page.
    const given = Object.fromEntries((Array.isArray(body.clubs) ? body.clubs : []).map((c) => [c && c.id, c]));
    const clubs = CLUBS.map((c) => ({ id: c.id, name: c.name, date: c.date, area: c.area, spots: int(given[c.id]?.spots), alts: int(given[c.id]?.alts), confirmed: !!given[c.id]?.confirmed }));
    if (clubs.some((c) => c.spots === null || c.alts === null)) return Response.json({ ok: false, error: "bad-spots" }, { status: 400 });

    const { runs } = await status(store);
    const prev = runs[runs.length - 1];
    const reason = text(body.reason, 300);
    if (prev) {
      // A re-run never replaces the earlier result, and needs a reason.
      if (body.confirm !== "REDRAW" || reason.length < 5) return Response.json({ ok: false, error: "needs-reason" }, { status: 400 });
    } else if (body.confirm !== "DRAW") return Response.json({ ok: false, error: "needs-confirm" }, { status: 400 });

    // Every response, in member-number order so the same code always gives the same result.
    const rs = getStore({ name: "member-responses", consistency: "strong" });
    const { blobs } = await rs.list();
    const records = (await Promise.all(blobs.map((b) => rs.get(b.key, { type: "json" })))).filter((r) => r && r.answers && r.answers.ranks);
    records.sort((a, b) => a.num.localeCompare(b.num));
    const members = records.map((r) => toMember(r.answers));
    if (!members.length) return Response.json({ ok: false, error: "no-responses" }, { status: 400 });

    const n = prev ? prev.n + 1 : 1;
    const run = {
      n, at: new Date().toISOString(), by, code, reason: prev ? reason : "", replaces: prev ? prev.n : null,
      clubs: clubs.map(({ id, spots, alts, confirmed }) => ({ id, spots, alts, confirmed })),
      responses: members.length,
      // The exact inputs (names, not member numbers), so anyone can re-check this result.
      inputs: members,
      result: summarize(runDraw(members, clubs, code), clubs)
    };
    // onlyIfNew: if two people press the button at the same moment, only one run is saved.
    const saved = await store.setJSON(`runs/${pad(n)}`, run, { onlyIfNew: true });
    if (saved && saved.modified === false) return Response.json({ ok: false, error: "busy" }, { status: 409 });
    await addLog(store, by, prev ? `Re-ran the official draw (run ${n}, replaces run ${prev.n})` : "Ran the official draw (run 1)",
      `Code ${code} · ${members.length} responses${prev ? ` · Reason: ${reason}` : ""}`);
    return Response.json({ ok: true, ...(await status(store)) }, { headers });
  }
  return Response.json({ error: "bad-request" }, { status: 400 });
};

export const config = { path: "/api/draw-official" };
