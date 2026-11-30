// ИИ для демо: ассистент клиники (ответ только по документам) и помощник для 1С
// (модель понимает вопрос и выбирает запрос, а цифры считает код — так они не выдумываются).
import { clinic, clients, months, stock } from "./data.js";

const CLINIC_SCHEMA = {
  type: "object", additionalProperties: false, required: ["answer", "sources", "intent"],
  properties: {
    answer: { type: "string", description: "Ответ пациенту, 1–3 предложения" },
    sources: { type: "array", items: { type: "integer" }, description: "Номера документов, на которых основан ответ" },
    intent: { type: "string", enum: ["answer", "booking", "handoff"] }
  }
};
const CLINIC_PROMPT = `Ты — ассистент стоматологической клиники «Улыбка» в чате с пациентом. Отвечай по-русски, коротко и тепло, 1–3 предложения.
Правила:
- Отвечай ТОЛЬКО по документам ниже. Не придумывай цены, услуги, врачей и правила, которых там нет.
- В sources укажи номера документов, из которых взят ответ.
- Если ответа в документах нет — честно скажи, что такой информации нет, и предложи передать вопрос администратору; intent = "handoff", sources = [].
- Если пациент хочет записаться или спрашивает про свободное время — кратко ответь и intent = "booking".
- На вопросы о симптомах и диагнозах не ставь диагноз: посоветуй прийти на осмотр, intent = "booking".
- На вопросы не о клинике вежливо скажи, что помогаешь только с вопросами о клинике, intent = "answer", sources = [].
Документы:
${clinic.map((d, i) => `[${i}] ${d.title}: ${d.text}`).join("\n")}`;

const ONEC_SCHEMA = {
  type: "object", additionalProperties: false, required: ["kind", "client", "months", "sku", "reply"],
  properties: {
    kind: { type: "string", enum: ["sales", "top_clients", "stock", "unknown"] },
    client: { type: "string", enum: [...clients, ""], description: "Пусто — все контрагенты" },
    months: { type: "array", items: { type: "string", enum: months.map((m) => m.id) }, description: "Пусто — все месяцы" },
    sku: { type: "string", enum: [...stock.map((s) => s.sku), ""], description: "Пусто — все товары" },
    reply: { type: "string", description: "Для unknown — что можно спросить; иначе короткое пояснение запроса" }
  }
};
const ONEC_PROMPT = `Ты переводишь вопрос руководителя к учётной базе 1С в запрос. Сам ничего не считаешь.
Данные: отгрузки по контрагентам ${clients.join(", ")} за месяцы ${months.map((m) => `${m.label} (${m.id})`).join(", ")} 2026 года; остатки товаров ${stock.map((s) => `${s.name} (${s.sku})`).join(", ")}.
Виды запросов:
- sales — сумма и документы отгрузок; client — один контрагент или пусто (все); months — список месяцев (несколько — для сравнения) или пусто (все).
- top_clients — кто больше всех купил; months — период или пусто.
- stock — остатки; sku — товар или пусто (все товары).
- unknown — если вопрос не про эти данные или период вне сентября–ноября 2026; в reply подскажи, что можно спросить.`;

// Две модели на выбор: бесплатный Workers AI в самом Cloudflare (AI_PROVIDER = "workers")
// или Claude через OpenRouter. Если первая не ответила, пробуем вторую, если она настроена.
async function complete(env, system, user, schema, name) {
  const order = (env.AI_PROVIDER || "workers") === "openrouter" ? ["openrouter", "workers"] : ["workers", "openrouter"];
  const errors = [];
  for (const provider of order) {
    if (provider === "workers" && !env.AI) { errors.push("workers: нет привязки AI"); continue; }
    if (provider === "openrouter" && !env.OPENROUTER_API_KEY) { errors.push("openrouter: нет ключа"); continue; }
    try {
      return provider === "workers" ? await viaWorkers(env, system, user, schema) : await viaOpenRouter(env, system, user, schema, name);
    } catch (error) { errors.push(`${provider}: ${error.message}`); }
  }
  throw new Error(errors.join("; "));
}

const format = (schema) => `\n\nОтветь ОДНИМ JSON-объектом без пояснений и без markdown. Поля: ${Object.entries(schema.properties)
  .map(([k, v]) => `${k} (${v.enum ? "одно из: " + v.enum.map((x) => JSON.stringify(x)).join(", ") : v.type}${v.description ? "; " + v.description : ""})`).join("; ")}.`;

function parseJson(raw) {
  if (raw && typeof raw === "object") return raw;
  const text = String(raw ?? "");
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("ответ не JSON");
  return JSON.parse(text.slice(start, end + 1));
}

async function viaWorkers(env, system, user, schema) {
  const result = await env.AI.run(env.WORKERS_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
    messages: [{ role: "system", content: system + format(schema) }, ...user],
    response_format: { type: "json_schema", json_schema: schema },
    max_tokens: 500, temperature: 0.2
  });
  return parseJson(result?.response ?? result);
}

async function viaOpenRouter(env, system, user, schema, name) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "content-type": "application/json", "x-title": "portfolio-demo" },
    body: JSON.stringify({
      model: env.AI_MODEL, max_tokens: 400, temperature: 0.2,
      messages: [{ role: "system", content: system }, ...user],
      response_format: { type: "json_schema", json_schema: { name, strict: true, schema } },
      provider: { require_parameters: true }
    })
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${(await response.text()).slice(0, 120)}`);
  const data = await response.json();
  return parseJson(data.choices?.[0]?.message?.content);
}

const clean = (text, max = 400) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export async function ask(body, env) {
  const question = clean(body.question);
  if (!question) throw new Error("empty");
  if (body.demo === "clinic") {
    const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: clean(m.content) })).filter((m) => m.content);
    const result = await complete(env, CLINIC_PROMPT, [...history, { role: "user", content: question }], CLINIC_SCHEMA, "clinic_answer");
    if (!["answer", "booking", "handoff"].includes(result.intent)) result.intent = "answer";
    result.sources = [...new Set((Array.isArray(result.sources) ? result.sources : []).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < clinic.length);
    if (result.intent === "handoff") result.sources = [];
    result.answer = clean(result.answer, 600);
    if (!result.answer) throw new Error("пустой ответ модели");
    return { answer: result.answer, sources: result.sources, intent: result.intent };
  }
  if (body.demo === "1c") {
    const q = await complete(env, ONEC_PROMPT, [{ role: "user", content: question }], ONEC_SCHEMA, "onec_query");
    // модель могла вернуть лишнее — оставляем только допустимые значения
    return {
      kind: ["sales", "top_clients", "stock", "unknown"].includes(q.kind) ? q.kind : "unknown",
      client: clients.includes(q.client) ? q.client : "",
      months: (Array.isArray(q.months) ? q.months : []).map(String).filter((m) => months.some((x) => x.id === m)),
      sku: stock.some((x) => x.sku === q.sku) ? q.sku : "",
      reply: clean(q.reply, 300)
    };
  }
  throw new Error("unknown demo");
}
