import { clinic, clients, months, shipments, stock, sampleOrders } from "./data.js";

const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
const money = (value) => rubles.format(value);
const normalize = (value) => String(value).toLowerCase().replaceAll("ё", "е").trim();
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function table(caption, columns, rows) {
  return `<div class="demo-table"><table><caption class="sr-only">${escape(caption)}</caption>
    <thead><tr>${columns.map((column) => `<th scope="col">${escape(column)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${escape(value)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

function csvExport(name, rows) {
  const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(";")).join("\r\n");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "demo-control";
  button.textContent = "Скачать CSV";
  button.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  return button;
}

function reveal(result, focus = false) {
  result.hidden = false;
  const heading = result.firstElementChild;
  if (focus) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  heading?.scrollIntoView({ block: "center" });
}

function crm(root) {
  root.innerHTML = `
    <form class="demo-form">
      <div class="demo-fields">
        <label>Имя клиента<input name="customer" required maxlength="60" value="Анна"></label>
        <label>Тестовая почта<input name="email" type="email" required maxlength="100" value="anna@example.com"></label>
      </div>
      <label>Что нужно клиенту<input name="request" required maxlength="140" value="Рассчитать кухню"></label>
      <p class="demo-muted">Источник · Поисковая реклама</p>
      <button class="demo-control primary">Отправить тестовую заявку</button>
    </form>
    <div class="demo-result" aria-live="polite" hidden></div>`;
  const form = root.querySelector("form");
  const result = root.querySelector(".demo-result");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!result.hidden) return;
    const fields = new FormData(form);
    const customer = fields.get("customer").trim();
    const email = fields.get("email").trim();
    const request = fields.get("request").trim();
    if (!customer || !request) {
      const field = form.elements[customer ? "request" : "customer"];
      field.value = "";
      field.reportValidity();
      return;
    }
    const deal = { customer, email, request, source: "search", medium: "cpc", campaign: "kitchen_demo" };
    result.innerHTML = `<p class="demo-status">Сделка DEMO-001 · Новая</p>
      <strong>${escape(deal.request)}</strong><p>${escape(deal.customer)} · ${escape(deal.email)}</p>
      <dl class="demo-facts"><div><dt>utm_source</dt><dd>${deal.source}</dd></div><div><dt>utm_medium</dt><dd>${deal.medium}</dd></div>
        <div><dt>utm_campaign</dt><dd>${deal.campaign}</dd></div></dl>
      <ol class="demo-timeline"><li>Форма принята</li><li>Сделка создана в тестовом сценарии</li>
        <li>Уведомление менеджеру сформировано для предпросмотра</li></ol>
      <details><summary>Текст уведомления</summary><p>Новая заявка от ${escape(deal.customer)}. ${escape(deal.request)}.</p></details>`;
    for (const control of form.elements) control.disabled = true;
    reveal(result, true);
  });
}

function questionForm(root, { label, placeholder, suggestions, answer }) {
  root.innerHTML = `
    <form class="demo-form">
      <label>${escape(label)}<input name="question" placeholder="${escape(placeholder)}" required maxlength="180" autocomplete="off" enterkeyhint="send"></label>
      <div class="demo-options">${suggestions.map((question) => `<button type="button" class="demo-option">${escape(question)}</button>`).join("")}</div>
      <button class="demo-control primary">Спросить</button>
    </form>
    <div class="demo-result" aria-live="polite" hidden></div>`;
  const form = root.querySelector("form");
  const result = root.querySelector(".demo-result");
  const input = form.elements.question;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = normalize(input.value);
    if (!question) {
      input.value = "";
      input.reportValidity();
      return;
    }
    result.innerHTML = answer(question, input.value.trim());
    input.blur();
    reveal(result);
  });
  root.querySelectorAll(".demo-option").forEach((button) => button.addEventListener("click", () => {
    input.value = button.textContent;
    form.requestSubmit();
  }));
}

