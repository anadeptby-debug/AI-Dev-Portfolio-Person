// Бот портфолио — вход в Mini App и связь с клиентом.
// /start (и /start <направление>) — приветствие с кнопкой Mini App, /services — направления, /contact — контакты.
// Любое сообщение клиента пересылается владельцу; ответ владельца (reply на пересланное) уходит клиенту от имени бота.
import { bot, now, kb, esc } from "./tg.js";

const appUrl = (env, id = "") => `${String(env.PORTFOLIO_URL).replace(/\/?$/, "/")}${id ? `#s/${encodeURIComponent(id)}` : ""}`;
const isOwner = (env, chatId) => String(chatId) === String(env.OWNER_CHAT_ID);

async function solutions(env) {
  try {
    const response = await fetch(appUrl(env) + "portfolio.json", { cf: { cacheTtl: 600 } });
    const data = await response.json();
    return (data.solutions || []).map((s) => ({ id: s.id, title: s.title, short: s.short }));
  } catch { return []; }
}

const welcome = (env) => `👋 <b>Здравствуйте!</b>

Я ${esc(env.OWNER_NAME || "разработчик")} — делаю для бизнеса Telegram-ботов, ИИ-ассистентов, интеграции с 1С и CRM, парсеры и сайты.

<b>В портфолио — живые демо:</b> бот записи, оплата звёздами, ИИ-ассистент, мониторинг цен. Всё можно потрогать.

✍️ Опишите задачу прямо в этот чат — отвечу лично, обычно в течение дня.`;

const mainKeyboard = (env, id) => kb([
  [{ text: "📂 Открыть портфолио", web_app: { url: appUrl(env, id) } }],
  [{ text: "🧩 Что я делаю", callback_data: "services" }, { text: "✍️ Описать задачу", callback_data: "task" }]
]);

export async function portfolioUpdate(update, env) {
  const tg = bot(env.PORTFOLIO_BOT_TOKEN, env.TG_API), db = env.DB;

  if (update.callback_query) {
    const cq = update.callback_query, chat = cq.message.chat.id;
    await tg("answerCallbackQuery", { callback_query_id: cq.id });
    if (cq.data === "services") return services(env, tg, chat);
    if (cq.data === "task") {
      return tg("sendMessage", { chat_id: chat, parse_mode: "HTML",
        text: "✍️ <b>Опишите задачу одним сообщением</b>\n\nЧто нужно сделать, для какого бизнеса и к какому сроку. Можно приложить файлы и скриншоты — я получу всё и отвечу здесь же." });
    }
    return;
  }

  const msg = update.message;
  if (!msg || msg.chat.type !== "private") return;
  const text = (msg.text || "").trim();

  // Ответ владельца клиенту: reply на пересланное сообщение
  if (isOwner(env, msg.chat.id)) {
    const target = msg.reply_to_message && await db.prepare("SELECT client_chat_id FROM relay WHERE owner_msg_id = ?").bind(msg.reply_to_message.message_id).first();
    if (target) {
      const sent = await tg("copyMessage", { chat_id: target.client_chat_id, from_chat_id: msg.chat.id, message_id: msg.message_id });
      return tg("sendMessage", { chat_id: msg.chat.id, reply_to_message_id: msg.message_id, text: sent.ok ? "✓ Отправлено клиенту" : "Не удалось отправить: клиент мог остановить бота." });
    }
    if (text.startsWith("/start") || text.startsWith("/help")) {
      return tg("sendMessage", { chat_id: msg.chat.id, parse_mode: "HTML",
        text: "<b>Это ваш бот портфолио.</b>\n\nСообщения клиентов будут приходить сюда. Чтобы ответить — нажмите на сообщение → «Ответить» и напишите текст: бот отправит его клиенту от своего имени.",
        reply_markup: mainKeyboard(env) });
    }
  }

  if (text.startsWith("/start")) {
    const param = text.split(/\s+/)[1] || "";
    const id = /^[\w-]{2,40}$/.test(param) && param !== "portfolio" ? param : "";
    return tg("sendMessage", { chat_id: msg.chat.id, parse_mode: "HTML", text: welcome(env), reply_markup: mainKeyboard(env, id) });
  }
  if (text.startsWith("/services")) return services(env, tg, msg.chat.id);
  if (text.startsWith("/contact")) {
    return tg("sendMessage", { chat_id: msg.chat.id, parse_mode: "HTML",
      text: `📬 <b>Связаться со мной</b>\n\nНапишите задачу прямо сюда — я получу сообщение и отвечу.${env.OWNER_USERNAME ? `\nИли в личку: @${esc(env.OWNER_USERNAME)}` : ""}`,
      reply_markup: kb([[{ text: "📂 Открыть портфолио", web_app: { url: appUrl(env) } }]]) });
  }
  if (isOwner(env, msg.chat.id)) return;

  // Сообщение клиента — владельцу
  if (!env.OWNER_CHAT_ID) return;
  const who = msg.from || {};
  await tg("sendMessage", { chat_id: env.OWNER_CHAT_ID, parse_mode: "HTML",
    text: `📩 <b>Сообщение из бота портфолио</b>\nот ${esc([who.first_name, who.last_name].filter(Boolean).join(" ") || "клиента")}${who.username ? ` · @${esc(who.username)}` : ""}\n<i>Ответьте на сообщение ниже — бот перешлёт ответ клиенту.</i>` });
  const forwarded = await tg("copyMessage", { chat_id: env.OWNER_CHAT_ID, from_chat_id: msg.chat.id, message_id: msg.message_id });
  if (forwarded.ok) {
    await db.prepare("INSERT OR REPLACE INTO relay (owner_msg_id, client_chat_id, at) VALUES (?, ?, ?)").bind(forwarded.result.message_id, msg.chat.id, now()).run();
  }
  return tg("sendMessage", { chat_id: msg.chat.id, parse_mode: "HTML",
    text: `✅ <b>Спасибо, получил!</b>\n\nОтвечу здесь же, обычно в течение дня. А пока можно посмотреть демо:`,
    reply_markup: kb([[{ text: "📂 Открыть портфолио", web_app: { url: appUrl(env) } }]]) });
}

async function services(env, tg, chat) {
  const list = await solutions(env);
  return tg("sendMessage", { chat_id: chat, parse_mode: "HTML",
    text: `🧩 <b>Что я делаю</b>\n\n${list.map((s) => `• <b>${esc(s.title)}</b> — ${esc(s.short || "")}`).join("\n") || "Откройте портфолио — там все направления."}\n\nНажмите направление, чтобы открыть демо:`,
    reply_markup: kb(list.map((s) => [{ text: s.title, web_app: { url: appUrl(env, s.id) } }])) });
}
