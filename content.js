// Texts, buttons, emojis and the How to use guide.
import { esc, fancy, money, smallcaps, tg, today } from "./core.js";
export const GUIDE = [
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
    steps: ["One file: just send it and the bot replies with a link", "Many files: send {/upload}, then send your files one by one, then tap Done", "Share the link. Whoever opens it gets the files"],
    ex: [["/upload", "upload mode: send up to 100 files, tap Done for ONE link"], ["/genlink", "reply to an older message to get its link"], ["/batch https://t.me/c/123/10 https://t.me/c/123/15", "old way: one link from two storage channel posts"]],
    tip: "Wait a second after your last file before you tap Done. Upload mode stops by itself after 1 hour." },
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

export const plansText = (cfg, pct, banner) => {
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

export const plansKb = (env, cfg) => ({
  reply_markup: { inline_keyboard: [
    [{ text: `🛒 ${smallcaps("Buy now")}`, url: ownerHref(env) }, { text: `🎁 ${smallcaps("Sample")}`, callback_data: "preview" }],
    ...(cfg && cfg.trial && cfg.trial.on ? [[{ text: `🆓 ${smallcaps("Free trial")}`, callback_data: "trial" }]] : []),
  ] },
});

export const startKb = (env) => ({
  reply_markup: { inline_keyboard: [
    [{ text: `💎 ${smallcaps("Premium plans & prices")}`, callback_data: "plans" }],
    [{ text: `🎁 ${smallcaps("Free sample")}`, callback_data: "preview" }, { text: `👤 ${smallcaps("My plan")}`, callback_data: "myplan" }],
    [{ text: `📞 ${smallcaps("Contact owner")}`, url: ownerHref(env) }],
  ] },
});

export let OWNER_URL_CACHE = null;

export async function ownerUrl(env) {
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

export const ownerHref = (env) => OWNER_URL_CACHE || `tg://user?id=${env.OWNER_ID}`;

export const EMO = {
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
  "Settings": "⚙️", "How to use": "📖", "Upload": "📤", "Done": "✅", "Skip": "⏭",
};

export const EMO_AFTER = { Next: "➡️", Older: "➡️" };

export const emo = (t) => EMO[t] || EMO[String(t).split(" ")[0]] || (/%/.test(t) ? "🔥" : "");

export const btn = (t, d) => ({
  text: EMO_AFTER[t] ? `${smallcaps(t)} ${EMO_AFTER[t]}` : `${emo(t) ? emo(t) + " " : ""}${smallcaps(t)}`,
  callback_data: d,
});

export const GUIDE_EMO = { basics: "📌", upload: "📤", paid: "💳", stats: "📊", coupons: "🏷", fsub: "📢", samples: "🎁", broadcast: "📣", ban: "🚫", settings: "⚙️", trial: "🆓", expiring: "⏳", gift: "🎁", find: "🔍", schedule: "🗓", owner: "👑", export: "📤", maintenance: "🚧", feedback: "💬" };

export const richText = (t) => String(t).split(/(\{[^}]+\})/).map((x) => (x.startsWith("{") && x.endsWith("}") ? `<code>${esc(x.slice(1, -1))}</code>` : esc(smallcaps(x)))).join("");

export function guideTopicHtml(tp) {
  const nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];
  const out = [`<b>${tp.e} ${esc(smallcaps(tp.t))}</b>`];
  out.push(`<blockquote>📌 <i>${esc(smallcaps("What it does"))}</i>\n${richText(tp.what)}</blockquote>`);
  if (tp.steps && tp.steps.length) out.push(`<blockquote>🪜 <i>${esc(smallcaps("Steps"))}</i>\n${tp.steps.map((x, n) => `${nums[n] || "▪️"} ${richText(x)}`).join("\n")}</blockquote>`);
  if (tp.ex && tp.ex.length) out.push(`<blockquote>💡 <i>${esc(smallcaps("Examples"))}</i> ${esc(smallcaps("(tap a command to copy)"))}\n${tp.ex.map(([c, d]) => `<code>${esc(c)}</code>\n↳ ${richText(d)}`).join("\n\n")}</blockquote>`);
  if (tp.tip) out.push(`<blockquote>⚠️ ${richText("Tip: " + tp.tip)}</blockquote>`);
  return out.join("\n");
}

