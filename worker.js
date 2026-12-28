// File Store Bot v4 - Cloudflare Worker (English)
// Variables: BOT_TOKEN, OWNER_ID, CHANNEL_ID, SECRET
// KV binding: DB
// Cron trigger (auto-delete + expiry reminders): every 5 minutes (*/5 * * * *)
// Payments are manual: the user pays you (e.g. UPI), then an admin runs /addpaid.

const DAY = 86400000;

const SC = { a:"ᴀ",b:"ʙ",c:"ᴄ",d:"ᴅ",e:"ᴇ",f:"ꜰ",g:"ɢ",h:"ʜ",i:"ɪ",j:"ᴊ",k:"ᴋ",l:"ʟ",m:"ᴍ",n:"ɴ",o:"ᴏ",p:"ᴘ",q:"ǫ",r:"ʀ",s:"ꜱ",t:"ᴛ",u:"ᴜ",v:"ᴠ",w:"ᴡ",x:"x",y:"ʏ",z:"ᴢ" };
const smallcaps = (t) => t.toLowerCase().replace(/[a-z]/g, (c) => SC[c]);


const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const tg = async (env, method, body) => {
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

const tgDoc = async (env, chatId, filename, content, caption, mime = "application/json") => {
  const fd = new FormData();
  fd.append("chat_id", String(chatId));
  if (caption) fd.append("caption", caption);
  fd.append("document", new Blob([content], { type: mime }), filename);
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendDocument`, { method: "POST", body: fd });
  return r.json();
};

const sign = async (env, text) => {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return [...new Uint8Array(mac)].slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0")).join("");
};

const makeLink = async (env, first, last) => {
  const me = await tg(env, "getMe");
  const data = `${first}-${last}`;
  return `https://t.me/${me.result.username}?start=${data}-${await sign(env, data)}`;
};

const DEFAULT_PLANS = [
  { id: "p1", label: "1 week", inr: 80, usd: "1" },
  { id: "p2", label: "1 month", inr: 150, usd: "1.80" },
  { id: "p3", label: "3 months (best deal!)", inr: 250, usd: "3" },
  { id: "p4", label: "6 months", inr: 450, usd: "5.50" },
  { id: "p5", label: "12 months (maximum savings!)", inr: 800, usd: "10" },
  { id: "p6", label: "9 months", inr: 510, usd: "6.8", featured: true },
];
const DEFAULT_PERKS = [
  "Exclusive discounts – best value for money",
  "Flexible payment options – UPI & USDT (TRC20) accepted",
  "Full access – unlock all premium files in the bot",
  "No more annoying links – direct access via our bot",
];
const DEFAULT_FOOTER = "Unlock premium access today and enjoy unlimited access!";

const DEFAULT_CFG = { forcesub: false, fsub: [], autodel: 0, free: true, freelimit: 3, prices: {}, previews: [], payinfo: "", plansphoto: "", protect: false, welcome: "", startphoto: "", plans: DEFAULT_PLANS, perks: DEFAULT_PERKS, footer: DEFAULT_FOOTER, nextpid: 7, sale: null, trial: { on: true, ms: 3600000 } };
const getCfg = async (env) => ({ ...structuredClone(DEFAULT_CFG), ...JSON.parse((await env.DB.get("cfg")) || "{}") });
const putCfg = (env, c) => env.DB.put("cfg", JSON.stringify(c));

const today = () => new Date().toISOString().slice(0, 10);
const fmt = (ms) => new Date(ms).toISOString().slice(0, 10);
const fmtT = (ms) => new Date(ms + 19800000).toISOString().slice(0, 16).replace("T", " ") + " IST";
const UNITS = { s: 1e3, sec: 1e3, secs: 1e3, second: 1e3, seconds: 1e3, m: 6e4, min: 6e4, mins: 6e4, minute: 6e4, minutes: 6e4, h: 36e5, hr: 36e5, hrs: 36e5, hour: 36e5, hours: 36e5, d: DAY, day: DAY, days: DAY, w: 7 * DAY, week: 7 * DAY, weeks: 7 * DAY, mo: 30 * DAY, month: 30 * DAY, months: 30 * DAY, y: 365 * DAY, year: 365 * DAY, years: 365 * DAY };
function parseDuration(parts) {
  const m = parts.join(" ").trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*([a-z]*)$/);
  if (!m) return null;
  const unit = m[2] || "d";
  if (!UNITS[unit]) return null;
  const ms = Math.round(Number(m[1]) * UNITS[unit]);
  if (ms < 1000 || ms > 3650 * DAY) return null;
  return { ms, label: `${m[1]} ${m[2] || "days"}` };
}

async function getAccess(env, id) {
  const exp = Number((await env.DB.get(`p:${id}`)) || 0);
  if (exp > Date.now()) return { paid: true, exp };
  const used = Number((await env.DB.get(`fc:${id}:${today()}`)) || 0);
  return { paid: false, used };
}

async function notJoined(env, cfg, uid) {
  const out = [];
  for (const ch of cfg.fsub) {
    const m = await tg(env, "getChatMember", { chat_id: ch, user_id: uid });
    if (!m.ok || ["left", "kicked"].includes(m.result.status)) out.push(ch);
  }
  return out;
}

const RIGHTS = [
  ["upload", "Upload files"], ["broadcast", "Broadcast"], ["ban", "Ban & unban"], ["paid", "Paid plans"],
  ["stats", "Stats & user info"], ["coupons", "Coupons"], ["fsub", "Force subscribe"], ["samples", "Samples"], ["settings", "Settings"],
];
const ALL_RIGHTS = RIGHTS.map((r) => r[0]);

const NEEDS = {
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
  "/export": "owner", "/maintenance": "owner", "/label": "upload", "/note": "stats", "/health": "owner", "/restore": "owner",
  "/sale": "owner", "/backup": "owner", "/add_admins": "owner", "/del_admins": "owner", "/admin_list": "owner", "/payments_clear": "owner",
};

async function getSudo(env, id) {
  const v = await env.DB.get(`a:${id}`);
  if (!v) return null;
  if (v === "1") return { name: "", username: "", rights: [...ALL_RIGHTS] };
  try {
    const r = JSON.parse(v);
    return { name: r.name || "", username: r.username || "", rights: (r.rights || []).filter((x) => ALL_RIGHTS.includes(x)) };
  } catch (e) { return null; }
}
const putSudo = (env, uid, rec) => env.DB.put(`a:${uid}`, JSON.stringify(rec), { metadata: { name: rec.name, username: rec.username, n: rec.rights.length } });
const sudoLabel = (x) => (x.name ? x.name + (x.username ? ` (@${x.username})` : "") : x.username ? `@${x.username}` : `ID ${x.id}`);

async function whoIs(env, uid) {
  const r = await tg(env, "getChat", { chat_id: uid });
  if (r.ok && r.result) {
    return { name: [r.result.first_name, r.result.last_name].filter(Boolean).join(" ") || r.result.title || "", username: r.result.username || "" };
  }
  return { name: "", username: "" };
}

async function addSudo(env, uid, info) {
  const old = await getSudo(env, uid);
  if (old) return { rec: old, existed: true };
  const who = info && (info.name || info.username) ? info : await whoIs(env, uid);
  const rec = { name: who.name, username: who.username, rights: ["upload"] };
  await putSudo(env, uid, rec);
  return { rec, existed: false };
}

