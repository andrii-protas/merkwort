# Merkwort v2: запуск этапа «Фундамент»

Код этапа 1 готов в ветке `v2`. Остались шаги, которые можно сделать только в твоих аккаунтах. Примерно 30–40 минут.

## 1. Supabase (база, вход) ☁️
1. supabase.com → New project → имя `merkwort`, регион **Frankfurt (eu-central-1)**, тариф Free (на Pro переходим на этапе 4).
2. Settings → API: скопируй **Project URL** и **anon public key**. Settings → General: **Project ref**.
3. Authentication → Sign In / Providers → Email: включено, «Confirm email» включено.
4. Authentication → Email Templates → **Magic Link**: замени текст на
   `Dein Merkwort-Code: {{ .Token }}` (иначе придёт ссылка, а не код).
5. Authentication → URL Configuration: Site URL `https://merkwort.protas.me`.
6. Authentication → Passkeys: включить; Display Name `Merkwort`, **RP ID `protas.me`**, Origins `https://merkwort.protas.me`. RP ID потом не меняется.
7. Account → Access Tokens → создай токен для GitHub Actions.

## 2. Cloudflare (хостинг PWA) 🌐
1. dash.cloudflare.com → Workers & Pages → Create → Pages → Direct Upload → имя проекта **`merkwort`** (можно загрузить пустую папку, дальше деплоит GitHub).
2. Custom domains → `merkwort.protas.me`. Если домен `protas.me` не в Cloudflare, добавь у регистратора CNAME `merkwort` → `merkwort.pages.dev`.
3. My Profile → API Tokens → шаблон «Edit Cloudflare Workers» (или Pages: Edit). Скопируй Account ID.

## 3. GitHub: секреты и переменные 🔑
Repo → Settings → Secrets and variables → Actions.
- **Secrets**: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`.
- **Variables**: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_PROJECT_REF`.

Anon key не секрет: данные защищены Row Level Security. Ключ `service_role` никогда не клади в PWA или в переменные.

## 4. Запуск
Actions → **Deploy** → Run workflow (ветка `v2`). Он применит миграции, загрузит 203 слова и выложит PWA.

## ✅ Проверка этапа 1
- `https://merkwort.protas.me` открывается на iPad и iPhone, «На экран Домой».
- Вход по коду из письма → «Passkey hinzufügen» → выйти → «Mit Passkey anmelden» по Face ID.
- «Test-Ereignis» на iPhone в авиарежиме → включить сеть → событие видно на iPad после «Jetzt synchronisieren».

## Приватный репозиторий 🔒
Сделай репозиторий приватным **только после** того, как Cloudflare заработал: на бесплатном GitHub приватный репозиторий отключает GitHub Pages, и старая версия перестанет открываться.

## Локальная разработка 💻
```
pnpm install
pnpm test               # ядро: журнал, синхронизация, внимание, импорт
npx supabase start      # локальный Supabase в Docker
cp apps/web/.env.example apps/web/.env.local   # вставь anon key из вывода supabase start
pnpm dev                # http://localhost:5173
pnpm import-deck        # после изменения deck.js: обновить deck.json и seed.sql
```
