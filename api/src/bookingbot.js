// Бот записи в барбершоп: услуга → мастер → день → время → подтверждение, напоминание с кнопками,
// просмотр для администратора. Все шаги — в одном сообщении, оно меняется по нажатию.
import { bot, now, kb, esc, MSK } from "./tg.js";

const SHOP = "Барбершоп «Лезвие»";
const ADDRESS = "ул. Примерная, 12";
const SERVICES = {
  cut: { title: "Стрижка", icon: "✂️", price: 1500, minutes: 45 },
  beard: { title: "Борода", icon: "🧔", price: 900, minutes: 30 },
  combo: { title: "Стрижка и борода", icon: "💈", price: 2200, minutes: 75 }
};
const MASTERS = { a: "Алексей", i: "Игорь" };
const HOURS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
const REMIND_AFTER = 60; // напоминание приходит через минуту после записи, чтобы его можно было сразу увидеть

const mskParts = (date = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: MSK, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false })
    .formatToParts(date).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
};
const days = () => Array.from({ length: 5 }, (_, i) => mskParts(new Date(Date.now() + i * 86400000)).day);
const dayLabel = (day) => {
  const d = new Date(`${day}T12:00:00+03:00`);
  const label = d.toLocaleDateString("ru-RU", { timeZone: MSK, weekday: "short", day: "numeric", month: "long" });
  const today = mskParts().day, tomorrow = mskParts(new Date(Date.now() + 86400000)).day;
  return day === today ? `Сегодня, ${label}` : day === tomorrow ? `Завтра, ${label}` : label.charAt(0).toUpperCase() + label.slice(1);
};
const compact = (day) => day.replaceAll("-", "");
const expand = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const hh = (hour) => `${String(hour).padStart(2, "0")}:00`;
const when = (b) => `${dayLabel(b.day)}, ${hh(b.hour)}`;
const card = (svc, master, day, hour) => {
  const s = SERVICES[svc];
  return `${s.icon} <b>${esc(s.title)}</b> · ${s.price} ₽ · ${s.minutes} мин\n👤 Мастер: ${master === "any" ? "любой свободный" : MASTERS[master]}\n🗓 ${esc(dayLabel(day))}, ${hh(hour)}\n📍 ${ADDRESS}`;
};

const home = () => kb([[{ text: "✂️ Записаться", callback_data: "s" }], [{ text: "📋 Мои записи", callback_data: "my" }],
  [{ text: "🗂 Для администратора", callback_data: "adm" }]]);

const intro = `<b>💈 ${SHOP}</b>

Стрижки и бороды без очередей.

<b>Запись — в пару касаний:</b>
услуга → мастер → день → время

🕙 Ежедневно 10:00–20:00
📍 ${ADDRESS}

<blockquote>После записи бот пришлёт напоминание с кнопками «Приду» и «Отменить».</blockquote>`;

