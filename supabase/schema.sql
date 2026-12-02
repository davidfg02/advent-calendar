-- =============================================================================
-- CALENDARIO DE ADVIENTO · ESQUEMA DE SUPABASE
-- Pegar entero en Supabase → SQL Editor → New query → Run.
-- Se puede volver a ejecutar sin romper nada.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. TABLAS
-- -----------------------------------------------------------------------------

-- Perfil de cada usuario registrado. El rol se elige al registrarse y no se puede cambiar desde la app.
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         text not null check (role in ('admin', 'user')),
  display_name text,
  created_at   timestamptz not null default now()
);

-- Un calendario por admin. Se crea solo al registrarse un admin.
create table if not exists public.calendars (
  id                 uuid primary key default gen_random_uuid(),
  admin_id           uuid not null unique references public.profiles (id) on delete cascade,
  title              text not null default 'Calendario de Adviento',
  year               int  not null default extract(year from now())::int check (year between 2024 and 2100),
  connection_code    text not null unique,
  welcome_title      text not null default '¡Bienvenido a tu calendario de adviento!',
  welcome_message    text not null default 'Cada día, del 1 al 24 de diciembre, se desbloquea una casilla con una sorpresa. Vuelve cada día para abrir la tuya. ¡Nada de hacer trampas!',
  welcome_signature  text,
  welcome_updated_at timestamptz not null default now(),
  created_at         timestamptz not null default now()
);

-- Las 24 casillas de cada calendario (se crean solas).
create table if not exists public.calendar_days (
  calendar_id uuid not null references public.calendars (id) on delete cascade,
  day_number  int  not null check (day_number between 1 and 24),
  title       text,
  primary key (calendar_id, day_number)
);

-- Contenido de cada casilla: una lista ordenada de bloques.
create table if not exists public.day_blocks (
  id           uuid primary key default gen_random_uuid(),
  calendar_id  uuid not null,
  day_number   int  not null,
  position     int  not null default 0,
  type         text not null check (type in ('text', 'image', 'video', 'youtube')),
  text_content text,
  media_path   text,  -- ruta en Storage: {calendar_id}/{day_number}/{archivo}
  youtube_url  text,
  caption      text,
  created_at   timestamptz not null default now(),
  foreign key (calendar_id, day_number)
    references public.calendar_days (calendar_id, day_number) on delete cascade,
  check (
    (type = 'text' and text_content is not null)
    or (type in ('image', 'video') and media_path is not null)
    or (type = 'youtube' and youtube_url is not null)
  ),
  check (media_path is null or media_path like calendar_id::text || '/' || day_number::text || '/%')
);
create index if not exists day_blocks_day_idx on public.day_blocks (calendar_id, day_number, position);

-- Usuarios conectados a un calendario con el código. Un usuario = un calendario.
create table if not exists public.calendar_members (
  calendar_id     uuid not null references public.calendars (id) on delete cascade,
  user_id         uuid not null unique references public.profiles (id) on delete cascade,
  joined_at       timestamptz not null default now(),
  welcome_seen_at timestamptz,
  primary key (calendar_id, user_id)
);

-- Casillas que ha abierto cada usuario (se sincroniza entre dispositivos).
create table if not exists public.day_opens (
  calendar_id uuid not null references public.calendars (id) on delete cascade,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day_number  int  not null check (day_number between 1 and 24),
  opened_at   timestamptz not null default now(),
  primary key (calendar_id, user_id, day_number)
);

-- -----------------------------------------------------------------------------
-- 2. FUNCIONES DE APOYO (security definer: evitan recursión en las políticas RLS)
-- -----------------------------------------------------------------------------

-- Fecha de hoy en España, según el reloj del servidor (el del móvil no cuenta).
create or replace function public.madrid_today()
returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Madrid')::date $$;

create or replace function public.is_calendar_admin(p_calendar uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.calendars c
    where c.id = p_calendar and c.admin_id = (select auth.uid())
  )
