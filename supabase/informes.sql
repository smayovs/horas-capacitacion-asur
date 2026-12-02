-- Horas de capacitación · plantillas de informe (pestaña Informes, solo administradores)
-- Ejecútalo en SQL Editor DESPUÉS de esquema.sql. Se puede volver a ejecutar sin duplicar nada.
-- Solo los administradores ven, crean, cambian y eliminan plantillas; el perfil Consulta no tiene acceso.

create table if not exists public.informes (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (length(trim(nombre)) between 1 and 120),
  config          jsonb not null,
  creado_por      text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  creado          timestamptz not null default now(),
  actualizado     timestamptz not null default now(),
  actualizado_por text
);

alter table public.informes enable row level security;
revoke all on public.informes from anon;
grant select, insert, update, delete on public.informes to authenticated;

-- quita las políticas de la versión anterior (abierta a todos los usuarios), si se llegó a ejecutar
drop policy if exists "miembros leen informes" on public.informes;
drop policy if exists "miembros crean informes" on public.informes;
drop policy if exists "autor o admin cambia informes" on public.informes;
drop policy if exists "autor o admin elimina informes" on public.informes;

drop policy if exists "admins leen informes" on public.informes;
create policy "admins leen informes" on public.informes
  for select to authenticated using (public.mi_rol() = 'admin');

drop policy if exists "admins crean informes" on public.informes;
create policy "admins crean informes" on public.informes
  for insert to authenticated with check (public.mi_rol() = 'admin');

drop policy if exists "admins cambian informes" on public.informes;
create policy "admins cambian informes" on public.informes
  for update to authenticated using (public.mi_rol() = 'admin') with check (public.mi_rol() = 'admin');

drop policy if exists "admins eliminan informes" on public.informes;
create policy "admins eliminan informes" on public.informes
  for delete to authenticated using (public.mi_rol() = 'admin');

-- quién y cuándo se cambió por última vez; el autor original no se puede reasignar
create or replace function public.informes_sello() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.actualizado := now();
  new.actualizado_por := lower(coalesce(auth.jwt() ->> 'email', ''));
  if tg_op = 'INSERT' then
    new.creado_por := lower(coalesce(auth.jwt() ->> 'email', ''));
  else
    new.creado_por := old.creado_por;
    new.creado := old.creado;
  end if;
  return new;
end $$;
revoke all on function public.informes_sello() from public, anon, authenticated;
drop trigger if exists informes_sello on public.informes;
create trigger informes_sello before insert or update on public.informes
  for each row execute function public.informes_sello();
