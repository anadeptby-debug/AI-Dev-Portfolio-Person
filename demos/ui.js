const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat("ru-RU");
export const money = (value) => rubles.format(value);
export const count = (value) => integer.format(value);
export const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
export const normalize = (value) => value.toLowerCase().replaceAll("ё", "е").trim();
export const date = (value) => new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium" }).format(new Date(value));
export const timestamp = () => new Date().toISOString();

const storageKey = (id) => "portfolio-demo-v3:" + id;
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
  const view = (name = screen, focus = false) => {
    screen = name;
    root.querySelectorAll("[data-screen]").forEach((button) => {
      if (button.dataset.screen === screen) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    content.innerHTML = renderer(screen);
    const hint = guide?.(screen) || "";
    guideEl.innerHTML = hint;
    guideEl.hidden = !hint;
    if (focus) {
      const title = content.querySelector("h3");
      if (title) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
        title.scrollIntoView({ block: "nearest" });
      }
    }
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
// Заголовок экрана нужен для фокуса и экранных дикторов; видимую роль играют шаги и подсказка
export const heading = (title, _description = "", extra = "") =>
  `<div class="product-heading"><h3 class="product-sr">${escape(title)}</h3>${extra}</div>`;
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

export function csv(filename, rows) {
  const quote = (cell) => {
    let value = String(cell ?? "");
    if (typeof cell !== "number" && /^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  const file = new Blob(["\uFEFF", rows.map((row) => row.map(quote).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
