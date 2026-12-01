import { clinic, sampleOrders } from "./data.js";
import { workspace, action, primary, pill, heading, metric, empty, option, table, handle,
  csv, escape as e, date, timestamp, money, count, normalize } from "./ui.js";

export function assistant(root, signal, { api = "" } = {}) {
  const app = workspace(root, "ai-assistant", {
    name: "ИИ-ассистент клиники", sections: { chat: "Чат", documents: "Документы", bookings: "Запись" },
    guide: (screen) => screen === "chat"
      ? (state.messages.length
        ? "Спросите что-нибудь своими словами — или «Есть рассрочка?»: этого нет в документах, и ассистент честно позовёт администратора."
        : "<b>Шаг 1.</b> Нажмите вопрос или напишите свой. Ассистент отвечает только по документам клиники и показывает источник.")
      : screen === "documents" ? "<b>Шаг 2.</b> Документы, по которым отвечает ассистент. Клиника обновляет их сама, без программиста."
        : "<b>Шаг 3.</b> Запись на приём: выберите услугу и свободное время.",
    initial: () => ({ messages: [], reservations: [], requests: [] })
  });
  const { state } = app;
  const slots = ["Суббота, 11:00", "Суббота, 15:30", "Понедельник, 10:00", "Понедельник, 16:30"];
  let selectedDoc = null;
  let message = "";
  const services = ["Профессиональная гигиена", "Первичная консультация", "Лечение кариеса", "Отбеливание"];
  let busy = false, aiMode = api ? "ai" : "local";
  const available = () => slots.filter((slot) => !state.reservations.some((entry) => entry.slot === slot));

  function exchange(entry, index) {
    if (entry.kind === "pending") return `<div class="product-chat-turn"><p class="product-bubble user">${e(entry.question)}</p></div>`;
    const replies = entry.ai ? [entry.reply] : entry.documents.map((id) => clinic[id].text);
    return `<div class="product-chat-turn"><p class="product-bubble user">${e(entry.question)}</p>
      <div class="product-bubble"><strong>Ассистент клиники</strong>${replies.length ? replies.map((text) => `<p>${e(text)}</p>`).join("") : `<p>${e(entry.reply)}</p>`}
      ${entry.documents.length ? '<small class="product-muted">Источник:</small>' : ""}
      ${entry.documents.length ? `<div class="product-actions product-sources">${entry.documents.map((id) =>
        action(clinic[id].title, "document", { value: id })).join("")}</div>` : ""}
      ${entry.kind === "booking" ? `<p>${e(entry.slots?.length ? entry.slots.join(" · ") : "Посмотрите другие дни в расписании.")}</p>
        ${action("Выбрать время", "book", { primary: true })}` : ""}
      ${entry.kind === "handoff" ? entry.request ? pill(`Обращение №${entry.request} создано`, "green") :
        action("Передать администратору", "handoff", { value: index }) : ""}</div></div>`;
  }

  app.render((screen) => {
    if (screen === "documents") {
      return `${heading("База знаний")}
        <div class="product-section product-list">${clinic.map((document, id) => `<details${selectedDoc === id ? " open" : ""}>
          <summary>${e(document.title)}</summary><p>${e(document.text)}</p></details>`).join("")}</div>`;
    }
    if (screen === "bookings") {
      return `${heading("Запись на приём")}
        ${message ? `<div class="product-callout"><p role="status">${e(message)}</p></div>` : ""}
        ${available().length ? `<form class="product-section" data-form="book">
          <div class="product-columns"><label>Услуга<select name="service">${services.map((service) => option(service, service)).join("")}</select></label>
          <label>Свободное время<select name="slot">${available().map((slot) => option(slot, slot)).join("")}</select></label></div>
          ${primary("Подтвердить запись")}</form>` : empty("Все учебные слоты заняты. Отмените одну из записей, чтобы освободить окно.")}
        ${state.reservations.length ? `<section class="product-section"><h4>Ваши записи</h4><div class="product-list">
          ${state.reservations.map(({ id, service, slot }) => `<div class="product-row static">
            <span class="product-avatar">✓</span><span><strong>${e(service)}</strong><small>${e(slot)} · №${id}</small></span>
            ${action("Отменить", "cancel", { value: id })}</div>`).join("")}</div></section>` : ""}
        ${state.requests.length ? `<section class="product-section"><h4>Обращения администратору</h4>${state.requests.map(({ id, question }) =>
          `<div class="product-row static"><span class="product-avatar">↳</span><span><strong>${e(question)}</strong><small>Обращение №${id}</small></span>${pill("В очереди", "amber")}</div>`).join("")}</section>` : ""}`;
    }
    return `${heading("Ассистент клиники", "", `<span class="ai-mode ${aiMode}">${aiMode === "ai" ? "Отвечает ИИ по документам" : "Простой режим: по ключевым словам"}</span>`)}
      <div class="product-chat" aria-live="polite">
        ${state.messages.length ? state.messages.map(exchange).join("") : '<div class="product-bubble"><strong>Ассистент клиники</strong><p>Здравствуйте! Подскажу цены, расписание, как добраться, и запишу на приём.</p></div>'}
        ${busy ? '<div class="product-bubble typing-bubble" aria-label="Ассистент печатает"><span></span><span></span><span></span></div>' : ""}</div>
      <div class="product-actions">${["Сколько стоит чистка?", "Есть парковка?", "Болит зуб, что делать?", "Есть рассрочка?"].map((item) =>
        action(item, "suggest", { value: item })).join("")}</div>
      <form class="product-composer" data-form="ask"><label>Или свой вопрос<input name="question" required maxlength="180"
        placeholder="Можно записаться в субботу?" enterkeyhint="send"></label>${primary("Отправить")}</form>`;
  });

  // Переписка растёт вместе с карточкой (её листают как обычную страницу); новый ответ плавно показываем
  function showLatest(pending = false) {
    const chat = root.querySelector(".product-chat");
    if (!chat) return;
    const last = chat.lastElementChild;
    last?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (pending) return;
    const bubble = last?.querySelector?.(".product-bubble:not(.user)");
    if (bubble) { bubble.setAttribute("tabindex", "-1"); bubble.focus({ preventScroll: true }); }
  }
  handle(root, {
    document(id) { selectedDoc = Number(id); app.view("documents", true); },
    book() { message = ""; app.view("bookings", true); },
    suggest(value) { const form = root.querySelector("form"); form.elements.question.value = value; form.requestSubmit(); },
    handoff(value) {
      const entry = state.messages[Number(value)];
      if (entry.request) return;
      entry.request = 301 + state.requests.length;
      state.requests.unshift({ id: entry.request, question: entry.question });
      app.save(); app.view(); showLatest();
    },
    cancel(value) {
      state.reservations = state.reservations.filter(({ id }) => id !== Number(value));
      message = "Запись отменена. Время снова доступно.";
      app.save(); app.view("bookings", true);
    }
  });
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    if (form.dataset.form === "book") {
      const { slot, service } = Object.fromEntries(new FormData(form));
      if (!available().includes(slot)) return;
      const id = (state.nextId || 201);
      state.nextId = id + 1;
      state.reservations.unshift({ id, slot, service });
      message = `Запись №${id} подтверждена. ${slot}.`;
      app.save(); app.view("bookings", true);
      return;
    }
    const question = form.elements.question.value.trim();
    if (!question || busy) return;
    if (api && aiMode === "ai") return askAi(question);
    answerLocally(question);
  });

  async function askAi(question) {
    busy = true;
    const history = state.messages.slice(-3).flatMap((m) => [{ role: "user", content: m.question }, { role: "assistant", content: m.reply || "" }]);
    state.messages.push({ question, documents: [], kind: "pending", reply: "" });
    app.view(); showLatest(true);
    state.messages.pop();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      signal.addEventListener("abort", () => controller.abort());
      const response = await fetch(new URL("/api/ask", api), { method: "POST", signal: controller.signal,
        headers: { "content-type": "application/json" }, body: JSON.stringify({ demo: "clinic", question, history }) });
      clearTimeout(timer);
      if (!response.ok) throw new Error(String(response.status));
      const result = await response.json();
      const entry = { question, ai: true, reply: result.answer, kind: result.intent, documents: (result.sources || []).filter((i) => clinic[i]) };
      if (entry.kind === "booking") entry.slots = available();
      busy = false;
      state.messages.push(entry);
      state.messages = state.messages.slice(-20);
      app.save();
    } catch {
      busy = false;
      if (signal.aborted) return;
      aiMode = "local";
      answerLocally(question);
      return;
    }
    if (!signal.aborted) { app.view(); showLatest(); }
  }

  function answerLocally(question) {
    const input = normalize(question);
    const unlisted = /рассроч|страхов|дмс|скидк|гаранти|имплант|удален|брекет/.test(input);
    const booking = /запис|брон/.test(input);
    const documents = unlisted ? [] : clinic.flatMap((document, id) =>
      document.terms.some((term) => input.includes(term)) ? [id] : []);
    const entry = { question, documents, kind: "answer", reply: "" };
    if (!unlisted && booking) {
      entry.kind = "booking";
      entry.reply = "Выберите услугу и свободное время в расписании.";
      entry.slots = available().filter((slot) => !input.includes("суббот") || slot.startsWith("Суббота"));
    } else if (!documents.length) {
      entry.kind = "handoff";
      entry.reply = "В базе клиники нет ответа на этот вопрос. Могу передать его администратору.";
    }
    state.messages.push(entry);
    state.messages = state.messages.slice(-20);
    app.save(); app.view(); showLatest();
  }
}

