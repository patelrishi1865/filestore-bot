// Core helpers: Telegram calls, settings, time, rights, logging.

export const DAY = 86400000;

export const SC = { a:"ᴀ",b:"ʙ",c:"ᴄ",d:"ᴅ",e:"ᴇ",f:"ꜰ",g:"ɢ",h:"ʜ",i:"ɪ",j:"ᴊ",k:"ᴋ",l:"ʟ",m:"ᴍ",n:"ɴ",o:"ᴏ",p:"ᴘ",q:"ǫ",r:"ʀ",s:"ꜱ",t:"ᴛ",u:"ᴜ",v:"ᴠ",w:"ᴡ",x:"x",y:"ʏ",z:"ᴢ" };

export const smallcaps = (t) => t.toLowerCase().replace(/[a-z]/g, (c) => SC[c]);

export const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export const tg = async (env, method, body) => {
  const call = async (b) => {
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b || {}, (k, v) => (typeof v === "string" ? v.replace(LONE_SURROGATE, "") : v)),
    });
    return r.json();
  };
  let res = await call(body);
  // If Telegram refuses a profile or link button, resend the message without the link buttons.
  if (!res.ok && body && body.reply_markup && body.reply_markup.inline_keyboard && /BUTTON_USER|BUTTON_URL/.test(res.description || "")) {
    const kb = body.reply_markup.inline_keyboard.map((row) => row.filter((x) => !x.url)).filter((row) => row.length);
    res = await call({ ...body, reply_markup: { inline_keyboard: kb } });
  }
  return res;
};

export const tgDoc = async (env, chatId, filename, content, caption, mime = "application/json") => {
  const fd = new FormData();
  fd.append("chat_id", String(chatId));
  if (caption) fd.append("caption", caption);
  fd.append("document", new Blob([content], { type: mime }), filename);
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendDocument`, { method: "POST", body: fd });
  return r.json();
};

export const sign = async (env, text) => {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return [...new Uint8Array(mac)].slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0")).join("");
};

export const makeLink = async (env, first, last) => {
  const me = await tg(env, "getMe");
  const data = `${first}-${last}`;
  return `https://t.me/${me.result.username}?start=${data}-${await sign(env, data)}`;
};

export const DEFAULT_PLANS = [
  { id: "p1", label: "1 week", inr: 80, usd: "1" },
  { id: "p2", label: "1 month", inr: 150, usd: "1.80" },
  { id: "p3", label: "3 months (best deal!)", inr: 250, usd: "3" },
  { id: "p4", label: "6 months", inr: 450, usd: "5.50" },
  { id: "p5", label: "12 months (maximum savings!)", inr: 800, usd: "10" },
  { id: "p6", label: "9 months", inr: 510, usd: "6.8", featured: true },
];

export const DEFAULT_PERKS = [
  "Exclusive discounts – best value for money",
  "Flexible payment options – UPI & USDT (TRC20) accepted",
  "Full access – unlock all premium files in the bot",
  "No more annoying links – direct access via our bot",
];

export const DEFAULT_FOOTER = "Unlock premium access today and enjoy unlimited access!";

export const DEFAULT_CFG = { forcesub: false, fsub: [], autodel: 0, free: true, freelimit: 3, prices: {}, previews: [], payinfo: "", plansphoto: "", protect: false, welcome: "", startphoto: "", plans: DEFAULT_PLANS, perks: DEFAULT_PERKS, footer: DEFAULT_FOOTER, nextpid: 7, sale: null, trial: { on: true, ms: 3600000 } };

export const getCfg = async (env) => ({ ...structuredClone(DEFAULT_CFG), ...JSON.parse((await env.DB.get("cfg")) || "{}") });

export const putCfg = (env, c) => env.DB.put("cfg", JSON.stringify(c));

export const today = () => new Date().toISOString().slice(0, 10);

export const fmt = (ms) => new Date(ms).toISOString().slice(0, 10);

export const fmtT = (ms) => new Date(ms + 19800000).toISOString().slice(0, 16).replace("T", " ") + " IST";

export const UNITS = { s: 1e3, sec: 1e3, secs: 1e3, second: 1e3, seconds: 1e3, m: 6e4, min: 6e4, mins: 6e4, minute: 6e4, minutes: 6e4, h: 36e5, hr: 36e5, hrs: 36e5, hour: 36e5, hours: 36e5, d: DAY, day: DAY, days: DAY, w: 7 * DAY, week: 7 * DAY, weeks: 7 * DAY, mo: 30 * DAY, month: 30 * DAY, months: 30 * DAY, y: 365 * DAY, year: 365 * DAY, years: 365 * DAY };

export function parseDuration(parts) {
  const m = parts.join(" ").trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*([a-z]*)$/);
  if (!m) return null;
  const unit = m[2] || "d";
  if (!UNITS[unit]) return null;
  const ms = Math.round(Number(m[1]) * UNITS[unit]);
  if (ms < 1000 || ms > 3650 * DAY) return null;
  return { ms, label: `${m[1]} ${m[2] || "days"}` };
}

