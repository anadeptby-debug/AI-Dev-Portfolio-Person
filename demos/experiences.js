import { clinic, sampleOrders } from "./data.js";
import { workspace, action, primary, pill, heading, metric, empty, option, table, handle,
  csv, escape as e, date, timestamp, money, count, normalize } from "./ui.js";

export function assistant(root, _signal, { caseButton = "" } = {}) {
  const app = workspace(root, "ai-assistant", {
    name: "Клиника Улыбка", mark: "У", sections: { chat: "Чат", documents: "База знаний", bookings: "Запись" },
    initial: () => ({ messages: [], reservations: [], requests: [] })
  });
  const { state } = app;
  const slots = ["Суббота, 11:00", "Суббота, 15:30", "Понедельник, 10:00", "Понедельник, 16:30"];
  let selectedDoc = null;
  let message = "";
  const services = ["Профессиональная гигиена", "Первичная консультация"];
  const available = () => slots.filter((slot) => !state.reservations.some((entry) => entry.slot === slot));

  function exchange(entry, index) {
    const replies = entry.documents.map((id) => clinic[id].text);
    return `<div class="product-chat-turn"><p class="product-bubble user">${e(entry.question)}</p>
      <div class="product-bubble"><strong>Ассистент клиники</strong>${replies.length ? replies.map((text) => `<p>${e(text)}</p>`).join("") : `<p>${e(entry.reply)}</p>`}
      ${entry.documents.length ? `<div class="product-actions product-sources">${entry.documents.map((id) =>
        action(clinic[id].title, "document", { value: id })).join("")}</div>` : ""}
      ${entry.kind === "booking" ? `<p>${e(entry.slots?.length ? entry.slots.join(" · ") : "Посмотрите другие дни в расписании.")}</p>
        ${action("Выбрать время", "book", { primary: true })}` : ""}
      ${entry.kind === "handoff" ? entry.request ? pill(`Обращение №${entry.request} создано`, "green") :
        action("Передать администратору", "handoff", { value: index }) : ""}</div></div>`;
  }

  app.render((screen) => {
    if (screen === "documents") {
      return `${heading("База знаний", "Фрагменты, которые использует ассистент")}
        <div class="product-section product-list">${clinic.map((document, id) => `<details${selectedDoc === id ? " open" : ""}>
          <summary>${e(document.title)}</summary><p>${e(document.text)}</p></details>`).join("")}</div>`;
    }
    if (screen === "bookings") {
      return `${heading("Запись на приём", "Учебное расписание клиники")}
        ${message ? `<div class="product-callout"><p role="status">${e(message)}</p>${caseButton}</div>` : ""}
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
    return `${heading("Ассистент клиники", "Цены, расписание и запись на приём")}
      <div class="product-chat" aria-live="polite">
        ${state.messages.length ? state.messages.map(exchange).join("") : '<div class="product-bubble"><strong>Ассистент клиники</strong><p>Здравствуйте! Могу подсказать стоимость приёма, проверить расписание или помочь с записью.</p></div>'}</div>
      <form class="product-composer" data-form="ask"><label>Ваш вопрос<input name="question" required maxlength="180"
        placeholder="Можно записаться в субботу?" enterkeyhint="send"></label>${primary("Отправить")}</form>
      <div class="product-actions">${["Сколько стоит чистка?", "Как вы работаете в субботу?", "Есть рассрочка?"].map((item) =>
        action(item, "suggest", { value: item })).join("")}</div>
      ${state.messages.length ? caseButton : ""}`;
  });

  function showLatest() {
    const chat = root.querySelector(".product-chat");
    chat.scrollTop = chat.scrollHeight;
    chat.lastElementChild.querySelector(".product-bubble:not(.user)").setAttribute("tabindex", "-1");
    chat.lastElementChild.querySelector(".product-bubble:not(.user)").focus({ preventScroll: true });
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
    if (!question) return;
    const input = normalize(question);
    const unlisted = /рассроч|страхов|скидк|гаранти|имплант|удален|лечен|отбел/.test(input);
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
  });
  const chat = root.querySelector(".product-chat");
  chat.scrollTop = chat.scrollHeight;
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
    name: "Клуб Практика", mark: "П", sections: { shop: "Подписка", orders: "Мои заказы", channel: "Материалы" },
    initial: () => ({ orders: [], activeUntil: null })
  });
  const { state } = app;
  let choice = null;
  const hasAccess = () => state.activeUntil && new Date(state.activeUntil).getTime() > Date.now();
  app.render((screen) => {
    if (screen === "channel") return `${heading("Материалы клуба", "Закрытая библиотека участников")}
      ${hasAccess() ? `<div class="product-callout"><p>Доступ активен до ${date(state.activeUntil)}.</p>${caseButton}</div>
        <div class="product-section product-list">${posts.map(([kind, title, text]) =>
        `<details><summary>${e(title)} <small>${e(kind)}</small></summary><p>${e(text)}</p></details>`).join("")}</div>`
        : `<div class="product-callout"><strong>Откройте доступ к библиотеке</strong><span>Для чтения нужен действующий тариф.</span>
          ${action("Выбрать тариф", "shop", { primary: true })}</div>`}`;
    if (screen === "orders") return `${heading("Мои заказы", "История подписки и тестовых платежей", action("К тарифам", "shop"))}
      ${state.orders.length ? `<div class="product-section product-list">${state.orders.map((order) => {
        const plan = plans[order.plan];
        const definitions = { pending: ["Ожидает оплаты", "amber"], paid: ["Оплачен", "green"], cancelled: ["Отменён", ""] };
        return `<div class="product-row static"><span class="product-avatar">₽</span>
          <span><strong>Заказ №${order.id} · ${e(plan.name)}</strong><small>${date(order.created)} · ${money(plan.price)}</small></span>
          <span class="product-row-tail">${pill(...definitions[order.status])}</span></div>
          ${order.status === "pending" ? `<div class="product-actions checkout-actions">${action("Подтвердить тестовую оплату", "pay", { value: order.id, primary: true })}
            ${action("Отменить заказ", "cancel", { value: order.id })}</div>` : ""}`;
      }).join("")}</div>` : empty("Заказов пока нет. Выберите тариф, чтобы создать первый.")}`;
    return `${heading("Подписка на клуб", "Разборы, практикумы и материалы для самостоятельной работы")}
      <div class="product-callout"><strong>${hasAccess() ? "Подписка активна" : "Гость клуба"}</strong><span>
        ${hasAccess() ? `Библиотека открыта до ${date(state.activeUntil)}. Новый заказ продлит текущий доступ.` : "Выберите срок доступа к библиотеке."}</span></div>
      <div class="product-columns">${Object.entries(plans).map(([id, plan]) => `<article class="product-section plan-card">
        <h4>${e(plan.name)}</h4><strong>${money(plan.price)}</strong><p>${plan.days} дней доступа ко всем материалам</p>
        ${action(choice === id ? "Выбран" : "Выбрать тариф", "choose", { value: id, disabled: choice === id })}</article>`).join("")}</div>
      ${choice ? `<div class="product-section"><h4>К оформлению</h4><p>${e(plans[choice].name)} · ${money(plans[choice].price)}</p>
        ${action("Создать тестовый заказ", "checkout", { primary: true })}</div>` : ""}`;
  });
  handle(root, {
    shop() { app.view("shop", true); },
    choose(value) {
      choice = value;
      app.view();
      root.querySelector('[data-action="checkout"]').focus();
    },
    checkout() {
      if (!choice) return;
      state.orders.unshift({ id: (state.orders[0]?.id ?? 700) + 1, plan: choice, created: timestamp(), status: "pending" });
      choice = null;
      app.save(); app.view("orders", true);
    },
    pay(value) {
      const order = state.orders.find((item) => item.id === Number(value));
      if (order?.status !== "pending") return;
      const start = hasAccess() ? new Date(state.activeUntil).getTime() : Date.now();
      state.activeUntil = new Date(start + plans[order.plan].days * 86400000).toISOString();
      order.status = "paid";
      app.save(); app.view("channel", true);
    },
    cancel(value) {
      const order = state.orders.find((item) => item.id === Number(value));
      if (order?.status !== "pending") return;
      order.status = "cancelled";
      app.save(); app.view("orders", true);
    }
  });
}

const packages = {
  light: { name: "Чистовая отделка", work: 6400, materials: 4100 },
  standard: { name: "Капитальный ремонт", work: 9700, materials: 6500 },
  turnkey: { name: "Под ключ", work: 13400, materials: 9300 }
};
const extras = { design: ["Дизайн-проект", 38000], delivery: ["Доставка и подъём", 15000] };

export function website(root, _signal, { caseButton = "" } = {}) {
  const app = workspace(root, "website", {
    name: "Тихий дом", mark: "Т", sections: { home: "Студия", estimate: "Калькулятор", account: "Мои сметы" },
    initial: () => ({ estimates: [] })
  });
  const { state } = app;
  let parameters = { area: "48", package: "standard", design: false, delivery: false };
  let saved = null;
  const imageUrl = new URL("./studio-interior.webp", import.meta.url).href;
  const costs = () => {
    const area = Number(parameters.area);
    if (!Number.isFinite(area) || area < 10 || area > 300) return [];
    const item = packages[parameters.package];
    return [["Работы", Math.round(area * item.work)], ["Материалы", Math.round(area * item.materials)],
      ...Object.entries(extras).filter(([key]) => parameters[key]).map(([, values]) => values)];
  };
  const total = (items) => items.reduce((sum, [, amount]) => sum + amount, 0);
  function estimate() {
    const items = costs();
    return items.length ? `<h4>Предварительная смета</h4><dl class="product-facts">${items.map(([name, value]) =>
      `<div><dt>${e(name)}</dt><dd>${money(value)}</dd></div>`).join("")}</dl><p class="studio-total">${money(total(items))}</p>`
      : "<p>Введите площадь от 10 до 300 м², чтобы увидеть смету.</p>";
  }
  app.render((screen) => {
    if (screen === "home") return `<div class="studio-hero"><div><p>Студия ремонта квартир</p><h3>Дом, в котором хочется жить</h3>
      ${action("Рассчитать смету", "estimate", { primary: true })}</div>
      <img src="${e(imageUrl)}" width="1280" height="853" alt="Гостиная с дубовым паркетом, светлыми стенами и оливковым диваном"></div>
      <div class="product-metrics">${metric("Площадь", "10–300 м²")}${metric("Комплектации", "3")}${metric("Формат сметы", "По статьям")}</div>`;
    if (screen === "account") {
      const item = state.estimates.find(({ id }) => id === saved);
      return `${heading("Мои сметы", "Черновики хранятся в этом браузере", action("Новый расчёт", "estimate"))}
        ${item ? `<div class="product-callout"><p role="status">Смета №${item.id} сохранена · ${money(item.sum)}.</p>${caseButton}</div>` : ""}
        ${state.estimates.length ? `<section class="product-section product-list">${state.estimates.map((record) =>
          `<div class="product-row static"><span class="product-avatar">⌂</span><span><strong>${e(packages[record.parameters.package].name)}</strong>
          <small>№${record.id} · ${e(record.parameters.area)} м² · ${money(record.sum)}</small></span>${action("Открыть", "reopen", { value: record.id })}</div>`).join("")}</section>`
          : empty("Сохраните первый расчёт, чтобы вернуться к нему позже.")}`;
    }
    return `${heading("Калькулятор ремонта", "Подберите комплектацию и посмотрите стоимость работ и материалов")}
      <form class="product-columns studio-calculator">
        <section class="product-section"><h4>Параметры квартиры</h4>
          <label>Площадь, м²<input name="area" type="number" inputmode="decimal" min="10" max="300" step="0.1" required value="${e(parameters.area)}"></label>
          <label>Вид ремонта<select name="package">${Object.entries(packages).map(([id, item]) => option(id, item.name, parameters.package)).join("")}</select></label>
          ${Object.entries(extras).map(([id, [name, price]]) => `<label class="product-inline"><input type="checkbox" name="${id}"
            ${parameters[id] ? "checked" : ""}>${e(name)} · ${money(price)}</label>`).join("")}</section>
        <section class="product-section studio-output"><div data-quote aria-live="polite">${estimate()}</div>${primary("Сохранить смету")}</section>
      </form>`;
  });
  handle(root, {
    estimate() { saved = null; app.view("estimate", true); },
    reopen(value) {
      saved = Number(value);
      parameters = { ...state.estimates.find(({ id }) => id === saved).parameters };
      app.view("estimate", true);
    }
  });
  root.addEventListener("input", (event) => {
    const { name, value, type, checked } = event.target;
    if (!Object.hasOwn(parameters, name)) return;
    parameters[name] = type === "checkbox" ? checked : value;
    root.querySelector("[data-quote]").innerHTML = estimate();
  });
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    const items = costs();
    if (!items.length) return;
    const existing = state.estimates.find(({ id }) => id === saved);
    if (existing) Object.assign(existing, { parameters: { ...parameters }, sum: total(items) });
    else {
      saved = (state.estimates[0]?.id ?? 100) + 1;
      state.estimates.unshift({ id: saved, parameters: { ...parameters }, sum: total(items) });
    }
    app.save(); app.view("account", true);
  });
}

function parseCsv(source) {
  const text = source.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.includes(";") ? ";" : ",";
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
  const [header, ...orders] = rows;
  if (!header || header.map(normalize).join("|") !== "номер заказа|товар|количество" || !orders.length) {
    throw new Error("Нужны колонки «Номер заказа», «Товар», «Количество» и хотя бы одна строка заказа.");
  }
  if (orders.length > 300) throw new Error("В демо можно обработать до 300 заказов за запуск.");
  return { header, orders };
}

export function automation(root, signal, { caseButton = "" } = {}) {
  const app = workspace(root, "other", {
    name: "Поток CSV", mark: "↳", sections: { input: "Источник", output: "Результат", history: "Запуски" },
    initial: () => ({ history: [] })
  });
  const { state } = app;
  const sample = { name: "orders-demo.csv", ...parseCsv(sampleOrders) };
  let source = sample, output = null, failure = "", loadId = 0;
  const preview = (label, headers, rows) => table(label, headers, rows.slice(0, 10).map((row) => row.map(e)));
  app.render((screen) => {
    if (screen === "history") return `${heading("История обработки", "Метаданные локальных запусков")}
      ${state.history.length ? table("Запуски", ["Файл", "Строк на выходе", "Дата"], state.history.map((row) =>
        [e(row.name), row.size, date(row.at)])) : empty("История появится после первого запуска.")}`;
    if (screen === "output") {
      if (!output) return `${heading("Результат обработки")}${empty("Выберите файл на экране «Источник» и запустите обработку.")}`;
      return `${heading("Результат обработки", output.name, action("Скачать чистый CSV", "export", { primary: true, disabled: !output.cleaned.length }))}
        <div class="product-metrics">${metric("Строк на выходе", count(output.cleaned.length))}${metric("Дубликатов", count(output.duplicates))}
        ${metric("Пропусков заполнено", count(output.filled))}</div>
        ${caseButton}
        <section class="product-section"><h4>Очищенные данные</h4>
          ${output.cleaned.length ? preview("Очищенные заказы", output.header, output.cleaned) : empty("После проверки не осталось строк для выгрузки.")}</section>
        ${output.rejected.length ? `<section class="product-section"><h4>Строки с ошибками · ${output.rejected.length}</h4>
          ${preview("Ошибки", ["Строка", "Причина"], output.rejected)}</section>` : ""}`;
    }
    return `${heading("Очистка заказов", "Проверьте файл и запустите преобразование")}
      <section class="product-section product-upload"><div><h4>Файл заказов</h4><p>CSV UTF-8 до 100 КБ. Можно взять готовый пример или загрузить свой файл с вымышленными данными.</p></div>
      <label class="product-file">Выбрать CSV<input type="file" name="source-file" accept=".csv,.txt,text/csv,text/plain"></label>
      ${action("Взять готовый пример", "sample")}${failure ? `<p class="product-error" role="alert">${e(failure)}</p>` : ""}</section>
      <section class="product-section"><div class="product-section-head"><h4>${e(source.name)} · ${count(source.orders.length)} строк</h4>
        ${action("Запустить обработку", "run", { primary: true })}</div>
        ${preview("Входные заказы", source.header, source.orders)}<p class="product-muted">Правила · повторы по номеру заказа удаляются. Пустое количество заменяется на 1.</p></section>`;
  });
  handle(root, {
    sample() { loadId++; source = sample; failure = ""; output = null; app.view("input", true); },
    run() {
      const seen = new Set();
      const report = { cleaned: [], rejected: [], duplicates: 0, filled: 0 };
      source.orders.forEach(([order, product, quantity, ...rest], index) => {
        if (!order || !product || quantity === undefined || rest.length || (quantity && (!/^\d+$/.test(quantity) || Number(quantity) < 1 || Number(quantity) > 1000000))) {
          report.rejected.push([index + 2, "Проверьте номер, товар и количество"]);
          return;
        }
        if (seen.has(order)) { report.duplicates++; return; }
        seen.add(order);
        if (!quantity) report.filled++;
        report.cleaned.push([order, product, Number(quantity || 1)]);
      });
      output = { ...report, name: source.name, header: source.header };
      state.history.unshift({ name: source.name, size: report.cleaned.length, at: timestamp() });
      state.history = state.history.slice(0, 20);
      app.save(); app.view("output", true);
    },
    export() { if (output?.cleaned.length) csv("orders-clean.csv", [output.header, ...output.cleaned]); }
  });
  root.addEventListener("change", async (event) => {
    if (event.target.name !== "source-file") return;
    const file = event.target.files[0];
    if (!file) return;
    const id = ++loadId;
    try {
      if (file.size > 100000) throw new Error("Файл больше 100 КБ.");
      const result = parseCsv(await file.text());
      if (signal.aborted || id !== loadId) return;
      source = { name: file.name, ...result };
      output = null;
      failure = "";
    } catch (error) {
      if (id !== loadId) return;
      failure = error.message;
    }
    if (!signal.aborted) app.view();
  });
}