$$;

create or replace function public.is_calendar_member(p_calendar uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.calendar_members m
    where m.calendar_id = p_calendar and m.user_id = (select auth.uid())
  )
$$;

-- La casilla N se desbloquea el N de diciembre (00:00, hora de Madrid) del año del calendario.
create or replace function public.is_day_unlocked(p_calendar uuid, p_day int)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.calendars c
    where c.id = p_calendar
      and p_day between 1 and 24
      and public.madrid_today() >= make_date(c.year, 12, p_day)
  )
$$;

-- El admin lo ve todo; un miembro solo las casillas ya desbloqueadas.
create or replace function public.can_read_day(p_calendar uuid, p_day int)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_calendar_admin(p_calendar)
      or (public.is_calendar_member(p_calendar) and public.is_day_unlocked(p_calendar, p_day))
$$;

-- Código de 8 caracteres sin letras/números que se confunden (sin 0, O, 1, I).
create or replace function public.generate_connection_code()
returns text language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..8 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.calendars where connection_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Rutas de Storage: {calendar_id}/{day_number}/{archivo}
create or replace function public.media_calendar_id(p_name text)
returns uuid language sql immutable set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end
$$;

create or replace function public.media_day(p_name text)
returns int language sql immutable set search_path = ''
as $$
  select case when split_part(p_name, '/', 2) ~ '^([1-9]|1[0-9]|2[0-4])$'
              then split_part(p_name, '/', 2)::int end
$$;

-- -----------------------------------------------------------------------------
-- 3. TRIGGERS
-- -----------------------------------------------------------------------------

-- Al registrarse: crea el perfil con el rol elegido y, si es admin, su calendario.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_role text := coalesce(new.raw_user_meta_data ->> 'role', 'user');
begin
  if v_role not in ('admin', 'user') then
    v_role := 'user';
  end if;

  insert into public.profiles (id, role, display_name)
  values (new.id, v_role, nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''));

  if v_role = 'admin' then
    insert into public.calendars (admin_id, connection_code)
    values (new.id, public.generate_connection_code());
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Al crear un calendario: crea sus 24 casillas.
create or replace function public.create_calendar_days()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.calendar_days (calendar_id, day_number)
  select new.id, d from generate_series(1, 24) as d;
  return new;
end;
$$;

drop trigger if exists on_calendar_created on public.calendars;
create trigger on_calendar_created
  after insert on public.calendars
  for each row execute function public.create_calendar_days();

-- Si el admin cambia el cartel, se vuelve a mostrar a los usuarios.
create or replace function public.touch_welcome()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.welcome_title is distinct from old.welcome_title
     or new.welcome_message is distinct from old.welcome_message
     or new.welcome_signature is distinct from old.welcome_signature then
    new.welcome_updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists on_calendar_welcome_changed on public.calendars;
create trigger on_calendar_welcome_changed
  before update on public.calendars
  for each row execute function public.touch_welcome();

-- -----------------------------------------------------------------------------
-- 4. FUNCIONES QUE LLAMA LA APP (supabase.rpc)
-- -----------------------------------------------------------------------------

-- Usuario: conectarse a un calendario con el código. Devuelve el id del calendario.
-- Errores: not_authenticated, only_users_can_join, invalid_code
create or replace function public.join_calendar(p_code text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_calendar uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'user') then
    raise exception 'only_users_can_join';
  end if;

  select id into v_calendar
  from public.calendars
  where connection_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));

  if v_calendar is null then
    raise exception 'invalid_code';
  end if;

  delete from public.calendar_members where user_id = v_uid and calendar_id <> v_calendar;
  insert into public.calendar_members (calendar_id, user_id)
  values (v_calendar, v_uid)
  on conflict (calendar_id, user_id) do nothing;

  return v_calendar;
end;
$$;

