import { clients, months, shipments, stock } from "./data.js";
import { workspace, action, primary, pill, heading, metric, empty, option, table, handle,
  csv, escape as e, date, timestamp, money, count, normalize } from "./ui.js";

const stages = {
  new: ["Новая", "blue"], working: ["В работе", "amber"], offered: ["Предложение", "purple"], won: ["Закрыта", "green"]
};
const stageBadge = (stage) => pill(...stages[stage]);
const sources = { search: "Поисковая реклама", referral: "Рекомендация", direct: "Прямой заход" };
const feeds = [
  { id: 1048, customer: "Мария Волкова", email: "maria@example.com", title: "Кухня для квартиры", budget: 185000, source: "search", stage: "new" },
  { id: 1047, customer: "Денис Орлов", email: "denis@example.com", title: "Шкаф в прихожую", budget: 76000, source: "direct", stage: "working" },
  { id: 1046, customer: "Софья Лебедева", email: "sofia@example.com", title: "Мебель для гостиной", budget: 132000, source: "referral", stage: "offered" },
  { id: 1045, customer: "Артём Котов", email: "artem@example.com", title: "Гардеробная под заказ", budget: 96000, source: "search", stage: "won" },
  { id: 1044, customer: "Алина Жук", email: "alina@example.com", title: "Тумба и зеркало", budget: 42000, source: "direct", stage: "new" },
  { id: 1043, customer: "Роман Белик", email: "roman@example.com", title: "Книжный стеллаж", budget: 58000, source: "referral", stage: "working" }
];