export async function getAccess(env, id) {
  const exp = Number((await env.DB.get(`p:${id}`)) || 0);
  if (exp > Date.now()) return { paid: true, exp };
  const used = Number((await env.DB.get(`fc:${id}:${today()}`)) || 0);
  return { paid: false, used };
}

export async function notJoined(env, cfg, uid) {
  const out = [];
  for (const ch of cfg.fsub) {
    const m = await tg(env, "getChatMember", { chat_id: ch, user_id: uid });
    if (!m.ok || ["left", "kicked"].includes(m.result.status)) out.push(ch);
  }
  return out;
}

export const RIGHTS = [
  ["upload", "Upload files"], ["broadcast", "Broadcast"], ["ban", "Ban & unban"], ["paid", "Paid plans"],
  ["stats", "Stats & user info"], ["coupons", "Coupons"], ["fsub", "Force subscribe"], ["samples", "Samples"], ["settings", "Settings"],
];

export const ALL_RIGHTS = RIGHTS.map((r) => r[0]);

export const NEEDS = {
  "/genlink": "upload", "/batch": "upload",
  "/broadcast": "broadcast", "/broadcast_expired": "broadcast", "/notify_send": "broadcast",
  "/add_banuser": "ban", "/del_banuser": "ban", "/banuser_list": "ban",
  "/addpaid": "paid", "/removepaid": "paid", "/listpaid": "paid", "/payments": "paid",
  "/users": "stats", "/stats": "stats", "/info": "stats", "/top_links": "stats", "/clicks": "stats",
  "/coupon": "coupons", "/coupon_del": "coupons", "/coupon_list": "coupons",
  "/forcesub": "fsub", "/add_fsub": "fsub", "/del_fsub": "fsub", "/fsub_chnl": "fsub",
  "/add_preview": "samples", "/clear_preview": "samples",
  "/free": "settings", "/set_free_limit": "settings", "/auto_del": "settings", "/protect": "settings",
  "/set_welcome": "settings", "/set_start_photo": "settings", "/set_plans_photo": "settings", "/set_pay": "settings",
  "/expiring": "paid", "/gift": "paid", "/schedule": "broadcast", "/find": "stats", "/set_trial": "settings",
  "/export": "owner", "/maintenance": "owner", "/label": "upload", "/upload": "upload", "/note": "stats", "/health": "owner", "/restore": "owner",
  "/sale": "owner", "/backup": "owner", "/add_admins": "owner", "/del_admins": "owner", "/admin_list": "owner", "/payments_clear": "owner",
};

export async function getSudo(env, id) {
  const v = await env.DB.get(`a:${id}`);
  if (!v) return null;
  if (v === "1") return { name: "", username: "", rights: [...ALL_RIGHTS] };
  try {
    const r = JSON.parse(v);
    return { name: r.name || "", username: r.username || "", rights: (r.rights || []).filter((x) => ALL_RIGHTS.includes(x)) };
  } catch (e) { return null; }
}

export const putSudo = (env, uid, rec) => env.DB.put(`a:${uid}`, JSON.stringify(rec), { metadata: { name: rec.name, username: rec.username, n: rec.rights.length } });

export const sudoLabel = (x) => (x.name ? x.name + (x.username ? ` (@${x.username})` : "") : x.username ? `@${x.username}` : `ID ${x.id}`);

export async function whoIs(env, uid) {
  const r = await tg(env, "getChat", { chat_id: uid });
  if (r.ok && r.result) {
    return { name: [r.result.first_name, r.result.last_name].filter(Boolean).join(" ") || r.result.title || "", username: r.result.username || "" };
  }
  return { name: "", username: "" };
}

export async function addSudo(env, uid, info) {
  const old = await getSudo(env, uid);
  if (old) return { rec: old, existed: true };
  const who = info && (info.name || info.username) ? info : await whoIs(env, uid);
  const rec = { name: who.name, username: who.username, rights: ["upload"] };
  await putSudo(env, uid, rec);
  return { rec, existed: false };
}