function assistant(root) {
  questionForm(root, {
    label: "Ваш вопрос клинике", placeholder: "Например, сколько стоит чистка?",
    suggestions: ["Сколько стоит чистка?", "Вы работаете в субботу?", "Есть рассрочка?"],
    answer(question, original) {
      const hits = clinic.filter((fragment) => fragment.terms.some((term) => question.includes(term)));
      const unsupported = /рассроч|страхов|скидк|гаранти|имплант|удален|лечен|отбел|анализ/.test(question);
      const excerpt = `<p class="demo-message">${escape(original)}</p>`;
      if (!hits.length || unsupported) {
        return `${excerpt}<p>В учебной базе ответа нет. Можно сформировать тестовую заявку администратору.</p>
          <button type="button" class="demo-control" data-request-admin>Создать тестовую заявку</button>`;
      }
      return `${excerpt}${hits.map(({ title, text }, index) => `<div><p>${escape(text)}</p>
        <a href="#clinic-source-${index}" data-source>Источник · ${escape(title)}</a>
        <details id="clinic-source-${index}"><summary>Фрагмент документа</summary><p>${escape(text)}</p></details></div>`).join("")}`;
    }
  });
  root.addEventListener("click", (event) => {
    const source = event.target.closest("[data-source]");
    if (source) {
      event.preventDefault();
      const fragment = root.querySelector(source.hash);
      fragment.open = true;
      fragment.querySelector("summary").focus();
    }
    const request = event.target.closest("[data-request-admin]");
    if (request) {
      const draft = document.createElement("div");
      const status = document.createElement("strong");
      status.tabIndex = -1;
      status.textContent = "Тестовая заявка администратору";
      const message = document.createElement("p");
      message.textContent = request.parentElement.querySelector(".demo-message").textContent;
      draft.append(status, message);
      request.replaceWith(draft);
      status.focus({ preventScroll: true });
      draft.scrollIntoView({ block: "nearest" });
    }
  });
}

function bot(root) {
  const plans = { month: { label: "Месяц", price: 990 }, quarter: { label: "Три месяца", price: 2490 } };
  root.innerHTML = `
    <form class="demo-form">
      <label>Подписка на закрытый канал<select name="plan">${Object.entries(plans).map(([id, plan]) =>
        `<option value="${id}">${plan.label} · ${money(plan.price)}</option>`).join("")}</select></label>
      <button class="demo-control primary">Создать тестовый заказ</button>
    </form>
    <div class="demo-result" aria-live="polite" hidden></div>`;
  const form = root.querySelector("form");
  const result = root.querySelector(".demo-result");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!result.hidden) return;
    const plan = plans[form.elements.plan.value];
    result.innerHTML = `<p class="demo-status">Заказ DEMO-001 · Ожидает оплаты</p><strong>${plan.label} · ${money(plan.price)}</strong>
      <button type="button" class="demo-control primary" data-pay>Подтвердить тестовую оплату</button>`;
    for (const control of form.elements) control.disabled = true;
    reveal(result);
    const pay = result.querySelector("[data-pay]");
    pay.focus({ preventScroll: true });
    pay.addEventListener("click", () => {
      result.querySelector(".demo-status").textContent = "Заказ DEMO-001 · Оплачен в демо";
      pay.textContent = "Открыть тестовый канал";
      pay.classList.remove("primary");
      pay.addEventListener("click", () => {
        result.insertAdjacentHTML("beforeend", `<div class="demo-message" tabindex="-1"><strong>Закрытый клуб · тестовый канал</strong>
          <p>Доступ открыт. Добро пожаловать! Здесь появлялись бы материалы подписки.</p></div>`);
        pay.disabled = true;
        result.lastElementChild.focus();
      }, { once: true });
    }, { once: true });
  });
}

