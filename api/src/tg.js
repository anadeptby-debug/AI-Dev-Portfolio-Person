// Мини-клиент Telegram Bot API
// base можно подменить переменной TG_API — для локальной проверки с заглушкой Telegram
export function bot(token, base = "https://api.telegram.org") {
  return async (method, payload = {}) => {
    const response = await fetch(`${base}/bot${token}/${method}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({ ok: false, description: "bad json" }));
    if (!data.ok) console.log(`tg ${method} failed: ${data.description}`);
    return data;
  };
}

export const MSK = "Europe/Moscow";
export const now = () => Math.floor(Date.now() / 1000);
export const fmtTime = (unix) => new Date(unix * 1000).toLocaleString("ru-RU", { timeZone: MSK, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
export const kb = (rows) => ({ inline_keyboard: rows });
export const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