export async function listSudo(env) {
  const out = [];
  let cursor, gets = 0;
  do {
    const page = await env.DB.list({ prefix: "a:", cursor });
    for (const k of page.keys) {
      const uid = k.name.slice(2);
      let m = k.metadata;
      if (!m && gets < 10) {
        gets++;
        const sd = await getSudo(env, uid);
        if (sd) {
          let who = { name: sd.name, username: sd.username };
          if (!who.name && !who.username) who = await whoIs(env, uid);
          sd.name = who.name; sd.username = who.username;
          await putSudo(env, uid, sd);
          m = { name: sd.name, username: sd.username, n: sd.rights.length };
        }
      }
      out.push({ id: uid, name: (m && m.name) || "", username: (m && m.username) || "", n: m && m.n !== undefined ? m.n : ALL_RIGHTS.length });
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

export const fmtDT = (ms) => {
  const d = new Date(ms + 19800000);
  const two = (n) => String(n).padStart(2, "0");
  let h = d.getUTCHours();
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${two(h)}:${two(d.getUTCMinutes())} ${ap} IST`;
};

export async function logAct(env, from, text) {
  try {
    const arr = JSON.parse((await env.DB.get("log")) || "[]");
    arr.push({
      t: Date.now(),
      u: from.id,
      n: [from.first_name, from.last_name].filter(Boolean).join(" "),
      un: from.username || "",
      r: String(from.id) === String(env.OWNER_ID) ? "owner" : "sudo",
      a: String(text).slice(0, 160),
    });
    while (arr.length > 80) arr.shift();
    await env.DB.put("log", JSON.stringify(arr));
  } catch (e) { console.log("log failed", e.message); }
}

export const human = (ms) => {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 90) return `${sec} second${sec === 1 ? "" : "s"}`;
  const m = Math.round(sec / 60);
  if (m < 90) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"}`;
};

export async function addHistory(env, uid, entry) {
  const arr = JSON.parse((await env.DB.get(`ph:${uid}`)) || "[]");
  arr.push(entry);
  while (arr.length > 10) arr.shift();
  await env.DB.put(`ph:${uid}`, JSON.stringify(arr));
}

export const historyText = (uid, arr) => (arr.length
  ? [`${smallcaps("◈ plan history")} (ID ${uid})`, ...arr.slice().reverse().map((x, n) => `${n + 1}. ${fmtDT(x.t)} – ${x.label}${x.kind ? " (" + x.kind + ")" : ""} → until ${fmtT(x.exp)}`)].join("\n")
  : "No plan history yet. (Only plans given after this feature was added are listed.)");

export async function listPaid(env) {
  const out = [];
  let cursor, gets = 0;
  do {
    const page = await env.DB.list({ prefix: "p:", cursor });
    for (const k of page.keys) {
      let exp = k.metadata && k.metadata.exp;
      if (!exp && gets < 25) { gets++; exp = Number((await env.DB.get(k.name)) || 0); }
      out.push({ id: k.name.slice(2), exp: Number(exp) || 0 });
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

export async function statsText(env) {
  const now = Date.now();
  const users = await listKeys(env, "u:");
  const paid = await listPaid(env);
  const active = paid.filter((x) => x.exp > now);
  const soon = active.filter((x) => x.exp - now <= 3 * DAY);
  const banned = (await listKeys(env, "ban:")).length;
  const sudo = (await listKeys(env, "a:")).length;
  const alerts = (await listKeys(env, "nf:")).length;
  const coupons = (await listKeys(env, "cpn:")).length;
  const fresh = Number((await env.DB.get(`ns:${today()}`)) || 0);
  const fb = JSON.parse((await env.DB.get("fbs")) || '{"n":0,"sum":0}');
  return [
    smallcaps("◈ bot stats"),
    `Total users: ${users.length}`,
    `New users today: ${fresh}`,
    `Paid users (active): ${active.length}`,
    `Plans ending within 3 days: ${soon.length}`,
    `Alert subscribers: ${alerts}`,
    `Banned users: ${banned}`,
    `Sudo users: ${sudo}`,
    `Coupons: ${coupons}`,
    `Feedback rating: ${fb.n ? (fb.sum / fb.n).toFixed(1) + "/5 (" + fb.n + " ratings)" : "no ratings yet"}`,
  ].join("\n");
}

export const fancy = (t) => String(t).split(" ").map((w) => {
  if (!/[a-z]/i.test(w)) return w;
  if (/[0-9]/.test(w) || /^[^a-z]*[A-Z]{2,}/.test(w)) return w;
  const k = w.search(/[a-z]/i);
  return w.slice(0, k) + w[k].toUpperCase() + smallcaps(w.slice(k + 1));
}).join(" ");

export const activeSale = (cfg) => (cfg.sale && cfg.sale.until > Date.now() ? cfg.sale : null);

export const money = (inr, usd, pct) => {
  if (!pct) return `₹${inr} / $${usd}`;
  const i2 = Math.round((inr * (100 - pct)) / 100);
  const u2 = Number(((Number(usd) * (100 - pct)) / 100).toFixed(2));
  const u2s = Number.isInteger(u2) ? String(u2) : u2.toFixed(2);
  return `₹${inr} → ₹${i2} / $${usd} → $${u2s}`;
};

export const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const RIGHT_EMO = { upload: "📤", broadcast: "📣", ban: "🚫", paid: "💳", stats: "📊", coupons: "🏷", fsub: "📢", samples: "🎁", settings: "⚙️" };

export const helpRow = (c, d) => `${c} - ${smallcaps(d)}`;

export const helpHead = (h) => `\n◈ ${smallcaps(h)}`;

export async function listKeys(env, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await env.DB.list({ prefix, cursor });
    out.push(...page.keys.map((k) => k.name.slice(prefix.length)));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