-- Admin: generar un código nuevo (los usuarios ya conectados siguen conectados).
create or replace function public.regenerate_connection_code()
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_code text;
begin
  update public.calendars
  set connection_code = public.generate_connection_code()
  where admin_id = (select auth.uid())
  returning connection_code into v_code;

  if v_code is null then
    raise exception 'not_admin';
  end if;
  return v_code;
end;
$$;

-- Admin: usuarios conectados y cuántas casillas ha abierto cada uno.
create or replace function public.get_calendar_members()
returns table (user_id uuid, display_name text, joined_at timestamptz, opened_days int)
language sql stable security definer set search_path = ''
as $$
  select m.user_id,
         p.display_name,
         m.joined_at,
         (select count(*)::int from public.day_opens o
          where o.calendar_id = m.calendar_id and o.user_id = m.user_id)
  from public.calendar_members m
  join public.calendars c on c.id = m.calendar_id
  join public.profiles p on p.id = m.user_id
  where c.admin_id = (select auth.uid())
  order by m.joined_at
$$;

-- Usuario: marcar el cartel explicativo como visto (con la hora del servidor).
create or replace function public.mark_welcome_seen()
returns void language sql security definer set search_path = ''
as $$
  update public.calendar_members
  set welcome_seen_at = now()
  where user_id = (select auth.uid())
$$;

-- Hora del servidor, para que la cuenta atrás no dependa del reloj del móvil.
create or replace function public.get_server_time()
returns timestamptz language sql stable set search_path = ''
as $$ select now() $$;

-- -----------------------------------------------------------------------------
-- 5. PERMISOS
-- -----------------------------------------------------------------------------

-- Permisos explícitos: funcionan igual aunque el proyecto no dé permisos por defecto.
-- Sin sesión (anon) no se puede hacer nada; con sesión, solo lo que se concede aquí
-- (y RLS decide además qué filas).

grant usage on schema public to authenticated;

revoke all on public.profiles, public.calendars, public.calendar_days,
              public.day_blocks, public.calendar_members, public.day_opens
  from anon, authenticated;

grant select on public.profiles, public.calendars, public.calendar_days,
                public.day_blocks, public.calendar_members, public.day_opens
  to authenticated;

grant update (display_name) on public.profiles to authenticated;
grant update (title, year, welcome_title, welcome_message, welcome_signature) on public.calendars to authenticated;
grant update (title) on public.calendar_days to authenticated;
grant insert, update, delete on public.day_blocks to authenticated;
grant delete on public.calendar_members to authenticated;
grant insert on public.day_opens to authenticated;

-- Funciones internas: nadie las llama desde fuera
revoke execute on function
  public.generate_connection_code(),
  public.handle_new_user(),
  public.create_calendar_days(),
  public.touch_welcome()
  from public, anon, authenticated;

-- Funciones que usan las políticas RLS y las que llama la app: solo con sesión
revoke execute on function
  public.madrid_today(),
  public.is_calendar_admin(uuid),
  public.is_calendar_member(uuid),
  public.is_day_unlocked(uuid, int),
  public.can_read_day(uuid, int),
  public.media_calendar_id(text),
  public.media_day(text),
  public.join_calendar(text),
  public.regenerate_connection_code(),
  public.get_calendar_members(),
  public.mark_welcome_seen(),
  public.get_server_time()
  from public, anon;

grant execute on function
  public.madrid_today(),
  public.is_calendar_admin(uuid),
  public.is_calendar_member(uuid),
  public.is_day_unlocked(uuid, int),
  public.can_read_day(uuid, int),
  public.media_calendar_id(text),
  public.media_day(text),
  public.join_calendar(text),
  public.regenerate_connection_code(),
  public.get_calendar_members(),
  public.mark_welcome_seen(),
  public.get_server_time()
  to authenticated;

-- -----------------------------------------------------------------------------
-- 6. SEGURIDAD A NIVEL DE FILA (RLS)
-- -----------------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.calendars        enable row level security;
alter table public.calendar_days    enable row level security;
alter table public.day_blocks       enable row level security;
alter table public.calendar_members enable row level security;
alter table public.day_opens        enable row level security;

