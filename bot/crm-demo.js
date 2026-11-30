const encoder = new TextEncoder();
const signedUserLifetime = 60 * 60;
const fields = {
  title: "[ДЕМО] Рассчитать кухню",
  opportunity: 145000,
  currencyId: "RUB",
  comments: "Учебная заявка из портфолио. Клиент: Анна Соколова (вымышленный контакт).",
  utmSource: "portfolio",
  utmMedium: "demo",
  utmCampaign: "crm-integration"
};

const hmacKey = (bytes) => crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const hex = (bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

async function telegramUser(initData, token) {
  if (typeof initData !== "string" || !initData.length || initData.length > 8192) return null;
  const query = new URLSearchParams(initData);
  if (new Set(query.keys()).size !== Array.from(query.keys()).length) return null;
  const signature = query.get("hash");
  const authDate = Number(query.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!/^[a-f0-9]{64}$/i.test(signature || "") || !Number.isInteger(authDate) ||
    authDate > now + 60 || now - authDate > signedUserLifetime) return null;
  query.delete("hash");
  query.sort();
  const check = Array.from(query, ([key, value]) => key + "=" + value).join("\n");
  const secret = await crypto.subtle.sign("HMAC", await hmacKey(encoder.encode("WebAppData")), encoder.encode(token));
  const bytes = Uint8Array.from(signature.match(/../g), (chunk) => parseInt(chunk, 16));
  if (!await crypto.subtle.verify("HMAC", await hmacKey(secret), bytes, encoder.encode(check))) return null;
  try {
    const { id } = JSON.parse(query.get("user"));
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function webhookConfig(env) {
  const { BITRIX_WEBHOOK_URL, BITRIX_CATEGORY_ID, BITRIX_STAGE_ID, BOT_TOKEN, CRM_DEMO_DB } = env;
  if (!BITRIX_WEBHOOK_URL || !/^\d+$/.test(BITRIX_CATEGORY_ID ?? "") || !BITRIX_STAGE_ID ||
    !BOT_TOKEN || !CRM_DEMO_DB) return null;
  try {
    const url = new URL(BITRIX_WEBHOOK_URL);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      !/^\/rest\/\d+\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname)) return null;
    return { base: url.href.replace(/\/?$/, "/"), categoryId: Number(BITRIX_CATEGORY_ID), stageId: BITRIX_STAGE_ID };
  } catch {
    return null;
  }
}

async function bitrix(config, method, payload) {
  try {
    const response = await fetch(config.base + method, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    const data = await response.json();
    if (response.status < 500 && data.error) return { rejected: true };
    return response.ok ? data.result : null;
  } catch {
    return null;
  }
}

const validId = (id) => (typeof id === "number" || (typeof id === "string" && /^\d+$/.test(id))) &&
  Number.isSafeInteger(Number(id)) && Number(id) > 0;
const actualStage = (item) => typeof item.stageId === "string" && item.stageId ? item.stageId : null;
const load = (db, key) => db.prepare("SELECT deal_id, stage_id FROM crm_demo_deals WHERE request_key = ?").bind(key).first();
const record = (db, key, dealId, stageId) => db.prepare(
  "UPDATE crm_demo_deals SET deal_id = ?, stage_id = ? WHERE request_key = ?"
).bind(dealId, stageId, key).run();

async function createOrRead(env, config, userId) {
  const day = new Date().toISOString().slice(0, 10);
  const key = hex(await crypto.subtle.sign("HMAC", await hmacKey(encoder.encode(env.BOT_TOKEN)),
    encoder.encode("portfolio-crm-demo:" + day + ":" + userId)));
  const db = env.CRM_DEMO_DB;
  const reference = { originatorId: "portfolio-crm-demo", originId: key };
  const success = (id, stageId, reused) => ({ status: 200, payload: {
    deal: { id: Number(id), title: fields.title, stageId, categoryId: config.categoryId,
      amount: fields.opportunity, currency: fields.currencyId,
      utm: [fields.utmSource, fields.utmMedium, fields.utmCampaign].join(" / ") },
    reused,
  } });
  const claim = await db.prepare(
    "INSERT INTO crm_demo_deals (request_key) VALUES (?) ON CONFLICT DO NOTHING RETURNING request_key"
  ).bind(key).first();
  if (claim) {
    const result = await bitrix(config, "crm.item.add", {
      entityTypeId: 2, fields: { ...fields, ...reference, categoryId: config.categoryId, stageId: config.stageId },
    });
    if (validId(result?.item?.id)) {
      const stageId = actualStage(result.item);
      await record(db, key, Number(result.item.id), stageId);
      return success(result.item.id, stageId, false);
    }
    if (result?.rejected) {
      await db.prepare("DELETE FROM crm_demo_deals WHERE request_key = ? AND deal_id IS NULL").bind(key).run();
      return { status: 502, payload: { code: "bitrix_rejected" } };
    }
  }

  const existing = await load(db, key);
  if (existing?.deal_id) return success(existing.deal_id, existing.stage_id, true);
  // Если CRM могла создать сделку до обрыва ответа, ищем её по внешнему идентификатору.
  const results = await bitrix(config, "crm.item.list", {
    entityTypeId: 2, filter: { "=originatorId": reference.originatorId, "=originId": reference.originId },
    select: ["id", "stageId", "categoryId", "originatorId", "originId"],
  });
  const deal = results?.items?.find((item) => item.originId === reference.originId &&
    item.originatorId === reference.originatorId && Number(item.categoryId) === config.categoryId && validId(item.id));
  if (deal) {
    const stageId = actualStage(deal);
    await record(db, key, Number(deal.id), stageId);
    return success(deal.id, stageId, true);
  }
  return { status: 202, payload: { code: "pending_confirmation" } };
}

export async function handleCrmDemo(request, env) {
  let origin;
  try { origin = new URL(env.APP_URL).origin; } catch {}
  const headers = { "Cache-Control": "no-store", Vary: "Origin" };
  const respond = (status, payload) => Response.json(payload, { status, headers });
  if (!origin || request.headers.get("Origin") !== origin) return respond(403, { code: "origin" });
  headers["Access-Control-Allow-Origin"] = origin;
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      ...headers, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type",
    } });
  }
  if (request.method !== "POST") return respond(405, { code: "method" });
  const config = webhookConfig(env);
  if (!config) return respond(503, { code: "disabled" });

  let initData;
  try {
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return respond(400, { code: "body" });
    const reader = request.body?.getReader();
    if (!reader) return respond(400, { code: "body" });
    let body = "", size = 0;
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 10_000) {
        await reader.cancel();
        return respond(413, { code: "body" });
      }
      body += decoder.decode(value, { stream: true });
    }
    ({ initData } = JSON.parse(body + decoder.decode()));
  } catch {
    return respond(400, { code: "body" });
  }
  const user = await telegramUser(initData, env.BOT_TOKEN);
  if (!user) return respond(401, { code: "invalid_telegram" });
  try {
    const result = await createOrRead(env, config, user);
    return respond(result.status, result.payload);
  } catch {
    return respond(503, { code: "integration_unavailable" });
  }
}
