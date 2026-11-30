import { workspace, action, heading, metric, money, pill, escape as e } from "./ui.js";

const messages = {
  pending_confirmation: "Битрикс24 ещё не подтвердил сделку. Проверьте статус через несколько секунд.",
  invalid_telegram: "Откройте Mini App заново в Telegram, чтобы продолжить.",
  bitrix_rejected: "Битрикс24 отклонил заявку. Можно повторить попытку.",
  disabled: "Тестовый портал Битрикс24 ещё не подключён.",
};

export function mountLiveCrm(root, signal, { url, initData }) {
  const app = workspace(root, "crm-live", {
    name: "Тестовая интеграция Битрикс24",
    sections: { intake: "Заявка", pipeline: "CRM", activity: "Результат" },
    guide: (screen) => ({
      intake: "Отправьте учебную заявку в тестовую воронку Битрикс24.",
      pipeline: "Здесь появятся номер и этап сделки из Битрикс24.",
      activity: "Здесь показан результат обмена между Mini App и Битрикс24.",
    })[screen],
    initial: () => ({}),
  });
  let deal, busy = false, reused = false, code = "";
  const status = () => code
    ? `<p class="product-callout" role="status">${e(messages[code] || "Связь с тестовой интеграцией прервалась. Попробуйте ещё раз.")}</p>`
    : "";

  app.render((screen) => {
    if (screen === "pipeline") {
      return `${heading("Сделка в Битрикс24")}${deal ? `
        <div class="product-metrics">${metric("Номер сделки", "№" + deal.id)}${metric("Бюджет", money(deal.amount))}</div>
        <section class="product-section"><h4>${e(deal.title)}</h4><dl class="product-facts">
          <div><dt>Этап в CRM</dt><dd>${e(deal.stageId || "Нет в ответе API")}</dd></div>
          <div><dt>Воронка</dt><dd>№${e(deal.categoryId)}</dd></div>
          <div><dt>UTM</dt><dd>${e(deal.utm)}</dd></div></dl>
          ${action("Проверить результат", "result")}</section>` : action("К заявке", "intake", { primary: true })}`;
    }
    if (screen === "activity") {
      return `${heading("Результат обмена")}${deal ? `<div class="product-callout">
        <strong>Битрикс24 подтвердил сделку №${deal.id}</strong>
        <p>${reused ? "Возвращена ранее созданная тестовая сделка." : "Заявка записана в тестовую воронку."}</p>
        ${action("Посмотреть сделку", "deal")}</div>` : status() || action("К заявке", "intake", { primary: true })}`;
    }
    return `${heading("Учебная заявка для Битрикс24")}${deal ? `
      <div class="product-callout" role="status"><strong>Подтверждена сделка №${deal.id}</strong>
        ${action("Посмотреть сделку", "deal", { primary: true })}</div>` : `
      <section class="product-section">
        <div class="product-section-head"><h4>Запрос на расчёт кухни</h4>${pill("Учебные данные", "green")}</div>
        <dl class="product-facts"><div><dt>Имя</dt><dd>Анна Соколова</dd></div>
          <div><dt>Бюджет</dt><dd>${money(145000)}</dd></div><div><dt>Источник</dt><dd>Портфолио</dd></div></dl>
        ${action(busy ? "Отправляем…" : code === "pending_confirmation" ? "Проверить статус" : "Отправить в Битрикс24", "send",
          { primary: true, disabled: busy || code === "invalid_telegram" || code === "disabled" })}
      </section>${status()}`}`;
  });

  root.addEventListener("click", async (event) => {
    const name = event.target.closest("[data-action]")?.dataset.action;
    if (name === "intake") return app.view("intake", true);
    if (name === "deal") return app.view("pipeline", true);
    if (name === "result") return app.view("activity", true);
    if (name !== "send" || busy || deal) return;
    busy = true;
    code = "";
    app.view();
    try {
      const response = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData }), redirect: "error", signal,
      });
      const body = await response.json();
      if (response.status === 200 && Number.isSafeInteger(body.deal?.id) && body.deal.id > 0) {
        deal = body.deal;
        reused = body.reused;
      } else {
        code = body.code || "integration_unavailable";
      }
    } catch {
      code = "integration_unavailable";
    } finally {
      busy = false;
      if (!signal.aborted) app.view(app.screen, true);
    }
  });
}
