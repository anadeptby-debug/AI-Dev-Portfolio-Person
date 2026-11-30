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

async function complete(env, system, user, schema, name) {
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
  if (!response.ok) throw new Error(`openrouter ${response.status}`);
  const data = await response.json();
  return JSON.parse(data.choices[0].message.content);
}

const clean = (text, max = 400) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export async function ask(body, env) {
  if (!env.OPENROUTER_API_KEY) throw new Error("no key");
  const question = clean(body.question);
  if (!question) throw new Error("empty");
  if (body.demo === "clinic") {
    const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: clean(m.content) })).filter((m) => m.content);
    const result = await complete(env, CLINIC_PROMPT, [...history, { role: "user", content: question }], CLINIC_SCHEMA, "clinic_answer");
    result.sources = [...new Set(result.sources)].filter((i) => Number.isInteger(i) && i >= 0 && i < clinic.length);
    if (result.intent === "handoff") result.sources = [];
    result.answer = clean(result.answer, 600);
    return result;
  }
  if (body.demo === "1c") {
    return complete(env, ONEC_PROMPT, [{ role: "user", content: question }], ONEC_SCHEMA, "onec_query");
  }
  throw new Error("unknown demo");
}
