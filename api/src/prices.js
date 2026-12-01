// Цены Wildberries: живой запрос по артикулу и ежедневный снимок для истории.
// Используется публичная карточка товара (те же данные видит любой покупатель).
const today = () => new Date().toISOString().slice(0, 10);

export async function fetchWb(articles) {
  const ids = articles.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
  if (!ids.length) return [];
  // Wildberries периодически меняет версию API карточек — пробуем новую, потом старую
  const query = `appType=1&curr=rub&dest=-1257786&spp=30&hide_dtype=13&lang=ru&nm=${ids.join(";")}`;
  let response, lastError = "";
  for (const version of ["v4", "v2"]) {
    response = await fetch(`https://card.wb.ru/cards/${version}/detail?${query}`, {
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
        accept: "application/json", origin: "https://www.wildberries.ru", referer: "https://www.wildberries.ru/" },
      cf: { cacheTtl: 300 }
    }).catch((error) => ({ ok: false, status: 0, statusText: error.message }));
    if (response.ok) break;
    lastError = `wb ${version} ${response.status} ${response.statusText || ""}`.trim();
  }
  if (!response.ok) throw new Error(lastError);
  const data = await response.json();
  const products = data?.data?.products || data?.products || [];
  if (!products.length) throw new Error("wb: пустой ответ");
  return products.map((p) => {
    const size = (p.sizes || []).find((s) => s.price) || {};
    const kop = size.price?.product ?? size.price?.total ?? p.salePriceU ?? 0;
    return {
      nm: p.id, name: p.name, brand: p.brand || "", price: Math.round(kop / 100),
      qty: p.totalQuantity ?? (p.sizes || []).reduce((sum, s) => sum + (s.stocks || []).reduce((a, x) => a + (x.qty || 0), 0), 0),
      rating: p.reviewRating ?? p.rating ?? null, feedbacks: p.feedbacks ?? null,
      url: `https://www.wildberries.ru/catalog/${p.id}/detail.aspx`
    };
  });
}

export async function snapshot(env) {
  const articles = String(env.WB_ARTICLES || "").split(/[,\s]+/).filter(Boolean);
  if (!articles.length) return;
  const items = await fetchWb(articles);
  const day = today();
  const priced = items.filter((i) => i.price > 0);
  if (!priced.length) return;
  await env.DB.batch(priced.map((i) => env.DB.prepare(`INSERT OR REPLACE INTO prices (nm, day, name, brand, price, qty, rating, feedbacks)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(i.nm, day, i.name, i.brand, i.price, i.qty, i.rating, i.feedbacks)));
}

// Для портфолио: товары из списка с ценой сейчас и вчера/ранее, плюс проверка любого артикула
export async function prices(url, env) {
  const nm = url.searchParams.get("nm");
  if (nm) {
    const [item] = await fetchWb([nm]);
    if (!item) return { items: [], error: "Товар не найден" };
    const history = await env.DB.prepare("SELECT day, price FROM prices WHERE nm = ? ORDER BY day DESC LIMIT 30").bind(item.nm).all();
    return { items: [{ ...item, history: history.results }] };
  }
  const articles = String(env.WB_ARTICLES || "").split(/[,\s]+/).filter(Boolean);
  if (!articles.length) return { items: [] };
  const live = await fetchWb(articles);
  // первый запрос за день сразу сохраняет снимок — история начинается в день подключения, а не со следующего утра
  const day = today();
  const saved = await env.DB.prepare("SELECT COUNT(*) AS n FROM prices WHERE day = ?").bind(day).first();
  const priced = live.filter((i) => i.price > 0);
  if (!saved?.n && priced.length) {
    await env.DB.batch(priced.map((i) => env.DB.prepare(`INSERT OR IGNORE INTO prices (nm, day, name, brand, price, qty, rating, feedbacks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(i.nm, day, i.name, i.brand, i.price, i.qty, i.rating, i.feedbacks)));
  }
  const rows = await env.DB.prepare(`SELECT nm, day, price FROM prices WHERE nm IN (${articles.map(() => "?").join(",")}) ORDER BY day DESC`)
    .bind(...articles.map(Number)).all();
  return {
    checked: new Date().toISOString(),
    items: live.map((i) => {
      const history = rows.results.filter((r) => r.nm === i.nm).slice(0, 30);
      const previous = history.find((h) => h.day !== today() && h.price > 0) || null;
      return { ...i, previous: i.price > 0 ? previous?.price ?? null : null, previousDay: previous?.day ?? null, history };
    })
  };
}
