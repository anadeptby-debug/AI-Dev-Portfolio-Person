const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat("ru-RU");
export const money = (value) => rubles.format(value);
export const count = (value) => integer.format(value);
export const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
export const normalize = (value) => value.toLowerCase().replaceAll("ё", "е").trim();
export const date = (value) => new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium" }).format(new Date(value));
export const timestamp = () => new Date().toISOString();

const storageKey = (id) => "portfolio-demo-v5:" + id;
export function clearDemo(id) {
  try { localStorage.removeItem(storageKey(id)); } catch {}
}

export function workspace(root, id, { name, sections, initial, guide }) {
  root.className = `product product-${id}`;
  root.innerHTML = `
    <nav class="product-nav" aria-label="Шаги демо «${escape(name)}»">
      ${Object.entries(sections).map(([key, value], index) =>
        `<button type="button" data-screen="${key}"><span class="product-step" aria-hidden="true">${index + 1}</span>${escape(value)}</button>`).join("")}
    </nav>
    <p class="product-guide" aria-live="polite"></p>
    <div class="product-content" role="region" aria-label="${escape(name)}"></div>`;
  const content = root.querySelector(".product-content");
  const guideEl = root.querySelector(".product-guide");
  let state = initial();
  try {
    const stored = localStorage.getItem(storageKey(id));
    if (stored) state = JSON.parse(stored);
  } catch {}
  let screen = Object.keys(sections)[0];
  let renderer;
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pending = 0;
  // Перерисовка того же экрана (добавили в корзину, ввели значение) — без анимации и без сдвига прокрутки.
  // Переход на другой экран — плавное появление; если шаги ушли вверх, сначала плавно возвращаем их, потом меняем экран.
  const paint = (focus, changed) => {
    const scroller = root.closest(".panel-scroll");
    const keep = !changed && scroller ? scroller.scrollTop : null;
    content.classList.toggle("still", !changed);
    content.innerHTML = renderer(screen);
    const hint = guide?.(screen) || "";
    if (guideEl.innerHTML !== hint) {
      guideEl.classList.toggle("still", !changed);
      guideEl.innerHTML = hint;
    }
    guideEl.hidden = !hint;
    if (keep !== null) scroller.scrollTop = keep;
    if (focus) {
      const title = content.querySelector("h3");
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
    }
  };
  const view = (name = screen, focus = false) => {
    const changed = name !== screen;
    screen = name;
    root.querySelectorAll("[data-screen]").forEach((button) => {
      if (button.dataset.screen === screen) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    clearTimeout(pending);
    const nav = root.querySelector(".product-nav");
    const scroller = root.closest(".panel-scroll");
    const above = changed && focus && nav && scroller ? nav.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12 : 0;
    if (above < 0) {
      scroller.scrollBy({ top: above, behavior: reduceMotion() ? "auto" : "smooth" });
      if (!reduceMotion()) { pending = setTimeout(() => paint(focus, true), 280); return; }
    }
    paint(focus, changed);
  };
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-screen]");
    if (button && button.dataset.screen !== screen) view(button.dataset.screen, true);
  });
  return {
    content, state, view,
    get screen() { return screen; },
    render(fn) { renderer = fn; view(); },
    save() { try { localStorage.setItem(storageKey(id), JSON.stringify(state)); } catch {} }
  };
}

export const action = (label, id, { value, primary = false, disabled = false } = {}) =>
  `<button class="product-button${primary ? " primary" : ""}" type="button" data-action="${escape(id)}"
    ${value === undefined ? "" : `data-value="${escape(value)}"`}${disabled ? " disabled" : ""}>${escape(label)}</button>`;
export const primary = (label) => `<button class="product-button primary" type="submit">${escape(label)}</button>`;
export const pill = (text, tone = "") => `<span class="product-pill ${tone}">${escape(text)}</span>`;
export const heading = (title, _description = "", extra = "") =>
  `<div class="product-heading"><h3>${escape(title)}</h3>${extra}</div>`;
