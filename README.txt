ИНСТРУКЦИЯ (всё можно сделать с айфона через браузер)
1. Telegram, @BotFather: /newbot, сохрани токен.
2. github.com: создай ПРИВАТНЫЙ репозиторий, распакуй zip и загрузи все файлы.
3. package.json уже лежит в архиве, тоже загрузи его.
4. railway.com: New Project, Deploy from GitHub repo.
5. Добавь к сервису Volume, Mount Path: /data
6. Variables: BOT_TOKEN = токен, DB_PATH = /data/love.db
7. Settings, Networking: Generate Domain.
8. @BotFather: /mybots, Bot Settings, Menu Button, вставь ссылку.
9. Deploy Logs: там коды her, his, admin. Сохрани сразу,
   они показываются один раз.
10. Открой бота, нажми кнопку меню, введи свой код.

ПРОВЕРКА: войти с двух телефонов, отправить сообщение,
запечатать письмо, закрыть и открыть заново (без кода).

ЕСЛИ ОШИБКА
- require / Can't find variable: файл запущен не в Node
  (например в Scriptable).
- permission denied на /data: Variables, RAILWAY_RUN_UID = 0
- "Открой приложение заново": открывай из бота, проверь токен.