export function crm(root, _signal, { caseButton = "" } = {}) {
  const app = workspace(root, "crm-integration", {
    name: "Заявки и CRM", sections: { intake: "Заявка", pipeline: "CRM", activity: "Уведомления" },
    guide: (screen) => screen === "intake"
      ? (sent ? "<b>Готово.</b> Нажмите «Открыть сделку» — так заявку увидит менеджер в CRM."
        : "<b>Шаг 1.</b> Вы — клиент на сайте. Нажмите «Заполнить пример», затем «Отправить заявку».")
      : screen === "pipeline"
        ? (selection ? "Источник и рекламные метки сохранились сами. Смените этап — это попадёт в «Уведомления»."
          : "<b>Шаг 2.</b> Заявки с сайта появляются здесь сделками. Нажмите на любую.")
        : "<b>Шаг 3.</b> Что получил менеджер: уведомления о новых заявках и сменах этапа.",
    initial: () => ({
      deals: feeds.map((deal) => ({ ...deal, notes: [] })),
      events: [{ title: "Поступила новая заявка", detail: "Сделка №1048 · Кухня для квартиры", time: "2026-11-30T11:20:00Z" }]
    })
  });
  const { state } = app;
  let selection = null;
  let sent = null;
  const layout = matchMedia("(min-width: 720px)").matches ? "board" : "list";
  const report = (title, deal, detail) => state.events.unshift({
    title, detail: `Сделка №${deal.id} · ${detail}`, time: timestamp()
  });

  function pipeline() {
    const follow = state.deals.filter((deal) => deal.stage !== "won");
    const deal = state.deals.find((item) => item.id === selection);
    if (deal) return details(deal);
    return `${heading("Воронка продаж")}
      <div class="product-metrics">${metric("Активные сделки", follow.length)}
      ${metric("Сумма в работе", money(follow.reduce((total, item) => total + item.budget, 0)))}
      ${metric("Закрыто", state.deals.length - follow.length)}</div>
      <div class="product-section">
        <h4>Сделки</h4>
        ${layout === "board" ? board() : list(state.deals)}</div>`;
  }

  function board() {
    return `<div class="deal-board">${Object.entries(stages).map(([key, [label, tone]]) => {
      const deals = state.deals.filter((item) => item.stage === key);
      return `<section class="deal-column ${tone}">
        <div><h5>${label}<span>${deals.length}</span></h5><small>${money(deals.reduce((sum, item) => sum + item.budget, 0))}</small></div>
        ${deals.map((item) => `<button class="deal-tile" type="button" data-action="deal" data-value="${item.id}">
          <strong>${e(item.title)}</strong><small>${e(item.customer)}</small><span>${money(item.budget)}</span></button>`).join("")}
        ${deals.length ? "" : '<p class="product-muted">Нет сделок</p>'}</section>`;
    }).join("")}</div>`;
  }

  function list(visible) {
    return `${visible.length ? `<div class="product-list">${visible.map((item) => `<button class="product-row" type="button" data-action="deal" data-value="${item.id}">
          <span class="product-avatar">${e(item.customer.split(" ").map((part) => part[0]).slice(0, 2).join(""))}</span>
          <span><strong>${e(item.title)}</strong><small>№${item.id} · ${e(item.customer)}</small></span>
          <span class="product-row-tail">${stageBadge(item.stage)}<small>${money(item.budget)}</small></span></button>`).join("")}</div>`
          : empty("На этом этапе пока нет сделок.")}`;
  }

  function details(deal) {
    const utm = deal.source === "search" ? "search / cpc / kitchen_demo" : deal.source;
    return `${heading(deal.title, `Сделка №${deal.id} · ${deal.customer}`, action("К сделкам", "back"))}
      <div class="product-metrics">${metric("Бюджет", money(deal.budget))}${metric("Текущий этап", stages[deal.stage][0])}</div>
      <div class="product-columns"><div class="product-section">
        <h4>Карточка клиента</h4><dl class="product-facts"><div><dt>Клиент</dt><dd>${e(deal.customer)}</dd></div>
        ${deal.email ? `<div><dt>Почта</dt><dd>${e(deal.email)}</dd></div>` : ""}<div><dt>Источник</dt><dd>${e(sources[deal.source])}</dd></div>
        <div><dt>UTM</dt><dd>${e(utm)}</dd></div></dl>
        <label>Этап сделки<select name="stage">${Object.entries(stages).map(([id, [name]]) => option(id, name, deal.stage)).join("")}</select></label>
      </div><div class="product-section"><h4>Заметки менеджера</h4>
        ${deal.notes.length ? `<ul class="product-notes">${deal.notes.map((note) => `<li>${e(note)}</li>`).join("")}</ul>` : empty("Здесь будут договорённости по сделке.")}
        <form data-form="note"><label>Новая заметка<textarea name="note" maxlength="240" required rows="2"></textarea></label>
        ${primary("Добавить заметку")}</form>
      </div></div>
      ${deal.id === sent && caseButton ? `<aside class="product-callout"><strong>Как устроена связка сайта и CRM</strong>
        ${caseButton}</aside>` : ""}`;
  }

  function intake() {
    return `${heading("Заявка с сайта")}
      ${sent ? `<div class="product-callout"><strong>Заявка передана в «Линию CRM»</strong><span>Сделка №${sent} создана на этапе «Новая».</span>
        <div class="product-actions">${action("Открыть сделку", "deal", { value: sent, primary: true })}
        ${action("Следующая заявка", "new")}${caseButton}</div></div>` : `<form class="product-section" data-form="intake">
        <div class="product-section-head"><h4>Запросить расчёт мебели</h4>${action("Заполнить пример", "fill")}</div>
        <label>Имя<input required name="customer" maxlength="65" autocomplete="off"></label>
        <label>Что нужно изготовить<input required name="title" maxlength="120"></label>
        <label>Бюджет, ₽<input type="number" name="budget" min="1000" max="10000000" required></label>
        ${primary("Отправить заявку")}</form>`}`;
  }

  app.render((screen) => {
    if (screen === "pipeline") return pipeline();
    if (screen === "intake") return intake();
    return `${heading("Журнал событий")}
      <div class="product-section product-list">${state.events.map((item) => `<div class="product-row static">
        <span class="product-avatar">↳</span><span><strong>${e(item.title)}</strong><small>${e(item.detail)}</small></span>
        <time class="product-row-tail">${date(item.time)}</time></div>`).join("")}</div>`;
  });

  handle(root, {
    deal(value) { selection = Number(value); app.view("pipeline", true); },
    back() { selection = null; app.view("pipeline", true); },
    intake() { sent = null; app.view("intake", true); },
    new() { sent = null; app.view("intake", true); },
    fill() {
      const form = root.querySelector("form");
      form.elements.customer.value = "Анна Соколова";
      form.elements.title.value = "Рассчитать кухню";
      form.elements.budget.value = "145000";
    }
  });
  root.addEventListener("change", (event) => {
    if (event.target.name === "stage") {
      const deal = state.deals.find((item) => item.id === selection);
      report("Этап сделки изменён", deal, `${stages[deal.stage][0]} → ${stages[event.target.value][0]}`);
      deal.stage = event.target.value;
      app.save();
      app.view();
      root.querySelector('[name="stage"]').focus({ preventScroll: true });
    }
  });
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    for (const field of form.querySelectorAll("input, textarea")) {
      field.value = field.value.trim();
      if (!field.reportValidity()) return;
    }
    const fields = Object.fromEntries(new FormData(form));
    if (form.dataset.form === "intake" && !sent) {
      const deal = { ...fields, source: "search", budget: Number(fields.budget), id: state.deals[0].id + 1, stage: "new", notes: [] };
      state.deals.unshift(deal);
      sent = deal.id;
      report("Уведомление подготовлено", deal, `Новая заявка от ${deal.customer}`);
      report("Сделка создана", deal, deal.title);
    } else if (form.dataset.form === "note") {
      const deal = state.deals.find((item) => item.id === selection);
      deal.notes.push(fields.note);
      report("Добавлена заметка", deal, fields.note);
    }
    app.save();
    app.view(app.screen, true);
  });
}

