-- ============================================================================
-- Reader advertisements. Run once in the Supabase SQL Editor (safe to re-run).
-- Only the website's server reads or writes these tables; the public key has
-- no access, because bookings hold phone numbers and payment references.
-- ============================================================================

create table if not exists ad_settings (
  id         int primary key default 1 check (id = 1),
  upi_id     text not null default '',
  upi_name   text not null default '',
  whatsapp   text not null default '',            -- 10-digit number, optional
  prices     jsonb not null default '{}'::jsonb,  -- {"top": 100, ...} rupees per day
  updated_at timestamptz not null default now()
);
insert into ad_settings (id) values (1) on conflict (id) do nothing;

create table if not exists ads (
  id          uuid primary key default gen_random_uuid(),
  business    text not null,
  phone       text not null,
  slot        text not null check (slot in ('top', 'home', 'article', 'bottom')),
  days        int  not null check (days between 1 and 365),
  amount      int  not null check (amount > 0),
  link        text,
  image_path  text not null,
  utr         text not null,                      -- UPI reference number
  status      text not null default 'pending'
              check (status in ('pending', 'live', 'rejected', 'stopped')),
  starts_at   timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- One payment can back only one booking (a rejected one frees it again).
create unique index if not exists ads_utr_idx on ads (utr) where status <> 'rejected';
create index if not exists ads_live_idx on ads (ends_at) where status = 'live';

alter table ad_settings enable row level security;
alter table ads enable row level security;

-- Spelled out, so this works whatever the project's default privileges are.
revoke all on ad_settings, ads from anon, authenticated;
grant select, insert, update on ad_settings, ads to service_role;

insert into storage.buckets (id, name, public)
values ('ad-banners', 'ad-banners', true)
on conflict (id) do nothing;
