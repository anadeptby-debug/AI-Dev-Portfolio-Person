// Сервер демо портфолио на Cloudflare Workers.
//   POST /api/ask         — ИИ-ответ для демо клиники и 1С
//   GET  /api/prices      — цены Wildberries (список из WB_ARTICLES или ?nm=артикул)
//   POST /bot/shop        — вебхук бота продаж за звёзды
//   POST /bot/booking     — вебхук бота записи
//   POST /bot/portfolio   — вебхук бота портфолио (Mini App и связь с клиентами)
//   GET  /api/csv         — отдать CSV файлом (для скачивания из Mini App в Telegram)
//   GET  /setup?key=…     — подключить вебхуки и команды ботов (один раз после деплоя)
import { ask } from "./ai.js";
import { prices, snapshot } from "./prices.js";
import { shopUpdate, shopCron } from "./shopbot.js";
import { bookingUpdate, bookingCron } from "./bookingbot.js";
import { portfolioUpdate } from "./portfoliobot.js";
import { bot } from "./tg.js";

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

function cors(request, env) {
  const origin = request.headers.get("origin") || "";
  const allowed = origin === env.ALLOWED_ORIGIN || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return allowed ? { "access-control-allow-origin": origin, "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type", vary: "origin" } : {};
}

// Не больше `limit` запросов с одного адреса за час и общий дневной потолок — чтобы демо не съело бюджет на модель
async function allow(env, ip, limit) {
  const hour = Math.floor(Date.now() / 3600000), day = Math.floor(Date.now() / 86400000);
  const keys = [[`ip:${ip}:${hour}`, limit, (hour + 1) * 3600], [`day:${day}`, 1500, (day + 1) * 86400]];
  for (const [key, max, exp] of keys) {
    const row = await env.DB.prepare(`INSERT INTO hits (key, n, exp) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = n + 1 RETURNING n`)
      .bind(key, exp).first();
    if (row.n > max) return false;
  }
  return true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = cors(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

    const handlers = { "/bot/shop": shopUpdate, "/bot/booking": bookingUpdate, "/bot/portfolio": portfolioUpdate };
    if (handlers[url.pathname]) {
      if (request.headers.get("x-telegram-bot-api-secret-token") !== env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
      const update = await request.json().catch(() => null);
      if (update) {
        try { await handlers[url.pathname](update, env); }
        catch (error) { console.log("bot error", error.stack || error); }
      }
      return new Response("ok");
    }

    if (url.pathname === "/api/ask" && request.method === "POST") {
      const ip = request.headers.get("cf-connecting-ip") || "unknown";
      if (!(await allow(env, ip, 30))) return json({ error: "limit" }, 429, headers);
      const body = await request.json().catch(() => ({}));
      try { return json(await ask(body, env), 200, headers); }
      catch (error) { console.log("ask error", error.message); return json({ error: "unavailable", detail: String(error.message).slice(0, 200) }, 503, headers); }
    }

    if (url.pathname === "/api/prices") {
      const ip = request.headers.get("cf-connecting-ip") || "unknown";
      if (url.searchParams.get("nm") && !(await allow(env, ip, 60))) return json({ error: "limit" }, 429, headers);
      try { return json(await prices(url, env), 200, { ...headers, "cache-control": "public, max-age=120" }); }
      catch (error) { console.log("prices error", error.message); return json({ error: "unavailable", detail: String(error.message).slice(0, 200) }, 503, headers); }
    }

    // CSV файлом: Telegram скачивает файл только по https-ссылке, поэтому Mini App передаёт содержимое сюда
    if (url.pathname === "/api/csv") {
      const raw = url.searchParams.get("d") || "";
      if (raw.length > 14000) return new Response("too large", { status: 413 });
      let text;
      try {
        const bin = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
        text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      } catch { return new Response("bad data", { status: 400 }); }
      const name = (url.searchParams.get("name") || "export.csv").replace(/[^\w.\-а-яё]/gi, "_").slice(0, 60).replace(/(\.csv)?$/i, ".csv");
      return new Response("\uFEFF" + text, { headers: { "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="export.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    }

    if (url.pathname === "/setup" && url.searchParams.get("key") === env.WEBHOOK_SECRET) {
      const report = {};
      for (const [name, token, commands, updates] of [
        ["shop", env.SHOP_BOT_TOKEN, [["start", "Тарифы"], ["status", "Мой доступ"], ["refund", "Вернуть оплату"]], ["message", "callback_query", "pre_checkout_query", "chat_member"]],
        ["booking", env.BOOKING_BOT_TOKEN, [["start", "Записаться"]], ["message", "callback_query"]],
        ["portfolio", env.PORTFOLIO_BOT_TOKEN, [["start", "Открыть портфолио"], ["services", "Что я делаю"], ["contact", "Связаться со мной"]], ["message", "callback_query"]]
      ]) {
        if (!token) { report[name] = "нет токена"; continue; }
        const tg = bot(token, env.TG_API);
        const hook = await tg("setWebhook", { url: `${url.origin}/bot/${name}`, secret_token: env.WEBHOOK_SECRET,
          allowed_updates: updates, drop_pending_updates: true });
        await tg("setMyCommands", { commands: commands.map(([command, description]) => ({ command, description })) });
        if (name === "portfolio" && env.PORTFOLIO_URL) {
          await tg("setChatMenuButton", { menu_button: { type: "web_app", text: "Портфолио", web_app: { url: env.PORTFOLIO_URL } } });
        }
        report[name] = hook.ok ? "вебхук подключён" : hook.description;
      }
      return json(report);
    }

    return new Response("portfolio-api", { status: 200 });
  },

  async scheduled(event, env, ctx) {
    if (event.cron === "0 6 * * *") {
      ctx.waitUntil(snapshot(env).catch((e) => console.log("snapshot", e.message)));
      ctx.waitUntil(env.DB.prepare("DELETE FROM hits WHERE exp < ?").bind(Math.floor(Date.now() / 1000)).run());
      return;
    }
    ctx.waitUntil(Promise.all([shopCron(env), bookingCron(env)]).catch((e) => console.log("cron", e.stack || e)));
  }
};