export async function bookingUpdate(update, env) {
  const tg = bot(env.BOOKING_BOT_TOKEN, env.TG_API), db = env.DB;
  const cq = update.callback_query;
  if (!cq) {
    const msg = update.message;
    if (!msg?.text || msg.chat.type !== "private") return;
    return tg("sendMessage", { chat_id: msg.chat.id, text: intro, parse_mode: "HTML", reply_markup: home() });
  }
  const chat = cq.message.chat.id, mid = cq.message.message_id, user = cq.from;
  const edit = (text, markup) => tg("editMessageText", { chat_id: chat, message_id: mid, text, parse_mode: "HTML", reply_markup: markup });
  const toast = (text) => tg("answerCallbackQuery", { callback_query_id: cq.id, text });
  const [cmd, ...a] = cq.data.split(":");

  if (cmd === "home") { await toast(); return edit(intro, home()); }
  if (cmd === "s") {
    await toast();
    return edit("<b>Шаг 1 из 4 · Услуга</b>\n\nЧто делаем?", kb([
      ...Object.entries(SERVICES).map(([id, s]) => [{ text: `${s.icon} ${s.title} · ${s.price} ₽`, callback_data: `m:${id}` }]),
      [{ text: "← Назад", callback_data: "home" }]]));
  }
  if (cmd === "m") {
    await toast();
    const s = SERVICES[a[0]];
    return edit(`<b>Шаг 2 из 4 · Мастер</b>\n\n${s.icon} ${esc(s.title)} · ${s.price} ₽ · ${s.minutes} мин\n\nК кому записать?`, kb([
      Object.entries(MASTERS).map(([id, name]) => ({ text: `👤 ${name}`, callback_data: `d:${a[0]}:${id}` })),
      [{ text: "🎲 Любой свободный", callback_data: `d:${a[0]}:any` }], [{ text: "← Назад", callback_data: "s" }]]));
  }
  if (cmd === "d") {
    await toast();
    const rows = days().map((day) => [{ text: dayLabel(day), callback_data: `t:${a[0]}:${a[1]}:${compact(day)}` }]);
    return edit(`<b>Шаг 3 из 4 · День</b>\n\nКогда удобно?`, kb([...rows, [{ text: "← Назад", callback_data: `m:${a[0]}` }]]));
  }
  if (cmd === "t") {
    await toast();
    const [svc, master, d] = a, day = expand(d);
    const free = await freeHours(db, master, day);
    const buttons = free.map((h) => ({ text: hh(h), callback_data: `cf:${svc}:${master}:${d}:${h}` }));
    const rows = [];
    for (let i = 0; i < buttons.length; i += 4) rows.push(buttons.slice(i, i + 4));
    return edit(free.length ? `<b>Шаг 4 из 4 · Время</b>\n\n🗓 ${esc(dayLabel(day))}\nСвободные окна:` : `🗓 ${esc(dayLabel(day))}\n\nНа этот день всё занято — выберите другой.`,
      kb([...rows, [{ text: "← Другой день", callback_data: `d:${svc}:${master}` }]]));
  }
  if (cmd === "cf") {
    await toast();
    const [svc, master, d, h] = a;
    return edit(`<b>Проверьте запись</b>\n\n${card(svc, master, expand(d), Number(h))}`,
      kb([[{ text: "✅ Записаться", callback_data: `ok:${svc}:${master}:${d}:${h}` }], [{ text: "← Другое время", callback_data: `t:${svc}:${master}:${d}` }]]));
  }
  if (cmd === "ok") {
    const [svc, master, d, h] = a, day = expand(d), hour = Number(h);
    const masters = master === "any" ? Object.keys(MASTERS) : [master];
    let booked = null;
    for (const m of masters) {
      try {
        const r = await db.prepare(`INSERT INTO bookings (user_id, chat_id, name, service, master, day, hour, status, remind_at, created)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'booked', ?, ?) RETURNING id`)
          .bind(user.id, chat, user.first_name || "Клиент", svc, m, day, hour, now() + REMIND_AFTER, now()).first();
        booked = { id: r.id, master: m }; break;
      } catch { /* слот занят — пробуем другого мастера */ }
    }
    if (!booked) { await toast("Это время только что заняли, выберите другое"); return; }
    await toast("Готово, вы записаны!");
    await edit(`✅ <b>Вы записаны!</b>\n\n${card(svc, booked.master, day, hour)}\n\nНапомню о визите заранее 🔔`,
      kb([[{ text: "❌ Отменить запись", callback_data: `c:${booked.id}` }], [{ text: "📋 Мои записи", callback_data: "my" }, { text: "🏠 В начало", callback_data: "home" }]]));
    const s = SERVICES[svc];
    return tg("sendMessage", { chat_id: chat, parse_mode: "HTML",
      text: `🗂 <b>Уведомление администратору</b>\n\nНовая запись: ${esc(user.first_name || "Клиент")}\n${s.icon} ${esc(s.title)} · ${s.price} ₽\n👤 ${MASTERS[booked.master]} · 🗓 ${esc(when({ day, hour }))}` });
  }
  if (cmd === "c" || cmd === "y") {
    const id = Number(a[0]);
    const b = await db.prepare("SELECT * FROM bookings WHERE id = ? AND user_id = ?").bind(id, user.id).first();
    if (!b || b.status === "cancelled") { await toast("Запись уже отменена"); return; }
    if (cmd === "y") {
      await db.prepare("UPDATE bookings SET status = 'confirmed' WHERE id = ?").bind(id).run();
      await toast("Отлично, ждём вас!");
      return edit(`✅ <b>Визит подтверждён</b>\n\n${card(b.service, b.master, b.day, b.hour)}\n\nДо встречи!`, kb([[{ text: "❌ Отменить", callback_data: `c:${id}` }]]));
    }
    await db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").bind(id).run();
    await toast("Запись отменена");
    return edit(`Запись отменена.\n\n<s>${esc(SERVICES[b.service].title)}, ${esc(when(b))}</s>\n\nВремя снова свободно.`, kb([[{ text: "✂️ Записаться снова", callback_data: "s" }]]));
  }
  if (cmd === "my") {
    await toast();
    const list = await db.prepare("SELECT * FROM bookings WHERE user_id = ? AND status != 'cancelled' AND day >= ? ORDER BY day, hour LIMIT 10")
      .bind(user.id, mskParts().day).all();
    if (!list.results.length) return edit("<b>📋 Мои записи</b>\n\nЗаписей пока нет.", kb([[{ text: "✂️ Записаться", callback_data: "s" }]]));
    return edit(`<b>📋 Мои записи</b>\n\n${list.results.map((b) => `${b.status === "confirmed" ? "✅" : "🕐"} ${esc(when(b))}\n${SERVICES[b.service].icon} ${esc(SERVICES[b.service].title)} · ${MASTERS[b.master]}`).join("\n\n")}`,
      kb([...list.results.map((b) => [{ text: `❌ Отменить ${dayLabel(b.day).split(",")[0]}, ${hh(b.hour)}`, callback_data: `c:${b.id}` }]), [{ text: "🏠 В начало", callback_data: "home" }]]));
  }
  if (cmd === "adm") {
    await toast();
    const list = await db.prepare("SELECT * FROM bookings WHERE status != 'cancelled' AND day >= ? ORDER BY day, hour LIMIT 30").bind(mskParts().day).all();
    const byDay = {};
    for (const b of list.results) (byDay[b.day] ||= []).push(b);
    const blocks = Object.entries(byDay).map(([day, items]) => `<b>${esc(dayLabel(day))}</b>\n${items.map((b) =>
      `${b.status === "confirmed" ? "✅" : "🕐"} ${hh(b.hour)} · ${MASTERS[b.master]} · ${esc(String(b.name).slice(0, 1))}. · ${esc(SERVICES[b.service].title)}`).join("\n")}`);
    return edit(`<b>🗂 Записи на ближайшие дни</b>\n✅ подтвердил визит · 🕐 ждём ответа\n\n${blocks.join("\n\n") || "Пока пусто."}`,
      kb([[{ text: "🔄 Обновить", callback_data: "adm" }], [{ text: "🏠 В начало", callback_data: "home" }]]));
  }
  return toast();
}