export const metric = (name, value, note = "") =>
  `<div class="product-metric"><span>${escape(name)}</span><strong>${escape(value)}</strong>${note ? `<small>${escape(note)}</small>` : ""}</div>`;
export const empty = (text) => `<p class="product-empty">${escape(text)}</p>`;
export const option = (value, label, selected) =>
  `<option value="${escape(value)}"${value === selected ? " selected" : ""}>${escape(label)}</option>`;

export function table(label, headers, rows) {
  return `<div class="product-table${headers.length > 3 ? " product-table-wide" : ""}"><table aria-label="${escape(label)}">
    <thead><tr>${headers.map((header) => `<th scope="col">${escape(header)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((cell, index) => `<td data-label="${escape(headers[index])}">${cell}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

export function handle(root, handlers) {
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (button) handlers[button.dataset.action]?.(button.dataset.value, button);
  });
}

// Выгрузка CSV файлом.
// Вне Telegram — обычное скачивание. В Telegram системный просмотр на iOS не закрывается, поэтому файл
// скачивается через WebApp.downloadFile по https-ссылке сервера портфолио (/api/csv). Если сервера нет или
// Telegram старый — показываем файл в окне с «Скопировать».
export function csv(filename, rows) {
  const quote = (cell) => {
    let value = String(cell ?? "");
    if (typeof cell !== "number" && /^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  const text = rows.map((row) => row.map(quote).join(";")).join("\r\n");
  const tgApp = window.Telegram?.WebApp;
  const inTelegram = Boolean(tgApp?.platform && tgApp.platform !== "unknown");
  const api = window.PORTFOLIO_API || "";
  if (!inTelegram) {
    const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return;
  }
  if (api && typeof tgApp.downloadFile === "function" && tgApp.isVersionAtLeast?.("8.0")) {
    const bytes = new TextEncoder().encode(text);
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    const data = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    if (data.length <= 14000) {
      const url = new URL("/api/csv", api);
      url.searchParams.set("name", filename);
      url.searchParams.set("d", data);
      try { tgApp.downloadFile({ url: url.href, file_name: filename }); return; } catch { /* покажем окно */ }
    }
  }
  const dialog = document.createElement("dialog");
  dialog.className = "file-dialog";
  dialog.setAttribute("aria-labelledby", "fileDialogTitle");
  const [header, ...body] = rows;
  dialog.innerHTML = `
    <div class="file-head"><div><h3 id="fileDialogTitle">${escape(filename)}</h3>
      <p>${count(body.length)} ${body.length % 10 === 1 && body.length % 100 !== 11 ? "строка" : body.length % 10 >= 2 && body.length % 10 <= 4 && (body.length % 100 < 10 || body.length % 100 >= 20) ? "строки" : "строк"}, разделитель «;» — откроется в Excel и Google Таблицах</p></div>
      <button type="button" class="file-close" data-close aria-label="Закрыть">×</button></div>
    ${table("Содержимое файла", header.map(String), body.slice(0, 50).map((row) => row.map((cell) => escape(cell))))}
    <div class="file-actions">
      <button type="button" class="product-button primary" data-copy>Скопировать</button>
      <button type="button" class="product-button" data-close>Закрыть</button>
    </div>
    <p class="file-note" role="status"></p>`;
  document.body.append(dialog);
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.addEventListener("click", async (event) => {
    if (event.target === dialog || event.target.closest("[data-close]")) return close();
    if (event.target.closest("[data-copy]")) {
      const note = dialog.querySelector(".file-note");
      try { await navigator.clipboard.writeText(text); note.textContent = "Скопировано. Вставьте в таблицу — колонки разделятся сами."; }
      catch { note.textContent = "Не удалось скопировать. Выделите таблицу пальцем и скопируйте."; }
    }
    if (event.target.closest("[data-download]")) {
      const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = filename;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  });
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.showModal();
}
