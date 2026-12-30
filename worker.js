// File Store Bot - Cloudflare Worker (entry file)
// Variables: BOT_TOKEN, OWNER_ID, CHANNEL_ID, SECRET
// KV binding: DB. Cron trigger: */5 * * * *
// Files: worker.js, core.js, content.js, features.js, panel.js (keep them in the same folder).
import { ALL_RIGHTS, DAY, NEEDS, RIGHTS, RIGHT_EMO, activeSale, addHistory, addSudo, fmt, fmtDT, fmtT, getAccess, getCfg, getSudo, helpHead, helpRow, historyText, human, listKeys, listPaid, listSudo, logAct, makeLink, notJoined, parseDuration, putCfg, sign, smallcaps, statsText, sudoLabel, tg, tgDoc, today } from "./core.js";
import { btn, ownerHref, ownerUrl, plansKb } from "./content.js";
import { SCHEDULE_USAGE, autoName, catalogPage, expiringReport, findUserText, giveTrial, recordUpload, rememberUser, runRestore, runSchedules, sanitizeBackup, scheduleListText, sendExport, startUpload, userInfoText } from "./features.js";
import { handleCb, panelView, sendPlans, sendPreview, sendWelcome, usersPage } from "./panel.js";
export async function saveMsg(env, id, m, say) {
  const r = await tg(env, "copyMessage", { chat_id: env.CHANNEL_ID, from_chat_id: id, message_id: m.message_id });
  if (!r.ok) return say(`Could not save: ${r.description}`);
  const tNow = Date.now();
  await env.DB.put(`lb:${String(tNow).padStart(14, "0")}:${r.result.message_id}-${r.result.message_id}`, "1", { metadata: { name: autoName(m), t: tNow } });
  return say(await makeLink(env, r.result.message_id, r.result.message_id));
}

export async function handlePending(env, id, pend, text, say, fwd, hiddenFwd, actor) {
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
  if (pend.act === "upname") {
    const nm = Array.from(text.trim()).slice(0, 50).join("");
    if (!nm) return retry("Send a name, or tap Skip.");
    for (const key of pend.keys) {
      const t0 = Number(key.split(":")[1]);
      await env.DB.put(key, "1", { metadata: { name: nm, t: t0 } });
    }
    return say(`Saved. This link is now called: ${nm}`);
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

export async function handle(env, msg) {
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

  if ((!text || !text.startsWith("/")) && can("upload")) {
    if (await recordUpload(env, id, msg)) return;
  }

  if (cmd === "/upload") {
    await startUpload(env, id, id);
    return;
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
      ["upload", "files", [["send any file", "get a link for it"], ["/genlink", "link for a replied message"], ["/upload", "upload mode: send many files, tap Done for one link"], ["/batch first last", "link for many files"], ["/label link name", "name a link for the catalog (off = hide)"]]],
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
          { command: "upload", description: smallcaps("Many files, one link") },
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

