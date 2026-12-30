// Features: trial, find, export, expiring, schedule, catalog, restore.
import { ALL_RIGHTS, addHistory, fmtDT, fmtT, getAccess, getCfg, human, listKeys, listPaid, logAct, makeLink, putSudo, sign, smallcaps, tg, tgDoc, today } from "./core.js";
import { btn } from "./content.js";
export async function rememberUser(env, from) {
  const name = [from.first_name, from.last_name].filter(Boolean).join(" ");
  const un = from.username || "";
  const sig = JSON.stringify({ n: name, u: un });
  const cur = await env.DB.get(`pf:${from.id}`);
  if (cur === sig) return;
  await env.DB.put(`pf:${from.id}`, sig);
  if (un) await env.DB.put(`un:${un.toLowerCase()}`, String(from.id));
}

export async function giveTrial(env, id, cfg) {
  if (!cfg.trial.on) return "The free trial is not available right now.";
  const ac = await getAccess(env, id);
  if (ac.paid) return "You already have a paid plan.";
  if (await env.DB.get(`tr:${id}`)) return "You already used your free trial. See /plans for paid plans.";
  const exp = Date.now() + cfg.trial.ms;
  await env.DB.put(`p:${id}`, String(exp), { metadata: { exp } });
  await env.DB.put(`pd:${id}`, String(cfg.trial.ms));
  await env.DB.put(`tr:${id}`, "1");
  await addHistory(env, id, { t: Date.now(), label: human(cfg.trial.ms), exp, kind: "trial" });
  return `Your free trial (${human(cfg.trial.ms)}) is active until ${fmtT(exp)}. Enjoy!`;
}

export async function userInfoText(env, uid) {
  const cfg = await getCfg(env);
  const joined = await env.DB.get(`u:${uid}`);
  const ac = await getAccess(env, uid);
  const oldExp = Number((await env.DB.get(`p:${uid}`)) || 0);
  const cp = JSON.parse((await env.DB.get(`cp:${uid}`)) || "null");
  const pf = JSON.parse((await env.DB.get(`pf:${uid}`)) || "null");
  const nt = JSON.parse((await env.DB.get(`nt:${uid}`)) || "null");
  return [
    smallcaps("◈ user info"),
    `ID: ${uid}`,
    ...(pf ? [`Name: ${pf.n || "-"}${pf.u ? " (@" + pf.u + ")" : ""}`] : []),
    `Known to bot: ${joined ? "yes" : "no"}${Number(joined) > 1e12 ? " (joined " + fmtT(Number(joined)) + ")" : ""}`,
    `Plan: ${ac.paid ? "Paid until " + fmtT(ac.exp) : oldExp ? "Expired on " + fmtT(oldExp) : "Free (" + ac.used + "/" + cfg.freelimit + " links used today)"}`,
    `Free trial used: ${(await env.DB.get(`tr:${uid}`)) ? "yes" : "no"}`,
    `Coupon waiting: ${cp ? cp.name + " (" + cp.pct + "% off)" : "none"}`,
    `Banned: ${(await env.DB.get(`ban:${uid}`)) ? "yes" : "no"}`,
    `Sudo: ${(await env.DB.get(`a:${uid}`)) ? "yes" : "no"}`,
    `Upload alerts: ${(await env.DB.get(`nf:${uid}`)) ? "on" : "off"}`,
    ...(nt ? [`Note: ${nt.text} (by ${nt.by}, ${fmtDT(nt.t)})`] : []),
  ].join("\n");
}

export async function findUserText(env, q0) {
  const q = String(q0 || "").replace(/^@/, "").trim();
  if (!q) return "Usage: /find ID or /find @username\nExamples: /find 5551234567   /find @rahul_x";
  const uid = /^\d{5,15}$/.test(q) ? q : await env.DB.get(`un:${q.toLowerCase()}`);
  if (!uid) return "No user found. The bot learns a @username when that person opens the bot with /start.";
  return userInfoText(env, uid);
}