export function parser(root, signal, { caseButton = "" } = {}) {
  const app = workspace(root, "marketplace-parser", {
    name: "Мониторинг цен", sections: { monitor: "Цены", changes: "Изменения", history: "История" },
    guide: (screen) => screen === "monitor"
      ? "<b>Шаг 1.</b> Нажмите «Проверить цены» — парсер прочитает каталог магазина и сравнит со вчерашним днём."
      : screen === "changes" ? "<b>Шаг 2.</b> Только товары, где цена изменилась. Такой список приходит в Telegram."
        : "<b>Шаг 3.</b> Каждая проверка сохраняется. Данные выгружаются в CSV или Google Таблицу.",
    initial: () => ({ history: [], snapshot: "latest" })
  });
  const { state } = app;
  const titles = { initial: "День 1", latest: "День 2" };
  let catalog, failure = false, busy = false;
  const read = (day) => Array.from(catalog.querySelectorAll(`[data-snapshot="${day}"] [data-sku]`), (item) => ({
    id: item.dataset.sku, name: item.querySelector("h3").textContent, price: Number(item.querySelector(".price").value),
    stock: Number(item.querySelector(".stock").value)
  }));
  const rows = () => {
    const before = new Map(read("initial").map((row) => [row.id, row.price]));
    return read(state.snapshot).map((row) => ({ ...row, diff: row.price - (before.get(row.id) ?? row.price) }));
  };
  const productTable = (items) => table("Товары каталога", ["Товар", "Цена", "Остаток", "Изменение"], items.map((row) =>
    [`<strong>${e(row.name)}</strong><small>${e(row.id)}</small>`, money(row.price), count(row.stock),
      row.diff ? pill((row.diff > 0 ? "+" : "") + money(row.diff), row.diff < 0 ? "green" : "amber") : "—"]));

  app.render((screen) => {
    if (screen === "history") return `${heading("История запусков")}
      ${state.history.length ? table("Запуски", ["Дата", "Товаров", "Статус"], state.history.map((row) =>
        [date(row.time), row.size, pill("Готово", "green")]))
        : empty("Пока пусто. Нажмите «Проверить цены» на шаге 1.")}`;
    if (!catalog) return `${heading("Мониторинг цен")}
      <div class="product-section" role="status">${failure ? 'Каталог временно недоступен. ' + action("Повторить", "load") : "Загружаем каталог…"}</div>`;
    const products = rows();
    const changed = products.filter((row) => row.diff);
    if (screen === "changes") return `${heading("Изменения цен", "", action("Выгрузить CSV", "export"))}
      ${changed.length ? productTable(changed) : empty("Изменений нет.")}`;
    return `${heading("Мониторинг цен", "", action("Проверить цены", "scan", { primary: true, disabled: busy }))}
      <div class="product-metrics">${metric("Товаров", products.length)}${metric("Подешевели", changed.filter((row) => row.diff < 0).length)}
      ${metric("Нет в наличии", products.filter((row) => row.stock === 0).length)}</div>
      ${productTable(products)}`;
  });

  async function load(record = false) {
    if (busy) return;
    busy = true; failure = false;
    const snapshot = state.snapshot;
    const button = root.querySelector('[data-action="scan"]');
    if (button) { button.disabled = true; button.textContent = "Читаю каталог…"; }
    try {
      const response = await fetch(new URL("./catalog.html", import.meta.url), { signal, cache: record ? "no-cache" : "default" });
      if (!response.ok) throw new Error("catalog");
      const parsed = new DOMParser().parseFromString(await response.text(), "text/html");
      if (signal.aborted) return;
      if (!Object.keys(titles).every((day) => parsed.querySelector(`[data-snapshot="${day}"] [data-sku]`))) throw new Error("snapshot");
      catalog = parsed;
      if (record) {
        state.history.unshift({ time: timestamp(), snapshot, size: read(snapshot).length });
        state.history = state.history.slice(0, 30);
        app.save();
      }
    } catch {
      if (!signal.aborted) { catalog = null; failure = true; }
    } finally {
      busy = false;
      if (!signal.aborted) {
        if (record && !failure) app.view("changes", true);
        else app.view();
      }
    }
  }
  handle(root, {
    scan: () => load(true), load: () => load(),
    export() {
      const items = rows().filter((row) => row.diff);
      csv("price-monitor.csv", [["Артикул", "Товар", "Цена", "Остаток", "Изменение"],
        ...items.map(({ id, name, price, stock, diff }) => [id, name, price, stock, diff])]);
    }
  });
  state.snapshot = "latest";
  load();
}

