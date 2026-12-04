-- Consulta diaria a Coursebox · Portal de Gestión de Capacitación
-- Cada mañana (6:00 de Cancún) lee el catálogo de Coursebox y guarda una "foto" en gc_cb_foto.
-- El portal compara esa foto con su catálogo y avisa al Administrador de las diferencias; no aplica nada solo.
-- Ejecútalo en SQL Editor DESPUÉS de portal.sql. Se puede volver a ejecutar sin duplicar nada.
-- La clave de la consulta se genera aquí, dentro del Vault: no se escribe en ningún archivo.

-- ---------- tabla de la foto (una sola fila) ----------
create table if not exists public.gc_cb_foto (
  id smallint primary key default 1 check (id = 1),
  datos jsonb,                 -- catálogo compacto: nombre, estado, horas y número de inscritos (sin datos personales)
  consultado timestamptz,      -- cuándo se tomó la última foto buena
  intento timestamptz,         -- última vez que corrió la consulta
  error text                   -- motivo, si la última consulta falló (la foto anterior se conserva)
);
alter table public.gc_cb_foto enable row level security;
drop policy if exists "admins leen la foto" on public.gc_cb_foto;
create policy "admins leen la foto" on public.gc_cb_foto for select to authenticated using (public.mi_rol() = 'admin');
-- nadie la escribe desde el portal: solo la función, con la llave de servicio
revoke insert, update, delete on public.gc_cb_foto from anon, authenticated;

-- ---------- clave de la consulta (en el Vault) ----------
create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'cb_cron_clave') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cb_cron_clave', 'Clave de la consulta diaria a Coursebox');
  end if;
end $$;

-- ---------- programación: todos los días a las 11:00 UTC = 6:00 en Cancún ----------
select cron.schedule('coursebox-diario', '0 11 * * *', $cron$
  select net.http_post(
    url := 'https://aepiqogklpqkfjicwqlx.supabase.co/functions/v1/coursebox-lectura',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-clave', (select decrypted_secret from vault.decrypted_secrets where name = 'cb_cron_clave')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000)
$cron$);

-- ---------- después de ejecutar ----------
-- 1) Copia la clave (solo tú la ves; no la pegues en ningún archivo):
--      select decrypted_secret from vault.decrypted_secrets where name = 'cb_cron_clave';
--    y guárdala en Edge Functions → Secrets como CB_CRON_CLAVE.
-- 2) Para probar sin esperar a mañana:
--      select net.http_post(url := 'https://aepiqogklpqkfjicwqlx.supabase.co/functions/v1/coursebox-lectura',
--        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-clave',
--          (select decrypted_secret from vault.decrypted_secrets where name = 'cb_cron_clave')), body := '{}'::jsonb, timeout_milliseconds := 150000);
--    Espera un minuto y revisa:  select consultado, intento, error, datos->'total' from public.gc_cb_foto;
--    Si no aparece nada:          select status_code, content from net._http_response order by created desc limit 3;
-- 3) Para apagarla:              select cron.unschedule('coursebox-diario');
