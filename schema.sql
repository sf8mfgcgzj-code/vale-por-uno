-- Ejecutar en SQL Editor de Supabase.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'girlfriend' check (role in ('admin','girlfriend')),
  display_name text,
  created_at timestamptz not null default now()
);
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id, role, display_name)
  values(new.id, 'girlfriend', coalesce(new.raw_user_meta_data->>'display_name',''));
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  token uuid not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.redemptions (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null unique references public.vouchers(id),
  redeemed_by uuid not null references auth.users(id),
  redeemed_at timestamptz not null default now()
);
create table if not exists public.push_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  subscription jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.vouchers enable row level security;
alter table public.redemptions enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "users read own profile" on public.profiles;
create policy "users read own profile" on public.profiles for select using (auth.uid()=id);
drop policy if exists "admin manage own vouchers" on public.vouchers;
create policy "admin manage own vouchers" on public.vouchers for all
using (created_by=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (created_by=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
drop policy if exists "admin read redemptions" on public.redemptions;
create policy "admin read redemptions" on public.redemptions for select
using (exists(select 1 from public.vouchers v where v.id=voucher_id and v.created_by=auth.uid()));
drop policy if exists "user manage own push" on public.push_subscriptions;
create policy "user manage own push" on public.push_subscriptions for all using(user_id=auth.uid()) with check(user_id=auth.uid());

-- Función segura: valida QR, impide el segundo canje y devuelve solo el título.
create or replace function public.redeem_voucher(p_token uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v public.vouchers%rowtype;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into v from public.vouchers where token=p_token for update;
  if not found then return jsonb_build_object('success',false,'message','Este vale no existe.'); end if;
  if exists(select 1 from public.redemptions where voucher_id=v.id) then
    return jsonb_build_object('success',false,'message','Este vale ya ha sido canjeado.'); end if;
  insert into public.redemptions(voucher_id,redeemed_by) values(v.id,auth.uid());
  return jsonb_build_object('success',true,'title',v.title,'created_by',v.created_by);
end; $$;
revoke all on function public.redeem_voucher(uuid) from public;
grant execute on function public.redeem_voucher(uuid) to authenticated;
