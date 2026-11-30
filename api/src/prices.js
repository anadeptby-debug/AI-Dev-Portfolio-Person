// Цены Wildberries: живой запрос по артикулу и ежедневный снимок для истории.
// Используется публичная карточка товара (те же данные видит любой покупатель).
const today = () => new Date().toISOString().slice(0, 10);

export async function fetchWb(articles) {
  const ids = articles.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 20);
  if (!ids.length) return [];
  const url = `https://card.wb.ru/cards/v2/detail?appType=1&curr=rub&dest=-1257786&spp=30&nm=${ids.join(";")}`;
  const response = await fetch(url, { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" }, cf: { cacheTtl: 300 } });
  if (!response.ok) throw new Error(`wb ${response.status}`);
  const data = await response.json();
  const products = data?.data?.products || data?.products || [];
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
  await env.DB.batch(items.map((i) => env.DB.prepare(`INSERT OR REPLACE INTO prices (nm, day, name, brand, price, qty, rating, feedbacks)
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
  const rows = await env.DB.prepare(`SELECT nm, day, price FROM prices WHERE nm IN (${articles.map(() => "?").join(",")}) ORDER BY day DESC`)
    .bind(...articles.map(Number)).all();
  return {
    checked: new Date().toISOString(),
    items: live.map((i) => {
      const history = rows.results.filter((r) => r.nm === i.nm).slice(0, 30);
      const previous = history.find((h) => h.day !== today()) || null;
      return { ...i, previous: previous?.price ?? null, previousDay: previous?.day ?? null, history };
    })
  };
}
