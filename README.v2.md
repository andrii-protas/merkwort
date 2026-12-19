# Merkwort v2

Ветка `v2`: новая версия по документу «Merkwort: архитектура системы». v1 (корень репозитория) продолжает работать.

| Папка | Что это |
|---|---|
| `packages/core` | ядро на чистом TypeScript: события, внимание, синхронизация, перенос v1. Тесты: `pnpm test` |
| `apps/web` | PWA на React + Vite: вход (код + passkey), журнал в IndexedDB, синхронизация |
| `supabase/` | миграции (схема, RLS) и `seed.sql` из `deck.js` |
| `scripts/import-deck.mjs` | `deck.js` → `deck.json` + `seed.sql` с устойчивыми UUID |
| `docs/adr/` | почему выбрано именно так |
| `docs/SETUP.md` | что сделать в аккаунтах Supabase, Cloudflare и GitHub |
