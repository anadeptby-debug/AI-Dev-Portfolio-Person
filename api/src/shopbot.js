// Демо-бот продаж: доступ в закрытый чат за Telegram Stars на купленное время.
// Оплата настоящая (1–5 ⭐), её можно вернуть командой /refund — это тоже часть демо.
import { bot, now, fmtTime, kb, esc } from "./tg.js";

const PLANS = {
  m10: { title: "10 минут", seconds: 600, stars: 1, note: "чтобы увидеть, как бот сам уберёт из чата" },
  d1: { title: "1 день", seconds: 86400, stars: 2, note: "" },
  d7: { title: "7 дней", seconds: 7 * 86400, stars: 5, note: "" }
};

const menu = () => kb([
  ...Object.entries(PLANS).map(([id, p]) => [{ text: `${p.title} — ${p.stars} ⭐`, callback_data: `buy:${id}` }]),
  [{ text: "Мой доступ", callback_data: "status" }]
]);

const intro = `<b>Демо: продажа доступа в закрытый чат за звёзды</b>

Так работает бот для платного канала или клуба:
1. Выберите тариф и оплатите звёздами Telegram.
2. Бот сразу пришлёт личную ссылку в закрытый чат.
3. Когда время выйдет, бот сам уберёт из чата и предложит продлить.

Оплата настоящая, но символическая. Вернуть звёзды — /refund.`;

export async function shopUpdate(update, env) {
  const tg = bot(env.SHOP_BOT_TOKEN, env.TG_API);
  const db = env.DB;

  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    const ok = Boolean(PLANS[String(q.invoice_payload).split(":")[1]]);
    return tg("answerPreCheckoutQuery", { pre_checkout_query_id: q.id, ok, error_message: ok ? undefined : "Тариф не найден" });
  }

  const msg = update.message;
  if (msg?.successful_payment) return paid(msg, env, tg, db);

  if (update.callback_query) {
    const cq = update.callback_query;
    const chat = cq.message.chat.id;
    await tg("answerCallbackQuery", { callback_query_id: cq.id });
    if (cq.data === "status") return status(chat, cq.from.id, tg, db);
    if (cq.data === "menu") return tg("sendMessage", { chat_id: chat, text: "Выберите тариф:", reply_markup: menu() });
    if (cq.data.startsWith("buy:")) {
      const id = cq.data.slice(4), plan = PLANS[id];
      if (!plan) return;
      return tg("sendInvoice", {
        chat_id: chat, title: `Доступ в чат: ${plan.title}`,
        description: `Демо-покупка. Личная ссылка в закрытый чат на ${plan.title}${plan.note ? ` — ${plan.note}` : ""}.`,
        payload: `plan:${id}`, currency: "XTR", prices: [{ label: plan.title, amount: plan.stars }]
      });
    }
    return;
  }

  if (!msg?.text || msg.chat.type !== "private") return;
  const text = msg.text.trim();
  if (text.startsWith("/refund")) return refund(msg.chat.id, msg.from.id, env, tg, db);
  if (text.startsWith("/status")) return status(msg.chat.id, msg.from.id, tg, db);
  return tg("sendMessage", { chat_id: msg.chat.id, text: intro, parse_mode: "HTML", reply_markup: menu() });
}

async function paid(msg, env, tg, db) {
  const pay = msg.successful_payment;
  const plan = PLANS[String(pay.invoice_payload).split(":")[1]];
  if (!plan) return;
  const user = msg.from.id, t = now();
  const current = await db.prepare("SELECT until, active FROM subs WHERE user_id = ?").bind(user).first();
  const start = current?.active && current.until > t ? current.until : t;
  const until = start + plan.seconds;
  await db.batch([
    db.prepare(`INSERT INTO subs (user_id, chat_id, plan, until, charge_id, amount, reminded, active) VALUES (?, ?, ?, ?, ?, ?, 0, 1)
      ON CONFLICT(user_id) DO UPDATE SET chat_id = excluded.chat_id, plan = excluded.plan, until = excluded.until,
      charge_id = excluded.charge_id, amount = excluded.amount, reminded = 0, active = 1`)
      .bind(user, msg.chat.id, plan.title, until, pay.telegram_payment_charge_id, pay.total_amount),
    db.prepare("INSERT INTO payments (user_id, plan, amount, charge_id, at) VALUES (?, ?, ?, ?, ?)")
      .bind(user, plan.title, pay.total_amount, pay.telegram_payment_charge_id, t)
  ]);
  if (!env.SHOP_CHAT_ID) {
    return tg("sendMessage", { chat_id: msg.chat.id, text: `Оплата прошла, доступ до ${fmtTime(until)}.\n\nЗакрытый чат ещё не подключён владельцем демо.` });
  }
  await tg("unbanChatMember", { chat_id: env.SHOP_CHAT_ID, user_id: user, only_if_banned: true });
  const link = await tg("createChatInviteLink", {
    chat_id: env.SHOP_CHAT_ID, member_limit: 1, expire_date: t + 3600, name: `оплата ${user}`.slice(0, 32)
  });
  if (!link.ok) {
    return tg("sendMessage", { chat_id: msg.chat.id, text: "Оплата прошла, но ссылку создать не удалось. Напишите /refund — звёзды вернутся." });
  }
  return tg("sendMessage", {
    chat_id: msg.chat.id, parse_mode: "HTML",
    text: `✅ <b>Оплата прошла</b>\nТариф: ${esc(plan.title)}\nДоступ до: <b>${fmtTime(until)}</b> (МСК)\n\nСсылка личная и одноразовая — переслать её не получится.`,
    reply_markup: kb([[{ text: "Войти в закрытый чат", url: link.result.invite_link }], [{ text: "Мой доступ", callback_data: "status" }]])
  });
}

