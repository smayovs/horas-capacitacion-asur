-- Horas de capacitación · acceso con contraseña y código de activación (sin correos)
-- Ejecútalo en SQL Editor DESPUÉS de esquema.sql. Se puede volver a ejecutar.
-- Al final muestra el código de activación del primer administrador.

create extension if not exists pgcrypto with schema extensions;

alter table public.perfiles
  add column if not exists codigo       text,
  add column if not exists codigo_vence timestamptz,
  add column if not exists intentos     int not null default 0;

-- ---------- un administrador genera el código de una persona (vale 7 días) ----------
create or replace function public.nuevo_codigo(p_email text) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  alfabeto text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- sin 0/O ni 1/I para dictarlo sin errores
  c text := '';
begin
  if public.mi_rol() is distinct from 'admin' then
    raise exception 'Solo un administrador puede generar códigos.';
  end if;
  for i in 1..8 loop
    c := c || substr(alfabeto, 1 + get_byte(gen_random_bytes(1), 0) % length(alfabeto), 1);
  end loop;
  update public.perfiles set codigo = c, codigo_vence = now() + interval '7 days', intentos = 0
    where email = lower(trim(p_email));
  if not found then raise exception 'Ese correo no está en la lista.'; end if;
  return c;
end $$;
revoke all on function public.nuevo_codigo(text) from public, anon;
grant execute on function public.nuevo_codigo(text) to authenticated;

-- ---------- activar o restablecer acceso con el código ----------
-- Devuelve {ok, estado, mensaje}. estado = 'actualizada' (la cuenta ya existía: se fijó la contraseña)
-- o 'nueva' (la página crea la cuenta y el gancho vuelve a validar el código).
-- No lanza excepciones en los errores para que el contador de intentos sí se guarde.
create or replace function public.activar_cuenta(p_email text, p_codigo text, p_contrasena text) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  e   text := lower(trim(p_email));
  pf  public.perfiles;
  uid uuid;
begin
  select * into pf from public.perfiles where email = e;
  if pf.email is null or pf.codigo is null then
    return jsonb_build_object('ok', false, 'mensaje', 'Correo o código incorrecto.');
  end if;
  if pf.intentos >= 5 then
    return jsonb_build_object('ok', false, 'mensaje', 'Demasiados intentos. Pide un código nuevo a un administrador.');
  end if;
  if pf.codigo_vence < now() then
    return jsonb_build_object('ok', false, 'mensaje', 'El código venció. Pide uno nuevo a un administrador.');
  end if;
  if upper(trim(p_codigo)) <> pf.codigo then
    update public.perfiles set intentos = intentos + 1 where email = e;
    return jsonb_build_object('ok', false, 'mensaje', 'Correo o código incorrecto.');
  end if;
  if length(coalesce(p_contrasena, '')) < 8 then
    return jsonb_build_object('ok', false, 'mensaje', 'La contraseña debe tener al menos 8 caracteres.');
  end if;

  select id into uid from auth.users where lower(email) = e;
  if uid is null then
    return jsonb_build_object('ok', true, 'estado', 'nueva');
  end if;
  update auth.users
     set encrypted_password = crypt(p_contrasena, gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = uid;
  update public.perfiles set codigo = null, codigo_vence = null, intentos = 0 where email = e;
  return jsonb_build_object('ok', true, 'estado', 'actualizada');
end $$;
revoke all on function public.activar_cuenta(text, text, text) from public;
grant execute on function public.activar_cuenta(text, text, text) to anon, authenticated;

-- la página lo llama justo después de crear una cuenta nueva
create or replace function public.usar_codigo() returns void
language sql volatile security definer set search_path = public as $$
  update public.perfiles set codigo = null, codigo_vence = null, intentos = 0
   where email = lower(auth.jwt() ->> 'email')
$$;
revoke all on function public.usar_codigo() from public, anon;
grant execute on function public.usar_codigo() to authenticated;

-- ---------- gancho: solo se crea una cuenta con correo autorizado Y código vigente ----------
create or replace function public.antes_de_crear_usuario(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pf public.perfiles;
  c  text := upper(coalesce(event -> 'user' -> 'user_metadata' ->> 'codigo', ''));
begin
  select * into pf from public.perfiles where email = lower(event -> 'user' ->> 'email');
  if pf.email is null then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'Este correo no está autorizado. Pide acceso a un administrador.'));
  end if;
  if pf.codigo is null or pf.codigo <> c or pf.codigo_vence < now() then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'Código incorrecto o vencido. Pide uno nuevo a un administrador.'));
  end if;
  return '{}'::jsonb;
end $$;
revoke all on function public.antes_de_crear_usuario(jsonb) from public, anon, authenticated;
grant execute on function public.antes_de_crear_usuario(jsonb) to supabase_auth_admin;

-- ---------- código para el primer administrador ----------
update public.perfiles
   set codigo = (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
                   1 + get_byte(extensions.gen_random_bytes(1), 0) % 32, 1), '')
                 from generate_series(1, 8)),
       codigo_vence = now() + interval '7 days', intentos = 0
 where email = 'smayorga@asur.com.mx';

select email, codigo as "código de activación", codigo_vence as "vence"
  from public.perfiles where email = 'smayorga@asur.com.mx';