export function accounting(root, _signal, { caseButton = "" } = {}) {
  const app = workspace(root, "ai-1c", {
    name: "ИИ и 1С", sections: { ask: "Вопрос", exports: "Документы", stock: "Остатки" },
    guide: (screen) => screen === "ask"
      ? "<b>Шаг 1.</b> Нажмите готовый вопрос или напишите свой. Ответ считается по учётным данным, только чтение."
      : screen === "exports" ? `<b>Шаг 2.</b> Документы, из которых посчитан ответ: ${e(state.client)}, ${e(months.find((m) => m.id === state.month)?.label.toLowerCase() || "")}. Цифру можно проверить.`
        : "Остатки на складе — из того же регистра 1С.",
    initial: () => ({ queries: [], client: "Ромашка", month: "10" })
  });
  const { state } = app;
  const current = () => shipments.filter((row) => row.client === state.client && row.month === state.month);
  const shortReport = (items) => table("Документы отгрузки", ["Документ", "Дата", "Контрагент", "Сумма"], items.map((row) =>
    [e(row.number), e(row.date), e(row.client), money(row.amount)]));
  const last = () => state.queries[0];
  const answer = () => {
    const query = last();
    if (!query) return "";
    let result;
    if (query.kind === "stock") {
      const product = stock.find((row) => row.sku === query.sku);
      result = `<div class="product-metrics">${metric("Доступно", product.available + " шт.", product.name)}
        ${metric("В резерве", product.reserved + " шт.", product.sku)}</div>${action("Все остатки", "stock")}`;
    } else if (query.kind === "sales") {
      const selected = shipments.filter((row) => row.client === query.client && row.month === query.month);
      result = `<div class="product-metrics">${metric("Сумма отгрузок", money(selected.reduce((sum, row) => sum + row.amount, 0)), query.client)}
        ${metric("Документов", selected.length, months.find((month) => month.id === query.month).label)}</div>${action("Показать документы", "exports", { primary: true })}`;
    } else {
      result = "<p>Для отчёта укажите одного клиента и один месяц. Доступны Ромашка и Вектор, с сентября по ноябрь. Для остатков спросите о кофемолке или чайнике.</p>";
    }
    return `<section class="product-section"><h4>Ответ</h4><p class="product-quote">${e(query.text)}</p>
      ${result}</section>`;
  };
  app.render((screen) => {
    if (screen === "stock") return `${heading("Остатки товаров")}
      ${table("Склад", ["Товар", "Артикул", "Доступно", "Резерв"], stock.map((row) =>
        [e(row.name), e(row.sku), row.available, row.reserved]))}`;
    if (screen === "exports") {
      const items = current();
      return `${heading("Отгрузки", "", action("Выгрузить CSV", "export", { disabled: !items.length }))}
        ${items.length ? shortReport(items) : empty("За этот месяц отгрузок нет.")}`;
    }
    return `${heading("Запросы к данным 1С")}
      <div class="product-actions">${action("Отгрузки Ромашке в октябре", "suggest", { value: "Отгрузки Ромашке в октябре" })}
        ${action("Остаток кофемолок", "suggest", { value: "Остаток кофемолок" })}</div>
      <form class="product-composer"><label>Или свой вопрос<input name="query" required maxlength="180"
        placeholder="Сколько отгрузили Вектору в ноябре?" enterkeyhint="search"></label>${primary("Спросить")}</form>${answer()}
      ${state.queries.length > 1 ? `<section class="product-section"><h4>Недавние запросы</h4><div class="product-actions">
        ${state.queries.slice(1, 5).map((query) => action(query.text, "suggest", { value: query.text })).join("")}</div></section>` : ""}`;
  });
  handle(root, {
    suggest(value) { const form = root.querySelector("form"); form.elements.query.value = value; form.requestSubmit(); },
    stock() { app.view("stock", true); },
    exports() { state.client = last().client; state.month = last().month; app.save(); app.view("exports", true); },
    export() { csv("1c-shipments.csv", [["Документ", "Дата", "Контрагент", "Сумма"], ...current().map((row) =>
      [row.number, row.date, row.client, row.amount])]); }
  });
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = event.target.elements.query.value.trim();
    if (!text) return;
    const query = normalize(text);
    const customers = clients.filter(({ pattern }) => pattern.test(query));
    const periods = months.filter(({ pattern }) => pattern.test(query));
    const products = stock.filter(({ pattern }) => pattern.test(query));
    const entry = { text, kind: "unknown" };
    if (/остат|налич|склад/.test(query) && products.length === 1 && !periods.length && !/20\d{2}|вчера|прошл/.test(query)) {
      Object.assign(entry, { kind: "stock", sku: products[0].sku });
    } else if (/отгруз|прода|выруч/.test(query) && customers.length === 1 && periods.length === 1 && products.length === 0 &&
      !/20\d{2}|январ|феврал|март|апрел|(?:^|\s)ма[йея]|июн|июл|август|декабр|прошл/.test(query)) {
      Object.assign(entry, { kind: "sales", client: customers[0].name, month: periods[0].id });
    }
    state.queries = [entry, ...state.queries.filter((item) => item.text !== text)].slice(0, 8);
    app.save(); app.view();
    const result = root.querySelector(".product-quote");
    result.tabIndex = -1;
    result.focus();
  });
}
