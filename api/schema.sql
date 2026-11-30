-- Схема базы D1. Применить: npx wrangler d1 execute portfolio-api --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS subs (
  user_id INTEGER PRIMARY KEY,
  chat_id INTEGER NOT NULL,
  plan TEXT NOT NULL,
  until INTEGER NOT NULL,          -- unix-время окончания доступа
  charge_id TEXT,                  -- telegram_payment_charge_id последней оплаты (для возврата)
  amount INTEGER DEFAULT 0,
  reminded INTEGER DEFAULT 0,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  plan TEXT NOT NULL,
  amount INTEGER NOT NULL,
  charge_id TEXT NOT NULL,
  refunded INTEGER DEFAULT 0,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  chat_id INTEGER NOT NULL,
  name TEXT,
  service TEXT NOT NULL,
  master TEXT NOT NULL,
  day TEXT NOT NULL,               -- YYYY-MM-DD по Москве
  hour INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked',   -- booked | confirmed | cancelled
  remind_at INTEGER,
  created INTEGER NOT NULL
);
-- один мастер — одна запись на час (отменённые не мешают)
CREATE UNIQUE INDEX IF NOT EXISTS bookings_slot ON bookings(master, day, hour) WHERE status != 'cancelled';
CREATE TABLE IF NOT EXISTS hits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS prices (
  nm INTEGER NOT NULL, day TEXT NOT NULL, name TEXT, brand TEXT, price INTEGER, qty INTEGER, rating REAL, feedbacks INTEGER,
  PRIMARY KEY (nm, day)
);
-- бот портфолио: какое пересланное владельцу сообщение от какого клиента (чтобы ответ ушёл клиенту)
CREATE TABLE IF NOT EXISTS relay (owner_msg_id INTEGER PRIMARY KEY, client_chat_id INTEGER NOT NULL, at INTEGER NOT NULL);
