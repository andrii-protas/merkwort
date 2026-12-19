-- Merkwort v2: первая схема.
-- Три группы: контент (общий), обучение (личное, с user_id), производные (пересчитываются из events).
-- Схема меняется только новыми файлами миграций, никогда руками в консоли.

create extension if not exists pgcrypto;

-- ───────── контент ─────────
create table public.families (
  id          uuid primary key default gen_random_uuid(),
  lang        text not null default 'de',
  root        text not null,
  description text,
  unique (lang, root)
);

create table public.lexemes (
  id          uuid primary key,                 -- UUIDv5 от ключа, одинаковый на клиенте и сервере
  key         text not null unique,             -- 'de|die Bewerbung'
  lang        text not null default 'de',
  lemma       text not null,
  pos         text not null check (pos in ('noun','verb','adj','expr')),
  gender      text check (gender in ('der','die','das')),
  forms       jsonb not null default '{}'::jsonb,  -- {plural, praeteritum, perfekt, rektion ...}
  cefr        text check (cefr in ('A1','A2','B1','B2','C1','C2')),
  freq_rank   int,
  family_id   uuid references public.families(id),
  created_at  timestamptz not null default now()
);

create table public.senses (
  id               uuid primary key,            -- UUIDv5 от 'de|die Bewerbung#0'
  key              text not null unique,
  lexeme_id        uuid not null references public.lexemes(id) on delete cascade,
  idx              int not null default 0,
  translation      text not null,
  translation_lang text not null default 'ru',
  definition_de    text,
  topic            text,                         -- темы из старой колоды: A, I, M ...
  grammar          text,
  legacy_id        text unique,                  -- 'b:die Bewerbung' из Merkwort v1
  created_at       timestamptz not null default now()
);
create index on public.senses (lexeme_id);

create table public.assets (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('audio','image','video')),
  storage_key text not null unique,
  provider    text,
  voice       text,
  text_hash   text,
  created_at  timestamptz not null default now(),
  unique (kind, provider, voice, text_hash)
);

create table public.examples (
  id             uuid primary key default gen_random_uuid(),
  sense_id       uuid not null references public.senses(id) on delete cascade,
  text           text not null,
  translation    text,
  source         text not null default 'manual',
  audio_asset_id uuid references public.assets(id),
  created_at     timestamptz not null default now()
);
create index on public.examples (sense_id);

create table public.mnemonics (
  id         uuid primary key default gen_random_uuid(),
  sense_id   uuid not null references public.senses(id) on delete cascade,
  text       text not null,
  kind       text not null default 'keyword',
  created_at timestamptz not null default now()
);

create table public.content_versions (
  id           uuid primary key default gen_random_uuid(),
  entity       text not null,                    -- 'example' | 'mnemonic' | 'sense'
  entity_id    uuid not null,
  created_by   text not null,                    -- 'claude-haiku-…' | 'andrey'
  prompt       text,
  review_state text not null default 'generated' check (review_state in ('generated','approved','rejected')),
  created_at   timestamptz not null default now()
);

-- ───────── обучение ─────────
create table public.profiles (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  native_lang   text not null default 'ru',
  learn_lang    text not null default 'de',
  timezone      text not null default 'Europe/Berlin',
  new_per_day   int  not null default 10,
  created_at    timestamptz not null default now()
);

create table public.devices (
  id         uuid primary key,                   -- создаётся на устройстве
  user_id    uuid not null references auth.users(id) on delete cascade,
  label      text,
  created_at timestamptz not null default now()
);

create table public.user_items (
  user_id    uuid not null references auth.users(id) on delete cascade,
  sense_id   uuid not null references public.senses(id) on delete cascade,
  origin     text not null default 'bank' check (origin in ('bank','own','legacy')),
  added_at   timestamptz not null default now(),
  primary key (user_id, sense_id)
);

-- Журнал: только добавление. Источник правды для FSRS, KPI и экспериментов.
create table public.events (
  id            uuid primary key,                -- UUID с устройства → повторная отправка не дублирует
  user_id       uuid not null references auth.users(id) on delete cascade,
  device_id     uuid not null,
  type          text not null,                   -- card_shown | reveal | review | interaction | attention | session | undo | test_answer | lesson_step | item_added
  sense_id      uuid references public.senses(id),
  lesson_id     uuid,
  direction     text check (direction in ('de_ru','ru_de','type')),
  rating        smallint check (rating between 1 and 4),
  correct       boolean,
  ms_answer     int,                             -- сырое время от показа до ответа
  ms_active     int,                             -- без времени вне приложения и простоя: его берёт модель
  interruptions smallint,                        -- сколько раз отвлекался на этой карточке
  ts_device     timestamptz not null,            -- для FSRS
  ts_server     timestamptz not null default now(), -- для порядка и отладки
  tz_offset_min smallint,
  app_version   text not null,
  arms          jsonb,                           -- {experiment_id: arm}
  payload       jsonb not null default '{}'::jsonb,
  seq           bigint generated always as identity -- курсор для /sync/pull
);
create index on public.events (user_id, seq);
create index on public.events (user_id, sense_id, ts_device);