-- profiles
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- calendars
drop policy if exists "calendars_select_admin_or_member" on public.calendars;
create policy "calendars_select_admin_or_member" on public.calendars
  for select to authenticated
  using (admin_id = (select auth.uid()) or public.is_calendar_member(id));

drop policy if exists "calendars_update_admin" on public.calendars;
create policy "calendars_update_admin" on public.calendars
  for update to authenticated
  using (admin_id = (select auth.uid())) with check (admin_id = (select auth.uid()));

-- calendar_days
drop policy if exists "days_select" on public.calendar_days;
create policy "days_select" on public.calendar_days
  for select to authenticated using (public.can_read_day(calendar_id, day_number));

drop policy if exists "days_update_admin" on public.calendar_days;
create policy "days_update_admin" on public.calendar_days
  for update to authenticated
  using (public.is_calendar_admin(calendar_id)) with check (public.is_calendar_admin(calendar_id));

-- day_blocks
drop policy if exists "blocks_select" on public.day_blocks;
create policy "blocks_select" on public.day_blocks
  for select to authenticated using (public.can_read_day(calendar_id, day_number));

drop policy if exists "blocks_insert_admin" on public.day_blocks;
create policy "blocks_insert_admin" on public.day_blocks
  for insert to authenticated with check (public.is_calendar_admin(calendar_id));

drop policy if exists "blocks_update_admin" on public.day_blocks;
create policy "blocks_update_admin" on public.day_blocks
  for update to authenticated
  using (public.is_calendar_admin(calendar_id)) with check (public.is_calendar_admin(calendar_id));

drop policy if exists "blocks_delete_admin" on public.day_blocks;
create policy "blocks_delete_admin" on public.day_blocks
  for delete to authenticated using (public.is_calendar_admin(calendar_id));

-- calendar_members (el alta se hace con join_calendar y el cartel visto con mark_welcome_seen)
drop policy if exists "members_select" on public.calendar_members;
create policy "members_select" on public.calendar_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_calendar_admin(calendar_id));

drop policy if exists "members_update_own" on public.calendar_members;

drop policy if exists "members_delete" on public.calendar_members;
create policy "members_delete" on public.calendar_members
  for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_calendar_admin(calendar_id));

-- day_opens
drop policy if exists "opens_select" on public.day_opens;
create policy "opens_select" on public.day_opens
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_calendar_admin(calendar_id));

drop policy if exists "opens_insert_unlocked" on public.day_opens;
create policy "opens_insert_unlocked" on public.day_opens
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_calendar_member(calendar_id)
    and public.is_day_unlocked(calendar_id, day_number)
  );

-- -----------------------------------------------------------------------------
-- 7. STORAGE: bucket privado para fotos y vídeos (máx. 50 MB por archivo)
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'calendar-media', 'calendar-media', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "calendar_media_select" on storage.objects;
create policy "calendar_media_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'calendar-media'
    and public.can_read_day(public.media_calendar_id(name), public.media_day(name))
  );

drop policy if exists "calendar_media_insert_admin" on storage.objects;
create policy "calendar_media_insert_admin" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'calendar-media'
    and public.media_day(name) is not null
    and public.is_calendar_admin(public.media_calendar_id(name))
  );

drop policy if exists "calendar_media_update_admin" on storage.objects;
create policy "calendar_media_update_admin" on storage.objects
  for update to authenticated
  using (bucket_id = 'calendar-media' and public.is_calendar_admin(public.media_calendar_id(name)))
  with check (
    bucket_id = 'calendar-media'
    and public.media_day(name) is not null
    and public.is_calendar_admin(public.media_calendar_id(name))
  );

drop policy if exists "calendar_media_delete_admin" on storage.objects;
create policy "calendar_media_delete_admin" on storage.objects
  for delete to authenticated
  using (bucket_id = 'calendar-media' and public.is_calendar_admin(public.media_calendar_id(name)));
