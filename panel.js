// Panel, welcome message, users list and button handling.
import { ALL_RIGHTS, DAY, RIGHTS, RIGHT_EMO, activeSale, esc, fmtDT, fmtT, getAccess, getCfg, getSudo, human, listKeys, listPaid, listSudo, logAct, parseDuration, putCfg, putSudo, smallcaps, statsText, sudoLabel, tg, today, whoIs } from "./core.js";
import { GUIDE, btn, guideTopicHtml, ownerUrl, plansKb, plansText, startKb } from "./content.js";
import { cancelUpload, catalogPage, expiringReport, finishUpload, giveTrial, runRestore, scheduleListText, sendExport, startUpload } from "./features.js";
export async function sendPreview(env, chatId, cfg) {
  if (!cfg.previews.length) return;
  await tg(env, "sendMessage", { chat_id: chatId, text: "Here is a free sample:" });
  await tg(env, "copyMessages", { chat_id: chatId, from_chat_id: env.CHANNEL_ID, message_ids: cfg.previews });
}

export async function sendPlans(env, id, cfg, extra) {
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

export async function ownerName(env) {
  let n = await env.DB.get("ownername");
  if (!n) {
    const r = await tg(env, "getChat", { chat_id: env.OWNER_ID });
    n = (r.ok && r.result && (r.result.first_name || r.result.title)) || "Owner";
    if (r.ok) await env.DB.put("ownername", n);
  }
  return n;
}

export async function sendWelcome(env, id, name, cfg, isAdmin) {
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

export async function usersPage(env, pg) {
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

export async function panelView(env, page, viewer = { owner: true, rights: ALL_RIGHTS }) {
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
    ["Upload", "pa:upstart", "upload"], ["Plans", "pn:plans", "owner"], ["Sale", "pn:sale", "owner"], ["Sudo users", "pn:sudo", "owner"], ["Activity log", "pn:log", "owner"],
    ["Users & stats", "pn:users", "stats"], ["Paid plans", "pn:paid", "paid"], ["Force subscribe", "pn:fsub", "fsub"], ["Samples", "pn:samples", "samples"],
    ["Coupons", "pn:coupons", "coupons"], ["Auto-delete & protect", "pn:auto", "settings"], ["Broadcast", "pn:broadcast", "broadcast"], ["Settings", "pn:settings", "settings"],
    ["How to use", "pn:guide", null],
  ].filter((it) => canView(it[2]));
  const rows = [];
  for (let n = 0; n < items.length; n += 2) rows.push(items.slice(n, n + 2).map((it) => b(it[0], it[1])));
  return { text: `${smallcaps("◈ admin panel")}\nChoose a section.`, kb: rows };
}

export function panelRight(data) {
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
  if (/^up(start|done|cancel|skip)$/.test(act)) return "upload";
  if (/^(ad_|prot_|free_|lim_|trial_)/.test(act)) return "settings";
  if (act === "expiring" || act === "expremind") return "paid";
  if (act === "schlist") return "broadcast";
  if (act === "findask") return "stats";
  if (act === "clear_prev" || act === "show_prev") return "samples";
  if (act === "listpaid") return "paid";
  return null;
}

export async function handlePanel(env, cq) {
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
    else if (act === "upstart") { await startUpload(env, id, chat); return; }
    else if (act === "updone") { await finishUpload(env, id, chat, cq.from); return; }
    else if (act === "upcancel") { await cancelUpload(env, id, chat); return; }
    else if (act === "upskip") {
      await env.DB.delete(`pend:${id}`);
      return tg(env, "sendMessage", { chat_id: chat, text: "Okay. The automatic name stays." });
    }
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

export async function handleCb(env, cq) {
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

