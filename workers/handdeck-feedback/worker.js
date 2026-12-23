// HandDeck feedback: POST /api/feedback stores a tester's report in D1 (shogy-hr.com, unofficial fan tool).
const KINDS = ["bug", "idea", "feedback", "question"];
const LIM = { name: 60, contact: 120, headset: 60, hands: 40, version: 40, title: 140, body: 6000, steps: 4000, log: 150000 };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
// Windows paths carry the user's name: C:\Users\<name>\...  ->  C:\Users\<user>\...
const scrub = (t) => String(t || "").replace(/([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\r\n"']+/gi, "$1<user>").replace(/(\/home\/|\/Users\/)[^\/\s"']+/g, "$1<user>");
async function sha(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const COL = { bug: 0xe0524a, idea: 0x79e0b4, feedback: 0xe2cf78, question: 0x6aa8ff };
const ICON = { bug: "\u{1F41E}", idea: "\u{1F4A1}", feedback: "\u{1F4AC}", question: "\u2753" };
// a short note in the developer's private Discord channel (webhook URL kept as the DISCORD_WEBHOOK secret);
// the log and the contact stay in the database
async function discord(env, id, kind, f) {
  if (!env.DISCORD_WEBHOOK) return;
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + "\u2026" : t);
  const fields = [
    { name: "Headset", value: f.headset || "-", inline: true },
    { name: "Presses with", value: f.hands || "-", inline: true },
    { name: "Version", value: f.version || "-", inline: true },
    { name: "From", value: f.name || "anonymous", inline: true },
    { name: "Log", value: f.log ? "attached (" + Math.max(1, Math.round(f.log.length / 1024)) + " KB)" : "none", inline: true },
    { name: "Contact", value: f.contact ? "given" : "none", inline: true },
  ];
  if (f.steps) fields.push({ name: "Steps", value: cut(f.steps, 500) });
  const body = {
    username: "HandDeck feedback",
    allowed_mentions: { parse: [] },
    embeds: [{ title: cut(ICON[kind] + " " + kind.toUpperCase() + " #" + id + (f.title ? ": " + f.title : ""), 250),
      description: cut(f.body, 900), color: COL[kind], fields, timestamp: new Date().toISOString(),
      footer: { text: "shogy-hr.com/handdeck/feedback" } }],
  };
  try {
    await fetch(env.DISCORD_WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch (e) { /* the report is saved either way */ }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/api/feedback/ping") return json({ ok: true, discord: !!env.DISCORD_WEBHOOK });
    if (url.pathname !== "/api/feedback") return json({ ok: false, error: "not found" }, 404);
    if (req.method !== "POST") return json({ ok: false, error: "use POST" }, 405);
    const origin = req.headers.get("origin") || "";
    if (origin && !/^https:\/\/(www\.)?shogy-hr\.com$/.test(origin)) return json({ ok: false, error: "bad origin" }, 403);
    if (Number(req.headers.get("content-length") || 0) > 400000) return json({ ok: false, error: "too big" }, 413);
    let d;
    try { d = await req.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }
    if (d.website) return json({ ok: true, id: 0 });            // honeypot: bots fill every field
    const kind = KINDS.includes(d.kind) ? d.kind : "feedback";
    const f = {};
    for (const k of Object.keys(LIM)) f[k] = scrub(String(d[k] || "").slice(0, LIM[k])).trim();
    if (!f.version) {                                  // the log says which HandDeck it was
      const m = [...f.log.matchAll(/HandDeck start === version (\S+)/g)].pop();
      if (m) f.version = m[1].slice(0, LIM.version);
    }
    if (f.log.length >= LIM.log) f.log = "[...start cut...]\n" + f.log;
    if (f.body.length < 5) return json({ ok: false, error: "Please write a few words about it." }, 400);
    const ip = req.headers.get("cf-connecting-ip") || "";
    const ih = await sha(ip + "|handdeck");
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM feedback WHERE ip_hash = ? AND created > strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 hour')").bind(ih).first();
    if (recent && recent.n >= 8) return json({ ok: false, error: "Thanks! That's a lot at once: please try again in an hour." }, 429);
    const r = await env.DB.prepare("INSERT INTO feedback (kind,name,contact,headset,hands,version,title,body,steps,log,page,ua,ip_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(kind, f.name, f.contact, f.headset, f.hands, f.version, f.title, f.body, f.steps, f.log, String(d.page || "").slice(0, 200), (req.headers.get("user-agent") || "").slice(0, 200), ih).run();
    const id = r.meta.last_row_id;
    ctx.waitUntil(discord(env, id, kind, f));
    return json({ ok: true, id });
  },
};
