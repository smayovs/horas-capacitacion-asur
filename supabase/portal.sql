-- Portal de Gestión de Capacitación · GOLA Cancún
-- Ejecútalo en SQL Editor DESPUÉS de esquema.sql, acceso-con-codigo.sql e informes.sql.
-- Se puede volver a ejecutar sin duplicar nada. No borra ni cambia datos de Horas.

-- ---------- perfiles: 4 roles, áreas y módulos por persona ----------
alter table public.perfiles drop constraint if exists perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check
  check (rol in ('admin', 'gerente', 'experto', 'consulta'));
alter table public.perfiles
  add column if not exists areas   text[] not null default '{}',   -- p. ej. {OPS,SEC}; vacío = sin área
  add column if not exists modulos jsonb  not null default '{}';   -- excepciones: {"altas": true, "correos": false}

create or replace function public.mis_areas() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(areas, '{}') from public.perfiles
  where email = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;
revoke all on function public.mis_areas() from public, anon;
grant execute on function public.mis_areas() to authenticated;

-- sello de quién y cuándo cambió cada registro
create or replace function public.gc_sello() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.actualizado := now();
  new.actualizado_por := lower(coalesce(auth.jwt() ->> 'email', ''));
  return new;
end $$;
revoke all on function public.gc_sello() from public, anon, authenticated;

-- ---------- tablas ----------
-- configuración compartida: permisos por perfil, catálogo de empresas → grupo, ajustes
create table if not exists public.gc_config (
  clave text primary key, valor jsonb not null,
  actualizado timestamptz not null default now(), actualizado_por text);

-- catálogo de cursos (id = código base, p. ej. CUN-OPS-2); area = OPS, SEC, SEI, RH, GEN…
create table if not exists public.gc_cursos (
  id text primary key, area text not null default '', datos jsonb not null,
  actualizado timestamptz not null default now(), actualizado_por text);

-- fichas técnicas (id = id del curso)
create table if not exists public.gc_fichas (
  id text primary key, area text not null default '', datos jsonb not null,
  actualizado timestamptz not null default now(), actualizado_por text);

-- personas en Coursebox (id = correo en minúsculas)
create table if not exists public.gc_personas (
  id text primary key, datos jsonb not null,
  actualizado timestamptz not null default now(), actualizado_por text);

-- lotes de alta y plantillas de correo
create table if not exists public.gc_altas (
  id text primary key, datos jsonb not null, creado_por text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  actualizado timestamptz not null default now(), actualizado_por text);
create table if not exists public.gc_correos (
  id text primary key, datos jsonb not null, creado_por text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  actualizado timestamptz not null default now(), actualizado_por text);

do $$ declare t text; begin
  foreach t in array array['gc_config','gc_cursos','gc_fichas','gc_personas','gc_altas','gc_correos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop trigger if exists gc_sello on public.%I', t);
    execute format('create trigger gc_sello before insert or update on public.%I for each row execute function public.gc_sello()', t);
  end loop;
end $$;

-- ---------- permisos ----------
-- lectura: cualquier persona autorizada (los módulos visibles los decide la página)
do $$ declare t text; begin
  foreach t in array array['gc_config','gc_cursos','gc_fichas','gc_personas'] loop
    execute format('drop policy if exists "miembros leen" on public.%I', t);
    execute format('create policy "miembros leen" on public.%I for select to authenticated using (public.mi_rol() is not null)', t);
  end loop;
end $$;

-- configuración y personas: solo administradores escriben
do $$ declare t text; begin
  foreach t in array array['gc_config','gc_personas'] loop
    execute format('drop policy if exists "admins escriben" on public.%I', t);
    execute format('create policy "admins escriben" on public.%I for all to authenticated using (public.mi_rol() = ''admin'') with check (public.mi_rol() = ''admin'')', t);
  end loop;
end $$;

