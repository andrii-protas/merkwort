# 0003. Вход: код из письма + passkey, а не ссылка из письма

Дата: 2026-12-19 · Статус: принято

## Контекст
Документ предлагает Supabase Auth: ссылка на почту и passkey.

## Решение
Первый вход по 6-значному коду из письма (`signInWithOtp` + `verifyOtp`), затем «Passkey hinzufügen». Дальше вход по Face ID (`signInWithPasskey`, Supabase Passkeys, сейчас beta, включается `experimental.passkey`).

## Почему
На iOS ссылка из письма открывается в Safari, а не в установленной PWA: у них разное хранилище, и сессия до PWA не доходит. Код вводится прямо в приложении.

## Важно
- Relying Party ID в продакшне: `protas.me`, origin `https://merkwort.protas.me`. Менять потом нельзя: старые passkey перестанут работать.
- В шаблоне письма Supabase (Authentication → Email Templates → Magic Link) должен быть `{{ .Token }}`.
- Passkeys в Supabase пока beta: если сломается, вход по коду остаётся рабочим.
