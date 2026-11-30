// Бот продаж: доступ в закрытый чат за Telegram Stars на купленное время.
// Личная одноразовая ссылка, приветствие в чате, напоминание и удаление по окончании, возврат /refund.
import { bot, now, fmtTime, kb, esc } from "./tg.js";

const PLANS = {
  m10: { title: "10 минут", icon: "⚡", seconds: 600, stars: 1 },
  d1: { title: "1 день", icon: "📅", seconds: 86400, stars: 2 },
  d7: { title: "7 дней", icon: "🗓", seconds: 7 * 86400, stars: 5 }
};
const CLUB = "Закрытый клуб «Практика»";

const menu = () => kb([
  ...Object.entries(PLANS).map(([id, p]) => [{ text: `${p.icon} ${p.title} · ${p.stars} ⭐`, callback_data: `buy:${id}` }]),
  [{ text: "👤 Мой доступ", callback_data: "status" }]
]);

const intro = `<b>🔐 ${CLUB}</b>

Разборы, шаблоны и живое общение — в закрытом чате участников.

<b>Как это работает</b>
1️⃣ Выберите срок доступа
2️⃣ Оплатите звёздами Telegram — в пару касаний
3️⃣ Получите личную ссылку в чат

<blockquote>Перед окончанием срока бот напомнит, а потом сам закроет доступ. Продлить можно в любой момент.</blockquote>

Передумали — /refund вернёт последнюю оплату.`;

const left = (seconds) => {
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} мин`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} ч`;
  return `${Math.round(seconds / 86400)} дн`;
};
const mention = (user) => user.username ? `@${esc(user.username)}` : `<a href="tg://user?id=${user.id}">${esc(user.first_name || "участник")}</a>`;

export async function shopUpdate(update, env) {
  const tg = bot(env.SHOP_BOT_TOKEN, env.TG_API);
  const db = env.DB;

  // Новый участник закрытого чата — приветствие с его ником
  if (update.chat_member) {
    const cm = update.chat_member;
    const joined = ["member", "restricted"].includes(cm.new_chat_member?.status) && ["left", "kicked"].includes(cm.old_chat_member?.status);
    if (joined && String(cm.chat.id) === String(env.SHOP_CHAT_ID) && !cm.new_chat_member.user.is_bot) {
      await tg("sendMessage", { chat_id: cm.chat.id, parse_mode: "HTML",
        text: `👋 ${mention(cm.new_chat_member.user)}\n\nДобро пожаловать в закрытый чат! Вы здесь, потому что оплатили доступ. Когда время закончится, бот уберёт вас автоматически.` });
    }
    return;
  }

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
    if (cq.data.startsWith("buy:")) {
      const id = cq.data.slice(4), plan = PLANS[id];
      if (!plan) return;
      return tg("sendInvoice", {
        chat_id: chat, title: `${CLUB}: ${plan.title}`,
        description: `Личная ссылка в закрытый чат клуба на ${plan.title}. Бот напомнит перед окончанием срока.`,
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
  const summary = `✅ <b>Оплата прошла!</b>\n\n<b>Тариф:</b> ${esc(plan.title)}\n<b>Доступ до:</b> ${fmtTime(until)} МСК`;
  if (!env.SHOP_CHAT_ID) {
    return tg("sendMessage", { chat_id: msg.chat.id, parse_mode: "HTML", text: `${summary}\n\nЧат клуба скоро откроется — пришлём ссылку сюда.` });
  }
  await tg("unbanChatMember", { chat_id: env.SHOP_CHAT_ID, user_id: user, only_if_banned: true });
  const link = await tg("createChatInviteLink", {
    chat_id: env.SHOP_CHAT_ID, member_limit: 1, expire_date: t + 3600, name: `оплата ${user}`.slice(0, 32)
  });
  if (!link.ok) {
    return tg("sendMessage", { chat_id: msg.chat.id, parse_mode: "HTML", text: `${summary}\n\nНе получилось создать ссылку в чат. Напишите /refund — звёзды вернутся.` });
  }
  return tg("sendMessage", {
    chat_id: msg.chat.id, parse_mode: "HTML",
    text: `${summary}\n\n<blockquote>Ссылка ниже — личная и одноразовая, переслать её не получится. Действует 1 час.</blockquote>`,
    reply_markup: kb([[{ text: "🔓 Войти в закрытый чат", url: link.result.invite_link }], [{ text: "👤 Мой доступ", callback_data: "status" }]])
  });
}

async function status(chat, user, tg, db) {
  const sub = await db.prepare("SELECT plan, until, active FROM subs WHERE user_id = ?").bind(user).first();
  const t = now(), active = sub?.active && sub.until > t;
  return tg("sendMessage", {
    chat_id: chat, parse_mode: "HTML",
    text: active
      ? `<b>👤 Ваш доступ</b>\n\n<b>Тариф:</b> ${esc(sub.plan)}\n<b>Действует до:</b> ${fmtTime(sub.until)} МСК\n<b>Осталось:</b> ${left(sub.until - t)}\n\nНовая оплата продлит срок.`
      : "<b>👤 Ваш доступ</b>\n\nСейчас доступа нет. Выберите срок:",
    reply_markup: menu()
  });
}

async function refund(chat, user, env, tg, db) {
  const pay = await db.prepare("SELECT id, charge_id, amount FROM payments WHERE user_id = ? AND refunded = 0 ORDER BY id DESC LIMIT 1").bind(user).first();
  if (!pay) return tg("sendMessage", { chat_id: chat, text: "Нет оплат, которые можно вернуть." });
  const result = await tg("refundStarPayment", { user_id: user, telegram_payment_charge_id: pay.charge_id });
  if (!result.ok) return tg("sendMessage", { chat_id: chat, text: "Telegram не принял возврат. Попробуйте чуть позже." });
  await db.batch([
    db.prepare("UPDATE payments SET refunded = 1 WHERE id = ?").bind(pay.id),
    db.prepare("UPDATE subs SET active = 0 WHERE user_id = ?").bind(user)
  ]);
  await removeFromChat(env, tg, user);
  return tg("sendMessage", { chat_id: chat, parse_mode: "HTML", text: `↩️ <b>Вернул ${pay.amount} ⭐</b>\n\nДоступ в чат закрыт. Вернуться можно в любой момент:`, reply_markup: menu() });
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
    await tg("sendMessage", { chat_id: s.chat_id, parse_mode: "HTML",
      text: `⏳ <b>Доступ скоро закончится</b>\n\nОсталось ${left(s.until - t)} — до ${fmtTime(s.until)} МСК.\nПродлите, чтобы остаться в чате:`, reply_markup: menu() });
    await db.prepare("UPDATE subs SET reminded = 1 WHERE user_id = ?").bind(s.user_id).run();
  }
  const expired = await db.prepare("SELECT user_id, chat_id FROM subs WHERE active = 1 AND until <= ? LIMIT 50").bind(t).all();
  for (const s of expired.results) {
    await removeFromChat(env, tg, s.user_id);
    await db.prepare("UPDATE subs SET active = 0 WHERE user_id = ?").bind(s.user_id).run();
    await tg("sendMessage", { chat_id: s.chat_id, parse_mode: "HTML",
      text: "🔒 <b>Доступ закончился</b>\n\nСпасибо, что были с нами! Бот закрыл доступ в чат. Вернуться можно в любой момент:", reply_markup: menu() });
  }
}