function parser(root, signal) {
  root.innerHTML = `
    <form class="demo-form">
      <div class="demo-fields">
        <label>Товары<select name="product"><option value="">Все товары</option><option value="CM">Кофемолки</option><option value="KT">Чайники</option></select></label>
        <label>Снимок каталога<select name="snapshot"><option value="initial">День 1</option><option value="latest">День 2</option></select></label>
      </div><button class="demo-control primary">Собрать цены</button>
    </form>
    <div class="demo-result" aria-live="polite" hidden></div>`;
  const form = root.querySelector("form");
  const button = form.querySelector("button");
  const result = root.querySelector(".demo-result");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const { product, snapshot } = Object.fromEntries(new FormData(form));
    for (const control of form.elements) control.disabled = true;
    result.hidden = false;
    result.textContent = "Читаем учебный каталог…";
    try {
      const response = await fetch(new URL("./catalog.html", import.meta.url), { signal });
      if (!response.ok) throw new Error("Каталог недоступен");
      const catalog = new DOMParser().parseFromString(await response.text(), "text/html");
      if (signal.aborted) return;
      const read = (day) => Array.from(catalog.querySelectorAll(`[data-snapshot="${day}"] [data-sku]`), (item) => ({
        id: item.dataset.sku, title: item.querySelector("h3").textContent,
        price: Number(item.querySelector(".price").value), stock: Number(item.querySelector(".stock").value)
      }));
      const baseline = new Map(read("initial").map((item) => [item.id, item.price]));
      const secondDay = snapshot === "latest";
      const items = read(snapshot).filter(({ id }) => id.startsWith(product)).map((item) => ({
        ...item, change: baseline.has(item.id) ? item.price - baseline.get(item.id) : null
      }));
      if (!items.length || items.some(({ price, stock }) => !Number.isFinite(price) || !Number.isFinite(stock))) {
        throw new Error("В каталоге нет корректных строк");
      }
      const columns = ["Товар", "Цена", "Остаток", "Изменение"];
      const changes = secondDay ? items.filter(({ change }) => change !== null && change < 0) : [];
      const badge = changes.length ? "Снижение цены" : (secondDay ? "Снижений нет" : "Первый замер");
      result.innerHTML = `<p class="demo-status">${badge}</p>${changes.map(({ title, change }) =>
        `<p>${escape(title)} подешевела на ${money(-change)}.</p>`).join("")}
        ${table("Цены и остатки", columns, items.map(({ title, price, stock, change }) =>
          [title, money(price), stock, secondDay && change !== null ? `${change > 0 ? "+" : ""}${money(change)}` : "—"]))}`;
      result.append(csvExport("catalog.csv", [columns, ...items.map(({ title, price, stock, change }) =>
        [title, price, stock, secondDay ? (change ?? "") : ""])]));
      reveal(result);
    } catch (error) {
      if (!signal.aborted) result.textContent = "Каталог не загрузился. Попробуйте собрать цены ещё раз.";
    } finally {
      if (!signal.aborted) for (const control of form.elements) control.disabled = false;
    }
  });
}

function accounting(root) {
  questionForm(root, {
    label: "Запрос к данным", placeholder: "Сколько отгрузили Ромашке в октябре?",
    suggestions: ["Отгрузки Ромашке в октябре", "Продажи Вектору в сентябре", "Остаток кофемолок"],
    answer(question, original) {
      const message = `<p class="demo-message">${escape(original)}</p>`;
      const clientsMatched = clients.filter(({ pattern }) => pattern.test(question));
      const monthsMatched = months.filter(({ pattern }) => pattern.test(question));
      const productsMatched = stock.filter(({ pattern }) => pattern.test(question));
      if (/остат|налич|склад/.test(question)) {
        if (productsMatched.length !== 1 || monthsMatched.length || /\b20\d{2}\b|вчера|прошл/.test(question)) {
          return `${message}<p>Укажите товар для текущего остатка. В учебной базе есть кофемолка и чайник.</p>`;
        }
        const product = productsMatched[0];
        return `${message}<p class="demo-metric">${product.available} шт.</p><p>${product.name} · ${product.sku} · В резерве ${product.reserved} шт.</p>
          <p class="demo-muted">Источник · Учебный регистр «Остатки товаров»</p>`;
      }
      const sales = /отгруз|прода|выруч/.test(question);
      const anotherPeriod = /\b20\d{2}\b|январ|феврал|март|апрел|ма[йея]|июн|июл|август|декабр|прошл|позапрошл/.test(question);
      if (!sales || clientsMatched.length !== 1 || monthsMatched.length !== 1 || anotherPeriod || productsMatched.length) {
        return `${message}<p>Для отгрузок укажите одного клиента и один месяц. В учебной базе есть Ромашка и Вектор, данные за сентябрь, октябрь и ноябрь.</p>`;
      }
      const [client] = clientsMatched;
      const [month] = monthsMatched;
      const rows = shipments.filter((item) => item.client === client.name && item.month === month.id);
      const total = rows.reduce((sum, { amount }) => sum + amount, 0);
      return `${message}<p class="demo-metric">${money(total)}</p><p>${client.name} · ${month.label} · Отгрузок ${rows.length}</p>
        ${rows.length ? `<details><summary>Учебный отчёт «Отгрузки»</summary>
          ${table("Отгрузки", ["Документ", "Дата", "Сумма"], rows.map(({ number, date, amount }) => [number, date, money(amount)]))}</details>`
          : `<p class="demo-muted">В учебном отчёте за этот период нет отгрузок.</p>`}`;
    }
  });
}