export const csvCell = (v) => {
  const t = String(v === undefined || v === null ? "" : v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export async function sendExport(env, chat, kind) {
  const rows = [];
  if (kind === "payments") {
    rows.push(["time_ist", "user_id", "plan", "until_ist", "given_by", "gift"]);
    let cursor, gets = 0;
    do {
      const pg = await env.DB.list({ prefix: "pay:", cursor });
      for (const k of pg.keys) {
        let m = k.metadata;
        if (!m && gets < 25) {
          gets++;
          const v = JSON.parse((await env.DB.get(k.name)) || "{}");
          m = { label: v.label || (v.days ? v.days + " days" : ""), exp: v.exp, by: v.by, gift: v.gift };
        }
        const [ts, uid] = k.name.slice(4).split(":");
        m = m || {};
        rows.push([fmtDT(Number(ts)), uid, m.label || "", m.exp ? fmtDT(m.exp) : "", m.by || "", m.gift ? "yes" : ""]);
      }
      cursor = pg.list_complete ? undefined : pg.cursor;
    } while (cursor);
  } else {
    const paid = new Map((await listPaid(env)).map((x) => [x.id, x.exp]));
    const banned = new Set(await listKeys(env, "ban:"));
    const sudoS = new Set(await listKeys(env, "a:"));
    const alerts = new Set(await listKeys(env, "nf:"));
    rows.push(["user_id", "joined_ist", "paid_until_ist", "banned", "sudo", "alerts"]);
    let cursor;
    do {
      const pg = await env.DB.list({ prefix: "u:", cursor });
      for (const k of pg.keys) {
        const uid = k.name.slice(2);
        const exp = paid.get(uid) || 0;
        rows.push([uid, k.metadata && k.metadata.t ? fmtDT(k.metadata.t) : "", exp > Date.now() ? fmtDT(exp) : exp ? "expired" : "", banned.has(uid) ? "yes" : "", sudoS.has(uid) ? "yes" : "", alerts.has(uid) ? "yes" : ""]);
      }
      cursor = pg.list_complete ? undefined : pg.cursor;
    } while (cursor);
  }
  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  return tgDoc(env, chat, `${kind}-${today()}.csv`, csv, kind === "payments" ? "Payment records (IST)." : "Users list (IST).", "text/csv");
}

export async function expiringReport(env, remind, win) {
  const now = Date.now();
  const soon = (await listPaid(env)).filter((x) => x.exp > now && x.exp - now <= win.ms).sort((p1, p2) => p1.exp - p2.exp);
  if (!soon.length) return { text: `No plans end within ${win.label}.`, sent: 0 };
  if (remind) {
    let sent = 0, left = 0;
    for (const x of soon) {
      if ((await env.DB.get(`rm:${x.id}`)) === String(x.exp)) continue;
      if (sent >= 12) { left++; continue; }
      const r = await tg(env, "sendMessage", { chat_id: x.id, text: `Reminder: your paid plan ends on ${fmtT(x.exp)}. See /plans and contact the owner to renew.` });
      if (r.ok) sent++;
      await env.DB.put(`rm:${x.id}`, String(x.exp), { expirationTtl: 864000 });
    }
    return { text: `Reminder sent to ${sent} user(s).${left ? ` ${left} more waiting - send /expiring remind again.` : ""}`, sent };
  }
  const lines = soon.slice(0, 40).map((x, n) => `${n + 1}. ${x.id} – ${human(x.exp - now)} left (${fmtT(x.exp)})`);
  return { text: [`${smallcaps("◈ plans ending soon")} (next ${win.label})`, ...lines, "", "Send reminders now: /expiring remind"].join("\n"), sent: 0 };
}

export const SCHEDULE_USAGE = [
  "Reply to the message you want to send, then use one of these:",
  "/schedule 20:00 - today 8 PM IST (tomorrow if it has passed)",
  "/schedule 2 hours - after 2 hours",
  "/schedule 27/12/2026 09:30 - a date and time (IST)",
  "Add who gets it at the end: all (default), expired, alerts",
  "Example: /schedule 20:00 expired",
  "",
  "/schedule list - see waiting messages",
  "/schedule cancel 1 - cancel number 1",
].join("\n");

export async function scheduleListText(env) {
  const keys = (await env.DB.list({ prefix: "sch:", limit: 20 })).keys;
  if (!keys.length) return "No scheduled messages.";
  const rows = [];
  for (const [n, k] of keys.entries()) {
    const job = JSON.parse((await env.DB.get(k.name)) || "{}");
    rows.push(`${n + 1}. ${fmtDT(Number(k.name.split(":")[1]))} – to ${job.aud || "all"} – by ${job.name || job.by}`);
  }
  return [`${smallcaps("◈ scheduled messages")}`, ...rows, "", "Cancel: /schedule cancel 1"].join("\n");
}

export async function runSchedules(env) {
  const now = String(Date.now()).padStart(14, "0");
  const page = await env.DB.list({ prefix: "sch:", limit: 5 });
  for (const k of page.keys) {
    const due = k.name.split(":")[1];
    if (due > now) break;
    const job = JSON.parse((await env.DB.get(k.name)) || "null");
    if (!job) { await env.DB.delete(k.name); continue; }
    const prefix = job.aud === "expired" ? "p:" : job.aud === "alerts" ? "nf:" : "u:";
    const pg = await env.DB.list({ prefix, limit: job.aud === "expired" ? 12 : 25, cursor: job.cursor });
    let sent = 0;
    for (const key of pg.keys) {
      const uid = key.name.slice(prefix.length);
      if (job.aud === "expired") {
        const exp = Number((key.metadata && key.metadata.exp) || (await env.DB.get(key.name)) || 0);
        if (!exp || exp > Date.now()) continue;
      }
      const r = await tg(env, "copyMessage", { chat_id: uid, from_chat_id: job.from, message_id: job.mid });
      if (r.ok) sent++;
    }
    job.sent = (job.sent || 0) + sent;
    if (pg.list_complete) {
      await env.DB.delete(k.name);
      await tg(env, "sendMessage", { chat_id: job.from, text: `Scheduled message finished: sent to ${job.sent} user(s).` });
      await logAct(env, { id: job.by, first_name: job.name, username: job.un }, `Scheduled message finished (${job.aud}): sent to ${job.sent} users`);
    } else {
      job.cursor = pg.cursor;
      await env.DB.put(k.name, JSON.stringify(job));
    }
    break;
  }
}

export const autoName = (m) => {
  const t = (m.caption || m.text || (m.document && m.document.file_name) || (m.video && m.video.file_name) || (m.audio && (m.audio.title || m.audio.file_name)) || "").split("\n")[0].trim();
  if (t) return Array.from(t).slice(0, 50).join("");
  return m.photo ? "Photo" : m.video ? "Video" : m.audio ? "Audio" : m.voice ? "Voice" : m.document ? "File" : "Upload";
};

export async function catalogPage(env, pg, q) {
  const items = [];
  let cursor;
  do {
    const page = await env.DB.list({ prefix: "lb:", cursor });
    for (const k of page.keys) if (k.metadata && k.metadata.name) items.push({ key: k.name, name: k.metadata.name, t: k.metadata.t || 0 });
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  items.sort((x, y) => y.t - x.t);
  const found = q ? items.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())) : items;
  const per = 8;
  const pages = Math.max(1, Math.ceil(found.length / per));
  pg = Math.min(Math.max(0, pg), pages - 1);
  const me = await tg(env, "getMe");
  const bot = me.result.username;
  const kb = [];
  for (const x of found.slice(pg * per, pg * per + per)) {
    const [f, l] = x.key.split(":")[2].split("-");
    const sig = await sign(env, `${f}-${l}`);
    kb.push([{ text: `📁 ${Array.from(x.name).slice(0, 32).join("")}`, url: `https://t.me/${bot}?start=${f}-${l}-${sig}` }]);
  }
  const qq = Array.from(q || "").slice(0, 25).join("");
  const nav = [];
  if (pg > 0) nav.push(btn("Prev", `cat:${pg - 1}:${qq}`));
  if (pg < pages - 1) nav.push(btn("Next", `cat:${pg + 1}:${qq}`));
  if (nav.length) kb.push(nav);
  const text = found.length
    ? `📚 ${smallcaps(q ? "search results" : "catalog")}: ${found.length}\n📄 ${smallcaps("page")} ${pg + 1} ${smallcaps("of")} ${pages}\n\nTap a name to open it.`
    : q ? "Nothing found for that word. Try another word." : "The catalog is empty for now.";
  return { text, kb };
}

export function sanitizeBackup(d) {
  if (!d || typeof d !== "object") return null;
  const ids = (v) => (Array.isArray(v) ? v.map(String).filter((x) => /^\d{1,15}$/.test(x)) : []);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const out = {
    users: ids(d.users).slice(0, 20000),
    banned: ids(d.banned),
    alerts: ids(d.alert_subscribers),
    paid: arr(d.paid).filter((x) => x && /^\d{1,15}$/.test(String(x.id)) && Number(x.exp) > 0).map((x) => ({ id: String(x.id), exp: Number(x.exp) })).slice(0, 5000),
    sudo: arr(d.sudo).map((x) => (x && typeof x === "object"
      ? { id: String(x.id), name: String(x.name || ""), username: String(x.username || ""), rights: arr(x.rights).filter((r) => ALL_RIGHTS.includes(r)) }
      : { id: String(x), name: "", username: "", rights: ["upload"] })).filter((x) => /^\d{1,15}$/.test(x.id)),
    coupons: arr(d.coupons).filter((x) => x && /^[A-Z0-9]{2,20}$/.test(String(x.name)) && Number(x.pct) >= 1 && Number(x.pct) <= 90)
      .map((x) => ({ name: String(x.name), pct: Number(x.pct), left: x.left === null || x.left === undefined ? null : Number(x.left) })),
    labels: arr(d.labels).filter((x) => x && /^\d{14}:\d+-\d+$/.test(String(x.key)))
      .map((x) => ({ key: String(x.key), name: String(x.name || "").slice(0, 60), t: Number(x.t) || 0 })).slice(0, 2000),
    settings: d.settings && typeof d.settings === "object" ? d.settings : null,
  };
  const total = out.users.length + out.paid.length + out.sudo.length + out.coupons.length + out.banned.length + out.labels.length;
  return total || out.settings ? out : null;
}

export async function runRestore(env, budget) {
  const raw = await env.DB.get("rsjob");
  if (!raw) return false;
  const job = JSON.parse(raw);
  const d = job.data;
  const steps = [
    [() => (d.settings ? [d.settings] : []), (x) => env.DB.put("cfg", JSON.stringify(x))],
    [() => d.coupons, (x) => env.DB.put(`cpn:${x.name}`, JSON.stringify({ pct: x.pct, left: x.left }))],
    [() => d.sudo, (x) => putSudo(env, x.id, { name: x.name, username: x.username, rights: x.rights })],
    [() => d.banned, (x) => env.DB.put(`ban:${x}`, "1")],
    [() => d.paid, (x) => env.DB.put(`p:${x.id}`, String(x.exp), { metadata: { exp: x.exp } })],
    [() => d.alerts, (x) => env.DB.put(`nf:${x}`, "1")],
    [() => d.labels, (x) => env.DB.put(`lb:${x.key}`, "1", { metadata: { name: x.name, t: x.t } })],
    [() => d.users, (x) => env.DB.put(`u:${x}`, "1")],
  ];
  let left = budget;
  while (left > 0 && job.step < steps.length) {
    const list = steps[job.step][0]();
    if (job.idx >= list.length) { job.step++; job.idx = 0; continue; }
    await steps[job.step][1](list[job.idx]);
    job.idx++; job.done++; left--;
  }
  if (job.step >= steps.length) {
    await env.DB.delete("rsjob");
    await tg(env, "sendMessage", { chat_id: job.by, text: `Restore finished: ${job.done} items written.` });
    await logAct(env, { id: job.by, first_name: "Restore" }, `Restore finished (${job.done} items)`);
  } else {
    await env.DB.put("rsjob", JSON.stringify(job));
  }
  return true;
}


export const UPLOAD_MAX = 100;

export const uploadStatus = (n) => ({
  text: `📤 ${smallcaps("upload mode is on")}\n${smallcaps("send your files one by one. when you are done, tap done.")}\n📥 ${smallcaps("files received")}: ${n} (${smallcaps("max")} ${UPLOAD_MAX})`,
  reply_markup: { inline_keyboard: [[btn(n ? `Done (${n})` : "Done", "pa:updone"), btn("Cancel", "pa:upcancel")]] },
});

export async function startUpload(env, id, chat) {
  const r = await tg(env, "sendMessage", { chat_id: chat, ...uploadStatus(0) });
  await env.DB.put(`up:${id}`, JSON.stringify({ sid: Math.random().toString(36).slice(2, 8), mid: r.result && r.result.message_id, chat }), { expirationTtl: 3600 });
}

export async function recordUpload(env, id, msg) {
  const raw = await env.DB.get(`up:${id}`);
  if (!raw) return false;
  const ses = JSON.parse(raw);
  const prefix = `upm:${id}:${ses.sid}:`;
  const have = (await listKeys(env, prefix)).length;
  if (have >= UPLOAD_MAX) {
    await tg(env, "sendMessage", { chat_id: id, text: `${UPLOAD_MAX} files reached. Tap Done.` });
    return true;
  }
  await env.DB.put(`${prefix}${String(msg.message_id).padStart(12, "0")}`, "1", { expirationTtl: 3700, metadata: { n: autoName(msg) } });
  if (ses.mid) await tg(env, "editMessageText", { chat_id: ses.chat, message_id: ses.mid, ...uploadStatus(have + 1) });
  return true;
}

export async function cancelUpload(env, id, chat) {
  const raw = await env.DB.get(`up:${id}`);
  if (!raw) return tg(env, "sendMessage", { chat_id: chat, text: "Upload mode is not on." });
  const ses = JSON.parse(raw);
  await env.DB.delete(`up:${id}`);
  if (ses.mid) await tg(env, "editMessageText", { chat_id: ses.chat, message_id: ses.mid, text: `❌ ${smallcaps("upload cancelled")}` });
}

export async function finishUpload(env, id, chat, from) {
  const raw = await env.DB.get(`up:${id}`);
  if (!raw) return tg(env, "sendMessage", { chat_id: chat, text: "Upload mode is not on. Send /upload to start." });
  const ses = JSON.parse(raw);
  await new Promise((res) => setTimeout(res, 1200));
  const pg = await env.DB.list({ prefix: `upm:${id}:${ses.sid}:` });
  const items = pg.keys.map((k) => ({ mid: Number(k.name.split(":").pop()), name: (k.metadata && k.metadata.n) || "" })).sort((x, y) => x.mid - y.mid).slice(0, UPLOAD_MAX);
  if (!items.length) return tg(env, "sendMessage", { chat_id: chat, text: "No files yet. Send your files first, then tap Done." });
  const r = await tg(env, "copyMessages", { chat_id: env.CHANNEL_ID, from_chat_id: id, message_ids: items.map((x) => x.mid) });
  if (!r.ok) return tg(env, "sendMessage", { chat_id: chat, text: `Could not save: ${r.description}` });
  await env.DB.delete(`up:${id}`);
  if (ses.mid) await tg(env, "editMessageText", { chat_id: ses.chat, message_id: ses.mid, text: `✅ ${smallcaps("upload finished")}: ${items.length} ${smallcaps("files")}` });
  const runs = [];
  for (const m of r.result.map((x) => x.message_id)) {
    const last = runs[runs.length - 1];
    if (last && m === last[1] + 1) last[1] = m; else runs.push([m, m]);
  }
  const base = items[0].name || "Upload";
  const lines = [], keys = [];
  const t0 = Date.now();
  for (const [n, [a, b]] of runs.entries()) {
    const name = runs.length === 1 ? `${base}${items.length > 1 ? ` (${items.length} files)` : ""}` : `${base} (part ${n + 1})`;
    const key = `lb:${String(t0 + n).padStart(14, "0")}:${a}-${b}`;
    await env.DB.put(key, "1", { metadata: { name: Array.from(name).slice(0, 50).join(""), t: t0 + n } });
    keys.push(key);
    lines.push(`${await makeLink(env, a, b)}`);
  }
  await logAct(env, from, `Uploaded ${items.length} files with upload mode`);
  await env.DB.put(`pend:${id}`, JSON.stringify({ act: "upname", keys }), { expirationTtl: 300 });
  await tg(env, "sendMessage", { chat_id: chat, text: `✅ ${smallcaps("saved")} ${items.length} ${smallcaps("files")}\n\n${lines.join("\n")}\n\n🏷 ${smallcaps("send a name for the catalog, or tap skip.")}\n(${smallcaps("now")}: ${Array.from(base).slice(0, 40).join("")}${items.length > 1 ? ` (${items.length} files)` : ""})`, reply_markup: { inline_keyboard: [[btn("Skip", "pa:upskip")]] } });
}