const plans = {
  month: { name: "Месяц", price: 990, days: 30 },
  quarter: { name: "Три месяца", price: 2490, days: 90 }
};
const posts = [
  ["Конспект встречи", "Три вопроса для планирования недели", "Выберите один результат недели, определите первый шаг и оставьте в календаре время на проверку."],
  ["Практикум", "Шаблон планирования проекта", "Запишите цель проекта, владельца каждого результата и ближайшую дату проверки."],
  ["Календарь клуба", "Тема следующей встречи", "Обсудим, как оценивать задачу и согласовывать сроки с командой."]
];

export function bot(root, _signal, { caseButton = "" } = {}) {
  const app = workspace(root, "telegram-bot", {
    name: "Бот с подпиской", sections: { shop: "Тариф", channel: "Канал", orders: "Платежи" },
    guide: (screen) => screen === "shop"
      ? (hasAccess() ? "Доступ уже открыт. Новая покупка продлит срок." : "<b>Шаг 1.</b> Выберите тариф и оплатите. Оплата тестовая, деньги не списываются.")
      : screen === "channel"
        ? (hasAccess() ? "<b>Шаг 2.</b> Оплата прошла — бот сам открыл доступ в закрытый канал." : "Канал закрыт, пока нет оплаты. Вернитесь к шагу 1.")
        : "<b>Шаг 3.</b> История платежей. Такой же список видит админ, а бот напомнит о продлении.",
    initial: () => ({ orders: [], activeUntil: null })
  });
  const { state } = app;
  const hasAccess = () => state.activeUntil && new Date(state.activeUntil).getTime() > Date.now();
  app.render((screen) => {
    if (screen === "channel") return `${heading("Материалы клуба")}
      ${hasAccess() ? `<div class="product-callout"><p>Доступ активен до ${date(state.activeUntil)}</p></div>
        <div class="product-section product-list">${posts.map(([kind, title, text]) =>
        `<details><summary>${e(title)} <small>${e(kind)}</small></summary><p>${e(text)}</p></details>`).join("")}</div>`
        : `<div class="product-callout"><strong>Канал закрыт</strong>${action("Выбрать тариф", "shop", { primary: true })}</div>`}`;
    if (screen === "orders") return `${heading("Платежи")}
      ${state.orders.length ? `<div class="product-section product-list">${state.orders.map((order) => {
        const plan = plans[order.plan];
        const definitions = { pending: ["Ожидает оплаты", "amber"], paid: ["Оплачен", "green"], cancelled: ["Отменён", ""] };
        return `<div class="product-row static"><span class="product-avatar">₽</span>
          <span><strong>Заказ №${order.id} · ${e(plan.name)}</strong><small>${date(order.created)} · ${money(plan.price)}</small></span>
          <span class="product-row-tail">${pill(...definitions[order.status])}</span></div>
`;
      }).join("")}</div>` : empty("Платежей пока нет.")}`;
    return `${heading("Тарифы клуба")}
      <div class="product-columns">${Object.entries(plans).map(([id, plan]) => `<article class="product-section plan-card">
        <h4>${e(plan.name)}</h4><strong>${money(plan.price)}</strong><p>${plan.days} дней в закрытом канале</p>
        ${action("Оплатить (тест)", "buy", { value: id, primary: true })}</article>`).join("")}</div>`;
  });
  handle(root, {
    shop() { app.view("shop", true); },
    buy(value) {
      if (!plans[value]) return;
      const start = hasAccess() ? new Date(state.activeUntil).getTime() : Date.now();
      state.activeUntil = new Date(start + plans[value].days * 86400000).toISOString();
      state.orders.unshift({ id: (state.orders[0]?.id ?? 700) + 1, plan: value, created: timestamp(), status: "paid" });
      app.save(); app.view("channel", true);
    }
  });
}

