/* =================================================================
   LOVE STORY ♡

   ИНСТРУКЦИЯ (всё можно сделать с айфона через браузер)
   1. Telegram, @BotFather: /newbot, сохрани токен.
   2. github.com: создай ПРИВАТНЫЙ репозиторий, загрузи этот server.js.
   3. Там же создай файл package.json с одной строкой:
      {"scripts":{"start":"node server.js"},"engines":{"node":"24.x"}}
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

   КАРТА ФАЙЛА
   1. настройки и база    4. действия (вход, темы, чат, письма)
   2. коды приглашений    5. веб-сервер
   3. защита и даты       6. страница: стили, экраны, логика
   ================================================================= */

// ---------- 1. настройки и база ----------
// Love Story ♡: запуск  BOT_TOKEN=... node server.js  (Node 24+, без npm)
const http = require("node:http");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const TOKEN = process.env.BOT_TOKEN;
if (!TOKEN) throw new Error("Не задан BOT_TOKEN");
const db = new DatabaseSync(process.env.DB_PATH || "love.db");
db.exec(`
create table if not exists users(tg_id integer primary key, role text unique, name text, mode text default 'light');
create table if not exists invites(role text primary key, hash text unique, used integer default 0);
create table if not exists messages(id integer primary key autoincrement, author text, body text, created_at text);
create table if not exists letters(id integer primary key autoincrement, author text, body text, created_at text);
`);
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const hmac = (key, s) => crypto.createHmac("sha256", key).update(s).digest();

// ---------- 2. коды приглашений ----------
// коды печатаются один раз, при первом запуске
if (!db.prepare("select 1 from invites").get()) {
  for (const role of ["her", "his", "admin"]) {
    const code = crypto.randomBytes(6).toString("hex").toUpperCase();
    db.prepare("insert into invites(role,hash) values(?,?)").run(role, sha(code));
    console.log(`${role}: ${code}`);
  }
}

// ---------- 3. защита и даты ----------
function verify(initData) {
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  p.delete("hash");
  const check = [...p].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  if (hmac(hmac("WebAppData", TOKEN), check).toString("hex") !== hash) return null;
  if (Date.now() / 1000 - Number(p.get("auth_date")) > 86400) return null;
  return JSON.parse(p.get("user") || "null");
}

function isOpen(created) {
  const y = new Date(created).getUTCFullYear();
  const feb = (n) => Date.parse(`${n}-02-14T00:00:00+03:00`);
  return Date.now() >= (Date.parse(created) < feb(y) ? feb(y) : feb(y + 1));
}

// ---------- 4. действия: вход, темы, чат, письма ----------
function api({ action, initData, code, name, mode, text }) {
  const tg = verify(String(initData));
  if (!tg) return [401, { error: "Открой приложение заново из Telegram" }];
  const me = () => db.prepare("select role,name,mode from users where tg_id=?").get(tg.id);

  if (action === "activate") {
    const invite = db.prepare("select role from invites where hash=? and used=0")
      .get(sha(String(code).trim().toUpperCase()));
    if (!invite || me()) return [403, { error: "Код не подошёл" }];
    db.exec("begin");
    try {
      db.prepare("update invites set used=1 where role=?").run(invite.role);
      db.prepare("insert into users(tg_id,role,name) values(?,?,?)")
        .run(tg.id, invite.role, String(tg.first_name || "Ты").slice(0, 30));
      db.exec("commit");
    } catch (e) { db.exec("rollback"); throw e; }
    return [200, { user: me() }];
  }
  const u = me();
  if (action === "me") return [200, { user: u }];
  if (!u) return [403, { error: "Нет доступа" }];

  if (action === "save") {
    const clean = typeof name === "string" ? name.trim().slice(0, 30) : "";
    if (clean) db.prepare("update users set name=? where tg_id=?").run(clean, tg.id);
    if (mode === "light" || mode === "dark") db.prepare("update users set mode=? where tg_id=?").run(mode, tg.id);
    return [200, { user: me() }];
  }

  if (!["chat", "send", "letters", "seal"].includes(action)) return [400, { error: "Неизвестное действие" }];
  if (u.role === "admin") return [403, { error: "Нет доступа" }];
  const table = action === "chat" || action === "send" ? "messages" : "letters";
  if (action === "send" || action === "seal") {
    const body = String(text ?? "").trim();
    if (!body || body.length > 4000) return [400, { error: "От 1 до 4000 символов" }];
    db.prepare(`insert into ${table}(author,body,created_at) values(?,?,?)`)
      .run(u.role, body, new Date().toISOString());
  }
  const rows = db.prepare(`select t.*, users.name from ${table} t join users on users.role=t.author
    order by t.id desc limit 200`).all().reverse();
  const items = rows.map((m) => ({ ...m, mine: m.author === u.role,
    body: table === "letters" && !isOpen(m.created_at) ? null : m.body }));
  return [200, { items }];
}