-- cursos y fichas: admin todo; gerente y experto solo los de sus áreas; borrar solo admin
do $$ declare t text; begin
  foreach t in array array['gc_cursos','gc_fichas'] loop
    execute format('drop policy if exists "admin o su area crean" on public.%I', t);
    execute format('create policy "admin o su area crean" on public.%I for insert to authenticated with check (public.mi_rol() = ''admin'' or (public.mi_rol() in (''gerente'',''experto'') and area = any(public.mis_areas())))', t);
    execute format('drop policy if exists "admin o su area cambian" on public.%I', t);
    execute format('create policy "admin o su area cambian" on public.%I for update to authenticated using (public.mi_rol() = ''admin'' or (public.mi_rol() in (''gerente'',''experto'') and area = any(public.mis_areas()))) with check (public.mi_rol() = ''admin'' or (public.mi_rol() in (''gerente'',''experto'') and area = any(public.mis_areas())))', t);
    execute format('drop policy if exists "admins borran" on public.%I', t);
    execute format('create policy "admins borran" on public.%I for delete to authenticated using (public.mi_rol() = ''admin'')', t);
  end loop;
end $$;

-- el flujo de aprobación lo respeta la base: el experto no aprueba ni publica; el gerente no publica
create or replace function public.gc_flujo() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := public.mi_rol(); f text := new.datos ->> 'flujo'; f0 text := case when tg_op = 'UPDATE' then old.datos ->> 'flujo' end;
begin
  if f is distinct from f0 then
    if r = 'experto' and f in ('Aprobado', 'Publicado') then raise exception 'Solo el gerente aprueba y solo un administrador publica.'; end if;
    if r = 'gerente' and f = 'Publicado' then raise exception 'Solo un administrador publica cursos.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.gc_flujo() from public, anon, authenticated;
drop trigger if exists gc_flujo on public.gc_cursos;
create trigger gc_flujo before insert or update on public.gc_cursos for each row execute function public.gc_flujo();

-- altas: admin todo; gerente crea solicitudes y ve las suyas
drop policy if exists "altas leer" on public.gc_altas;
create policy "altas leer" on public.gc_altas for select to authenticated
  using (public.mi_rol() = 'admin' or (public.mi_rol() = 'gerente' and creado_por = lower(auth.jwt() ->> 'email')));
drop policy if exists "altas crear" on public.gc_altas;
create policy "altas crear" on public.gc_altas for insert to authenticated with check (public.mi_rol() in ('admin', 'gerente'));
drop policy if exists "altas cambiar" on public.gc_altas;
create policy "altas cambiar" on public.gc_altas for update to authenticated
  using (public.mi_rol() = 'admin' or creado_por = lower(auth.jwt() ->> 'email'))
  with check (public.mi_rol() = 'admin' or creado_por = lower(auth.jwt() ->> 'email'));
drop policy if exists "altas borrar" on public.gc_altas;
create policy "altas borrar" on public.gc_altas for delete to authenticated using (public.mi_rol() = 'admin');

-- plantillas de correo: admin y gerente leen y crean; cada quien cambia las suyas (admin todas)
drop policy if exists "correos leer" on public.gc_correos;
create policy "correos leer" on public.gc_correos for select to authenticated using (public.mi_rol() in ('admin', 'gerente'));
drop policy if exists "correos crear" on public.gc_correos;
create policy "correos crear" on public.gc_correos for insert to authenticated with check (public.mi_rol() in ('admin', 'gerente'));
drop policy if exists "correos cambiar" on public.gc_correos;
create policy "correos cambiar" on public.gc_correos for update to authenticated
  using (public.mi_rol() = 'admin' or creado_por = lower(auth.jwt() ->> 'email'))
  with check (public.mi_rol() = 'admin' or creado_por = lower(auth.jwt() ->> 'email'));
drop policy if exists "correos borrar" on public.gc_correos;
create policy "correos borrar" on public.gc_correos for delete to authenticated
  using (public.mi_rol() = 'admin' or creado_por = lower(auth.jwt() ->> 'email'));