// ---------- Сайт: интернет-магазин обжарки кофе ----------
const coffee = [
  { id: "eth", name: "Эфиопия Иргачеффе", origin: "Эфиопия", taste: "жасмин, бергамот, персик", roast: "light", price: 890, color: "#d08b5b", accent: "#f3c27d", badge: "Хит", rating: 4.9, reviews: 214 },
  { id: "ken", name: "Кения АА Ньери", origin: "Кения", taste: "смородина, грейпфрут", roast: "light", price: 990, color: "#b5583f", accent: "#f0a48a", badge: "Новинка", rating: 4.8, reviews: 61 },
  { id: "col", name: "Колумбия Уила", origin: "Колумбия", taste: "карамель, орех, яблоко", roast: "medium", price: 790, color: "#8b5a3c", accent: "#e6b98a", badge: "", rating: 4.7, reviews: 158 },
  { id: "bra", name: "Бразилия Серрадо", origin: "Бразилия", taste: "шоколад, фундук", roast: "medium", price: 690, color: "#6b4430", accent: "#d9a27a", badge: "−10%", old: 770, rating: 4.8, reviews: 342 },
  { id: "gua", name: "Гватемала Антигуа", origin: "Гватемала", taste: "какао, специи, слива", roast: "medium", price: 850, color: "#7a4b2e", accent: "#cf9466", badge: "", rating: 4.6, reviews: 87 },
  { id: "esp", name: "Эспрессо-смесь «Утро»", origin: "Бразилия + Эфиопия", taste: "тёмный шоколад, карамель", roast: "dark", price: 750, color: "#3d2a20", accent: "#b88a62", badge: "Для кофемашин", rating: 4.9, reviews: 503 }
];
const roasts = { "": "Все", light: "Светлая", medium: "Средняя", dark: "Тёмная" };
const roastLevel = { light: 1, medium: 2, dark: 3 };
const weights = { "250": ["250 г", 1], "1000": ["1 кг", 3.6] };
const delivery = { pickup: ["Самовывоз из кофейни", 0, "сегодня после 12:00, Примерная, 12"], courier: ["Курьер", 300, "завтра с 10 до 22"] };
const payments = { card: "Картой онлайн", cash: "При получении" };
const FREE_FROM = 2000;
const priceOf = (c, w) => Math.round((c.price * weights[w][1]) / 10) * 10;
const bag = (c, size = "") => `<svg class="shop-bag ${size}" viewBox="0 0 100 120" aria-hidden="true">
  <defs><linearGradient id="g-${c.id}${size}" x1="0" x2="1"><stop offset="0" stop-color="${c.color}"/><stop offset=".55" stop-color="${c.color}" stop-opacity=".88"/><stop offset="1" stop-color="${c.color}"/></linearGradient></defs>
  <path d="M18 22h64l7 88a7 7 0 0 1-7 8H18a7 7 0 0 1-7-8z" fill="url(#g-${c.id}${size})"/>
  <path d="M18 22l7-14h50l7 14z" fill="${c.color}" opacity=".7"/><path d="M30 8h40" stroke="#000" stroke-opacity=".15" stroke-width="2"/>
  <rect x="24" y="44" width="52" height="46" rx="6" fill="#fffaf2"/>
  <text x="50" y="58" text-anchor="middle" font-size="7.5" font-weight="700" fill="#2a1d15" font-family="system-ui">ЗЕРНО</text>
  <text x="50" y="69" text-anchor="middle" font-size="6.2" fill="#5b4636" font-family="system-ui">${c.origin.split(" ")[0].toUpperCase()}</text>
  ${[1, 2, 3].map((n) => `<circle cx="${40 + (n - 1) * 10}" cy="80" r="3" fill="${n <= roastLevel[c.roast] ? c.color : "#e7dccd"}"/>`).join("")}
  <path d="M18 100h71" stroke="${c.accent}" stroke-width="3" opacity=".7"/></svg>`;
const stars = (r) => `<span class="shop-stars" aria-label="Рейтинг ${r} из 5">★ ${String(r).replace(".", ",")}</span>`;

export function website(root) {
  const app = workspace(root, "website", {
    name: "Интернет-магазин", sections: { shop: "Каталог", cart: "Корзина", orders: "Заказ" },
    guide: (screen) => screen === "shop"
      ? (itemsCount() ? `В корзине ${itemsCount()} шт. Нажмите корзину внизу, чтобы оформить заказ.` : "<b>Шаг 1.</b> Вы — покупатель на сайте магазина. Выберите вес и добавьте пару пачек в корзину.")
      : screen === "cart" ? (itemsCount() ? "<b>Шаг 2.</b> Выберите доставку и оплату, нажмите «Заполнить пример» и «Оформить заказ»." : "Корзина пустая. Вернитесь в каталог.")
        : (state.orders.length ? "<b>Шаг 3.</b> Покупатель видит статус заказа, а владелец в ту же секунду получил его в Telegram." : "Здесь появится заказ после оформления."),
    initial: () => ({ cart: {}, orders: [] })
  });
  const { state } = app;
  // корзина и заказы из старых версий магазина — без веса; такие записи отбрасываем
  if (!state.cart || typeof state.cart !== "object") state.cart = {};
  for (const key of Object.keys(state.cart)) {
    const [id, w] = key.split(":");
    if (!weights[w] || !coffee.some((c) => c.id === id) || !(state.cart[key] > 0)) delete state.cart[key];
  }
  state.orders = (Array.isArray(state.orders) ? state.orders : []).filter((o) => o?.lines?.every((l) => l.weight) && delivery[o.method] && payments[o.pay]);
  let filter = "", method = "courier", pay = "card";
  const chosen = {};
  const lines = () => Object.entries(state.cart).map(([key, qty]) => { const [id, w] = key.split(":"); const c = coffee.find((x) => x.id === id); return { key, c, w, qty, price: priceOf(c, w) }; });
  const itemsCount = () => Object.values(state.cart).reduce((a, b) => a + b, 0);
  const subtotal = () => lines().reduce((sum, l) => sum + l.price * l.qty, 0);
  const shipping = () => (method === "courier" && subtotal() < FREE_FROM ? delivery.courier[1] : 0);
  const keyOf = (id) => `${id}:${chosen[id] || "250"}`;
  const stepper = (key) => state.cart[key]
    ? `<div class="shop-stepper">${action("−", "dec", { value: key })}<span aria-live="polite">${state.cart[key]}</span>${action("+", "inc", { value: key })}</div>`
    : action("В корзину", "inc", { value: key, primary: true });
  const site = (inner) => `<div class="site-frame">
      <div class="site-bar" aria-hidden="true"><i></i><i></i><i></i><span>🔒 zerno-coffee.ru</span></div>
      <header class="site-head"><span class="site-logo">ЗЕРНО<small>обжарочная</small></span>
        <nav aria-hidden="true"><span>Кофе</span><span>Посуда</span><span>Доставка</span></nav>
        <button type="button" class="site-cart" data-action="cart" aria-label="Корзина, ${itemsCount()} шт.">🛒${itemsCount() ? `<b>${itemsCount()}</b>` : ""}</button></header>
      ${inner}</div>`;

  app.render((screen) => {
    if (screen === "cart") {
      const list = lines();
      if (!list.length) return site(`<div class="site-body">${heading("Корзина")}${empty("В корзине пока пусто.")}${action("Перейти в каталог", "shop", { primary: true })}</div>`);
      const left = FREE_FROM - subtotal();
      return site(`<div class="site-body">${heading("Оформление заказа")}
        <div class="product-section product-list">${list.map((l) =>
          `<div class="product-row static shop-line">${bag(l.c, "mini")}<span><strong>${e(l.c.name)}</strong><small>${weights[l.w][0]} · ${money(l.price)}</small></span>${stepper(l.key)}</div>`).join("")}</div>
        ${left > 0 ? `<div class="shop-progress"><span>До бесплатной доставки ${money(left)}</span><i style="--p:${Math.min(100, (subtotal() / FREE_FROM) * 100).toFixed(0)}%"></i></div>` : '<div class="shop-progress done"><span>Доставка бесплатно</span><i style="--p:100%"></i></div>'}
        <form class="product-section" data-form="checkout">
          <h4>Доставка</h4>
          ${Object.entries(delivery).map(([id, [name, price, note]]) => `<label class="product-inline shop-radio"><input type="radio" name="method" value="${id}"${method === id ? " checked" : ""}>
            <span>${e(name)} <b>${id === "courier" ? (left > 0 ? money(price) : "бесплатно") : "бесплатно"}</b></span><small>${e(note)}</small></label>`).join("")}
          <h4>Оплата</h4>
          ${Object.entries(payments).map(([id, name]) => `<label class="product-inline shop-radio"><input type="radio" name="pay" value="${id}"${pay === id ? " checked" : ""}><span>${e(name)}</span></label>`).join("")}
          <div class="product-section-head"><h4>Получатель</h4>${action("Заполнить пример", "fill")}</div>
          <label>Имя<input name="name" required maxlength="60" autocomplete="off"></label>
          <label>Телефон<input name="phone" required maxlength="20" inputmode="tel" autocomplete="off"></label>
          <dl class="product-facts"><div><dt>Товары</dt><dd>${money(subtotal())}</dd></div><div><dt>Доставка</dt><dd>${shipping() ? money(shipping()) : "0 ₽"}</dd></div>
          <div class="shop-total"><dt>Итого</dt><dd>${money(subtotal() + shipping())}</dd></div></dl>
          ${primary(pay === "card" ? `Оплатить ${money(subtotal() + shipping())}` : "Оформить заказ")}
          <p class="product-muted">Учебный магазин: оплата не списывается.</p></form></div>`);
    }
    if (screen === "orders") {
      const last = state.orders[0];
      if (!last) return site(`<div class="site-body">${heading("Заказ")}${empty("Заказов пока нет.")}${action("Перейти в каталог", "shop", { primary: true })}</div>`);
      return site(`<div class="site-body">${heading(`Заказ №${last.id} принят`)}
        <div class="shop-status"><span class="on">Принят</span><span>Собираем</span><span>${last.method === "pickup" ? "Готов к выдаче" : "В пути"}</span></div>
        <div class="product-callout"><strong>Спасибо, ${e(last.name)}!</strong><span>${last.pay === "card" ? "Оплата прошла." : "Оплата при получении."} Пришлём СМС, когда заказ ${last.method === "pickup" ? "будет готов" : "передадим курьеру"}.</span></div>
        <section class="product-section"><h4>А в это время у владельца в Telegram</h4>
          <div class="tg-preview"><div class="tg-bubble"><b>🛒 Новый заказ №${last.id}</b>
            ${last.lines.map((l) => `${e(l.name)}, ${e(l.weight)} × ${l.qty} — ${money(l.price * l.qty)}`).join("<br>")}<br>
            ${e(delivery[last.method][0])}${last.shipping ? `, ${money(last.shipping)}` : ""} · ${e(payments[last.pay].toLowerCase())}<br>
            <b>Итого: ${money(last.total)}</b><br>${e(last.name)}, ${e(last.phone)}
            <div class="tg-buttons"><span>Подтвердить</span><span>Позвонить</span></div></div></div></section>
        ${state.orders.length > 1 ? `<section class="product-section"><h4>История заказов</h4><div class="product-list">${state.orders.map((o) =>
          `<div class="product-row static"><span class="product-avatar">№</span><span><strong>№${o.id} · ${money(o.total)}</strong><small>${e(o.name)} · ${date(o.at)}</small></span>${pill("Принят", "blue")}</div>`).join("")}</div></section>` : ""}
        ${action("Вернуться в каталог", "shop")}</div>`);
    }
    const list = coffee.filter((c) => !filter || c.roast === filter);
    return site(`<div class="site-hero"><p>Обжариваем каждый вторник</p><h3>Свежий кофе с доставкой за&nbsp;1&nbsp;день</h3><span>Бесплатно от ${money(FREE_FROM)}</span></div>
      <div class="site-body">
      <div class="shop-filters" role="group" aria-label="Обжарка">${Object.entries(roasts).map(([id, name]) =>
        `<button type="button" class="shop-chip" data-action="filter" data-value="${id}" aria-pressed="${filter === id}">${e(name)}</button>`).join("")}</div>
      <div class="shop-grid">${list.map((c) => { const w = chosen[c.id] || "250"; const key = keyOf(c.id);
        return `<article class="shop-card">${c.badge ? `<span class="shop-badge">${e(c.badge)}</span>` : ""}${bag(c)}
        <h4>${e(c.name)}</h4><p>${e(c.taste)}</p>${stars(c.rating)} <small class="shop-reviews">${count(c.reviews)} отзывов</small>
        <div class="shop-weights" role="group" aria-label="Вес">${Object.entries(weights).map(([id, [label]]) =>
          `<button type="button" data-action="weight" data-value="${c.id}:${id}" aria-pressed="${w === id}">${label}</button>`).join("")}</div>
        <div class="shop-buy"><strong>${money(priceOf(c, w))}</strong>${c.old && w === "250" ? `<s>${money(c.old)}</s>` : ""}</div>${stepper(key)}</article>`; }).join("")}</div>
      </div>
      ${itemsCount() ? `<button type="button" class="shop-float" data-action="cart">🛒 ${itemsCount()} шт. · ${money(subtotal())}<b>Оформить</b></button>` : ""}`);
  });
  const keepFocus = (selector) => root.querySelector(selector)?.focus({ preventScroll: true });
  handle(root, {
    filter(value) { filter = value; app.view(); keepFocus(`[data-action="filter"][data-value="${value}"]`); },
    weight(value) { const [id, w] = value.split(":"); chosen[id] = w; app.view(); keepFocus(`[data-action="weight"][data-value="${value}"]`); },
    inc(key) { state.cart[key] = (state.cart[key] || 0) + 1; app.save(); app.view(); keepFocus(`[data-action="inc"][data-value="${key}"]`); },
    dec(key) { state.cart[key] = (state.cart[key] || 0) - 1; if (state.cart[key] <= 0) delete state.cart[key]; app.save(); app.view();
      keepFocus(`[data-value="${key}"]`); },
    cart() { app.view("cart", true); },
    shop() { app.view("shop", true); },
    fill() { const f = root.querySelector('form[data-form="checkout"]'); f.elements.name.value = "Анна"; f.elements.phone.value = "+7 900 000-00-00"; }
  });
  root.addEventListener("change", (event) => {
    if (event.target.name === "method" || event.target.name === "pay") {
      const form = root.querySelector('form[data-form="checkout"]');
      const draft = form ? { name: form.elements.name.value, phone: form.elements.phone.value } : null;
      if (event.target.name === "method") method = event.target.value; else pay = event.target.value;
      const name = event.target.name, value = event.target.value;
      app.view();
      const again = root.querySelector('form[data-form="checkout"]');
      if (draft && again) { again.elements.name.value = draft.name; again.elements.phone.value = draft.phone; }
      keepFocus(`input[name="${name}"][value="${value}"]`);
    }
  });
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    for (const field of form.querySelectorAll("input:not([type=radio])")) { field.value = field.value.trim(); if (!field.reportValidity()) return; }
    const items = lines().map((l) => ({ name: l.c.name, weight: weights[l.w][0], price: l.price, qty: l.qty }));
    if (!items.length) return;
    state.orders.unshift({ id: (state.orders[0]?.id ?? 1023) + 1, lines: items, method, pay, shipping: shipping(), total: subtotal() + shipping(),
      name: form.elements.name.value, phone: form.elements.phone.value, at: timestamp() });
    state.cart = {};
    app.save(); app.view("orders", true);
  });
}

// ---------- И многое другое: отчёт из таблицы продаж ----------
function parseTable(source) {
  const text = source.replace(/^﻿/, "");
  const delimiter = text.split(/\r?\n/, 1)[0].includes(";") ? ";" : ",";
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === delimiter) { row.push(cell.trim()); cell = ""; }
    else if (char === "\n" || char === "\r") {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; cell = "";
      if (char === "\r" && text[index + 1] === "\n") index++;
    } else cell += char;
  }
  if (quoted) throw new Error("В файле есть незакрытые кавычки.");
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  const [header, ...data] = rows;
  if (!header || header.map(normalize).join("|") !== "дата|заказ|товар|количество|цена" || !data.length) {
    throw new Error("Нужны колонки «Дата», «Заказ», «Товар», «Количество», «Цена» и хотя бы одна строка.");
  }
  if (data.length > 2000) throw new Error("В демо — до 2000 строк.");
  return data;
}

const salesProducts = [["Кофемолка", 3490], ["Френч-пресс", 1890], ["Фильтры, 100 шт.", 390], ["Чайник с носиком", 2990], ["Весы", 1590]];
function sampleSales() {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = [];
  let order = 5100;
  for (let day = 0; day < 14; day++) {
    const d = new Date(Date.UTC(2026, 10, 10 + day));
    const label = `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.2026`;
    const orders = 3 + Math.floor(rand() * (d.getUTCDay() % 6 === 0 ? 7 : 5));
    for (let k = 0; k < orders; k++) {
      const [name, price] = salesProducts[Math.floor(rand() * salesProducts.length)];
      rows.push([label, String(order++), name, String(1 + Math.floor(rand() * 3)), String(price)]);
    }
  }
  rows.splice(6, 0, [...rows[5]]);          // повтор строки
  rows.splice(20, 0, [...rows[19]]);        // ещё один повтор
  rows[12][3] = "";                          // пустое количество
  return rows;
}

export function automation(root, signal) {
  const app = workspace(root, "other", {
    name: "Отчёт по продажам", sections: { input: "Таблица", report: "Отчёт", send: "Рассылка" },
    guide: (screen) => screen === "input"
      ? "<b>Шаг 1.</b> Это выгрузка продаж за две недели, как из кассы или маркетплейса. Нажмите «Построить отчёт»."
      : screen === "report" ? (report ? "<b>Шаг 2.</b> Скрипт сам почистил таблицу и посчитал главное. Дальше — шаг 3 «Рассылка»." : "Сначала постройте отчёт на шаге 1.")
        : (report ? "<b>Шаг 3.</b> Такой отчёт каждое утро приходит руководителю в Telegram — без ручной работы." : "Сначала постройте отчёт на шаге 1."),
    initial: () => ({ history: [] })
  });
  const sample = { name: "продажи-ноябрь.csv", rows: sampleSales() };
  let source = sample, report = null, failure = "", loadId = 0;

  function build() {
    const seen = new Set();
    let duplicates = 0, fixed = 0, rejected = 0;
    const clean = [];
    for (const [dateText, order, product, qtyText, priceText] of source.rows) {
      const key = [dateText, order, product, qtyText, priceText].join("|");
      if (seen.has(key)) { duplicates++; continue; }
      seen.add(key);
      const price = Number(String(priceText).replace(/\s/g, "").replace(",", "."));
      let qty = Number(qtyText);
      if (!qtyText) { qty = 1; fixed++; }
      if (!dateText || !product || !Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0) { rejected++; continue; }
      clean.push({ date: dateText, order, product, qty, sum: qty * price });
    }
    const byDay = new Map(), byProduct = new Map(), orders = new Set();
    for (const row of clean) {
      byDay.set(row.date, (byDay.get(row.date) || 0) + row.sum);
      byProduct.set(row.product, (byProduct.get(row.product) || 0) + row.sum);
      orders.add(row.order);
    }
    const revenue = clean.reduce((a, r) => a + r.sum, 0);
    const days = [...byDay.entries()];
    const best = days.reduce((a, b) => (b[1] > a[1] ? b : a), days[0] || ["—", 0]);
    report = { revenue, orders: orders.size, average: orders.size ? Math.round(revenue / orders.size) : 0, days, best,
      top: [...byProduct.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5), duplicates, fixed, rejected,
      period: days.length ? `${days[0][0].slice(0, 5)}–${days.at(-1)[0].slice(0, 5)}` : "" };
    app.state.history.unshift({ name: source.name, size: clean.length, at: timestamp() });
    app.state.history = app.state.history.slice(0, 20);
    app.save();
  }

  const chart = () => {
    const max = Math.max(...report.days.map((d) => d[1]), 1);
    const w = 100 / report.days.length;
    return `<svg class="report-chart" viewBox="0 0 100 52" preserveAspectRatio="none" role="img" aria-label="Выручка по дням">
      ${report.days.map(([day, sum], i) => { const h = Math.max(1.5, (sum / max) * 44);
        return `<rect x="${(i * w + w * 0.18).toFixed(2)}" y="${(46 - h).toFixed(2)}" width="${(w * 0.64).toFixed(2)}" height="${h.toFixed(2)}" rx="1"
          class="${day === report.best[0] ? "best" : ""}"><title>${e(day)}: ${money(sum)}</title></rect>`; }).join("")}</svg>
      <div class="report-axis"><span>${e(report.days[0]?.[0].slice(0, 5) || "")}</span><span>${e(report.days.at(-1)?.[0].slice(0, 5) || "")}</span></div>`;
  };

  app.render((screen) => {
    if (screen === "report") {
      if (!report) return `${heading("Отчёт")}${empty("Отчёта пока нет.")}${action("К таблице", "input", { primary: true })}`;
      const topMax = report.top[0]?.[1] || 1;
      return `${heading(`Продажи ${report.period}`)}
        <div class="product-metrics">${metric("Выручка", money(report.revenue))}${metric("Заказов", count(report.orders))}${metric("Средний чек", money(report.average))}</div>
        <section class="product-section"><div class="product-section-head"><h4>Выручка по дням</h4><small class="product-muted">лучший день — ${e(report.best[0].slice(0, 5))}</small></div>${chart()}</section>
        <section class="product-section"><h4>Что покупают</h4><div class="report-top">${report.top.map(([name, sum]) =>
          `<div><span>${e(name)}</span><strong>${money(sum)}</strong><i style="--w:${((sum / topMax) * 100).toFixed(1)}%"></i></div>`).join("")}</div></section>
        <p class="product-muted">Перед подсчётом скрипт убрал повторов: ${report.duplicates}, заполнил пустых ячеек: ${report.fixed}${report.rejected ? `, отбросил строк с ошибками: ${report.rejected}` : ""}.</p>
        ${action("Дальше: рассылка", "send", { primary: true })}`;
    }
    if (screen === "send") {
      if (!report) return `${heading("Рассылка")}${empty("Сначала постройте отчёт.")}${action("К таблице", "input", { primary: true })}`;
      return `${heading("Утренний отчёт в Telegram", "", action("Скачать сводку", "export"))}
        <div class="tg-preview"><div class="tg-bubble"><b>📊 Продажи ${e(report.period)}</b>
          Выручка: <b>${money(report.revenue)}</b><br>Заказов: ${count(report.orders)}, средний чек ${money(report.average)}<br>
          Лучший день: ${e(report.best[0].slice(0, 5))} — ${money(report.best[1])}<br>Хит: ${e(report.top[0]?.[0] || "—")}<br>
          <small>Каждый день в 9:00</small></div></div>
        <p class="product-muted">В настоящем проекте таблица берётся сама: из кассы, 1С, маркетплейса или Google Таблицы.</p>`;
    }
    return `${heading("Выгрузка продаж", "", action("Построить отчёт", "run", { primary: true }))}
      <section class="product-section"><h4>${e(source.name)}, ${count(source.rows.length)} строк</h4>
        ${table("Продажи", ["Дата", "Заказ", "Товар", "Кол-во", "Цена"], source.rows.slice(0, 4).map((r) => r.map(e)))}
        <p class="product-muted">Показаны первые 4 строки. В таблице есть повторы и пустые ячейки — как в жизни.</p></section>
      <div class="product-actions"><label class="product-file">Загрузить свой CSV<input type="file" name="source-file" accept=".csv,.txt,text/csv,text/plain"></label>
      ${source === sample ? "" : action("Вернуть пример", "sample")}</div>
      ${failure ? `<p class="product-error" role="alert">${e(failure)}</p>` : '<p class="product-muted">Колонки: Дата; Заказ; Товар; Количество; Цена.</p>'}`;
  });
  handle(root, {
    run() { build(); app.view("report", true); },
    input() { app.view("input", true); },
    send() { app.view("send", true); },
    sample() { loadId++; source = sample; failure = ""; report = null; app.view("input", true); },
    export() {
      csv("svodka-prodazh.csv", [["Показатель", "Значение"], ["Период", report.period], ["Выручка", report.revenue], ["Заказов", report.orders],
        ["Средний чек", report.average], ...report.top.map(([name, sum]) => [`Товар: ${name}`, sum])]);
    }
  });
  root.addEventListener("change", async (event) => {
    if (event.target.name !== "source-file") return;
    const file = event.target.files[0];
    if (!file) return;
    const id = ++loadId;
    try {
      if (file.size > 300000) throw new Error("Файл больше 300 КБ.");
      const rows = parseTable(await file.text());
      if (signal.aborted || id !== loadId) return;
      source = { name: file.name, rows }; report = null; failure = "";
    } catch (error) {
      if (id !== loadId) return;
      failure = error.message;
    }
    if (!signal.aborted) app.view();
  });
}
