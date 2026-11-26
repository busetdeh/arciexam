-- ARCI EXAM — Complete Supabase Schema & Production RLS
-- Run in Supabase Dashboard -> SQL Editor

create extension if not exists "pgcrypto";

-- ============================================================
-- TABLES
-- ============================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text default '',
  full_name text not null default '',
  role text not null default 'mahasiswa'
    check (role in ('mahasiswa', 'dosen', 'proctor', 'admin')),
  institution text default '',
  can_manage_students boolean not null default false,
  is_superadmin boolean not null default false,
  status text not null default 'Aktif' check (status in ('Aktif', 'Nonaktif')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Migration helper if profiles table already exists:
-- alter table public.profiles add column if not exists is_superadmin boolean not null default false;
-- update public.profiles set is_superadmin = true where email = 'guntur@arciexam.com' or role = 'admin' and (institution ilike '%superadmin%' or institution ilike '%pusat%');

create table if not exists public.exams (
  id text primary key,
  title text not null,
  level text not null default 'SMP, SMU/SMK & S1',
  class_name text default '',
  subject text default '',
  schedule_label text default '',
  duration_minutes int not null default 90,
  proctoring boolean not null default true,
  randomize boolean not null default true,
  access_code text default '',
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'Draft'
    check (status in ('Draft', 'Published', 'Completed')),
  questions jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Keep existing installations compatible when this schema is re-run.
alter table public.exams add column if not exists class_name text default '';
alter table public.exams add column if not exists subject text default '';

create table if not exists public.exam_attempts (
  id text primary key,
  exam_id text references public.exams(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  student_name text not null default '',
  answers jsonb not null default '{}'::jsonb,
  score int not null default 0,
  correct_count int not null default 0,
  total_questions int not null default 0,
  integrity_score int not null default 100,
  sha256 text not null default '',
  regrade_requested boolean not null default false,
  submitted_at timestamptz default now()
);

create unique index if not exists idx_unique_final_attempt
  on public.exam_attempts (exam_id, user_id)
  where sha256 <> 'DRAFT';

create table if not exists public.proctor_logs (
  id uuid primary key default gen_random_uuid(),
  exam_id text references public.exams(id) on delete cascade,
  student_id uuid references auth.users(id) on delete set null,
  student_name text default '',
  event_type text not null,
  message text not null default '',
  proctor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists public.system_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  gaze_sensitivity text default 'Standar (5 detik di luar layar)',
  vad_enabled boolean default true,
  smtp_host text default '',
  smtp_port int default 587,
  slack_webhook text default '',
  primary_color text default '#000922',
  secondary_color text default '#006591',
  api_key text default '',
  lms_webhook text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ============================================================
-- TRIGGERS
-- ============================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists exams_updated_at on public.exams;
create trigger exams_updated_at before update on public.exams
  for each row execute function public.set_updated_at();

drop trigger if exists settings_updated_at on public.system_settings;
create trigger settings_updated_at before update on public.system_settings
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, email, full_name, role, institution)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'role', 'mahasiswa'),
    coalesce(new.raw_user_meta_data->>'institution', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
alter table public.profiles enable row level security;
alter table public.exams enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.proctor_logs enable row level security;
alter table public.system_settings enable row level security;

create or replace function public.get_my_role()
returns text language sql security definer stable as $$
  select role from public.profiles where id = auth.uid();
$$;

-- PROFILES
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_admin_select" on public.profiles;
create policy "profiles_admin_select" on public.profiles
  for select using (public.get_my_role() in ('admin', 'dosen'));

drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update" on public.profiles
  for update using (public.get_my_role() = 'admin');

-- EXAMS
drop policy if exists "exams_read_published" on public.exams;
create policy "exams_read_published" on public.exams
  for select using (status = 'Published');

drop policy if exists "exams_read_own" on public.exams;
create policy "exams_read_own" on public.exams
  for select using (auth.uid() = created_by);

drop policy if exists "exams_proctor_select" on public.exams;
create policy "exams_proctor_select" on public.exams
  for select using (public.get_my_role() in ('proctor', 'admin', 'dosen'));

drop policy if exists "exams_insert_dosen_admin" on public.exams;
create policy "exams_insert_dosen_admin" on public.exams
  for insert with check (public.get_my_role() in ('dosen', 'admin'));

drop policy if exists "exams_update_own" on public.exams;
create policy "exams_update_own" on public.exams
  for update using (auth.uid() = created_by or public.get_my_role() = 'admin');

drop policy if exists "exams_delete_own" on public.exams;
create policy "exams_delete_own" on public.exams
  for delete using (auth.uid() = created_by or public.get_my_role() = 'admin');

-- EXAM ATTEMPTS
drop policy if exists "attempts_select_own" on public.exam_attempts;
create policy "attempts_select_own" on public.exam_attempts
  for select using (auth.uid() = user_id);

drop policy if exists "attempts_insert_own" on public.exam_attempts;
create policy "attempts_insert_own" on public.exam_attempts
  for insert with check (auth.uid() = user_id);

drop policy if exists "attempts_update_own" on public.exam_attempts;
create policy "attempts_update_own" on public.exam_attempts
  for update using (auth.uid() = user_id);

drop policy if exists "attempts_staff_select" on public.exam_attempts;
create policy "attempts_staff_select" on public.exam_attempts
  for select using (public.get_my_role() in ('dosen', 'proctor', 'admin'));

-- PROCTOR LOGS
drop policy if exists "logs_proctor_all" on public.proctor_logs;
create policy "logs_proctor_all" on public.proctor_logs
  for all using (public.get_my_role() in ('proctor', 'admin'));

drop policy if exists "logs_student_own" on public.proctor_logs;
create policy "logs_student_own" on public.proctor_logs
  for select using (auth.uid() = student_id);

drop policy if exists "logs_student_insert_own" on public.proctor_logs;
create policy "logs_student_insert_own" on public.proctor_logs
  for insert with check (auth.uid() = student_id);

-- SYSTEM SETTINGS
drop policy if exists "settings_admin_all" on public.system_settings;
create policy "settings_admin_all" on public.system_settings
  for all using (public.get_my_role() = 'admin');

drop policy if exists "settings_read_authenticated" on public.system_settings;
create policy "settings_read_authenticated" on public.system_settings
  for select using (auth.role() = 'authenticated');

-- ============================================================
-- INSTITUTIONS (Sekolah / Kampus / Institusi)
-- ============================================================
create table if not exists public.institutions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  level text not null default 'SMA/SMU'
    check (level in ('SMP', 'SMA/SMU', 'SMK', 'Perguruan Tinggi', 'Lainnya')),
  npsn text default '',
  city text default '',
  address text default '',
  contact_email text default '',
  status text not null default 'Aktif' check (status in ('Aktif', 'Nonaktif')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

drop trigger if exists institutions_updated_at on public.institutions;
create trigger institutions_updated_at before update on public.institutions
  for each row execute function public.set_updated_at();

alter table public.institutions enable row level security;

drop policy if exists "institutions_select_authenticated" on public.institutions;
create policy "institutions_select_authenticated" on public.institutions
  for select using (auth.role() = 'authenticated');

drop policy if exists "institutions_admin_all" on public.institutions;
create policy "institutions_admin_all" on public.institutions
  for all using (public.get_my_role() = 'admin');

-- ============================================================
-- INVOICES (Tagihan & Reporting Institusi)
-- ============================================================
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  institution_id uuid references public.institutions(id) on delete set null,
  institution_name text not null,
  plan_name text not null default 'Paket Institusi',
  period_label text not null default '',
  student_quota int not null default 100,
  amount_idr bigint not null default 0,
  due_date date,
  status text not null default 'Belum Lunas'
    check (status in ('Belum Lunas', 'Lunas', 'Jatuh Tempo', 'Dibatalkan')),
  paid_at timestamptz,
  notes text default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

drop trigger if exists invoices_updated_at on public.invoices;
create trigger invoices_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();

alter table public.invoices enable row level security;

drop policy if exists "invoices_admin_all" on public.invoices;
create policy "invoices_admin_all" on public.invoices
  for all using (public.get_my_role() = 'admin');

-- ============================================================
-- PORTAL CONTENTS (CMS Konten Landing Portal)
-- ============================================================
create table if not exists public.portal_contents (
  id uuid primary key default gen_random_uuid(),
  section text not null default 'announcement'
    check (section in ('hero', 'announcement', 'feature', 'pricing', 'faq')),
  slug text not null unique,
  title text not null,
  subtitle text default '',
  body text default '',
  badge text default '',
  cta_label text default '',
  cta_href text default '',
  sort_order int not null default 0,
  is_published boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

drop trigger if exists portal_contents_updated_at on public.portal_contents;
create trigger portal_contents_updated_at before update on public.portal_contents
  for each row execute function public.set_updated_at();

alter table public.portal_contents enable row level security;

drop policy if exists "portal_contents_public_read" on public.portal_contents;
create policy "portal_contents_public_read" on public.portal_contents
  for select using (is_published = true);

drop policy if exists "portal_contents_admin_all" on public.portal_contents;
create policy "portal_contents_admin_all" on public.portal_contents
  for all using (public.get_my_role() = 'admin');

-- ============================================================
-- PRICING PLANS (Paket Harga Penyelenggaraan Ujian & Proctoring)
-- ============================================================
create table if not exists public.pricing_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  target_level text not null default 'SMP / SMA / SMK',
  billing_cycle text not null default 'Per Bulan'
    check (billing_cycle in ('Per Sesi Ujian', 'Per Bulan', 'Per Semester', 'Per Tahun')),
  price_idr bigint not null default 0,
  student_quota int not null default 100,
  proctoring_included boolean not null default true,
  features jsonb not null default '[]'::jsonb,
  is_popular boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

drop trigger if exists pricing_plans_updated_at on public.pricing_plans;
create trigger pricing_plans_updated_at before update on public.pricing_plans
  for each row execute function public.set_updated_at();

alter table public.pricing_plans enable row level security;

drop policy if exists "pricing_plans_public_read" on public.pricing_plans;
create policy "pricing_plans_public_read" on public.pricing_plans
  for select using (is_active = true);

drop policy if exists "pricing_plans_admin_all" on public.pricing_plans;
create policy "pricing_plans_admin_all" on public.pricing_plans
  for all using (public.get_my_role() = 'admin');

-- ============================================================
-- SCHEMA & TABLE GRANTS
-- ============================================================
grant usage on schema public to anon, authenticated, service_role;
grant select on public.portal_contents, public.pricing_plans to anon;
grant select, insert, update, delete on public.profiles, public.exams, public.exam_attempts, public.proctor_logs, public.system_settings, public.institutions, public.invoices, public.portal_contents, public.pricing_plans to authenticated, service_role;
grant execute on function public.get_my_role() to authenticated, service_role;