// ---------- 5. веб-сервер ----------
http.createServer((req, res) => {
  const send = (status, type, data) => { res.writeHead(status, { "Content-Type": type + "; charset=utf-8" }); res.end(data); };
  if (req.method === "GET" && req.url.split("?")[0] === "/") return send(200, "text/html", PAGE);
  if (req.method !== "POST" || req.url !== "/api") return send(404, "text/plain", "404");
  let raw = "";
  req.setEncoding("utf8");
  req.on("data", (c) => { raw += c; if (raw.length > 20000) req.destroy(); });
  req.on("end", () => {
    let status, data;
    try { [status, data] = api(JSON.parse(raw)); }
    catch (e) { console.error(e); [status, data] = [500, { error: "Ошибка сервера" }]; }
    send(status, "application/json", JSON.stringify(data));
  });
}).listen(process.env.PORT || 3000);

// ---------- 6. страница: стили, экраны, логика ----------
const PAGE = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Love Story ♡</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<link href="https://fonts.googleapis.com/css2?family=Comfortaa:wght@700&family=Nunito:wght@500;800&display=swap" rel="stylesheet">
<style>
:root{--bg:#F7E1EB;--card:#FFFAFC;--acc:#EDC5D7;--ink:#4a2b3a}
[data-theme=her-dark]{--bg:#A77D91;--card:#BD9BAA;--acc:#936D83;--ink:#25111c}
[data-theme=his-light]{--bg:#DCEBF5;--card:#F5FAFD;--acc:#BFD8E9;--ink:#203646}
[data-theme=his-dark]{--bg:#718A9D;--card:#8FA6B7;--acc:#627F94;--ink:#081620}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--ink);font:500 16px Nunito,system-ui,sans-serif}
main{max-width:440px;margin:auto;padding:calc(24px + var(--tg-safe-area-inset-top,env(safe-area-inset-top))) 18px 120px}
h1,h2{font-family:Comfortaa,system-ui;margin:8px 0 18px}
.puff{background:var(--card);border-radius:32px;padding:24px;margin-bottom:16px;box-shadow:0 14px 28px #6b3a5226,inset 0 3px 6px #fff9,inset 0 -5px 10px #6b3a521a}
input,button{font:800 16px Nunito,system-ui;color:var(--ink);border:0;border-radius:22px;min-height:50px;padding:0 18px;width:100%;margin-top:10px}
input{background:var(--bg);box-shadow:inset 0 3px 8px #0002}
button{background:var(--acc);box-shadow:0 6px 12px #0002,inset 0 2px 4px #fff7;transition:transform .15s}
button:active{transform:scale(.96)}
nav{position:fixed;left:18px;right:18px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:400px;margin:auto;display:flex;gap:8px;padding:8px;border-radius:36px;background:var(--card);box-shadow:0 12px 30px #0003}
nav button{padding:0 4px;font-size:14px;margin:0;background:none;box-shadow:none}
nav button.on{background:var(--acc);transform:translateY(-6px);box-shadow:0 8px 14px #0002}
textarea{width:100%;border:0;border-radius:20px;padding:14px;background:var(--bg);color:var(--ink);font:500 16px Nunito,system-ui;resize:vertical}
.item{width:fit-content;max-width:85%;margin-bottom:10px;padding:12px 16px;white-space:pre-wrap;overflow-wrap:anywhere}
.item.mine{margin-left:auto;background:var(--acc)}
.item small{display:block;font-size:12px}
#envelopes .item{width:100%;max-width:100%}
</style>
</head>
<body>
<main>
  <p id="msg" role="status">Загружаю…</p>
  <section id="welcome" hidden class="puff">
    <h1>Love Story ♡</h1><p>Здесь ждут только своих.</p>
    <input id="code" placeholder="Твой личный код" autocomplete="off" autocapitalize="characters">
    <button id="go">Открыть наш мир</button>
  </section>
  <section id="home" hidden>
    <h1 id="hello"></h1>
    <div class="puff">Это ваше маленькое пространство. Уже рядом: чат и письма. Фото появятся позже.</div>
  </section>
  <section id="chat" hidden><h2>Чат</h2><div id="messages"></div></section>
  <section id="letters" hidden><h2>Письма</h2><div id="envelopes"></div></section>
  <form id="compose" class="puff" hidden><textarea id="text" maxlength="4000" rows="2"></textarea><button id="send"></button></form>
  <section id="settings" hidden>
    <h2>Настройки</h2>
    <div class="puff">Имя<input id="name" maxlength="30"><button id="saveName">Сохранить имя</button></div>
    <div class="puff">Оформление<div id="themes"></div></div>
    <div class="puff">Love Story ♡, версия 0.1. Личное приложение для двоих.</div>
  </section>
</main>
<nav hidden><button data-tab="home">Дом</button><button data-tab="chat">Чат</button><button data-tab="letters">Письма</button><button data-tab="settings">Настройки</button></nav>
<script>
const API_URL = "/api";
const tg = window.Telegram?.WebApp, $ = (id) => document.getElementById(id);
let user;
tg?.ready(); tg?.expand();

async function api(action, extra = {}) {
  const r = await fetch(API_URL, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, initData: tg?.initData, ...extra }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Что-то пошло не так");
  return j;
}
async function run(action, extra, done = "") {
  $("msg").textContent = "Секунду…";
  try { user = (await api(action, extra)).user; render(); $("msg").textContent = done; }
  catch (e) { $("msg").textContent = e.message === "Failed to fetch" ? "Нет связи с сервером" : e.message; }
}
function theme(t) { document.documentElement.dataset.theme = t; }
function tab(id) {
  for (const s of ["home", "chat", "letters", "settings"]) $(s).hidden = s !== id;
  const couple = user.role !== "admin";
  $("compose").hidden = !couple || !["chat", "letters"].includes(id);
  $("send").textContent = id === "chat" ? "Отправить" : "Запечатать письмо";
  $("text").placeholder = id === "chat" ? "Сообщение" : "Напиши то, что откроется 14 февраля";
  if (!couple) for (const box of ["messages", "envelopes"]) $(box).textContent = "В тестовом режиме личные данные пары закрыты.";
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
}
let current = "home";
function render() {
  $("welcome").hidden = !!user;
  document.querySelector("nav").hidden = !user;
  if (!user) return;
  const admin = user.role === "admin", family = user.role === "his" ? "his" : "her";
  theme(\`\${family}-\${user.mode}\`);
  $("hello").textContent = admin ? "Тестовый режим" : \`Привет, \${user.name} ♡\`;
  $("name").value = user.name;
  $("themes").replaceChildren(...(admin ? ["her", "his"] : [family]).flatMap((f) => ["light", "dark"].map((m) => {
    const b = document.createElement("button");
    b.textContent = \`\${f === "her" ? "Розовая" : "Голубая"} \${m === "light" ? "светлая" : "пастельная тёмная"}\`;
    b.onclick = () => admin ? theme(\`\${f}-\${m}\`) : run("save", { mode: m }, "Тема сохранена");
    return b;
  })));
  tab(current);
}
document.querySelectorAll("nav button").forEach((b) => b.onclick = () => { current = b.dataset.tab; $("msg").textContent = ""; $("text").value = ""; tab(current); load(); });

let busy = false;
function draw(id, items) {
  const box = $(id === "chat" ? "messages" : "envelopes"), key = JSON.stringify(items);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(...items.map((m) => {
    const d = document.createElement("div"), s = document.createElement("small");
    d.className = "puff item" + (m.mine ? " mine" : "");
    s.textContent = \`\${m.name}, \${new Date(m.created_at).toLocaleString("ru", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}\`;
    d.append(m.body ?? "💌 Запечатано. Откроется 14 февраля", s);
    return d;
  }));
  if (!items.length) box.textContent = id === "chat" ? "Напиши первое сообщение" : "Писем пока нет";
  else if (id === "chat") scrollTo(0, document.body.scrollHeight);
}
async function load(action, extra) {
  const id = current;
  if (!user || user.role === "admin" || !["chat", "letters"].includes(id)) return true;
  try { draw(id, (await api(action || id, extra)).items); return true; }
  catch (e) { $("msg").textContent = "Не получилось: " + e.message; return false; }
}
$("compose").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("text").value.trim(), letter = current === "letters";
  if (!text || busy) return;
  if (letter && !confirm("Запечатать? Изменить или удалить будет нельзя.")) return;
  busy = true;
  if (await load(letter ? "seal" : "send", { text })) { $("text").value = ""; $("msg").textContent = ""; }
  busy = false;
};
setInterval(() => { if (current === "chat" && !document.hidden) load(); }, 3000);
$("go").onclick = () => run("activate", { code: $("code").value });
$("saveName").onclick = () => run("save", { name: $("name").value }, "Имя сохранено");
run("me");
</script>
</body>
</html>
`;