async function status(chat, user, tg, db) {
  const sub = await db.prepare("SELECT plan, until, active FROM subs WHERE user_id = ?").bind(user).first();
  const active = sub?.active && sub.until > now();
  return tg("sendMessage", {
    chat_id: chat, parse_mode: "HTML",
    text: active ? `Доступ активен до <b>${fmtTime(sub.until)}</b> (МСК), тариф «${esc(sub.plan)}».\nНовая оплата продлит срок.`
      : "Доступа сейчас нет. Выберите тариф:",
    reply_markup: menu()
  });
}

async function refund(chat, user, env, tg, db) {
  const pay = await db.prepare("SELECT id, charge_id, amount FROM payments WHERE user_id = ? AND refunded = 0 ORDER BY id DESC LIMIT 1").bind(user).first();
  if (!pay) return tg("sendMessage", { chat_id: chat, text: "Нет оплат, которые можно вернуть." });
  const result = await tg("refundStarPayment", { user_id: user, telegram_payment_charge_id: pay.charge_id });
  if (!result.ok) return tg("sendMessage", { chat_id: chat, text: "Telegram не принял возврат. Попробуйте позже." });
  await db.batch([
    db.prepare("UPDATE payments SET refunded = 1 WHERE id = ?").bind(pay.id),
    db.prepare("UPDATE subs SET active = 0 WHERE user_id = ?").bind(user)
  ]);
  await removeFromChat(env, tg, user);
  return tg("sendMessage", { chat_id: chat, text: `Вернул ${pay.amount} ⭐. Доступ закрыт.`, reply_markup: menu() });
}

async function removeFromChat(env, tg, user) {
  if (!env.SHOP_CHAT_ID) return;
  // бан и сразу разбан = «удалить из чата», но оставить возможность вернуться после новой оплаты
  await tg("banChatMember", { chat_id: env.SHOP_CHAT_ID, user_id: user });
  await tg("unbanChatMember", { chat_id: env.SHOP_CHAT_ID, user_id: user, only_if_banned: true });
}

// Каждую минуту: напоминание перед окончанием и удаление из чата по окончании
export async function shopCron(env) {
  if (!env.SHOP_BOT_TOKEN) return;
  const tg = bot(env.SHOP_BOT_TOKEN, env.TG_API), db = env.DB, t = now();
  const remind = await db.prepare(`SELECT user_id, chat_id, until FROM subs WHERE active = 1 AND reminded = 0
    AND until > ? AND until - ? <= CASE WHEN plan = '10 минут' THEN 180 ELSE 86400 END LIMIT 50`).bind(t, t).all();
  for (const s of remind.results) {
    await tg("sendMessage", { chat_id: s.chat_id, text: `⏳ Доступ закончится ${fmtTime(s.until)} (МСК). Продлить заранее:`, reply_markup: menu() });
    await db.prepare("UPDATE subs SET reminded = 1 WHERE user_id = ?").bind(s.user_id).run();
  }
  const expired = await db.prepare("SELECT user_id, chat_id FROM subs WHERE active = 1 AND until <= ? LIMIT 50").bind(t).all();
  for (const s of expired.results) {
    await removeFromChat(env, tg, s.user_id);
    await db.prepare("UPDATE subs SET active = 0 WHERE user_id = ?").bind(s.user_id).run();
    await tg("sendMessage", { chat_id: s.chat_id, text: "Время доступа закончилось — бот убрал вас из закрытого чата. Так это работает и в настоящем боте. Продлить:", reply_markup: menu() });
  }
}
