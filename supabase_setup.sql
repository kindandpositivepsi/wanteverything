-- 1. Таблица бюджета пользователя
create table if not exists public.user_budgets (
user_id uuid primary key references auth.users(id) on delete cascade,
salary numeric not null default 0,
goal numeric not null default 0,
saved numeric not null default 0,
budget_categories jsonb not null default '[]'::jsonb,
wishlist_categories jsonb not null default '[]'::jsonb,
updated_at timestamptz not null default now()
);
-- 2. Таблица позиций виш-листа
create table if not exists public.wishlist_items (
id uuid primary key default gen_random_uuid(),
user_id uuid not null references auth.users(id) on delete cascade,
category text not null,
title text not null,
priority text not null,
min_price numeric not null default 0,
max_price numeric not null default 0,
fact_price numeric,
notes text not null default '',
purchased boolean not null default false,
created_at timestamptz not null default now(),
updated_at timestamptz not null default now()
);
create index if not exists idx_wishlist_items_user_id on public.wishlist_items(user_id);
-- 3. Таблица учёта попыток входа (для Edge Function защиты от подбора пароля)
create table if not exists public.login_security_attempts (
email text primary key,
failed_count int not null default 0,
locked_until timestamptz,
last_alert_sent_at timestamptz,
updated_at timestamptz not null default now()
);
-- 4. Включаем Row Level Security (RLS)
alter table public.user_budgets enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.login_security_attempts enable row level security;
-- Политики для user_budgets: доступ только к своей строке
drop policy if exists "Users can view own budget" on public.user_budgets;
create policy "Users can view own budget" on public.user_budgets
for select using (auth.uid() = user_id);
drop policy if exists "Users can insert own budget" on public.user_budgets;
create policy "Users can insert own budget" on public.user_budgets
for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update own budget" on public.user_budgets;
create policy "Users can update own budget" on public.user_budgets
for update using (auth.uid() = user_id);
drop policy if exists "Users can delete own budget" on public.user_budgets;
create policy "Users can delete own budget" on public.user_budgets
for delete using (auth.uid() = user_id);
-- Политики для wishlist_items: доступ только к своим позициям
drop policy if exists "Users can view own items" on public.wishlist_items;
create policy "Users can view own items" on public.wishlist_items
for select using (auth.uid() = user_id);
drop policy if exists "Users can insert own items" on public.wishlist_items;
create policy "Users can insert own items" on public.wishlist_items
for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update own items" on public.wishlist_items;
create policy "Users can update own items" on public.wishlist_items
for update using (auth.uid() = user_id);
drop policy if exists "Users can delete own items" on public.wishlist_items;
create policy "Users can delete own items" on public.wishlist_items
for delete using (auth.uid() = user_id);
-- Таблица login_security_attempts закрыта от прямого доступа с клиента (работает только через Edge Function с service_role)