create table public.lessons (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  day            date not null,
  steps          jsonb not null,
  format_version int  not null default 1,
  created_at     timestamptz not null default now(),
  unique (user_id, day)
);

create table public.experiments (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  hypothesis  text not null,
  metric      text not null default 'delayed_test_accuracy',
  min_sample  int  not null default 250,
  started_at  date,
  ended_at    date,
  decision    text
);

create table public.experiment_arms (
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  arm           text not null,
  params        jsonb not null default '{}'::jsonb,
  primary key (experiment_id, arm)
);

create table public.assignments (
  user_id       uuid not null references auth.users(id) on delete cascade,
  sense_id      uuid not null references public.senses(id) on delete cascade,
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  arm           text not null,
  assigned_at   timestamptz not null default now(),
  primary key (user_id, sense_id, experiment_id)
);

create table public.config (
  key        text primary key,
  value      jsonb not null,
  changed_by text not null,
  changed_at timestamptz not null default now()
);

-- ───────── производные (можно удалить и пересчитать из events) ─────────
create table public.card_state (
  user_id    uuid not null references auth.users(id) on delete cascade,
  sense_id   uuid not null references public.senses(id) on delete cascade,
  direction  text not null,
  stability  real,
  difficulty real,
  due        timestamptz,
  reps       int not null default 0,
  lapses     int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, sense_id, direction)
);

create table public.kpi_daily (
  user_id      uuid not null references auth.users(id) on delete cascade,
  day          date not null,
  arm          text not null default '',
  volume       int,          -- слова со стабильностью ≥ 30 дней
  retention    real,         -- доля верных в отложенном тесте
  minutes      real,
  primary key (user_id, day, arm)
);

-- ───────── Row Level Security ─────────
-- Контент читают все вошедшие, пишет только service role (импорт, workflow).
alter table public.families         enable row level security;
alter table public.lexemes          enable row level security;
alter table public.senses           enable row level security;
alter table public.examples         enable row level security;
alter table public.mnemonics        enable row level security;
alter table public.assets           enable row level security;
alter table public.content_versions enable row level security;
alter table public.experiments      enable row level security;
alter table public.experiment_arms  enable row level security;
alter table public.config           enable row level security;

create policy "content read" on public.families         for select to authenticated using (true);
create policy "content read" on public.lexemes          for select to authenticated using (true);
create policy "content read" on public.senses           for select to authenticated using (true);
create policy "content read" on public.examples         for select to authenticated using (true);
create policy "content read" on public.mnemonics        for select to authenticated using (true);
create policy "content read" on public.assets           for select to authenticated using (true);
create policy "content read" on public.experiments      for select to authenticated using (true);
create policy "content read" on public.experiment_arms  for select to authenticated using (true);
create policy "content read" on public.config           for select to authenticated using (true);

-- Личные таблицы: только владелец.
alter table public.profiles    enable row level security;
alter table public.devices     enable row level security;
alter table public.user_items  enable row level security;
alter table public.events      enable row level security;
alter table public.lessons     enable row level security;
alter table public.assignments enable row level security;
alter table public.card_state  enable row level security;
alter table public.kpi_daily   enable row level security;

create policy "own rows" on public.profiles    for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.devices     for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.user_items  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own read" on public.lessons     for select to authenticated using (user_id = auth.uid());
create policy "own read" on public.assignments for select to authenticated using (user_id = auth.uid());
create policy "own read" on public.card_state  for select to authenticated using (user_id = auth.uid());
create policy "own read" on public.kpi_daily   for select to authenticated using (user_id = auth.uid());

-- Журнал: читать и добавлять своё; изменять и удалять нельзя никому, кроме service role.
create policy "own read"   on public.events for select to authenticated using (user_id = auth.uid());
create policy "own insert" on public.events for insert to authenticated with check (user_id = auth.uid());
revoke update, delete on public.events from authenticated, anon;

-- Профиль создаётся сам при регистрации.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
