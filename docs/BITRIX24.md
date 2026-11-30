# Тестовый Битрикс24 для демо CRM

Карточка `crm-integration` использует учебный режим, пока её поле `demo.liveApiUrl` пустое. После подключения Worker живой сценарий запускается внутри Mini App в Telegram. В обычном браузере работает учебная версия.

## Подключение

1. На отдельном тестовом портале Битрикс24 создайте воронку и входящий вебхук с правами чтения и создания сделок. Узнайте ID воронки и ID её стартового этапа. [Документация по сделкам](https://apidocs.bitrix24.com/api-reference/crm/deals/) · [Документация по вебхукам](https://apidocs.bitrix24.com/local-integrations/local-webhooks.html)
2. В папке `bot` создайте базу командой `npx wrangler d1 create portfolio-crm-demo`. Дополните `[vars]` в `bot/wrangler.toml` значениями `BITRIX_CATEGORY_ID` и `BITRIX_STAGE_ID` из тестовой воронки. Добавьте конфигурацию D1, указав полученный ID базы.

   ```toml
   [[d1_databases]]
   binding = "CRM_DEMO_DB"
   database_name = "portfolio-crm-demo"
   database_id = "<ID базы>"
   ```

3. Примените миграцию командой `npx wrangler d1 migrations apply CRM_DEMO_DB --remote`. Добавьте базовый URL входящего вебхука до имени метода через `npx wrangler secret put BITRIX_WEBHOOK_URL`. Worker использует существующий секрет `BOT_TOKEN` бота, открывающего Mini App, для проверки подписи Telegram.
4. Опубликуйте Worker командой `npx wrangler deploy`. В `portfolio.json` у карточки `crm-integration` укажите HTTPS-адрес Worker с путём `/api/demo/crm` в поле `demo.liveApiUrl`. Адрес портфолио в `APP_URL` задаёт разрешённый источник браузерных запросов.
5. Откройте Mini App из Telegram и отправьте учебную заявку. Номер, показанный в карточке, должен совпасть с номером сделки в тестовой воронке. Повторный запуск с того же аккаунта в тот же день по UTC должен показать ту же сделку.

Worker отправляет только подготовленные данные. При неопределённом ответе повторная проверка ищет заявку по внешнему идентификатору. Статус «Битрикс24 ещё не подтвердил сделку» сохраняется, пока CRM не вернёт сделку или пока не будет установлено, что заявка отклонена.