function website(root) {
  const packages = { basic: { name: "Базовая", rate: 6500 }, comfort: { name: "Комфорт", rate: 9800 }, full: { name: "Под ключ", rate: 14500 } };
  root.innerHTML = `
    <div class="demo-landing"><strong>Ремонт квартир</strong><p>Калькулятор предварительной сметы</p></div>
    <form class="demo-form">
      <div class="demo-fields">
        <label>Площадь, м²<input name="area" inputmode="decimal" type="number" min="10" max="300" step="0.1" value="45" required></label>
        <label>Комплектация<select name="package">${Object.entries(packages).map(([id, item]) => `<option value="${id}">${item.name}</option>`).join("")}</select></label>
      </div>
      <div class="demo-estimate" aria-live="polite"><span>Предварительная смета</span><output></output></div>
      <button class="demo-control primary">Сформировать тестовую заявку</button>
    </form><div class="demo-result" aria-live="polite" hidden></div>`;
  const form = root.querySelector("form");
  const result = root.querySelector(".demo-result");
  const area = form.elements.area;
  const output = form.querySelector("output");
  function updateEstimate() {
    output.value = area.validity.valid ? money(Math.round(area.valueAsNumber * packages[form.elements.package.value].rate)) : "—";
    result.hidden = true;
  }
  form.addEventListener("input", updateEstimate);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    result.innerHTML = `<p class="demo-status">Черновик заявки</p><p>${escape(area.value)} м² · ${packages[form.elements.package.value].name} · ${escape(output.value)}</p>`;
    reveal(result);
  });
  updateEstimate();
}

function automation(root) {
  const [header, ...rows] = sampleOrders.split("\n").map((line) => line.split(";"));
  root.innerHTML = `
    <details><summary>Посмотреть исходный CSV · ${rows.length} строк</summary>${table("Исходные заказы", header, rows)}</details>
    <button type="button" class="demo-control primary" data-clean>Обработать CSV</button>
    <div class="demo-result" aria-live="polite" hidden></div>`;
  const button = root.querySelector("[data-clean]");
  const result = root.querySelector(".demo-result");
  button.addEventListener("click", () => {
    const seen = new Set();
    const unique = [];
    let missing = 0;
    for (const [order, product, quantity] of rows) {
      if (seen.has(order)) continue;
      seen.add(order);
      if (!quantity) missing++;
      unique.push([order, product, quantity || "1"]);
    }
    result.innerHTML = `<p class="demo-status">Готово · ${unique.length} строки</p>
      <p>Удалено дублей: ${rows.length - unique.length}. Заполнено пропусков: ${missing}. Для пустого количества указана 1 шт.</p>
      ${table("Очищенные заказы", header, unique)}`;
    result.append(csvExport("orders-clean.csv", [header, ...unique]));
    button.disabled = true;
    reveal(result, true);
  });
}

const demos = new Map([
  ["crm-integration", crm], ["ai-assistant", assistant], ["telegram-bot", bot],
  ["marketplace-parser", parser], ["ai-1c", accounting], ["website", website], ["other", automation]
]);

export function mountDemo(id, root, signal) {
  demos.get(id)(root, signal);
}
