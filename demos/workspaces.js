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

// Мониторинг цен — на настоящих данных Wildberries через сервер портфолио (/api/prices).
export function parser(root, signal, { api = "" } = {}) {
  const app = workspace(root, "marketplace-parser", {
    name: "Мониторинг цен", sections: { monitor: "Цены", changes: "Изменения", history: "История" },
    guide: (screen) => screen === "monitor"
      ? "<b>Шаг 1.</b> Это настоящие цены с Wildberries прямо сейчас. Нажмите на товар — откроется его страница на WB. Вставьте ссылку на любой другой товар, чтобы проверить его."
      : screen === "changes" ? "<b>Шаг 2.</b> Товары, у которых цена изменилась со вчерашнего снимка. Такой список каждое утро приходит в Telegram."
        : "<b>Шаг 3.</b> Каждый день сервер сохраняет цены — так копится история для графиков и выгрузки в таблицу.",
    initial: () => ({})
  });
  let live = null, error = "", loading = false, lookup = null, lookupBusy = false;
  const items = () => (live?.items || []);
  const changed = () => items().filter((i) => i.price && i.previous && i.price !== i.previous);
  const spark = (history) => {
    const points = (history || []).slice(0, 14).reverse().map((h) => h.price).filter(Boolean);
    if (points.length < 2) return "";
    const min = Math.min(...points), max = Math.max(...points), span = max - min || 1;
    const path = points.map((v, k) => `${(k / (points.length - 1)) * 60},${18 - ((v - min) / span) * 16}`).join(" ");
    return `<svg class="wb-spark" viewBox="0 0 60 20" aria-label="История цены за ${points.length} дн."><polyline points="${path}" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
  };
  const row = (item) => {
    const diff = item.price && item.previous ? item.price - item.previous : 0;
    return `<a class="wb-item" href="${e(item.url)}" target="_blank" rel="noopener">
      <div class="wb-main"><strong>${e(item.name)}</strong>
        <small>${e(item.brand)}${item.rating ? ` · ★ ${e(item.rating)}` : ""}${item.feedbacks ? ` · ${count(item.feedbacks)} отзывов` : ""}</small>
        <small>${item.price && item.qty ? `В наличии ${count(item.qty)} шт. · ` : ""}арт. ${e(item.nm)}</small></div>
      <div class="wb-side">${item.price ? `<strong>${money(item.price)}</strong>` : '<strong class="wb-out">Нет в наличии</strong>'}
        ${diff ? pill(`${diff > 0 ? "+" : "−"}${money(Math.abs(diff))} за день`, diff < 0 ? "green" : "amber") : ""}${spark(item.history)}
        <span class="wb-open">Открыть на WB</span></div></a>`;
  };
  const source = () => `<div class="wb-head"><span class="wb-logo" aria-hidden="true">WB</span><div><h4>Wildberries, настоящие данные</h4>
      <small>${live?.checked ? `Проверено в ${new Date(live.checked).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })} · ` : ""}публичные карточки wildberries.ru</small></div></div>`;
  const status = () => !api ? empty("Демо работает через сервер портфолио, он сейчас не подключён.")
    : loading && !live ? '<p class="product-muted" role="status">Запрашиваю цены у Wildberries…</p>'
      : error ? `<div class="product-callout"><p role="alert">${e(error)}</p>${action("Повторить", "reload", { primary: true })}</div>` : "";

  app.render((screen) => {
    if (screen === "changes") {
      const list = changed();
      return `${heading("Изменения за день", "", list.length ? action("Выгрузить CSV", "export") : "")}${status()}
        ${live ? (list.length ? `<section class="wb-live">${source()}<div class="wb-list">${list.map(row).join("")}</div></section>`
          : empty("Со вчерашнего снимка цены не менялись — или снимок пока один. Сервер сохраняет цены каждое утро в 9:00 МСК, изменения появятся здесь после следующего снимка.")) : ""}`;
    }
    if (screen === "history") {
      const days = new Map();
      for (const item of items()) for (const h of item.history || []) {
        if (!h.price) continue;
        const d = days.get(h.day) || { count: 0, sum: 0 };
        d.count++; d.sum += h.price; days.set(h.day, d);
      }
      const list = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]));
      return `${heading("Снимки цен", "", items().length ? action("Выгрузить CSV", "export") : "")}${status()}
        ${live ? (list.length ? table("Снимки", ["Дата", "Товаров", "Средняя цена"], list.map(([day, d]) =>
          [e(new Date(day + "T12:00:00Z").toLocaleDateString("ru-RU", { day: "numeric", month: "long" })), d.count, money(Math.round(d.sum / d.count))]))
          + '<p class="product-muted">У каждого товара на шаге 1 есть мини-график цены за последние дни.</p>'
          : empty("Снимков пока нет: первый появится сегодня, дальше — каждое утро.")) : ""}`;
    }
    const list = items();
    return `${heading("Цены сейчас", "", api ? action(loading ? "Обновляю…" : "Обновить", "reload", { disabled: loading }) : "")}
      ${list.length ? `<div class="product-metrics">${metric("Товаров", list.length)}${metric("Подешевели", changed().filter((i) => i.price < i.previous).length)}
        ${metric("Нет в наличии", list.filter((i) => !i.price).length)}</div>` : ""}
      ${status()}
      ${list.length ? `<section class="wb-live">${source()}<div class="wb-list">${list.map(row).join("")}</div></section>` : ""}
      ${api ? `<form class="product-section" data-form="wb"><h4>Проверить любой товар</h4>
        <div class="product-composer"><label>Ссылка или артикул с Wildberries<input name="nm" required maxlength="200" placeholder="wildberries.ru/catalog/…"></label>
        <button class="product-button primary" type="submit"${lookupBusy ? " disabled" : ""}>${lookupBusy ? "Ищу…" : "Проверить"}</button></div>
        ${lookup ? (lookup.error ? `<p class="product-error" role="alert">${e(lookup.error)}</p>` : `<div class="wb-list">${lookup.items.map(row).join("")}</div>`) : ""}</form>` : ""}
      <p class="product-muted">Ozon закрывает данные от автоматических запросов — для него подключаю кабинет продавца по API.</p>`;
  });

  async function load() {
    if (!api || loading) return;
    loading = true; error = "";
    if (live) app.view();
    try {
      const response = await fetch(new URL("/api/prices", api), { signal, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.detail || String(response.status));
      live = data;
      if (!data.items?.length) error = "Список товаров для мониторинга пока пуст — проверьте любой товар по ссылке ниже.";
    } catch (failure) {
      if (signal.aborted) return;
      error = `Wildberries сейчас не ответил серверу${failure.message ? ` (${failure.message})` : ""}. Попробуйте через минуту.`;
    }
    loading = false;
    if (!signal.aborted) app.view();
  }
  handle(root, {
    reload: () => load(),
    export() {
      csv("wildberries-prices.csv", [["Артикул", "Товар", "Бренд", "Цена", "Вчера", "Остаток", "Рейтинг", "Отзывы", "Ссылка"],
        ...items().map((i) => [i.nm, i.name, i.brand, i.price || "", i.previous || "", i.qty || 0, i.rating ?? "", i.feedbacks ?? "", i.url])]);
    }
  });
  root.addEventListener("submit", async (event) => {
    if (event.target.dataset.form !== "wb") return;
    event.preventDefault();
    const raw = event.target.elements.nm.value;
    const nm = (raw.match(/catalog\/(\d{5,12})/) || [])[1] || (raw.match(/\d{5,12}/) || [])[0];
    if (!nm) { lookup = { error: "Нужен артикул — число из ссылки на товар." }; app.view(); return; }
    lookupBusy = true; app.view();
    try {
      const url = new URL("/api/prices", api); url.searchParams.set("nm", nm);
      const response = await fetch(url, { signal });
      const data = await response.json();
      lookup = response.ok && data.items?.length ? data : { error: response.status === 429 ? "Слишком много проверок, попробуйте через час."
        : response.status === 503 ? `Wildberries не ответил${data.detail ? ` (${data.detail})` : ""}.` : data.error || "Товар не найден." };
    } catch { lookup = { error: "Сервер цен недоступен." }; }
    lookupBusy = false;
    if (!signal.aborted) app.view();
  });
  load();
}

export function accounting(root, signal, { api = "" } = {}) {
  const app = workspace(root, "ai-1c", {
    name: "ИИ и 1С", sections: { ask: "Вопрос", exports: "Документы", stock: "Остатки" },
    guide: (screen) => screen === "ask"
      ? "<b>Шаг 1.</b> Спросите своими словами или нажмите готовый вопрос. ИИ понимает вопрос, а цифры считает учётная база — они не выдумываются."
      : screen === "exports" ? `<b>Шаг 2.</b> Документы, из которых посчитан ответ: ${e(filterLabel())}. Цифру можно проверить.`
        : "Остатки на складе — из того же регистра 1С.",
    initial: () => ({ queries: [], client: "Ромашка", months: ["10"] })
  });
  const { state } = app;
  if (!Array.isArray(state.months)) state.months = ["10"];
  let busy = false, aiMode = api ? "ai" : "local";
  const monthName = (id) => months.find((m) => m.id === id)?.label || id;
  const filterLabel = () => `${state.client || "все контрагенты"}, ${state.months.length ? state.months.map((m) => monthName(m).toLowerCase()).join(" и ") : "сентябрь–ноябрь"}`;
  const pick = (client, list) => shipments.filter((row) => (!client || row.client === client) && (!list.length || list.includes(row.month)));
  const current = () => pick(state.client, state.months);
  const sum = (rows) => rows.reduce((total, row) => total + row.amount, 0);
  const shortReport = (items) => table("Документы отгрузки", ["Документ", "Дата", "Контрагент", "Сумма"], items.map((row) =>
    [e(row.number), e(row.date), e(row.client), money(row.amount)]));
  const last = () => state.queries[0];
  const answer = () => {
    const query = last();
    if (!query) return "";
    let result;
    if (query.kind === "stock") {
      const outOnly = !query.sku && /нет на склад|закончил|нет в наличии|отсутств/.test(normalize(query.text));
      const items = query.sku ? stock.filter((row) => row.sku === query.sku) : outOnly ? stock.filter((row) => row.available === 0) : stock;
      result = items.length === 1
        ? `<div class="product-metrics">${metric("Доступно", items[0].available + " шт.", items[0].name)}${metric("В резерве", items[0].reserved + " шт.", items[0].sku)}</div>${action("Все остатки", "stock")}`
        : `${table("Остатки", ["Товар", "Доступно", "Резерв"], items.map((r) => [e(r.name), r.available, r.reserved]))}${action("Открыть остатки", "stock")}`;
    } else if (query.kind === "sales") {
      const list = query.months || [];
      if (list.length > 1) {
        const parts = list.map((m) => [m, sum(pick(query.client, [m]))]);
        const diff = parts.at(-1)[1] - parts[0][1];
        result = `<div class="product-metrics">${parts.map(([m, v]) => metric(monthName(m), money(v), query.client || "все контрагенты")).join("")}</div>
          <p>${diff === 0 ? "Без изменений." : `${monthName(parts.at(-1)[0])} ${diff > 0 ? "больше" : "меньше"} на ${money(Math.abs(diff))} (${parts[0][1] ? Math.round((diff / parts[0][1]) * 100) : 0}%).`}</p>
          ${action("Показать документы", "exports", { primary: true })}`;
      } else {
        const rows = pick(query.client, list);
        result = `<div class="product-metrics">${metric("Сумма отгрузок", money(sum(rows)), query.client || "все контрагенты")}
          ${metric("Документов", rows.length, list.length ? monthName(list[0]) : "сентябрь–ноябрь")}</div>${action("Показать документы", "exports", { primary: true })}`;
      }
    } else if (query.kind === "top_clients") {
      const list = query.months || [];
      const ranking = clients.map(({ name }) => [name, sum(pick(name, list))]).sort((a, b) => b[1] - a[1]);
      result = `${table("Рейтинг контрагентов", ["Контрагент", "Сумма"], ranking.map(([n, v]) => [e(n), money(v)]))}
        <p class="product-muted">Период: ${list.length ? list.map(monthName).join(", ") : "сентябрь–ноябрь"} 2026.</p>`;
    } else if (query.kind === "pending") {
      result = '<div class="typing-bubble" aria-label="Считаю"><span></span><span></span><span></span></div>';
    } else {
      result = `<p>${e(query.reply || "Спросите об отгрузках (Ромашка, Вектор, Север, сентябрь–ноябрь 2026) или об остатках товаров.")}</p>`;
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
        ${items.length ? `${shortReport(items)}<p class="product-muted">Итого: ${money(sum(items))}</p>` : empty("За этот период отгрузок нет.")}`;
    }
    const examples = ["Отгрузки Ромашке в октябре", "Кто купил больше всех в ноябре?", "Сравни продажи Вектору за октябрь и ноябрь", "Чего нет на складе?"];
    return `${heading("Запросы к данным 1С", "", `<span class="ai-mode ${aiMode}">${aiMode === "ai" ? "Вопрос понимает ИИ" : "Простой режим: по ключевым словам"}</span>`)}
      <div class="product-actions">${examples.map((q) => action(q, "suggest", { value: q })).join("")}</div>
      <form class="product-composer"><label>Или свой вопрос<input name="query" required maxlength="180"
        placeholder="Сколько всего отгрузили в сентябре?" enterkeyhint="search"></label>${primary("Спросить")}</form>${answer()}
      ${state.queries.length > 1 ? `<section class="product-section"><h4>Недавние запросы</h4><div class="product-actions">
        ${state.queries.slice(1, 5).map((query) => action(query.text, "suggest", { value: query.text })).join("")}</div></section>` : ""}`;
  });
  handle(root, {
    suggest(value) { const form = root.querySelector("form"); form.elements.query.value = value; form.requestSubmit(); },
    stock() { app.view("stock", true); },
    exports() { state.client = last().client || ""; state.months = last().months || []; app.save(); app.view("exports", true); },
    export() { csv("1c-shipments.csv", [["Документ", "Дата", "Контрагент", "Сумма"], ...current().map((row) =>
      [row.number, row.date, row.client, row.amount])]); }
  });

  function parseLocally(text) {
    const query = normalize(text);
    const customers = clients.filter(({ pattern }) => pattern.test(query));
    const periods = months.filter(({ pattern }) => pattern.test(query)).map((m) => m.id);
    const products = stock.filter(({ pattern }) => pattern.test(query));
    if (/20(?!26)\d{2}|январ|феврал|март|апрел|(?:^|\s)ма[йея]|июн|июл|август|декабр|прошл/.test(query)) return { kind: "unknown" };
    if (/остат|налич|склад|нет на/.test(query)) return { kind: "stock", sku: products.length === 1 ? products[0].sku : "" };
    if (/больше всех|лучш|топ|рейтинг|крупн/.test(query)) return { kind: "top_clients", months: periods };
    if (/отгруз|прода|выруч|купил|сравн/.test(query) && customers.length <= 1) return { kind: "sales", client: customers[0]?.name || "", months: periods };
    return { kind: "unknown" };
  }
  function record(entry) {
    state.queries = [entry, ...state.queries.filter((item) => item.text !== entry.text && item.kind !== "pending")].slice(0, 8);
    app.save(); app.view();
    const result = root.querySelector(".product-quote");
    if (result) {
      result.tabIndex = -1; result.focus({ preventScroll: true });
      result.closest(".product-section").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }
  root.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = event.target.elements.query.value.trim();
    if (!text || busy) return;
    if (api && aiMode === "ai") {
      busy = true;
      record({ text, kind: "pending" });
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        signal.addEventListener("abort", () => controller.abort());
        const response = await fetch(new URL("/api/ask", api), { method: "POST", signal: controller.signal,
          headers: { "content-type": "application/json" }, body: JSON.stringify({ demo: "1c", question: text }) });
        clearTimeout(timer);
        if (!response.ok) throw new Error(String(response.status));
        const q = await response.json();
        busy = false;
        if (!signal.aborted) record({ text, kind: q.kind, client: q.client || "", months: q.months || [], sku: q.sku || "", reply: q.reply });
        return;
      } catch {
        busy = false;
        if (signal.aborted) return;
        aiMode = "local";
      }
    }
    record({ text, ...parseLocally(text) });
  });
}