async function freeHours(db, master, day) {
  const taken = await db.prepare("SELECT master, hour FROM bookings WHERE day = ? AND status != 'cancelled'").bind(day).all();
  const busy = (m, h) => taken.results.some((r) => r.master === m && r.hour === h);
  const { day: today, hour: nowHour } = mskParts();
  return HOURS.filter((h) => (day !== today || h > nowHour) &&
    (master === "any" ? Object.keys(MASTERS).some((m) => !busy(m, h)) : !busy(master, h)));
}

// Каждую минуту: напоминания
export async function bookingCron(env) {
  if (!env.BOOKING_BOT_TOKEN) return;
  const tg = bot(env.BOOKING_BOT_TOKEN, env.TG_API), db = env.DB;
  const due = await db.prepare("SELECT * FROM bookings WHERE status = 'booked' AND remind_at IS NOT NULL AND remind_at <= ? LIMIT 50").bind(now()).all();
  for (const b of due.results) {
    await db.prepare("UPDATE bookings SET remind_at = NULL WHERE id = ?").bind(b.id).run();
    await tg("sendMessage", { chat_id: b.chat_id, parse_mode: "HTML",
      text: `🔔 <b>Напоминание о визите</b>\n\n${card(b.service, b.master, b.day, b.hour)}\n\nВы придёте?`,
      reply_markup: kb([[{ text: "✅ Приду", callback_data: `y:${b.id}` }, { text: "❌ Отменить", callback_data: `c:${b.id}` }]]) });
  }
}