async function listSudo(env) {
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

const fmtDT = (ms) => {
  const d = new Date(ms + 19800000);
  const two = (n) => String(n).padStart(2, "0");
  let h = d.getUTCHours();
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${two(h)}:${two(d.getUTCMinutes())} ${ap} IST`;
};

async function logAct(env, from, text) {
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

const GUIDE = [
  { k: "basics", r: null, e: "📌", t: "Basics",
    what: "Learn the bot in one minute.",
    steps: ["Send {/panel} to open the buttons menu", "Send {/help} to see every command you can use", "Open How to use in the panel any time"],
    ex: [["/panel", "buttons menu"], ["/help", "list of your commands"], ["/guide", "this how-to menu"], ["/myrights", "see what you are allowed to do"], ["/id", "shows a Telegram ID number"]],
    tip: "Started something by mistake (like Edit)? Send cancel." },
  { k: "users", r: null, e: "👥", t: "What your users can do",
    what: "These commands work for everyone who opens the bot.",
    steps: ["Tell your users to send {/start} first", "Share file links so they get files", "Point them to {/plans} when they want more"],
    ex: [["/plans", "prices and the Buy button"], ["/preview", "free sample"], ["/myplan", "their plan and time left"], ["/trial", "free trial, one time"], ["/redeem DIWALI", "use a discount coupon"], ["/catalog", "newest uploads by name"], ["/search summer", "find uploads by name"], ["/history", "their plan history"], ["/support I paid but no plan", "message to the owner"], ["/feedback 5 Great bot!", "rating (1 to 5) and feedback"], ["/notify on", "alerts for new uploads"]],
    tip: "Users get their own ID with {/id}. You need it for {/addpaid}." },
  { k: "upload", r: "upload", e: "📤", t: "Upload files",
    what: "Send files to the bot and get a link to share.",
    steps: ["Send any file, photo, video or text to this bot", "The bot saves it and replies with a link", "Share the link. Whoever opens it gets the file"],
    ex: [["/genlink", "reply to an older message to get its link"], ["/batch https://t.me/c/123/10 https://t.me/c/123/15", "one link for many files (first and last post of the storage channel, max 100)"]],
    tip: "Each upload also gets a name from its caption, so it shows in the catalog." },
  { k: "catalog", r: "upload", e: "🔎", t: "Search and catalog",
    what: "Let people find your uploads by name.",
    steps: ["Upload a file. The bot names it from the caption or file name", "Rename it with {/label} if you want", "Users open {/catalog} or {/search}"],
    ex: [["/label https://t.me/YourBot?start=12-12-abc Summer Pack", "set or change the name of a link"], ["/label https://t.me/YourBot?start=12-12-abc off", "hide a link from the catalog"], ["/catalog", "newest uploads (users)"], ["/search summer", "uploads with summer in the name (users)"]],
    tip: "People still need access (paid plan or free limit) to open a file." },
  { k: "paid", r: "paid", e: "💳", t: "Paid plans",
    what: "Give a user paid access for a fixed time.",
    steps: ["The user pays you and sends their ID", "You send the command below", "The bot tells the user the plan is on"],
    ex: [["/addpaid 5551234567 30 days", "gives 30 days"], ["/addpaid 5551234567 12 hours", "gives 12 hours"], ["/removepaid 5551234567", "takes it back"], ["/listpaid", "who is paid right now"], ["/history 5551234567", "plan history of that user"]],
    tip: "The user sends {/id} to the bot to get their number. No unit means days." },
  { k: "stats", r: "stats", e: "📊", t: "Stats and user info",
    what: "See how the bot is doing and look up users.",
    steps: ["Use {/stats} for the totals", "Use {/users} to see everyone", "Use {/find} or {/info} for one person"],
    ex: [["/stats", "users, paid users, plans ending soon"], ["/users", "everyone who started the bot (tap a button to open a profile)"], ["/find @rahul_x", "find by username or ID"], ["/info 5551234567", "plan, trial, ban and notes of one user"], ["/note 5551234567 pays by crypto", "save a private note about a user"], ["/note 5551234567 clear", "remove that note"], ["/top_links", "most opened links"], ["/clicks https://t.me/YourBot?start=...", "how many times one link was opened"]],
    tip: "Notes show in {/info}. Only admins can see them." },
  { k: "coupons", r: "coupons", e: "🏷", t: "Coupons",
    what: "Give discounts with a code.",
    steps: ["Create a coupon", "Tell your users the code", "They send {/redeem CODE} and see lower prices in {/plans}"],
    ex: [["/coupon DIWALI 20 50", "20% off, works 50 times (the last number is optional)"], ["/coupon_list", "all coupons"], ["/coupon_del DIWALI", "remove a coupon"]],
    tip: "A sale and a coupon do not add up. The bigger discount is used." },
  { k: "fsub", r: "fsub", e: "📢", t: "Force subscribe",
    what: "Users must join your channel before they get files.",
    steps: ["Make this bot an admin in your channel", "Add the channel", "Turn force subscribe on"],
    ex: [["/add_fsub @mychannel", "add a channel (max 4)"], ["/forcesub on", "turn it on"], ["/fsub_chnl", "list channels"], ["/del_fsub @mychannel", "remove a channel"], ["/forcesub off", "turn it off"]],
    tip: "If the bot is not an admin in the channel, the check cannot work." },
  { k: "samples", r: "samples", e: "🎁", t: "Free samples",
    what: "Let buyers try before they pay.",
    steps: ["Send a sample file to the bot", "Reply to it with {/add_preview} (max 5)", "Users see it with the Free sample button or {/preview}"],
    ex: [["/add_preview", "add the replied file as a sample"], ["/clear_preview", "remove all samples"]],
    tip: "Samples also show when a user's free limit is over." },
  { k: "broadcast", r: "broadcast", e: "📣", t: "Broadcast",
    what: "Send one message to many users.",
    steps: ["Write your message to the bot (text, photo, anything)", "Reply to it with a command below", "If there are many users the bot sends in parts and shows a continue command"],
    ex: [["/broadcast", "to all users"], ["/broadcast_expired", "to users whose plan ended"], ["/notify_send", "to users who turned alerts on"]],
    tip: "To send later, use {/schedule} instead." },
  { k: "schedule", r: "broadcast", e: "🗓", t: "Schedule a message",
    what: "Send a message at a time you choose.",
    steps: ["Write the message to the bot", "Reply to it with the schedule command", "Keep the message in this chat until it is sent"],
    ex: [["/schedule 20:00", "today 8 PM IST (tomorrow if it has passed)"], ["/schedule 2 hours", "after 2 hours"], ["/schedule 27/12/2026 09:30", "a date and time (IST)"], ["/schedule 20:00 expired", "only expired users"], ["/schedule list", "waiting messages"], ["/schedule cancel 1", "cancel number 1"]],
    tip: "It goes out in parts, about 25 users every 5 minutes." },
  { k: "ban", r: "ban", e: "🚫", t: "Ban and unban",
    what: "Stop a user from using the bot.",
    steps: ["Get the user's ID with {/find} or {/users}", "Ban the user", "Unban any time"],
    ex: [["/add_banuser 5551234567", "ban"], ["/del_banuser 5551234567", "unban"], ["/banuser_list", "all banned users"]],
    tip: "A banned user gets no replies." },
  { k: "settings", r: "settings", e: "⚙️", t: "Settings",
    what: "Change how the bot behaves.",
    steps: ["Pick a setting", "Send the command", "Check it in {/panel} then Settings"],
    ex: [["/free off", "only paid users get files (on = free users allowed)"], ["/set_free_limit 3", "free links per day"], ["/auto_del 30", "files delete after 30 minutes (0 = off)"], ["/protect on", "users cannot forward or save files"], ["/set_welcome Hello {name}!", "welcome text"], ["/set_start_photo", "reply to a photo"], ["/set_plans_photo", "reply to a photo"], ["/set_pay UPI: name@bank", "shown under /plans"]],
    tip: "Put the word name inside curly brackets in the welcome text to show the user's name." },
  { k: "trial", r: "settings", e: "🆓", t: "Free trial",
    what: "Let a person try paid access once for free.",
    steps: ["The user sends {/trial} or taps Free trial under /plans", "It works one time per person", "Change the time or turn it off"],
    ex: [["/set_trial 2 hours", "trial time"], ["/set_trial off", "turn off"], ["/set_trial on", "turn on"]],
    tip: "{/info 5551234567} shows if a person already used the trial." },
  { k: "expiring", r: "paid", e: "⏳", t: "Expiring plans",
    what: "See and remind users whose plan is ending.",
    steps: ["Check who is ending soon", "Send reminders now if you want", "The bot also reminds by itself 2 days before the end"],
    ex: [["/expiring", "next 3 days"], ["/expiring 7 days", "next 7 days"], ["/expiring remind", "send them a reminder now"]],
    tip: "Reminders go to 12 people at a time. Send it again for the rest." },
  { k: "gift", r: "paid", e: "🎁", t: "Gifts",
    what: "Give a plan without a payment.",
    steps: ["Send the gift command", "The user gets a gift message", "It shows as (gift) in {/payments}"],
    ex: [["/gift 5551234567 1 day", "gift 1 day"], ["/gift 5551234567 3 hours", "gift 3 hours"]],
    tip: "Gifts also appear in the activity log." },
  { k: "owner", r: "owner", e: "👑", t: "Owner tools",
    what: "Things only the owner can do.",
    steps: ["Open {/panel} and pick a section", "Plans, Sale, Sudo users and Activity log are owner only", "Use the commands for quick work"],
    ex: [["/sale 20 24h", "20% sale for 24 hours (/sale off to stop)"], ["/give_sudo 5551234567", "make someone a sudo user"], ["/sudolist", "sudo users with names"], ["/backup", "download users and plans"]],
    tip: "Plan prices: Panel, Plans, Edit 1, then send 250 3 (Rs 250 and $3)." },
  { k: "export", r: "owner", e: "📥", t: "Export (CSV)",
    what: "Get your data in a file for Excel or Google Sheets.",
    steps: ["Send the command", "Open the file in a spreadsheet app"],
    ex: [["/export", "users list"], ["/export payments", "payment records"]],
    tip: "Also in Panel, Users and stats, Export users CSV." },
  { k: "maintenance", r: "owner", e: "🚧", t: "Maintenance mode",
    what: "Pause the bot for users while you work.",
    steps: ["Turn it on with a message", "Work on the bot", "Turn it off"],
    ex: [["/maintenance on Back in 1 hour", "users see your text"], ["/maintenance off", "bot works again"], ["/maintenance", "shows the status"]],
    tip: "Owner and sudo users can still use the bot." },
  { k: "feedback", r: "owner", e: "💬", t: "Feedback",
    what: "Hear from your users.",
    steps: ["Users send {/feedback 5 Great bot!}", "You get 'Feedback from ...' in the bot", "Reply to that message to answer the user"],
    ex: [["/feedback 5 Great bot!", "what a user sends (rating 1 to 5 is optional)"]],
    tip: "{/stats} shows the average rating." },
  { k: "health", r: "owner", e: "🩺", t: "Bot health",
    what: "Check that everything works.",
    steps: ["Send the command", "Green means fine, orange means look at it", "If Telegram is not connected, open the /setup link again"],
    ex: [["/health", "connection, storage, auto jobs, maintenance and waiting jobs"]],
    tip: "Auto jobs (cron) should show a recent time. If not, check the Cron trigger in Cloudflare." },
  { k: "restore", r: "owner", e: "♻️", t: "Restore a backup",
    what: "Put your data back from a backup file.",
    steps: ["Keep the file you got from {/backup}", "Send that file to the bot, then reply to it with {/restore}", "Tap Yes restore. It runs in small parts and the bot tells you when it is done"],
    ex: [["/backup", "download a backup file"], ["/restore", "reply to a backup file with this"]],
    tip: "Make a fresh {/backup} before you restore. Same IDs are replaced." },
];

const human = (ms) => {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 90) return `${sec} second${sec === 1 ? "" : "s"}`;
  const m = Math.round(sec / 60);
  if (m < 90) return `${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"}`;
};

async function rememberUser(env, from) {
  const name = [from.first_name, from.last_name].filter(Boolean).join(" ");
  const un = from.username || "";
  const sig = JSON.stringify({ n: name, u: un });
  const cur = await env.DB.get(`pf:${from.id}`);
  if (cur === sig) return;
  await env.DB.put(`pf:${from.id}`, sig);
  if (un) await env.DB.put(`un:${un.toLowerCase()}`, String(from.id));
}

async function giveTrial(env, id, cfg) {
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

async function userInfoText(env, uid) {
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

async function findUserText(env, q0) {
  const q = String(q0 || "").replace(/^@/, "").trim();
  if (!q) return "Usage: /find ID or /find @username\nExamples: /find 5551234567   /find @rahul_x";
  const uid = /^\d{5,15}$/.test(q) ? q : await env.DB.get(`un:${q.toLowerCase()}`);
  if (!uid) return "No user found. The bot learns a @username when that person opens the bot with /start.";
  return userInfoText(env, uid);
}

const csvCell = (v) => {
  const t = String(v === undefined || v === null ? "" : v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

async function sendExport(env, chat, kind) {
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

async function expiringReport(env, remind, win) {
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

const SCHEDULE_USAGE = [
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

async function scheduleListText(env) {
  const keys = (await env.DB.list({ prefix: "sch:", limit: 20 })).keys;
  if (!keys.length) return "No scheduled messages.";
  const rows = [];
  for (const [n, k] of keys.entries()) {
    const job = JSON.parse((await env.DB.get(k.name)) || "{}");
    rows.push(`${n + 1}. ${fmtDT(Number(k.name.split(":")[1]))} – to ${job.aud || "all"} – by ${job.name || job.by}`);
  }
  return [`${smallcaps("◈ scheduled messages")}`, ...rows, "", "Cancel: /schedule cancel 1"].join("\n");
}

async function runSchedules(env) {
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

async function addHistory(env, uid, entry) {
  const arr = JSON.parse((await env.DB.get(`ph:${uid}`)) || "[]");
  arr.push(entry);
  while (arr.length > 10) arr.shift();
  await env.DB.put(`ph:${uid}`, JSON.stringify(arr));
}

const historyText = (uid, arr) => (arr.length
  ? [`${smallcaps("◈ plan history")} (ID ${uid})`, ...arr.slice().reverse().map((x, n) => `${n + 1}. ${fmtDT(x.t)} – ${x.label}${x.kind ? " (" + x.kind + ")" : ""} → until ${fmtT(x.exp)}`)].join("\n")
  : "No plan history yet. (Only plans given after this feature was added are listed.)");

const autoName = (m) => {
  const t = (m.caption || m.text || (m.document && m.document.file_name) || (m.video && m.video.file_name) || (m.audio && (m.audio.title || m.audio.file_name)) || "").split("\n")[0].trim();
  if (t) return Array.from(t).slice(0, 50).join("");
  return m.photo ? "Photo" : m.video ? "Video" : m.audio ? "Audio" : m.voice ? "Voice" : m.document ? "File" : "Upload";
};

async function catalogPage(env, pg, q) {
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

function sanitizeBackup(d) {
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

async function runRestore(env, budget) {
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

async function listPaid(env) {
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

async function statsText(env) {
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

async function sendPreview(env, chatId, cfg) {
  if (!cfg.previews.length) return;
  await tg(env, "sendMessage", { chat_id: chatId, text: "Here is a free sample:" });
  await tg(env, "copyMessages", { chat_id: chatId, from_chat_id: env.CHANNEL_ID, message_ids: cfg.previews });
}

const fancy = (t) => String(t).split(" ").map((w) => {
  if (!/[a-z]/i.test(w)) return w;
  if (/[0-9]/.test(w) || /^[^a-z]*[A-Z]{2,}/.test(w)) return w;
  const k = w.search(/[a-z]/i);
  return w.slice(0, k) + w[k].toUpperCase() + smallcaps(w.slice(k + 1));
}).join(" ");

const activeSale = (cfg) => (cfg.sale && cfg.sale.until > Date.now() ? cfg.sale : null);

const money = (inr, usd, pct) => {
  if (!pct) return `₹${inr} / $${usd}`;
  const i2 = Math.round((inr * (100 - pct)) / 100);
  const u2 = Number(((Number(usd) * (100 - pct)) / 100).toFixed(2));
  const u2s = Number.isInteger(u2) ? String(u2) : u2.toFixed(2);
  return `₹${inr} → ₹${i2} / $${usd} → $${u2s}`;
};

const plansText = (cfg, pct, banner) => {
  const reg = cfg.plans.filter((p) => !p.featured);
  const feat = cfg.plans.find((p) => p.featured);
  const out = ["Pʀᴇᴍɪᴜᴍ Pʟᴀɴꜱ:"];
  if (banner) out.push("", banner);
  out.push("", ...reg.map((p, n) => `${n % 2 ? "➤" : "➥"} ${money(p.inr, p.usd, pct)} – ${fancy(p.label)}`));
  if (cfg.perks.length) out.push("", "›› Wʜʏ Gᴏ Pʀᴇᴍɪᴜᴍ?", ...cfg.perks.map((l) => `›› ${fancy(l)}`));
  if (feat) {
    out.push("─────────────────────", "Bᴇꜱᴛ Pʀᴇᴍɪᴜᴍ Pᴀᴄᴋᴀɢᴇ ~", "─────────────────────",
      `• Pʀɪᴄᴇ: ${money(feat.inr, feat.usd, pct)}`, `• Dᴜʀᴀᴛɪᴏɴ: ${fancy(feat.label)}`);
  }
  out.push("─────────────────────", `💳 ${fancy(cfg.footer)}`);
  return out.join("\n");
};

const plansKb = (env, cfg) => ({
  reply_markup: { inline_keyboard: [
    [{ text: `🛒 ${smallcaps("Buy now")}`, url: ownerHref(env) }, { text: `🎁 ${smallcaps("Sample")}`, callback_data: "preview" }],
    ...(cfg && cfg.trial && cfg.trial.on ? [[{ text: `🆓 ${smallcaps("Free trial")}`, callback_data: "trial" }]] : []),
  ] },
});

async function sendPlans(env, id, cfg, extra) {
  const cp = JSON.parse((await env.DB.get(`cp:${id}`)) || "null");
  const sale = activeSale(cfg);
  let pct = 0, banner = "";
  if (sale && (!cp || sale.pct >= cp.pct)) {
    pct = sale.pct;
    banner = `🔥 Sᴀʟᴇ: ${pct}% Oꜰꜰ – Eɴᴅꜱ ${fmtT(sale.until)}`;
  } else if (cp) {
    pct = cp.pct;
    banner = `🎟 Cᴏᴜᴘᴏɴ ${cp.name}: ${pct}% Oꜰꜰ`;
  }
  const base = plansText(cfg, pct, banner);
  const text = cfg.payinfo ? `${base}\n\n${cfg.payinfo}` : base;
  if (cfg.plansphoto) {
    if (text.length <= 1000) {
      return tg(env, "sendPhoto", { chat_id: id, photo: cfg.plansphoto, caption: text, ...extra });
    }
    await tg(env, "sendPhoto", { chat_id: id, photo: cfg.plansphoto });
  }
  return tg(env, "sendMessage", { chat_id: id, text, ...extra });
}

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const startKb = (env) => ({
  reply_markup: { inline_keyboard: [
    [{ text: `💎 ${smallcaps("Premium plans & prices")}`, callback_data: "plans" }],
    [{ text: `🎁 ${smallcaps("Free sample")}`, callback_data: "preview" }, { text: `👤 ${smallcaps("My plan")}`, callback_data: "myplan" }],
    [{ text: `📞 ${smallcaps("Contact owner")}`, url: ownerHref(env) }],
  ] },
});

async function ownerName(env) {
  let n = await env.DB.get("ownername");
  if (!n) {
    const r = await tg(env, "getChat", { chat_id: env.OWNER_ID });
    n = (r.ok && r.result && (r.result.first_name || r.result.title)) || "Owner";
    if (r.ok) await env.DB.put("ownername", n);
  }
  return n;
}

async function sendWelcome(env, id, name, cfg, isAdmin) {
  const photo = cfg.startphoto || cfg.plansphoto;
  const extra = { ...startKb(env) };
  let text;
  if (cfg.welcome) {
    text = cfg.welcome.split("{name}").join(name);
  } else {
    const ac = await getAccess(env, id);
    const plan = isAdmin ? "Oᴡɴᴇʀ / Sᴜᴅᴏ" : ac.paid ? `Pʀᴇᴍɪᴜᴍ (ᴜɴᴛɪʟ ${fmtT(ac.exp)})` : "Fʀᴇᴇ";
    const links = isAdmin || ac.paid ? "Uɴʟɪᴍɪᴛᴇᴅ" : cfg.free ? `${ac.used}/${cfg.freelimit}` : "Pᴀɪᴅ ᴏɴʟʏ";
    const sale0 = activeSale(cfg);
    const minp = cfg.plans.reduce((m, p) => (m === null || p.inr < m.inr ? p : m), null);
    const cheap = minp ? (sale0 ? `₹${minp.inr} → ₹${Math.round((minp.inr * (100 - sale0.pct)) / 100)}` : `₹${minp.inr}`) : "";
    const owner = await ownerName(env);
    text = [
      "<blockquote>➲ <b>Fɪʟᴇ Vᴀᴜʟᴛ Pʀᴇᴍɪᴜᴍ</b></blockquote>",
      "<blockquote>◉ Fᴀꜱᴛ ꜰɪʟᴇ ꜱʜᴀʀɪɴɢ ʙᴏᴛ ᴡɪᴛʜ ꜱᴀᴍᴘʟᴇꜱ, ᴘʀᴇᴍɪᴜᴍ ᴘʟᴀɴꜱ ᴀɴᴅ ɪɴꜱᴛᴀɴᴛ ᴅᴇʟɪᴠᴇʀʏ.</blockquote>",
      "<blockquote>➲ <b>Kᴇʏ ꜰᴇᴀᴛᴜʀᴇꜱ:</b>\n◉ Oᴘᴇɴ ᴀɴʏ ʟɪɴᴋ, ɢᴇᴛ ꜰɪʟᴇꜱ ɪɴꜱᴛᴀɴᴛʟʏ\n◉ Fʀᴇᴇ ꜱᴀᴍᴘʟᴇ ʙᴇꜰᴏʀᴇ ʏᴏᴜ ʙᴜʏ\n◉ Pʀᴇᴍɪᴜᴍ ᴘʟᴀɴꜱ ꜱᴛᴀʀᴛ ꜰʀᴏᴍ " + cheap + "\n◉ Pʀᴏᴛᴇᴄᴛᴇᴅ ꜰɪʟᴇꜱ ᴀɴᴅ ᴀᴜᴛᴏ-ᴅᴇʟᴇᴛᴇ</blockquote>",
      ...(sale0 ? [`<blockquote>🔥 Sᴀʟᴇ ʟɪᴠᴇ: ${sale0.pct}% ᴏꜰꜰ ᴛɪʟʟ ${fmtT(sale0.until)}</blockquote>`] : []),
      `<blockquote>➲ <b>Uꜱᴇʀ ɪɴꜰᴏ:</b>\n◉ Uꜱᴇʀ: ${esc(name)}\n◉ ID: <code>${id}</code>\n◉ Pʟᴀɴ: ${plan}\n◉ Lɪɴᴋꜱ ᴜꜱᴇᴅ ᴛᴏᴅᴀʏ: ${links}</blockquote>`,
      "<blockquote>≡ Nᴇᴡ ʜᴇʀᴇ? Uꜱᴇ /redeem WELCOME20 ꜰᴏʀ 20% ᴏꜰꜰ ʏᴏᴜʀ ꜰɪʀꜱᴛ ᴘʟᴀɴ.</blockquote>",
      `<blockquote>≡ Mᴀɪɴᴛᴀɪɴᴇᴅ ʙʏ: <a href="tg://user?id=${env.OWNER_ID}">${esc(owner)}</a></blockquote>`,
    ].join("\n");
    extra.parse_mode = "HTML";
  }
  if (photo) {
    if (text.length <= 1000) return tg(env, "sendPhoto", { chat_id: id, photo, caption: text, ...extra });
    await tg(env, "sendPhoto", { chat_id: id, photo });
  }
  return tg(env, "sendMessage", { chat_id: id, text, ...extra });
}

let OWNER_URL_CACHE = null;
async function ownerUrl(env) {
  if (OWNER_URL_CACHE) return OWNER_URL_CACHE;
  let un = await env.DB.get("ownerun");
  if (un === null) {
    const r = await tg(env, "getChat", { chat_id: env.OWNER_ID });
    un = r.ok && r.result && r.result.username ? r.result.username : "-";
    await env.DB.put("ownerun", un);
  }
  OWNER_URL_CACHE = un !== "-" ? `https://t.me/${un}` : `tg://user?id=${env.OWNER_ID}`;
  return OWNER_URL_CACHE;
}
const ownerHref = (env) => OWNER_URL_CACHE || `tg://user?id=${env.OWNER_ID}`;

const EMO = {
  "Back": "🔙", "Refresh": "🔄", "Prev": "⬅️", "Newer": "⬅️", "Find user": "🔍", "Users list": "👥", "Yes restore": "✅", "Export users CSV": "📤",
  "List paid users": "📋", "Expiring soon": "⏳", "Remind them": "🔔", "Turn on": "🟢", "Turn off": "🔴",
  "Show samples": "👀", "Clear samples": "🗑", "Delete: off": "⏱", "10 min": "⏱", "30 min": "⏱", "60 min": "⏱",
  "Protect on": "🔒", "Protect off": "🔓", "Free on": "🟢", "Free off": "🔴", "Limit -1": "➖", "Limit +1": "➕",
  "Trial on": "🟢", "Trial off": "🔴", "Maintenance on": "🚧", "Maintenance off": "✅",
  "Edit": "✏️", "Delete": "🗑", "Best": "⭐", "Add plan": "➕", "Edit perks": "✏️", "Edit footer": "✏️",
  "Yes, delete": "✅", "Cancel": "❌", "Custom": "🛠", "Stop sale": "🛑", "Add sudo": "➕",
  "All yes": "🟢", "All no": "🔴", "Remove sudo": "🗑", "Scheduled messages": "🗓",
  "Plans": "💎", "Sale": "🔥", "Sudo users": "👮", "Activity log": "🧾", "Users & stats": "📊", "Paid plans": "💳",
  "Force subscribe": "📢", "Samples": "🎁", "Coupons": "🏷", "Auto-delete & protect": "⏱", "Broadcast": "📣",
  "Settings": "⚙️", "How to use": "📖",
};
const EMO_AFTER = { Next: "➡️", Older: "➡️" };
const emo = (t) => EMO[t] || EMO[String(t).split(" ")[0]] || (/%/.test(t) ? "🔥" : "");
const btn = (t, d) => ({
  text: EMO_AFTER[t] ? `${smallcaps(t)} ${EMO_AFTER[t]}` : `${emo(t) ? emo(t) + " " : ""}${smallcaps(t)}`,
  callback_data: d,
});
const RIGHT_EMO = { upload: "📤", broadcast: "📣", ban: "🚫", paid: "💳", stats: "📊", coupons: "🏷", fsub: "📢", samples: "🎁", settings: "⚙️" };
const GUIDE_EMO = { basics: "📌", upload: "📤", paid: "💳", stats: "📊", coupons: "🏷", fsub: "📢", samples: "🎁", broadcast: "📣", ban: "🚫", settings: "⚙️", trial: "🆓", expiring: "⏳", gift: "🎁", find: "🔍", schedule: "🗓", owner: "👑", export: "📤", maintenance: "🚧", feedback: "💬" };

async function usersPage(env, pg) {
  const ids = await listKeys(env, "u:");
  const per = 10;
  const pages = Math.max(1, Math.ceil(ids.length / per));
  pg = Math.min(Math.max(0, pg), pages - 1);
  const fresh = Number((await env.DB.get(`ns:${today()}`)) || 0);
  const kb = [];
  const lines = [];
  let fetched = 0;
  const cut = (t, k) => Array.from(String(t)).slice(0, k).join("").trim();
  let n = pg * per;
  for (const uid of ids.slice(pg * per, pg * per + per)) {
    n++;
    let pf = JSON.parse((await env.DB.get(`pf:${uid}`)) || "null");
    if (!pf && fetched < 6) {
      fetched++;
      const w = await whoIs(env, uid);
      if (w.name || w.username) {
        pf = { n: w.name, u: w.username };
        await env.DB.put(`pf:${uid}`, JSON.stringify(pf));
        if (w.username) await env.DB.put(`un:${w.username.toLowerCase()}`, uid);
      }
    }
    const full = cut((pf && pf.n) || "Unknown", 30);
    const un = pf && pf.u ? "@" + pf.u : "no username";
    lines.push(`${n}. ${esc(full)} • ${esc(un)} • <code>${uid}</code>`);
    const label = `👤 ${n}. ${cut(full, 14)} • ${un}`;
    kb.push([pf && pf.u ? { text: label, url: `https://t.me/${pf.u}` } : { text: label, callback_data: `pa:uopen:${uid}` }]);
  }
  const nav = [];
  if (pg > 0) nav.push(btn("Prev", `pn:ulist:${pg - 1}`));
  if (pg < pages - 1) nav.push(btn("Next", `pn:ulist:${pg + 1}`));
  if (nav.length) kb.push(nav);
  kb.push([btn("Refresh", `pn:ulist:${pg}`), btn("Back", "pn:main")]);
  return {
    html: true,
    text: `👥 ${smallcaps("users started the bot")}: ${ids.length}\n🆕 ${smallcaps("new today")}: ${fresh} • 📄 ${smallcaps("page")} ${pg + 1} ${smallcaps("of")} ${pages}\n\n${lines.join("\n")}\n\nTap a button to open that profile.`,
    kb,
  };
}

const richText = (t) => String(t).split(/(\{[^}]+\})/).map((x) => (x.startsWith("{") && x.endsWith("}") ? `<code>${esc(x.slice(1, -1))}</code>` : esc(smallcaps(x)))).join("");

function guideTopicHtml(tp) {
  const nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];
  const out = [`<b>${tp.e} ${esc(smallcaps(tp.t))}</b>`];
  out.push(`<blockquote>📌 <i>${esc(smallcaps("What it does"))}</i>\n${richText(tp.what)}</blockquote>`);
  if (tp.steps && tp.steps.length) out.push(`<blockquote>🪜 <i>${esc(smallcaps("Steps"))}</i>\n${tp.steps.map((x, n) => `${nums[n] || "▪️"} ${richText(x)}`).join("\n")}</blockquote>`);
  if (tp.ex && tp.ex.length) out.push(`<blockquote>💡 <i>${esc(smallcaps("Examples"))}</i> ${esc(smallcaps("(tap a command to copy)"))}\n${tp.ex.map(([c, d]) => `<code>${esc(c)}</code>\n↳ ${richText(d)}`).join("\n\n")}</blockquote>`);
  if (tp.tip) out.push(`<blockquote>⚠️ ${richText("Tip: " + tp.tip)}</blockquote>`);
  return out.join("\n");
}

async function panelView(env, page, viewer = { owner: true, rights: ALL_RIGHTS }) {
  const cfg = await getCfg(env);
  const b = btn;
  const back = [b("Back", "pn:main")];
  const onoff = (v) => (v ? "ON" : "OFF");
  const bn = (t, d) => ({ text: t, callback_data: d });
  const canView = (r) => !r || viewer.owner || (r !== "owner" && viewer.rights.includes(r));
  if (page === "log" || page.startsWith("log:")) {
    const pg = Number(page.split(":")[1]) || 0;
    const all = JSON.parse((await env.DB.get("log")) || "[]").reverse();
    const per = 8;
    const lines = all.slice(pg * per, pg * per + per).map((x, n) =>
      `${pg * per + n + 1}) ${fmtDT(x.t)}\n   ${x.n || "User"}${x.un ? " (@" + x.un + ")" : ""} • ID ${x.u} [${x.r}]\n   ${x.a}`);
    const nav = [];
    if (pg > 0) nav.push(b("Newer", `pn:log:${pg - 1}`));
    if ((pg + 1) * per < all.length) nav.push(b("Older", `pn:log:${pg + 1}`));
    const kb = [];
    if (nav.length) kb.push(nav);
    kb.push([b("Refresh", `pn:log:${pg}`)], back);
    return { text: `${smallcaps("◈ activity log")} (${all.length})\n\n${lines.join("\n\n") || "Nothing logged yet."}`, kb };
  }
  if (page === "guide") {
    const open = GUIDE.filter((tp) => canView(tp.r));
    const kb = [];
    for (let n = 0; n < open.length; n += 2) kb.push(open.slice(n, n + 2).map((tp) => bn(`${tp.e} ${smallcaps(tp.t)}`, `pn:g:${tp.k}`)));
    kb.push(back);
    return { text: `${smallcaps("◈ how to use")}\nPick a topic. Each one shows steps and examples.`, kb };
  }
  if (page.startsWith("g:")) {
    const tp = GUIDE.find((x) => x.k === page.slice(2));
    if (!tp || !canView(tp.r)) return { text: "Topic not found.", kb: [[b("Back", "pn:guide")]] };
    return { html: true, text: guideTopicHtml(tp), kb: [[b("Back to topics", "pn:guide")]] };
  }
  if (page === "sudo") {
    const list = await listSudo(env);
    const kb = list.map((x) => [bn(`👮 ${sudoLabel(x)} • ${x.n}/${ALL_RIGHTS.length}`, `pn:sudou:${x.id}`)]);
    kb.push([b("Add sudo", "pa:sudoadd"), ...back]);
    return { text: `${smallcaps("◈ sudo users")} (${list.length})\nTap a person to see or change their rights.${list.length ? "" : "\n\nNo sudo users yet."}`, kb };
  }
  if (page.startsWith("sudou:")) {
    const uid = page.slice(6);
    const sd = await getSudo(env, uid);
    if (!sd) return { text: "This sudo user was not found.", kb: [[b("Back", "pn:sudo")]] };
    if (!sd.name && !sd.username) {
      const w = await whoIs(env, uid);
      if (w.name || w.username) { sd.name = w.name; sd.username = w.username; await putSudo(env, uid, sd); }
    }
    const kb = RIGHTS.map(([key, label]) => {
      const on = sd.rights.includes(key);
      return [bn(`${on ? "✅ " : ""}${RIGHT_EMO[key] || ""} ${smallcaps(label)}: ${smallcaps("Yes")}`, `pa:sr:${uid}:${key}:1`), bn(`${on ? "" : "❌ "}${smallcaps("No")}`, `pa:sr:${uid}:${key}:0`)];
    });
    kb.push([b("All yes", `pa:sra:${uid}:1`), b("All no", `pa:sra:${uid}:0`)], [b("Remove sudo", `pa:srm:${uid}`), b("Back", "pn:sudo")]);
    return { text: `${smallcaps("◈ rights")}: ${sudoLabel({ ...sd, id: uid })}\nID: ${uid}\nRights on: ${sd.rights.length} of ${ALL_RIGHTS.length}`, kb };
  }
  if (page.startsWith("ulist:")) return usersPage(env, Number(page.slice(6)) || 0);
  if (page === "users") {
    const kb = [[b("Refresh", "pn:users"), b("Find user", "pa:findask")], [b("Users list", "pn:ulist:0")]];
    if (viewer.owner) kb.push([b("Export users CSV", "pa:export")]);
    kb.push(back);
    return { text: await statsText(env), kb };
  }
  if (page === "plans") {
    const lines = cfg.plans.map((p, n) => `${n + 1}. ${p.label} – ₹${p.inr} / $${p.usd}${p.featured ? " ★" : ""}`);
    const kb = cfg.plans.map((p, n) => [b(`Edit ${n + 1}`, `pa:pe:${p.id}`), b(`Delete ${n + 1}`, `pn:confdel:${p.id}`), b(`Best ${n + 1}`, `pa:pb:${p.id}`)]);
    kb.push([b("Add plan", "pa:padd"), b("Edit perks", "pa:perks")], [b("Edit footer", "pa:footer")], back);
    return { text: `${smallcaps("◈ plans")}\n${lines.join("\n") || "No plans yet."}\n\n★ = shown as the Best Premium Package\nPerks lines: ${cfg.perks.length}`, kb };
  }
  if (page.startsWith("confdel:")) {
    const pl = cfg.plans.find((x) => x.id === page.slice(8));
    return {
      text: pl ? `Delete this plan?\n\n${pl.label} – ₹${pl.inr} / $${pl.usd}` : "Plan not found.",
      kb: pl ? [[b("Yes, delete", `pa:pdy:${pl.id}`), b("Cancel", "pn:plans")]] : [[b("Back", "pn:plans")]],
    };
  }
  if (page === "sale") {
    const sl = activeSale(cfg);
    return {
      text: `${smallcaps("◈ sale")}\n${sl ? `Running: ${sl.pct}% off until ${fmtT(sl.until)}` : "No sale is running."}\n\nThe sale lowers all plan prices for everyone. If a user has a bigger coupon, the bigger discount is used.`,
      kb: [
        [b("20% • 24h", "pa:sale_20_24h"), b("30% • 24h", "pa:sale_30_24h")],
        [b("20% • 3 days", "pa:sale_20_3d"), b("50% • 24h", "pa:sale_50_24h")],
        [b("Custom", "pa:sale_custom"), b("Stop sale", "pa:sale_off")],
        back,
      ],
    };
  }
  if (page === "paid") {
    const paid = (await listPaid(env)).filter((x) => x.exp > Date.now());
    return {
      text: `${smallcaps("◈ paid plans")}\nActive paid users: ${paid.length}\n\nGive a plan: /addpaid ID 12 hours\nRemove a plan: /removepaid ID`,
      kb: [[b("List paid users", "pa:listpaid")], [b("Expiring soon", "pa:expiring"), b("Remind them", "pa:expremind")], back],
    };
  }
  if (page === "fsub") {
    return {
      text: `${smallcaps("◈ force subscribe")}\nStatus: ${onoff(cfg.forcesub)}\nChannels: ${cfg.fsub.length ? cfg.fsub.join(", ") : "none"}\n\nAdd: /add_fsub @channel\nRemove: /del_fsub @channel`,
      kb: [[b("Turn on", "pa:fsub_on"), b("Turn off", "pa:fsub_off")], back],
    };
  }
  if (page === "samples") {
    return {
      text: `${smallcaps("◈ free samples")}\nSamples saved: ${cfg.previews.length}/5\n\nAdd: reply to a file with /add_preview`,
      kb: [[b("Show samples", "pa:show_prev"), b("Clear samples", "pa:clear_prev")], back],
    };
  }
  if (page === "coupons") {
    const names = (await listKeys(env, "cpn:")).slice(0, 15);
    const rows = [];
    for (const n of names) {
      const c = JSON.parse((await env.DB.get(`cpn:${n}`)) || "{}");
      rows.push(`${n} - ${c.pct}% off - ${c.left === null ? "unlimited" : c.left + " left"}`);
    }
    return {
      text: `${smallcaps("◈ coupons")}\n${rows.length ? rows.join("\n") : "No coupons yet."}\n\nCreate: /coupon NAME 20 50\nRemove: /coupon_del NAME`,
      kb: [back],
    };
  }
  if (page === "auto") {
    return {
      text: `${smallcaps("◈ auto-delete & protect")}\nAuto-delete: ${cfg.autodel ? cfg.autodel + " min" : "OFF"}\nProtect content: ${onoff(cfg.protect)}`,
      kb: [
        [b("Delete: off", "pa:ad_0"), b("10 min", "pa:ad_10"), b("30 min", "pa:ad_30"), b("60 min", "pa:ad_60")],
        [b("Protect on", "pa:prot_on"), b("Protect off", "pa:prot_off")],
        back,
      ],
    };
  }
  if (page === "broadcast") {
    return {
      text: `${smallcaps("◈ broadcast")}\nWrite your message, then reply to it with one of these:\n\n/broadcast - all users\n/broadcast_expired - expired paid users\n/notify_send - users who turned alerts on\n\nLater: reply with /schedule 20:00 (see How to use)`,
      kb: [[b("Scheduled messages", "pa:schlist")], back],
    };
  }
  if (page === "settings") {
    const maintOn = !!(await env.DB.get("maint"));
    return {
      text: `${smallcaps("◈ settings")}\nFree users: ${onoff(cfg.free)}\nFree links per day: ${cfg.freelimit}\nWelcome text: ${cfg.welcome ? "custom" : "default"}\nWelcome photo: ${cfg.startphoto ? "set" : "not set"}\nPlans photo: ${cfg.plansphoto ? "set" : "not set"}\nPayment details: ${cfg.payinfo ? "set" : "not set"}\nFree trial: ${cfg.trial.on ? "ON (" + human(cfg.trial.ms) + ")" : "OFF"}\nMaintenance mode: ${maintOn ? "ON" : "OFF"}\n\nChange: /set_welcome, /set_start_photo, /set_plans_photo, /set_pay`,
      kb: [[b("Free on", "pa:free_on"), b("Free off", "pa:free_off")], [b("Limit -1", "pa:lim_down"), b("Limit +1", "pa:lim_up")], [b("Trial on", "pa:trial_on"), b("Trial off", "pa:trial_off")], [b("Maintenance on", "pa:maint_on"), b("Maintenance off", "pa:maint_off")], back],
    };
  }
  const items = [
    ["Plans", "pn:plans", "owner"], ["Sale", "pn:sale", "owner"], ["Sudo users", "pn:sudo", "owner"], ["Activity log", "pn:log", "owner"],
    ["Users & stats", "pn:users", "stats"], ["Paid plans", "pn:paid", "paid"], ["Force subscribe", "pn:fsub", "fsub"], ["Samples", "pn:samples", "samples"],
    ["Coupons", "pn:coupons", "coupons"], ["Auto-delete & protect", "pn:auto", "settings"], ["Broadcast", "pn:broadcast", "broadcast"], ["Settings", "pn:settings", "settings"],
    ["How to use", "pn:guide", null],
  ].filter((it) => canView(it[2]));
  const rows = [];
  for (let n = 0; n < items.length; n += 2) rows.push(items.slice(n, n + 2).map((it) => b(it[0], it[1])));
  return { text: `${smallcaps("◈ admin panel")}\nChoose a section.`, kb: rows };
}

function panelRight(data) {
  if (data.startsWith("pn:")) {
    const pg = data.slice(3);
    if (/^(plans|sale|confdel:|sudo|log)/.test(pg)) return "owner";
    if (pg.startsWith("ulist")) return "stats";
    return ({ users: "stats", paid: "paid", fsub: "fsub", samples: "samples", coupons: "coupons", auto: "settings", broadcast: "broadcast", settings: "settings" })[pg] || null;
  }
  const act = data.slice(3);
  if (/^(pe:|pdy:|pb:|padd|perks|footer|sale_|sudo|sr:|sra:|srm:|maint_|export|rs)/.test(act)) return "owner";
  if (act.startsWith("fsub_")) return "fsub";
  if (act.startsWith("uopen:")) return "stats";
  if (/^(ad_|prot_|free_|lim_|trial_)/.test(act)) return "settings";
  if (act === "expiring" || act === "expremind") return "paid";
  if (act === "schlist") return "broadcast";
  if (act === "findask") return "stats";
  if (act === "clear_prev" || act === "show_prev") return "samples";
  if (act === "listpaid") return "paid";
  return null;
}

async function handlePanel(env, cq) {
  const id = cq.from.id;
  const isOwn = String(id) === String(env.OWNER_ID);
  const sudoRec = isOwn ? null : await getSudo(env, id);
  if ((!isOwn && !sudoRec) || !cq.message) return;
  const chat = cq.message.chat.id, mid = cq.message.message_id;
  const L = (t) => logAct(env, cq.from, t);
  let page = "main";
  const need = panelRight(cq.data);
  if (need === "owner" && !isOwn) return tg(env, "sendMessage", { chat_id: chat, text: "Only the owner can do this." });
  if (need && need !== "owner" && !isOwn && !sudoRec.rights.includes(need)) return tg(env, "sendMessage", { chat_id: chat, text: "You do not have this right. Ask the owner." });
  const ask = async (pend, prompt) => {
    await env.DB.put(`pend:${id}`, JSON.stringify(pend), { expirationTtl: 300 });
    return tg(env, "sendMessage", { chat_id: chat, text: prompt });
  };
  if (cq.data.startsWith("pn:")) page = cq.data.slice(3);
  else {
    const act = cq.data.slice(3);
    const cfg = await getCfg(env);
    if (act.startsWith("pe:")) {
      const pl = cfg.plans.find((x) => x.id === act.slice(3));
      if (!pl) return tg(env, "sendMessage", { chat_id: chat, text: "Plan not found." });
      return ask({ act: "edit", pid: pl.id }, `Send the new price for: ${pl.label}\n\nExample: 250 3\n(₹250 and $3)\n\nTo rename it too: 250 3 | 3 months (best deal!)\n\nSend cancel to stop. This waits 5 minutes.`);
    }
    else if (act === "padd") return ask({ act: "add" }, "Send the new plan like this:\nname | rupees | dollars\n\nExample: 2 weeks | 120 | 1.50\n\nSend cancel to stop. This waits 5 minutes.");
    else if (act === "perks") return ask({ act: "perks" }, `Send the new "Why go premium" lines, one per line (max 6).\n\nNow:\n${cfg.perks.join("\n") || "(none)"}\n\nSend cancel to stop. This waits 5 minutes.`);
    else if (act === "footer") return ask({ act: "footer" }, `Send the new last line of the plans message.\n\nNow: ${cfg.footer}\n\nSend cancel to stop. This waits 5 minutes.`);
    else if (act === "sale_custom") return ask({ act: "sale" }, "Send the sale like this:\ndiscount time\n\nExamples: 20 24h, 30 3 days, 15 90 minutes\n\nSend cancel to stop. This waits 5 minutes.");
    else if (act === "sale_off") { cfg.sale = null; await putCfg(env, cfg); await L("Stopped the sale (panel)"); page = "sale"; }
    else if (act.startsWith("sale_")) {
      const parts = act.split("_");
      const d = parseDuration([parts[2] || ""]);
      const pct = Number(parts[1]);
      if (d && pct >= 1 && pct <= 90) { cfg.sale = { pct, until: Date.now() + d.ms }; await putCfg(env, cfg); await L(`Started a ${pct}% sale for ${d.label} (panel)`); }
      page = "sale";
    }
    else if (act.startsWith("pdy:")) { const gone = cfg.plans.find((x) => x.id === act.slice(4)); cfg.plans = cfg.plans.filter((x) => x.id !== act.slice(4)); await putCfg(env, cfg); await L(`Deleted plan: ${gone ? gone.label + " (₹" + gone.inr + ")" : act.slice(4)}`); page = "plans"; }
    else if (act.startsWith("pb:")) {
      const pid = act.slice(3);
      const was = cfg.plans.find((x) => x.id === pid);
      const wasOn = !!(was && was.featured);
      cfg.plans.forEach((x) => { x.featured = false; });
      if (was && !wasOn) was.featured = true;
      await L(`${was && !wasOn ? "Set" : "Cleared"} best package: ${was ? was.label : pid}`);
      await putCfg(env, cfg); page = "plans";
    }
    else if (act === "trial_on" || act === "trial_off") { cfg.trial.on = act === "trial_on"; await putCfg(env, cfg); await L(`Free trial turned ${cfg.trial.on ? "on" : "off"} (panel)`); page = "settings"; }
    else if (act === "maint_on" || act === "maint_off") {
      if (act === "maint_on") await env.DB.put("maint", "The bot is under maintenance. Please try again in a little while.");
      else await env.DB.delete("maint");
      await L(`Maintenance mode turned ${act === "maint_on" ? "on" : "off"} (panel)`);
      page = "settings";
    }
    else if (act === "expiring" || act === "expremind") {
      const rep = await expiringReport(env, act === "expremind", { ms: 3 * DAY, label: "3 days" });
      if (act === "expremind" && rep.sent) await L(`Sent expiry reminders to ${rep.sent} users (panel)`);
      return tg(env, "sendMessage", { chat_id: chat, text: rep.text });
    }
    else if (act === "schlist") return tg(env, "sendMessage", { chat_id: chat, text: await scheduleListText(env) });
    else if (act === "export") {
      await L("Exported users CSV (panel)");
      const r = await sendExport(env, chat, "users");
      if (!r.ok) return tg(env, "sendMessage", { chat_id: chat, text: `Export failed: ${r.description}` });
      return;
    }
    else if (act === "findask") return ask({ act: "find" }, "Send the user's ID or @username.\n\nExamples: 5551234567 or @rahul_x\n\nSend cancel to stop. This waits 5 minutes.");
    else if (act === "rsno") {
      await env.DB.delete(`rs:${id}`);
      return tg(env, "sendMessage", { chat_id: chat, text: "Restore cancelled." });
    }
    else if (act === "rsok") {
      const raw = await env.DB.get(`rs:${id}`);
      if (!raw) return tg(env, "sendMessage", { chat_id: chat, text: "This restore request expired. Send /restore again." });
      await env.DB.put("rsjob", JSON.stringify({ data: JSON.parse(raw), step: 0, idx: 0, by: id, done: 0 }));
      await env.DB.delete(`rs:${id}`);
      await L("Started restoring a backup");
      await tg(env, "sendMessage", { chat_id: chat, text: "Restore started. It runs in small parts (about 35 items every 5 minutes) and I will message you when it is finished." });
      await runRestore(env, 20);
      return;
    }
    else if (act.startsWith("uopen:")) {
      const uid = act.slice(6);
      const pf = JSON.parse((await env.DB.get(`pf:${uid}`)) || "null");
      const nm = (pf && pf.n) || "User";
      return tg(env, "sendMessage", { chat_id: chat, parse_mode: "HTML", text: `👤 <a href="tg://user?id=${uid}">${esc(nm)}</a>\nID: <code>${uid}</code>${pf && pf.u ? "\n@" + esc(pf.u) : ""}\n\nTap the name to open the profile.` });
    }
    else if (act === "sudoadd") return ask({ act: "sudoadd" }, "Send the person's Telegram ID (numbers), or forward any message from that person to me.\n\nSend cancel to stop. This waits 5 minutes.");
    else if (act.startsWith("sr:")) {
      const [, uid, right, val] = act.split(":");
      const sd = await getSudo(env, uid);
      if (sd && ALL_RIGHTS.includes(right)) {
        sd.rights = sd.rights.filter((x) => x !== right);
        if (val === "1") sd.rights.push(right);
        await putSudo(env, uid, sd);
        await L(`Sudo ${sudoLabel({ ...sd, id: uid })}: ${RIGHTS.find((r) => r[0] === right)[1]} → ${val === "1" ? "Yes" : "No"}`);
      }
      page = `sudou:${uid}`;
    }
    else if (act.startsWith("sra:")) {
      const [, uid, val] = act.split(":");
      const sd = await getSudo(env, uid);
      if (sd) { sd.rights = val === "1" ? [...ALL_RIGHTS] : []; await putSudo(env, uid, sd); await L(`Sudo ${sudoLabel({ ...sd, id: uid })}: all rights → ${val === "1" ? "Yes" : "No"}`); }
      page = `sudou:${uid}`;
    }
    else if (act.startsWith("srm:")) { await env.DB.delete(`a:${act.slice(4)}`); await L(`Removed sudo user ${act.slice(4)}`); page = "sudo"; }
    else if (act === "fsub_on" || act === "fsub_off") { cfg.forcesub = act === "fsub_on"; await putCfg(env, cfg); await L(`Force subscribe turned ${cfg.forcesub ? "on" : "off"} (panel)`); page = "fsub"; }
    else if (act.startsWith("ad_")) { cfg.autodel = Number(act.slice(3)) || 0; await putCfg(env, cfg); await L(`Auto delete set to ${cfg.autodel ? cfg.autodel + " minute(s)" : "off"} (panel)`); page = "auto"; }
    else if (act === "prot_on" || act === "prot_off") { cfg.protect = act === "prot_on"; await putCfg(env, cfg); await L(`Protect content turned ${cfg.protect ? "on" : "off"} (panel)`); page = "auto"; }
    else if (act === "free_on" || act === "free_off") { cfg.free = act === "free_on"; await putCfg(env, cfg); await L(`Free users turned ${cfg.free ? "on" : "off"} (panel)`); page = "settings"; }
    else if (act === "lim_up" || act === "lim_down") { cfg.freelimit = Math.max(0, Math.min(100, cfg.freelimit + (act === "lim_up" ? 1 : -1))); await putCfg(env, cfg); await L(`Free limit set to ${cfg.freelimit} links per day (panel)`); page = "settings"; }
    else if (act === "clear_prev") { cfg.previews = []; await putCfg(env, cfg); await L("Removed all free samples (panel)"); page = "samples"; }
    else if (act === "show_prev") {
      if (!cfg.previews.length) return tg(env, "sendMessage", { chat_id: chat, text: "No samples saved." });
      return sendPreview(env, chat, cfg);
    }
    else if (act === "listpaid") {
      const rows = (await listPaid(env)).filter((x) => x.exp > Date.now()).slice(0, 50).map((x) => `${x.id} - until ${fmtT(x.exp)}`);
      return tg(env, "sendMessage", { chat_id: chat, text: rows.length ? rows.join("\n") : "No paid users right now." });
    }
  }
  const v = await panelView(env, page, { owner: isOwn, rights: sudoRec ? sudoRec.rights : [] });
  await tg(env, "editMessageText", { chat_id: chat, message_id: mid, text: v.text, reply_markup: { inline_keyboard: v.kb }, ...(v.html ? { parse_mode: "HTML" } : {}) });
}

async function handleCb(env, cq) {
  const id = cq.from.id;
  await tg(env, "answerCallbackQuery", { callback_query_id: cq.id });
  await ownerUrl(env);
  if (await env.DB.get(`ban:${id}`)) return;
  const mt = await env.DB.get("maint");
  if (mt && String(id) !== String(env.OWNER_ID) && !(await env.DB.get(`a:${id}`))) return tg(env, "sendMessage", { chat_id: id, text: mt });
  if (cq.data && (cq.data.startsWith("pn:") || cq.data.startsWith("pa:"))) return handlePanel(env, cq);
  if (cq.data && cq.data.startsWith("cat:") && cq.message) {
    const [, n, ...rest] = cq.data.split(":");
    const v = await catalogPage(env, Number(n) || 0, rest.join(":"));
    return tg(env, "editMessageText", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, text: v.text, reply_markup: { inline_keyboard: v.kb } });
  }
  const cfg = await getCfg(env);
  if (cq.data === "preview") {
    if (!cfg.previews.length) return tg(env, "sendMessage", { chat_id: id, text: "No sample is available right now." });
    return sendPreview(env, id, cfg);
  }
  if (cq.data === "plans") return sendPlans(env, id, cfg, plansKb(env, cfg));
  if (cq.data === "trial") return tg(env, "sendMessage", { chat_id: id, text: await giveTrial(env, id, cfg) });
  if (cq.data === "myplan") {
    const ac = await getAccess(env, id);
    let t;
    if (ac.paid) t = `Your paid plan is active until ${fmtT(ac.exp)}.`;
    else if (!cfg.free) t = "You do not have a paid plan. This content is for paid users only.";
    else t = `Free plan: ${ac.used}/${cfg.freelimit} links used today. See /plans for a paid plan.`;
    return tg(env, "sendMessage", { chat_id: id, text: t });
  }
}

const helpRow = (c, d) => `${c} - ${smallcaps(d)}`;
const helpHead = (h) => `\n◈ ${smallcaps(h)}`;

async function listKeys(env, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await env.DB.list({ prefix, cursor });
    out.push(...page.keys.map((k) => k.name.slice(prefix.length)));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

async function saveMsg(env, id, m, say) {
  const r = await tg(env, "copyMessage", { chat_id: env.CHANNEL_ID, from_chat_id: id, message_id: m.message_id });
  if (!r.ok) return say(`Could not save: ${r.description}`);
  const tNow = Date.now();
  await env.DB.put(`lb:${String(tNow).padStart(14, "0")}:${r.result.message_id}-${r.result.message_id}`, "1", { metadata: { name: autoName(m), t: tNow } });
  return say(await makeLink(env, r.result.message_id, r.result.message_id));
}

async function handlePending(env, id, pend, text, say, fwd, hiddenFwd, actor) {
  const retry = async (m) => {
    await env.DB.put(`pend:${id}`, JSON.stringify(pend), { expirationTtl: 300 });
    return say(m);
  };
  if (text.trim().toLowerCase() === "cancel") return say("Cancelled.");
  const cfg = await getCfg(env);
  const done = async (note) => {
    await putCfg(env, cfg);
    await logAct(env, actor || { id }, note);
    const v = await panelView(env, pend.act === "sale" ? "sale" : "plans");
    return say(`${note}\n\n${v.text}`, { reply_markup: { inline_keyboard: v.kb } });
  };
  const money1 = (x) => Math.round(Number(String(x).replace(/[₹,\s]/g, "")));
  const usd1 = (x) => String(x || "").replace(/[$,\s]/g, "");
  if (pend.act === "edit") {
    const pl = cfg.plans.find((x) => x.id === pend.pid);
    if (!pl) return say("Plan not found.");
    const [pricePart, ...rest] = text.split("|");
    const t = pricePart.trim().split(/\s+/);
    const inr = money1(t[0]);
    const usd = usd1(t[1]);
    if (!(inr > 0) || !(Number(usd) > 0)) return retry("I could not read that. Send two numbers, like: 250 3");
    pl.inr = inr; pl.usd = usd;
    const lab = rest.join("|").trim();
    if (lab) pl.label = lab.slice(0, 40);
    return done(`Saved: ${pl.label} – ₹${pl.inr} / $${pl.usd}`);
  }
  if (pend.act === "add") {
    const parts = text.split("|").map((x) => x.trim());
    const inr = money1(parts[1]);
    const usd = usd1(parts[2]);
    if (!parts[0] || !(inr > 0) || !(Number(usd) > 0)) return retry("Send it like this: name | rupees | dollars\nExample: 2 weeks | 120 | 1.50");
    if (cfg.plans.length >= 8) return say("Maximum 8 plans. Delete one first.");
    cfg.plans.push({ id: `p${cfg.nextpid++}`, label: parts[0].slice(0, 40), inr, usd });
    return done(`Added: ${parts[0]} – ₹${inr} / $${usd}`);
  }
  if (pend.act === "perks") {
    cfg.perks = text.trim() === "-" ? [] : text.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 6).map((x) => x.slice(0, 90));
    return done(`Saved ${cfg.perks.length} perk line(s).`);
  }
  if (pend.act === "footer") {
    cfg.footer = text.trim().slice(0, 120);
    return done("Footer saved.");
  }
  if (pend.act === "sale") {
    const parts = text.trim().split(/\s+/);
    const pct = Number(String(parts[0]).replace("%", ""));
    const d = parseDuration(parts.slice(1));
    if (!(pct >= 1 && pct <= 90) || !d) return retry("Send it like: 20 24h\n(discount, then time: minutes, hours or days)");
    cfg.sale = { pct, until: Date.now() + d.ms };
    return done(`Sale started: ${pct}% off until ${fmtT(cfg.sale.until)}.`);
  }
  if (pend.act === "find") return say(await findUserText(env, text.trim()));
  if (pend.act === "sudoadd") {
    const uid = fwd ? String(fwd.id) : /^\d{5,15}$/.test((text || "").trim()) ? text.trim() : "";
    if (!uid) return retry(hiddenFwd ? "That person hides their profile, so I cannot read the ID. Please type the ID (numbers)." : "Send the ID as numbers only, or forward a message from that person.");
    if (uid === String(env.OWNER_ID)) return say("That is you, the owner. You already have every right.");
    const info = fwd ? { name: [fwd.first_name, fwd.last_name].filter(Boolean).join(" "), username: fwd.username || "" } : null;
    const { existed } = await addSudo(env, uid, info);
    if (!existed) await logAct(env, actor || { id }, `Added sudo user ${uid}`);
    const v = await panelView(env, `sudou:${uid}`);
    return say(`${existed ? "Already a sudo user." : "Sudo user added with only Upload files = Yes."}\n\n${v.text}`, { reply_markup: { inline_keyboard: v.kb } });
  }
  return say("Nothing to do.");
}

async function handle(env, msg) {
  if (msg.chat.type !== "private") return;
  const id = msg.from.id;
  const isOwner = String(id) === String(env.OWNER_ID);
  const sudo = isOwner ? null : await getSudo(env, id);
  const isAdmin = isOwner || !!sudo;
  const can = (r) => (r === "owner" ? isOwner : isOwner || (!!sudo && sudo.rights.includes(r)));
  const L = (t) => logAct(env, msg.from, t);
  const viewer = { owner: isOwner, rights: sudo ? sudo.rights : [] };
  const text = msg.text || "";
  const [cmdRaw, a, b] = text.split(/\s+/);
  const ALIAS = { "/give_sudo": "/add_admins", "/remove_sudo": "/del_admins", "/sudolist": "/admin_list" };
  const cmd0 = (cmdRaw || "").split("@")[0].toLowerCase();
  const cmd = ALIAS[cmd0] || cmd0;
  const say = (t, extra) => tg(env, "sendMessage", { chat_id: id, text: t, ...extra });
  await ownerUrl(env);
  const ownerBtn = { reply_markup: { inline_keyboard: [[{ text: `📞 ${smallcaps("Contact owner")}`, url: ownerHref(env) }]] } };

  if (cmd === "/id") return say(`Your ID: ${id}`);
  if (await env.DB.get(`ban:${id}`)) return;
  if (!(await env.DB.get(`u:${id}`))) {
    await env.DB.put(`u:${id}`, String(Date.now()), { metadata: { t: Date.now() } });
    const nk = `ns:${today()}`;
    await env.DB.put(nk, String(Number((await env.DB.get(nk)) || 0) + 1), { expirationTtl: 172800 });
  }

  const maint = await env.DB.get("maint");
  if (maint && !isAdmin) return say(maint);

  if (cmd === "/start") {
    await rememberUser(env, msg.from);
    if (!a) return sendWelcome(env, id, msg.from.first_name || "there", await getCfg(env), isAdmin);
    const [first, last, sig] = a.split("-");
    if (sig !== (await sign(env, `${first}-${last}`))) return say("This link is invalid.");
    const cfg = await getCfg(env);

    if (cfg.forcesub && cfg.fsub.length && !isAdmin) {
      const missing = await notJoined(env, cfg, id);
      if (missing.length) {
        const me = await tg(env, "getMe");
        const rows = missing.map((ch) => [{ text: `📢 ${smallcaps("Join")} ${ch}`, url: `https://t.me/${String(ch).replace("@", "")}` }]);
        rows.push([{ text: `✅ ${smallcaps("I have joined")}`, url: `https://t.me/${me.result.username}?start=${a}` }]);
        return say("Please join the channel(s) below to get the file.", { reply_markup: { inline_keyboard: rows } });
      }
    }

    let access = { paid: true };
    if (!isAdmin) {
      access = await getAccess(env, id);
      if (!access.paid) {
        if (!cfg.free) {
          await say("This content is for paid users only. See /plans for prices.", ownerBtn);
          return sendPreview(env, id, cfg);
        }
        if (access.used >= cfg.freelimit) {
          await say(`Your free limit for today (${cfg.freelimit}) is over. Try again tomorrow or see /plans for a paid plan.`, ownerBtn);
          return sendPreview(env, id, cfg);
        }
      }
    }

    const ids = [];
    for (let i = Number(first); i <= Number(last); i++) ids.push(i);
    const r = await tg(env, "copyMessages", { chat_id: id, from_chat_id: env.CHANNEL_ID, message_ids: ids, protect_content: !!cfg.protect && !isAdmin });
    if (!r.ok) return say("File not found.");
    if (!isAdmin) {
      const lk = `lc:${first}-${last}`;
      await env.DB.put(lk, String(Number((await env.DB.get(lk)) || 0) + 1));
    }
    if (!isAdmin && !access.paid) {
      await env.DB.put(`fc:${id}:${today()}`, String(access.used + 1), { expirationTtl: 172800 });
    }
    if (cfg.autodel > 0) {
      const due = String(Date.now() + cfg.autodel * 60000).padStart(14, "0");
      await env.DB.put(`del:${due}:${id}`, JSON.stringify(r.result.map((x) => x.message_id)));
      await say(`This file will be deleted in ${cfg.autodel} minute(s). Please save it first.`);
    }
    return;
  }

  if (cmd === "/plans") { const c1 = await getCfg(env); return sendPlans(env, id, c1, plansKb(env, c1)); }

  if (cmd === "/redeem") {
    const name = (a || "").toUpperCase();
    if (!name) return say("Usage: /redeem CODE");
    const c = JSON.parse((await env.DB.get(`cpn:${name}`)) || "null");
    if (!c || (c.left !== null && c.left <= 0)) return say("This coupon is invalid or finished.");
    if (c.left !== null) { c.left -= 1; await env.DB.put(`cpn:${name}`, JSON.stringify(c)); }
    await env.DB.put(`cp:${id}`, JSON.stringify({ name, pct: c.pct }));
    return say(`Coupon ${name} applied: ${c.pct}% off. Send /plans to see your new prices.`);
  }

  if (cmd === "/preview") {
    const cfg = await getCfg(env);
    if (!cfg.previews.length) return say("No sample is available right now.");
    return sendPreview(env, id, cfg);
  }

  if (cmd === "/myplan") {
    const cfg = await getCfg(env);
    const ac = await getAccess(env, id);
    if (ac.paid) return say(`Your paid plan is active until ${fmtT(ac.exp)}.`);
    if (!cfg.free) return say("You do not have a paid plan. This content is for paid users only.", ownerBtn);
    return say(`Free plan: ${ac.used}/${cfg.freelimit} links used today. See /plans for a paid plan.`, ownerBtn);
  }

  if (cmd === "/trial") return say(await giveTrial(env, id, await getCfg(env)));

  if (cmd === "/history") {
    const who = isAdmin && can("paid") && /^\d{5,15}$/.test(a || "") ? a : id;
    return say(historyText(who, JSON.parse((await env.DB.get(`ph:${who}`)) || "[]")));
  }

  if (cmd === "/catalog" || cmd === "/search") {
    const q = cmd === "/search" ? text.replace(/^\S+\s*/, "").trim() : "";
    if (cmd === "/search" && !q) return say("Usage: /search <word>\nExample: /search summer");
    const v = await catalogPage(env, 0, q);
    return say(v.text, { reply_markup: { inline_keyboard: v.kb } });
  }

  if (cmd === "/feedback") {
    const m = text.replace(/^\S+\s*/, "").trim();
    if (!m) return say("Usage: /feedback <your message>\nOptional rating first (1 to 5): /feedback 5 Great bot!");
    if (await env.DB.get(`fbk:${id}`)) return say("Please wait a minute before sending more feedback.");
    await env.DB.put(`fbk:${id}`, "1", { expirationTtl: 60 });
    const rm = /^([1-5])\s+([\s\S]+)$/.exec(m);
    const rating = rm ? Number(rm[1]) : 0;
    const body = rm ? rm[2] : m;
    if (rating) {
      const st = JSON.parse((await env.DB.get("fbs")) || '{"n":0,"sum":0}');
      st.n += 1; st.sum += rating;
      await env.DB.put("fbs", JSON.stringify(st));
    }
    await tg(env, "sendMessage", { chat_id: env.OWNER_ID, text: `Feedback from ${msg.from.first_name || "User"} (ID ${id}):${rating ? "\nRating: " + rating + "/5" : ""}\n\n${body}\n\nReply to this message to answer.` });
    return say("Thank you! Your feedback was sent to the owner.");
  }

  if (cmd === "/support") {
    const body = text.replace(/^\S+\s*/, "").trim();
    if (!body) return say("Usage: /support <your message>\nExample: /support I paid but my plan is not active");
    if (await env.DB.get(`sp:${id}`)) return say("Please wait a minute before sending another message.");
    await env.DB.put(`sp:${id}`, "1", { expirationTtl: 60 });
    await tg(env, "sendMessage", { chat_id: env.OWNER_ID, text: `Support from ${msg.from.first_name || "User"} (ID ${id}):\n\n${body}\n\nReply to this message to answer.` });
    return say("Your message was sent to the owner. You will get the reply here.");
  }

  if (cmd === "/notify") {
    if (a !== "on" && a !== "off") {
      const on = await env.DB.get(`nf:${id}`);
      return say(`New upload alerts are ${on ? "on" : "off"}.\nUse /notify on or /notify off`);
    }
    if (a === "on") await env.DB.put(`nf:${id}`, "1"); else await env.DB.delete(`nf:${id}`);
    return say(a === "on" ? "You will get a message when new files are added." : "New upload alerts are off.");
  }

  if (cmd === "/help" && !isAdmin) {
    return say([
      helpHead("commands"),
      helpRow("/start", "start the bot"),
      helpRow("/plans", "paid plans and prices"),
      helpRow("/preview", "see a free sample"),
      helpRow("/myplan", "see your plan"),
      helpRow("/trial", "try paid access once for free"),
      helpRow("/redeem CODE", "use a discount coupon"),
      helpRow("/catalog", "newest uploads by name"),
      helpRow("/search word", "find uploads by name"),
      helpRow("/history", "your plan history"),
      helpRow("/feedback 5 text", "rate us or send feedback"),
      helpRow("/support message", "send a message to the owner"),
      helpRow("/notify on|off", "alerts for new uploads"),
      helpRow("/id", "your telegram id"),
    ].join("\n").trim(), ownerBtn);
  }

  if (!isAdmin) return;

  if (cmd === "/myrights") {
    if (isOwner) return say("You are the owner. You have every right.");
    return say([smallcaps("◈ your rights"), ...RIGHTS.map(([k, label]) => `${sudo.rights.includes(k) ? "✅" : "❌"} ${RIGHT_EMO[k]} ${label}`), "", "Ask the owner if you need more."].join("\n"));
  }

  const needRight = NEEDS[cmd];
  if (needRight && !can(needRight)) return say(needRight === "owner" ? "Only the owner can do this." : "You do not have the right for this. Ask the owner.");

  const supp = msg.reply_to_message && /^(?:Support|Feedback) from .* \(ID (\d+)\):/.exec(msg.reply_to_message.text || "");
  if (supp && !text.startsWith("/")) {
    if (text) await tg(env, "sendMessage", { chat_id: supp[1], text: `Reply from support:\n\n${text}` });
    else await tg(env, "copyMessage", { chat_id: supp[1], from_chat_id: id, message_id: msg.message_id });
    return say(`Reply sent to ${supp[1]}.`);
  }

  const fwd = msg.forward_origin && msg.forward_origin.type === "user" ? msg.forward_origin.sender_user : msg.forward_from;
  const hiddenFwd = !!(msg.forward_origin && msg.forward_origin.type !== "user");
  if ((text && !text.startsWith("/")) || fwd || hiddenFwd) {
    const pend = JSON.parse((await env.DB.get(`pend:${id}`)) || "null");
    if (pend && (pend.act === "sudoadd" || (text && !text.startsWith("/")))) {
      await env.DB.delete(`pend:${id}`);
      return handlePending(env, id, pend, text, say, fwd, hiddenFwd, msg.from);
    }
  }

  if (cmd === "/sale") {
    if (!isOwner) return say("Only the owner can do this.");
    const cfg = await getCfg(env);
    if (a === "off") { cfg.sale = null; await putCfg(env, cfg); await L("Stopped the sale"); return say("Sale stopped. Normal prices are back."); }
    const pct = Number(String(a || "").replace("%", ""));
    const d = parseDuration(text.split(/\s+/).slice(2));
    if (!(pct >= 1 && pct <= 90) || !d) {
      const sl = activeSale(cfg);
      return say(`${sl ? `Sale running: ${sl.pct}% off until ${fmtT(sl.until)}` : "No sale running."}\n\nStart: /sale 20 24h\nStop: /sale off`);
    }
    cfg.sale = { pct, until: Date.now() + d.ms };
    await putCfg(env, cfg);
    await L(`Started a ${pct}% sale for ${d.label}`);
    return say(`Sale started: ${pct}% off until ${fmtT(cfg.sale.until)}.`);
  }

  if (cmd === "/panel") {
    const v = await panelView(env, "main", viewer);
    return say(v.text, { reply_markup: { inline_keyboard: v.kb } });
  }
  if (cmd === "/guide") {
    const v = await panelView(env, "guide", viewer);
    return say(v.text, { reply_markup: { inline_keyboard: v.kb } });
  }
  if (cmd === "/stats") return say(await statsText(env));
  if (cmd === "/info") {
    if (!a) return say("Usage: /info USER_ID");
    return say(await userInfoText(env, a));
  }
  if (cmd === "/find") return say(await findUserText(env, a));

  if (cmd === "/expiring") {
    const remind = a === "remind";
    const parts = text.split(/\s+/).slice(remind ? 2 : 1);
    const win = parts.length ? parseDuration(parts) : { ms: 3 * DAY, label: "3 days" };
    if (!win) return say("Usage: /expiring [time]\nExamples: /expiring, /expiring 7 days, /expiring remind 2 days");
    const rep = await expiringReport(env, remind, win);
    if (remind && rep.sent) await L(`Sent expiry reminders to ${rep.sent} users`);
    return say(rep.text);
  }

  if (cmd === "/gift") {
    const d = parseDuration(text.split(/\s+/).slice(2));
    if (!a || !/^\d{5,15}$/.test(a) || !d) return say("Usage: /gift ID <time>\nExamples:\n/gift 5551234567 1 day\n/gift 5551234567 3 hours");
    const old = Number((await env.DB.get(`p:${a}`)) || 0);
    const exp = Math.max(old, Date.now()) + d.ms;
    await env.DB.put(`p:${a}`, String(exp), { metadata: { exp } });
    await env.DB.put(`pd:${a}`, String(d.ms));
    const meta = { label: d.label, exp, by: id, gift: true };
    await env.DB.put(`pay:${String(Date.now()).padStart(14, "0")}:${a}`, JSON.stringify(meta), { metadata: meta });
    await addHistory(env, a, { t: Date.now(), label: d.label, exp, kind: "gift" });
    await tg(env, "sendMessage", { chat_id: a, text: `🎁 You got a gift! Your paid plan is active until ${fmtT(exp)}.` });
    await L(`Gifted ${d.label} of paid plan to ${a}`);
    return say(`Gift sent to ${a}: ${d.label} (until ${fmtT(exp)}).`);
  }

  if (cmd === "/set_trial") {
    const cfg = await getCfg(env);
    if (a === "off" || a === "on") {
      cfg.trial.on = a === "on"; await putCfg(env, cfg);
      await L(`Free trial turned ${a}`);
      return say(`Free trial is now ${a}.`);
    }
    const d = parseDuration(text.split(/\s+/).slice(1));
    if (!d || d.ms > 30 * DAY) return say(`Free trial: ${cfg.trial.on ? "on" : "off"}, ${human(cfg.trial.ms)} for each person (one time).\nChange: /set_trial 2 hours\nTurn off: /set_trial off`);
    cfg.trial.ms = d.ms; cfg.trial.on = true; await putCfg(env, cfg);
    await L(`Free trial set to ${d.label}`);
    return say(`Free trial is now ${d.label} for each person (one time).`);
  }

  if (cmd === "/maintenance") {
    if (a === "off") { await env.DB.delete("maint"); await L("Maintenance mode turned off"); return say("Maintenance mode is off. The bot works for everyone."); }
    if (a === "on") {
      const m = (text.replace(/^\S+\s+\S+\s*/, "").trim() || "The bot is under maintenance. Please try again in a little while.").slice(0, 300);
      await env.DB.put("maint", m);
      await L("Maintenance mode turned on");
      return say(`Maintenance mode is ON. Users will see:\n\n${m}\n\nOwner and sudo users can still use the bot. Turn off: /maintenance off`);
    }
    const cur = await env.DB.get("maint");
    return say(`Maintenance mode is ${cur ? "ON" : "off"}.\nStart: /maintenance on Back in 1 hour\nStop: /maintenance off`);
  }

  if (cmd === "/export") {
    const kind = a === "payments" ? "payments" : "users";
    await L(`Exported ${kind} CSV`);
    const r = await sendExport(env, id, kind);
    return r.ok ? undefined : say(`Export failed: ${r.description}`);
  }

  if (cmd === "/schedule") {
    const toks = text.split(/\s+/).slice(1);
    if (toks[0] === "list") return say(await scheduleListText(env));
    if (toks[0] === "cancel") {
      const keys = (await env.DB.list({ prefix: "sch:", limit: 20 })).keys;
      const k = keys[Number(toks[1]) - 1];
      if (!k) return say("No such number. See: /schedule list");
      await env.DB.delete(k.name);
      await L("Cancelled a scheduled message");
      return say("Scheduled message cancelled.");
    }
    if (!msg.reply_to_message || !toks.length) return say(SCHEDULE_USAGE);
    let aud = "all";
    if (["all", "expired", "alerts"].includes(toks[toks.length - 1])) aud = toks.pop();
    const clock = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ""); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? [Number(m[1]), Number(m[2])] : null; };
    const ist = new Date(Date.now() + 19800000);
    let due = null;
    const dm = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(toks[0] || "");
    if (dm && clock(toks[1])) {
      const [hh, mi] = clock(toks[1]);
      due = Date.UTC(Number(dm[3]), Number(dm[2]) - 1, Number(dm[1]), hh, mi) - 19800000;
    } else if (toks.length === 1 && clock(toks[0])) {
      const [hh, mi] = clock(toks[0]);
      due = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hh, mi) - 19800000;
      if (due <= Date.now()) due += DAY;
    } else {
      const d = parseDuration(toks);
      if (d) due = Date.now() + d.ms;
    }
    if (!due || due <= Date.now() || due > Date.now() + 60 * DAY) return say(SCHEDULE_USAGE);
    const job = { from: id, mid: msg.reply_to_message.message_id, aud, by: id, name: msg.from.first_name || "", un: msg.from.username || "", sent: 0 };
    await env.DB.put(`sch:${String(due).padStart(14, "0")}:${Math.random().toString(36).slice(2, 7)}`, JSON.stringify(job));
    await L(`Scheduled a message for ${fmtDT(due)} (to ${aud})`);
    return say(`Scheduled for ${fmtDT(due)} to: ${aud}.\nKeep the message in this chat until it is sent.\nSee all: /schedule list`);
  }

  if (cmd === "/label") {
    const m = /start=(\d+)-(\d+)-/.exec(a || "");
    const name = text.replace(/^\S+\s+\S+\s*/, "").trim();
    if (!m || !name) return say("Usage: /label <file link> <name>\nExample: /label https://t.me/YourBot?start=12-12-abc Summer Pack\nHide from the catalog: /label <file link> off");
    const suffix = `:${m[1]}-${m[2]}`;
    const keys = (await listKeys(env, "lb:")).filter((k) => k.endsWith(suffix));
    if (name.toLowerCase() === "off") {
      for (const k of keys) await env.DB.delete(`lb:${k}`);
      await L("Hid a link from the catalog");
      return say(keys.length ? "Hidden from the catalog." : "That link was not in the catalog.");
    }
    const nm = Array.from(name).slice(0, 50).join("");
    if (keys.length) {
      const t0 = Number(keys[0].split(":")[0]);
      await env.DB.put(`lb:${keys[0]}`, "1", { metadata: { name: nm, t: t0 } });
    } else {
      const tNow = Date.now();
      await env.DB.put(`lb:${String(tNow).padStart(14, "0")}${suffix}`, "1", { metadata: { name: nm, t: tNow } });
    }
    await L(`Named a link: ${nm}`);
    return say(`Saved. This link is now called: ${nm}`);
  }

  if (cmd === "/note") {
    if (!a || !/^\d{5,15}$/.test(a)) return say("Usage: /note ID text\nExamples:\n/note 5551234567 pays by crypto\n/note 5551234567 (shows the note)\n/note 5551234567 clear");
    const body = text.replace(/^\S+\s+\S+\s*/, "").trim();
    const key = `nt:${a}`;
    if (!body) {
      const n = JSON.parse((await env.DB.get(key)) || "null");
      return say(n ? `Note for ${a}:\n${n.text}\n(by ${n.by}, ${fmtDT(n.t)})` : "No note for this user.");
    }
    if (body.toLowerCase() === "clear") { await env.DB.delete(key); await L(`Removed the note of user ${a}`); return say("Note removed."); }
    await env.DB.put(key, JSON.stringify({ text: Array.from(body).slice(0, 300).join(""), by: msg.from.first_name || String(id), t: Date.now() }));
    await L(`Added a note to user ${a}`);
    return say("Note saved. It shows in /info.");
  }

  if (cmd === "/health") {
    const wi = (await tg(env, "getWebhookInfo")).result || {};
    const last = Number((await env.DB.get("cron:last")) || 0);
    const cfgH = await getCfg(env);
    const maintOn = !!(await env.DB.get("maint"));
    const waitDel = (await listKeys(env, "del:")).length;
    const waitSch = (await listKeys(env, "sch:")).length;
    const restoring = !!(await env.DB.get("rsjob"));
    const ago = last ? Date.now() - last : null;
    const sl = activeSale(cfgH);
    return say([
      smallcaps("◈ bot health"),
      `${wi.url ? "🟢" : "🔴"} Telegram link: ${wi.url ? "connected" : "NOT connected - open the /setup link"} (waiting updates: ${wi.pending_update_count || 0})`,
      `${wi.last_error_message ? "🟠" : "🟢"} Last Telegram error: ${wi.last_error_message ? wi.last_error_message + " (" + fmtDT(wi.last_error_date * 1000) + ")" : "none"}`,
      "🟢 Storage: working",
      `${ago !== null && ago < 40 * 60000 ? "🟢" : "🟠"} Auto jobs (cron): ${last ? "seen " + human(ago) + " ago" : "no run seen yet"}`,
      `${maintOn ? "🟠" : "🟢"} Maintenance: ${maintOn ? "ON" : "off"} • Sale: ${sl ? sl.pct + "% until " + fmtT(sl.until) : "none"} • Free trial: ${cfgH.trial.on ? "on" : "off"}`,
      `⏳ Waiting: ${waitDel} auto-delete(s), ${waitSch} scheduled message(s)${restoring ? ", restore running" : ""}`,
    ].join("\n"));
  }

  if (cmd === "/restore") {
    const doc = msg.reply_to_message && msg.reply_to_message.document;
    if (!doc) return say("Reply to a backup file (the .json file from /backup) with /restore.");
    if (doc.file_size && doc.file_size > 15 * 1024 * 1024) return say("That file is too big.");
    const fi = await tg(env, "getFile", { file_id: doc.file_id });
    if (!fi.ok) return say(`Could not read the file: ${fi.description}`);
    const resp = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${fi.result.file_path}`);
    let data;
    try { data = JSON.parse(await resp.text()); } catch (e) { return say("This file is not a valid backup."); }
    const clean = sanitizeBackup(data);
    if (!clean) return say("This file does not look like a backup made by /backup.");
    await env.DB.put(`rs:${id}`, JSON.stringify(clean), { expirationTtl: 900 });
    return say([
      smallcaps("◈ restore this backup?"),
      `Made: ${data.created || "unknown"}`,
      `Users: ${clean.users.length} • Paid: ${clean.paid.length} • Banned: ${clean.banned.length}`,
      `Sudo: ${clean.sudo.length} • Coupons: ${clean.coupons.length} • Labels: ${clean.labels.length}`,
      `Settings: ${clean.settings ? "yes" : "no"}`,
      "",
      "Data with the same IDs will be replaced. You have 15 minutes to decide.",
    ].join("\n"), { reply_markup: { inline_keyboard: [[btn("Yes restore", "pa:rsok"), btn("Cancel", "pa:rsno")]] } });
  }

  if (cmd === "/backup") {
    if (!isOwner) return say("Only the owner can do this.");
    const coupons = [];
    for (const n of (await listKeys(env, "cpn:")).slice(0, 20)) coupons.push({ name: n, ...JSON.parse((await env.DB.get(`cpn:${n}`)) || "{}") });
    const sudoOut = [];
    for (const x of await listSudo(env)) {
      const sd = await getSudo(env, x.id);
      sudoOut.push({ id: x.id, name: sd ? sd.name : x.name, username: sd ? sd.username : x.username, rights: sd ? sd.rights : [] });
    }
    const labelsOut = [];
    let lcur;
    do {
      const lp = await env.DB.list({ prefix: "lb:", cursor: lcur });
      for (const k of lp.keys) if (k.metadata && k.metadata.name) labelsOut.push({ key: k.name.slice(3), name: k.metadata.name, t: k.metadata.t || 0 });
      lcur = lp.list_complete ? undefined : lp.cursor;
    } while (lcur);
    const data = {
      created: new Date().toISOString(),
      settings: await getCfg(env),
      users: await listKeys(env, "u:"),
      paid: await listPaid(env),
      banned: await listKeys(env, "ban:"),
      sudo: sudoOut,
      labels: labelsOut,
      alert_subscribers: await listKeys(env, "nf:"),
      coupons,
    };
    await L("Downloaded a backup");
    const r = await tgDoc(env, id, `backup-${today()}.json`, JSON.stringify(data, null, 2), "Backup of users, plans and settings.");
    return r.ok ? undefined : say(`Backup failed: ${r.description}`);
  }
  if (cmd === "/notify_send") {
    if (!msg.reply_to_message) return say("Reply to the message you want to send, then send /notify_send.");
    const page = await env.DB.list({ prefix: "nf:", limit: 40, cursor: a });
    let sent = 0;
    for (const k of page.keys) {
      const r = await tg(env, "copyMessage", { chat_id: k.name.slice(3), from_chat_id: id, message_id: msg.reply_to_message.message_id });
      if (r.ok) sent++;
    }
    await L(`Alert sent to ${sent} subscribers`);
    return say(page.list_complete ? `Sent to ${sent} subscribers. Done.`
      : `Sent to ${sent} subscribers. To continue, reply to the same message with:\n/notify_send ${page.cursor}`);
  }

  if (cmd === "/help") {
    const S = [
      ["upload", "files", [["send any file", "get a link for it"], ["/genlink", "link for a replied message"], ["/batch first last", "link for many files"], ["/label link name", "name a link for the catalog (off = hide)"]]],
      ["broadcast", "broadcast", [["/broadcast", "send to all (reply to a message)"], ["/broadcast_expired", "message expired users (reply)"], ["/notify_send", "message alert subscribers (reply)"], ["/schedule 20:00", "send a message later (reply)"]]],
      ["ban", "ban", [["/add_banuser ID", "ban a user"], ["/del_banuser ID", "unban a user"], ["/banuser_list", "list banned users"]]],
      ["paid", "paid plans", [["/addpaid ID 12 hours", "give a paid plan (seconds, minutes, hours, days)"], ["/removepaid ID", "remove a paid plan"], ["/gift ID 1 day", "give a plan as a gift"], ["/expiring", "plans ending soon (/expiring remind)"], ["/listpaid", "list paid users"], ["/payments", "payment records"]]],
      ["stats", "stats", [["/users", "everyone who started the bot (tap a name to open the profile)"], ["/stats", "users, paid users, plans ending soon"], ["/info ID", "details of one user"], ["/find @username", "find a user by ID or username"], ["/note ID text", "private note about a user"], ["/clicks link", "how many times a link opened"], ["/top_links", "most opened links"]]],
      ["coupons", "coupons", [["/coupon NAME 20", "create a discount coupon"], ["/coupon_del NAME", "remove a coupon"], ["/coupon_list", "list coupons"]]],
      ["fsub", "force subscribe", [["/forcesub on|off", "turn on or off"], ["/add_fsub @channel", "add a channel"], ["/del_fsub @channel", "remove a channel"], ["/fsub_chnl", "list channels"]]],
      ["samples", "samples", [["/add_preview", "add a free sample (reply)"], ["/clear_preview", "remove all samples"]]],
      ["settings", "settings", [["/free on|off", "free users on or off"], ["/set_free_limit 3", "free links per day"], ["/auto_del 30", "auto delete timer (0 = off)"], ["/protect on|off", "block forward and save"], ["/set_welcome text", "change the welcome text ({name} = user name)"], ["/set_start_photo", "photo for /start (reply to a photo)"], ["/set_plans_photo", "photo for /plans (reply to a photo)"], ["/set_pay details", "payment details under plans"], ["/set_trial 1 hour", "free trial time (off to stop)"]]],
      ["owner", "owner only", [["/sale 20 24h", "start a sale (/sale off to stop)"], ["/backup", "download users and plans"], ["/restore", "put a backup back (reply to the file)"], ["/health", "check that the bot works"], ["/export", "users or payments as CSV"], ["/maintenance on", "stop the bot for users (off to resume)"], ["/give_sudo ID", "make someone a sudo user"], ["/remove_sudo ID", "remove a sudo user"], ["/sudolist", "list sudo users with names"], ["/payments_clear", "clear payment records"]]],
    ];
    const lines = [helpHead("panel"), helpRow("/panel", "buttons menu"), helpRow("/guide", "examples for every command"), helpRow("/myrights", "see what you are allowed to do")];
    for (const [right, head, rows] of S) {
      if (!can(right)) continue;
      lines.push(helpHead(head), ...rows.map(([c, d]) => helpRow(c, d)));
    }
    return say(lines.join("\n").trim());
  }

  if (cmd === "/genlink") {
    if (!msg.reply_to_message) return say("Reply to the message you want a link for, then send /genlink.");
    return saveMsg(env, id, msg.reply_to_message, say);
  }

  if (cmd === "/batch") {
    const num = (s) => Number((s || "").split("/").pop());
    const first = num(a), last = num(b);
    if (!first || !last || last < first || last - first > 99) {
      return say("Usage: /batch <first post link> <last post link> (max 100 files)");
    }
    return say(await makeLink(env, first, last));
  }

  if (cmd === "/users") {
    const v = await usersPage(env, 0);
    const r = await say(v.text, { reply_markup: { inline_keyboard: v.kb }, ...(v.html ? { parse_mode: "HTML" } : {}) });
    if (r && !r.ok) await say(`Could not show the list: ${r.description}`);
    return;
  }

  if (cmd === "/add_banuser" && a) { await env.DB.put(`ban:${a}`, "1"); await L(`Banned user ${a}`); return say("User banned."); }
  if (cmd === "/del_banuser" && a) { await env.DB.delete(`ban:${a}`); await L(`Unbanned user ${a}`); return say("User unbanned."); }
  if (cmd === "/banuser_list") {
    const l = await listKeys(env, "ban:");
    return say(l.length ? l.join("\n") : "No banned users.");
  }

  if (cmd === "/admin_list") {
    const list = await listSudo(env);
    return say([
      `${smallcaps("◈ sudo users")} (${list.length})`,
      ...list.map((x, n) => `${n + 1}. ${sudoLabel(x)} – ${x.id} – ${x.n}/${ALL_RIGHTS.length}`),
      ...(list.length ? [] : ["None yet."]),
      "",
      "Change rights: /panel → Sudo users",
    ].join("\n"));
  }
  if (cmd === "/add_admins" && a) {
    if (!/^\d{5,15}$/.test(a)) return say("Usage: /give_sudo USER_ID");
    const { existed } = await addSudo(env, a, null);
    if (!existed) await L(`Added sudo user ${a}`);
    return say(existed ? `User ${a} is already a sudo user.` : `User ${a} is now a sudo user with only "Upload files". Change rights in /panel → Sudo users.`);
  }
  if (cmd === "/del_admins" && a) {
    await env.DB.delete(`a:${a}`);
    await L(`Removed sudo user ${a}`);
    return say(`User ${a} removed from the sudo list.`);
  }

  if (cmd === "/forcesub") {
    const cfg = await getCfg(env);
    if (a !== "on" && a !== "off") return say(`Force subscribe is ${cfg.forcesub ? "on" : "off"}.\nUse /forcesub on or /forcesub off`);
    cfg.forcesub = a === "on"; await putCfg(env, cfg);
    await L(`Force subscribe turned ${a}`);
    return say(`Force subscribe is now ${a}.`);
  }
  if (cmd === "/add_fsub" && a) {
    const cfg = await getCfg(env);
    if (cfg.fsub.length >= 4) return say("Maximum 4 channels.");
    if (!cfg.fsub.includes(a)) cfg.fsub.push(a);
    await putCfg(env, cfg);
    await L(`Added force subscribe channel ${a}`);
    return say("Channel added. The bot must be an admin in that channel.");
  }
  if (cmd === "/del_fsub" && a) {
    const cfg = await getCfg(env);
    cfg.fsub = cfg.fsub.filter((c) => c !== a); await putCfg(env, cfg);
    await L(`Removed force subscribe channel ${a}`);
    return say("Channel removed.");
  }
  if (cmd === "/fsub_chnl") {
    const cfg = await getCfg(env);
    return say(cfg.fsub.length ? cfg.fsub.join("\n") : "No force subscribe channels.");
  }

  if (cmd === "/auto_del") {
    const cfg = await getCfg(env);
    if (a === undefined) return say(`Auto delete: ${cfg.autodel ? cfg.autodel + " minute(s)" : "off"}\nUse /auto_del 30 (0 = off)`);
    cfg.autodel = Math.max(0, Math.min(1440, Number(a) || 0)); await putCfg(env, cfg);
    await L(`Auto delete set to ${cfg.autodel ? cfg.autodel + " minute(s)" : "off"}`);
    return say(cfg.autodel ? `Files will now be deleted after ${cfg.autodel} minute(s).` : "Auto delete is off.");
  }

  // ---- Paid plan ----
  if (cmd === "/protect") {
    const cfg = await getCfg(env);
    if (a !== "on" && a !== "off") return say(`Protect content is ${cfg.protect ? "on" : "off"}.\nUse /protect on or /protect off`);
    cfg.protect = a === "on"; await putCfg(env, cfg);
    await L(`Protect content turned ${cfg.protect ? "on" : "off"}`);
    return say(cfg.protect ? "Protect content is on. Users cannot forward or save files." : "Protect content is off.");
  }
  if (cmd === "/set_welcome") {
    const info = text.replace(/^\S+\s*/, "").trim();
    if (!info) return say("Usage: /set_welcome <message>\nUse {name} for the user's name.\nTo reset: /set_welcome off");
    const cfg = await getCfg(env);
    cfg.welcome = info.toLowerCase() === "off" ? "" : info;
    await putCfg(env, cfg);
    await L(cfg.welcome ? "Changed the welcome message" : "Reset the welcome message");
    return say(cfg.welcome ? "Welcome message saved." : "Welcome message reset.");
  }
  if (cmd === "/coupon") {
    const name = (a || "").toUpperCase();
    const pct = Number(b);
    const uses = Number(text.split(/\s+/)[3]) || null;
    if (!/^[A-Z0-9]{2,20}$/.test(name) || !(pct >= 1 && pct <= 90)) return say("Usage: /coupon NAME PERCENT [uses]\nExample: /coupon DIWALI 20 50");
    await env.DB.put(`cpn:${name}`, JSON.stringify({ pct, left: uses }));
    await L(`Created coupon ${name} (${pct}% off${uses ? ", " + uses + " uses" : ""})`);
    return say(`Coupon ${name} saved: ${pct}% off, ${uses ? uses + " uses" : "unlimited uses"}.\nUsers apply it with /redeem ${name}`);
  }
  if (cmd === "/coupon_del" && a) { await env.DB.delete(`cpn:${a.toUpperCase()}`); await L(`Removed coupon ${a.toUpperCase()}`); return say("Coupon removed."); }
  if (cmd === "/coupon_list") {
    const names = (await listKeys(env, "cpn:")).slice(0, 30);
    const rows = [];
    for (const n of names) {
      const c = JSON.parse((await env.DB.get(`cpn:${n}`)) || "{}");
      rows.push(`${n} - ${c.pct}% off - ${c.left === null ? "unlimited" : c.left + " left"}`);
    }
    return say(rows.length ? rows.join("\n") : "No coupons.");
  }
  if (cmd === "/broadcast_expired") {
    if (!msg.reply_to_message) return say("Reply to the message you want to send, then send /broadcast_expired.");
    const page = await env.DB.list({ prefix: "p:", limit: 20, cursor: a });
    let found = 0, sent = 0;
    for (const k of page.keys) {
      const exp = Number((await env.DB.get(k.name)) || 0);
      if (!exp || exp > Date.now()) continue;
      found++;
      const r = await tg(env, "copyMessage", { chat_id: k.name.slice(2), from_chat_id: id, message_id: msg.reply_to_message.message_id });
      if (r.ok) sent++;
    }
    await L(`Message sent to ${sent} expired users`);
    return say(page.list_complete ? `Expired users found: ${found}, sent: ${sent}. Done.`
      : `Expired users found: ${found}, sent: ${sent}. To continue, reply to the same message with:\n/broadcast_expired ${page.cursor}`);
  }
  if (cmd === "/clicks") {
    const m = (a || "").match(/start=(\d+)-(\d+)-/);
    if (!m) return say("Usage: /clicks <file link>");
    const n = Number((await env.DB.get(`lc:${m[1]}-${m[2]}`)) || 0);
    return say(`This link was opened ${n} time(s).`);
  }
  if (cmd === "/top_links") {
    const keys = (await listKeys(env, "lc:")).slice(0, 30);
    const rows = [];
    for (const k of keys) rows.push([k, Number((await env.DB.get(`lc:${k}`)) || 0)]);
    rows.sort((x, y) => y[1] - x[1]);
    const top = rows.slice(0, 8);
    if (!top.length) return say("No link opens yet.");
    const out = [];
    for (const [k, n] of top) {
      const [f, l] = k.split("-");
      out.push(`${n} opens - ${await makeLink(env, f, l)}`);
    }
    return say(out.join("\n"));
  }
  if (cmd === "/set_pay") {
    const info = text.replace(/^\S+\s*/, "").trim();
    const cfg = await getCfg(env);
    if (!info) return say("Usage: /set_pay <payment details>\nExample: /set_pay UPI: name@bank\nUSDT TRC20: Txxxxxxxx\n\nTo remove: /set_pay off");
    cfg.payinfo = info.toLowerCase() === "off" ? "" : info;
    await putCfg(env, cfg);
    await L(cfg.payinfo ? "Changed the payment details" : "Removed the payment details");
    return say(cfg.payinfo ? "Payment details saved. They will show under /plans." : "Payment details removed.");
  }
  if (cmd === "/set_start_photo") {
    const cfg = await getCfg(env);
    if (a === "off") { cfg.startphoto = ""; await putCfg(env, cfg); await L("Removed the welcome photo"); return say("Welcome photo removed."); }
    const ph = msg.reply_to_message && msg.reply_to_message.photo;
    if (!ph) return say("Reply to a photo, then send /set_start_photo.");
    cfg.startphoto = ph[ph.length - 1].file_id;
    await putCfg(env, cfg);
    await L("Changed the welcome photo");
    return say("Welcome photo saved. It will show with /start.");
  }
  if (cmd === "/set_plans_photo") {
    const cfg = await getCfg(env);
    if (a === "off") { cfg.plansphoto = ""; await putCfg(env, cfg); await L("Removed the plans photo"); return say("Plans photo removed."); }
    const ph = msg.reply_to_message && msg.reply_to_message.photo;
    if (!ph) return say("Reply to a photo, then send /set_plans_photo.");
    cfg.plansphoto = ph[ph.length - 1].file_id;
    await putCfg(env, cfg);
    await L("Changed the plans photo");
    return say("Plans photo saved. It will show with /plans.");
  }
  if (cmd === "/add_preview") {
    if (!msg.reply_to_message) return say("Reply to a sample file or message, then send /add_preview.");
    const cfg = await getCfg(env);
    if (cfg.previews.length >= 5) return say("Maximum 5 samples. Use /clear_preview first.");
    const r = await tg(env, "copyMessage", { chat_id: env.CHANNEL_ID, from_chat_id: id, message_id: msg.reply_to_message.message_id });
    if (!r.ok) return say(`Could not save: ${r.description}`);
    cfg.previews.push(r.result.message_id);
    await putCfg(env, cfg);
    await L(`Added a free sample (${cfg.previews.length}/5)`);
    return say(`Sample added (${cfg.previews.length}/5).`);
  }
  if (cmd === "/clear_preview") {
    const cfg = await getCfg(env);
    cfg.previews = [];
    await putCfg(env, cfg);
    await L("Removed all free samples");
    return say("All samples removed.");
  }
  if (cmd === "/free") {
    const cfg = await getCfg(env);
    if (a !== "on" && a !== "off") return say(`Free users are ${cfg.free ? "on" : "off"}.\nUse /free on or /free off`);
    cfg.free = a === "on"; await putCfg(env, cfg);
    await L(`Free users turned ${a}`);
    return say(`Free users are now ${a}.`);
  }
  if (cmd === "/set_free_limit") {
    const cfg = await getCfg(env);
    if (!a) return say(`Free limit is ${cfg.freelimit} links per day.\nUse /set_free_limit 5`);
    cfg.freelimit = Math.max(0, Math.min(100, Number(a) || 0)); await putCfg(env, cfg);
    await L(`Free limit set to ${cfg.freelimit} links per day`);
    return say(`Free limit is now ${cfg.freelimit} links per day.`);
  }
  if (cmd === "/addpaid" && a) {
    const d = parseDuration(text.split(/\s+/).slice(2)) || (b === undefined ? { ms: 30 * DAY, label: "30 days" } : null);
    if (!d) return say("Usage: /addpaid ID <time>\nExamples:\n/addpaid 123 30 days\n/addpaid 123 12 hours\n/addpaid 123 90 minutes\n/addpaid 123 45 seconds\n(no unit = days)");
    const old = Number((await env.DB.get(`p:${a}`)) || 0);
    const exp = Math.max(old, Date.now()) + d.ms;
    await env.DB.put(`p:${a}`, String(exp), { metadata: { exp } });
    await env.DB.put(`pd:${a}`, String(d.ms));
    await env.DB.put(`pay:${String(Date.now()).padStart(14, "0")}:${a}`, JSON.stringify({ label: d.label, exp, by: id }), { metadata: { label: d.label, exp, by: id } });
    await addHistory(env, a, { t: Date.now(), label: d.label, exp });
    await tg(env, "sendMessage", { chat_id: a, text: `Your paid plan is now active until ${fmtT(exp)}.` });
    const cp = JSON.parse((await env.DB.get(`cp:${a}`)) || "null");
    if (cp) await env.DB.delete(`cp:${a}`);
    await L(`Gave paid plan to ${a} for ${d.label}`);
    return say(`User ${a} now has a paid plan for ${d.label} (until ${fmtT(exp)}).` + (cp ? `\nThey had used coupon ${cp.name} (${cp.pct}% off).` : ""));
  }
  if (cmd === "/removepaid" && a) {
    await env.DB.delete(`p:${a}`);
    await L(`Removed paid plan of ${a}`);
    return say("Paid plan removed.");
  }
  if (cmd === "/listpaid") {
    const ids = (await listKeys(env, "p:")).slice(0, 50);
    const rows = [];
    for (const u of ids) {
      const exp = Number((await env.DB.get(`p:${u}`)) || 0);
      if (exp > Date.now()) rows.push(`${u} - until ${fmtT(exp)}`);
    }
    return say(rows.length ? rows.join("\n") : "No paid users right now.");
  }
  if (cmd === "/payments") {
    const keys = (await listKeys(env, "pay:")).slice(-20).reverse();
    if (!keys.length) return say("No payment records.");
    const rows = [];
    for (const k of keys) {
      const [ts, uid] = k.split(":");
      const v = JSON.parse((await env.DB.get(`pay:${k}`)) || "{}");
      rows.push(`${fmt(Number(ts))} | ${uid} | ${v.label || v.days + " days"}${v.gift ? " (gift)" : ""}`);
    }
    return say(rows.join("\n"));
  }
  if (cmd === "/payments_clear") {
    if (!isOwner) return say("Only the owner can do this.");
    const keys = await listKeys(env, "pay:");
    for (const k of keys) await env.DB.delete(`pay:${k}`);
    await L(`Cleared ${keys.length} payment record(s)`);
    return say(`${keys.length} record(s) cleared.`);
  }

  if (cmd === "/broadcast") {
    if (!msg.reply_to_message) return say("Reply to the message you want to send, then send /broadcast.");
    const page = await env.DB.list({ prefix: "u:", limit: 40, cursor: a });
    let sent = 0;
    for (const k of page.keys) {
      const r = await tg(env, "copyMessage", {
        chat_id: k.name.slice(2), from_chat_id: id, message_id: msg.reply_to_message.message_id,
      });
      if (r.ok) sent++;
    }
    await L(`Broadcast sent to ${sent} users`);
    return say(page.list_complete ? `Sent to ${sent} users. Done.`
      : `Sent to ${sent} users. To continue, reply to the same message with:\n/broadcast ${page.cursor}`);
  }

  if (cmd && cmd.startsWith("/")) return say("Unknown command. Send /help to see the commands.");

  if (!can("upload")) return say("You do not have the right to upload files. Ask the owner.");
  return saveMsg(env, id, msg, say);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/setup") {
      if (url.searchParams.get("key") !== env.SECRET) return new Response("Wrong key", { status: 403 });
      const r = await tg(env, "setWebhook", { url: `${url.origin}/hook`, secret_token: env.SECRET });

      // Menu button commands
      await tg(env, "setMyCommands", { commands: [
        { command: "start", description: smallcaps("Start the bot") },
        { command: "plans", description: smallcaps("Paid plans and prices") },
        { command: "preview", description: smallcaps("See a free sample") },
        { command: "myplan", description: smallcaps("See your plan") },
        { command: "redeem", description: smallcaps("Use a discount coupon") },
        { command: "trial", description: smallcaps("Try paid access for free") },
        { command: "catalog", description: smallcaps("Newest uploads by name") },
        { command: "search", description: smallcaps("Find uploads by name") },
        { command: "history", description: smallcaps("Your plan history") },
        { command: "feedback", description: smallcaps("Rate us or send feedback") },
        { command: "support", description: smallcaps("Message the owner") },
        { command: "notify", description: smallcaps("Alerts for new uploads") },
        { command: "help", description: smallcaps("Help and contact owner") },
        { command: "id", description: smallcaps("Your Telegram ID") },
      ] });
      await tg(env, "setMyCommands", {
        scope: { type: "chat", chat_id: Number(env.OWNER_ID) },
        commands: [
          { command: "start", description: smallcaps("Start the bot") },
          { command: "plans", description: smallcaps("Paid plans and prices") },
          { command: "preview", description: smallcaps("See a free sample") },
          { command: "myplan", description: smallcaps("See your plan") },
          { command: "panel", description: smallcaps("Admin buttons menu") },
          { command: "guide", description: smallcaps("How to use, with examples") },
          { command: "expiring", description: smallcaps("Plans ending soon") },
          { command: "gift", description: smallcaps("Gift a paid plan") },
          { command: "schedule", description: smallcaps("Send a message later") },
          { command: "find", description: smallcaps("Find a user by ID or username") },
          { command: "export", description: smallcaps("Users or payments as CSV") },
          { command: "maintenance", description: smallcaps("Stop the bot for users") },
          { command: "set_trial", description: smallcaps("Free trial time") },
          { command: "label", description: smallcaps("Name a link for the catalog") },
          { command: "note", description: smallcaps("Private note about a user") },
          { command: "myrights", description: smallcaps("See your rights") },
          { command: "health", description: smallcaps("Check that the bot works") },
          { command: "restore", description: smallcaps("Restore a backup file") },
          { command: "catalog", description: smallcaps("Newest uploads by name") },
          { command: "search", description: smallcaps("Find uploads by name") },
          { command: "history", description: smallcaps("Plan history") },
          { command: "trial", description: smallcaps("Try paid access for free") },
          { command: "feedback", description: smallcaps("Rate us or send feedback") },
          { command: "sale", description: smallcaps("Start or stop a sale") },
          { command: "stats", description: smallcaps("Users and plan stats") },
          { command: "info", description: smallcaps("Details of one user") },
          { command: "backup", description: smallcaps("Download a backup") },
          { command: "notify_send", description: smallcaps("Message alert subscribers") },
          { command: "support", description: smallcaps("Message the owner") },
          { command: "notify", description: smallcaps("Alerts for new uploads") },
          { command: "help", description: smallcaps("All admin commands") },
          { command: "genlink", description: smallcaps("Link for a replied message") },
          { command: "batch", description: smallcaps("Link for many files") },
          { command: "users", description: smallcaps("Everyone who started the bot") },
          { command: "broadcast", description: smallcaps("Send to all users") },
          { command: "addpaid", description: smallcaps("Give a paid plan") },
          { command: "removepaid", description: smallcaps("Remove a paid plan") },
          { command: "listpaid", description: smallcaps("List paid users") },
          { command: "payments", description: smallcaps("Payment records") },
          { command: "set_pay", description: smallcaps("Payment details for plans") },
          { command: "set_plans_photo", description: smallcaps("Photo for the plans message") },
          { command: "add_preview", description: smallcaps("Add a free sample") },
          { command: "clear_preview", description: smallcaps("Remove all samples") },
          { command: "coupon", description: smallcaps("Create a discount coupon") },
          { command: "coupon_del", description: smallcaps("Remove a coupon") },
          { command: "coupon_list", description: smallcaps("List coupons") },
          { command: "protect", description: smallcaps("Block forward and save") },
          { command: "set_welcome", description: smallcaps("Change the welcome message") },
          { command: "set_start_photo", description: smallcaps("Photo for the welcome message") },
          { command: "broadcast_expired", description: smallcaps("Message expired users") },
          { command: "clicks", description: smallcaps("Opens of one link") },
          { command: "top_links", description: smallcaps("Most opened links") },
          { command: "free", description: smallcaps("Free users on or off") },
          { command: "set_free_limit", description: smallcaps("Free links per day") },
          { command: "forcesub", description: smallcaps("Force subscribe on or off") },
          { command: "add_fsub", description: smallcaps("Add force subscribe channel") },
          { command: "del_fsub", description: smallcaps("Remove force subscribe channel") },
          { command: "fsub_chnl", description: smallcaps("List force subscribe channels") },
          { command: "auto_del", description: smallcaps("Auto delete timer") },
          { command: "add_banuser", description: smallcaps("Ban a user") },
          { command: "del_banuser", description: smallcaps("Unban a user") },
          { command: "banuser_list", description: smallcaps("List banned users") },
          { command: "give_sudo", description: smallcaps("Give sudo access to a user") },
          { command: "remove_sudo", description: smallcaps("Remove a user from sudo") },
          { command: "sudolist", description: smallcaps("List sudo users") },
        ],
      });
      return new Response(JSON.stringify(r));
    }

    if (url.pathname === "/hook" &&
        request.headers.get("X-Telegram-Bot-Api-Secret-Token") === env.SECRET) {
      const update = await request.json();
      try {
        if (update.message) await handle(env, update.message);
        if (update.callback_query) await handleCb(env, update.callback_query);
      } catch (e) {
        console.log(e.message);
        const fromId = update.message ? update.message.from.id : update.callback_query ? update.callback_query.from.id : null;
        if (fromId && String(fromId) === String(env.OWNER_ID)) {
          await tg(env, "sendMessage", { chat_id: env.OWNER_ID, text: `Something went wrong: ${String(e.message).slice(0, 300)}` });
        } else if (fromId) {
          await tg(env, "sendMessage", { chat_id: fromId, text: "Something went wrong. Please try again in a moment." });
        }
      }
    }
    return new Response("OK");
  },

  // Runs on the cron schedule: deletes files whose time is up, and sends expiry reminders once a day
  async scheduled(event, env) {
    const lastSeen = Number((await env.DB.get("cron:last")) || 0);
    if (Date.now() - lastSeen > 30 * 60000) await env.DB.put("cron:last", String(Date.now()));
    try { if (await runRestore(env, 35)) return; } catch (e) { console.log("restore error", e.message); }
    const now = String(Date.now()).padStart(14, "0");
    const page = await env.DB.list({ prefix: "del:", limit: 50 });
    for (const k of page.keys) {
      const [, due, chat] = k.name.split(":");
      if (due > now) break;
      const ids = JSON.parse((await env.DB.get(k.name)) || "[]");
      if (ids.length) await tg(env, "deleteMessages", { chat_id: chat, message_ids: ids });
      await env.DB.delete(k.name);
    }

    try { await runSchedules(env); } catch (e) { console.log("schedule error", e.message); }

    // Expiry reminders: users whose plan ends within 2 days
    const day = today();
    if ((await env.DB.get("rem:last")) === day) return;
    const users = await listKeys(env, "p:");
    let checked = 0, finished = true;
    for (const u of users) {
      if (checked >= 20) { finished = false; break; }
      checked++;
      const exp = Number((await env.DB.get(`p:${u}`)) || 0);
      if (exp <= Date.now() || exp - Date.now() > 2 * DAY) continue;
      const pd = Number((await env.DB.get(`pd:${u}`)) || 0);
      if (pd && pd < 3 * DAY) continue;
      if ((await env.DB.get(`rm:${u}`)) === String(exp)) continue;
      await tg(env, "sendMessage", { chat_id: u, text: `Reminder: your paid plan ends on ${fmtT(exp)}. See /plans and contact the owner to renew.` });
      await env.DB.put(`rm:${u}`, String(exp), { expirationTtl: 864000 });
    }
    if (finished) await env.DB.put("rem:last", day);
  },
};
