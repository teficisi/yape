-- ============================================================
--  04_dos_cuentas.sql
--  Dos cuentas de Yape leyendo hacia la misma base.
--
--    919739851  ->  EDUCA
--    916371126  ->  IPSE
--
--  NO hace falta una tabla nueva: la base ya tiene `cuentas` con
--  la columna `lector_clave`. Cada celular manda su propia clave en
--  el header x-token-lector, y la Edge Function `recibir-pago`
--  resuelve con ella que cuenta es y guarda `pagos.cuenta_id`.
--
--  El celular NO decide su marca: la decide la clave. Por eso una
--  clave filtrada no sirve para inyectar pagos a nombre de la otra
--  institucion; se revoca esa fila y la otra cuenta sigue intacta.
--
--  Idempotente: se puede volver a correr sin romper nada.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;


-- ------------------------------------------------------------
-- PASO 1 — La cuenta de IPSE, con su propia clave
-- ------------------------------------------------------------
insert into public.cuentas
  (marca, canal, titular, numero_visible, lector_clave, por_defecto, activo)
select 'IPSE', 'yape', 'Yape IPSE', '916371126',
       encode(extensions.gen_random_bytes(24), 'base64'), false, true
where not exists (
  select 1 from public.cuentas where marca = 'IPSE' and canal = 'yape');


-- ------------------------------------------------------------
-- PASO 2 — Rota la clave de EDUCA
-- ------------------------------------------------------------
-- La anterior quedo expuesta en una captura de pantalla.
-- El celular 1 no se cae: la Edge Function conserva un respaldo por
-- TOKEN_LECTOR hacia la cuenta por_defecto hasta que lo migres.
update public.cuentas
set lector_clave = encode(extensions.gen_random_bytes(24), 'base64')
where marca = 'EDUCA' and canal = 'yape';


-- ------------------------------------------------------------
-- PASO 3 — Los pagos viejos no tenian cuenta
-- ------------------------------------------------------------
-- La ingesta nunca llenaba `cuenta_id`, asi que la vista v_yapes
-- caia siempre al COALESCE de la cuenta por_defecto y TODO salia
-- como EDUCA. Esto los amarra de verdad a su cuenta.
update public.pagos
set cuenta_id = (select id from public.cuentas
                 where por_defecto and activo limit 1)
where cuenta_id is null;


-- ------------------------------------------------------------
-- PASO 4 — Lee las claves (una sola vez) y guardalas
-- ------------------------------------------------------------
-- Cada clave va en el bloque HTTP request de SU celular, en el
-- header x-token-lector. No las pegues en ningun chat ni captura.
--
--   select marca, numero_visible, lector_clave
--   from public.cuentas
--   where canal = 'yape'
--   order by por_defecto desc;


-- ------------------------------------------------------------
-- PASO 5 — Verifica
-- ------------------------------------------------------------
--   select marca, titular, numero_visible, por_defecto, activo,
--          length(lector_clave) as largo_clave
--   from public.cuentas order by por_defecto desc, marca;
--
--   select count(*) as pagos,
--          count(*) filter (where cuenta_id is null) as sin_cuenta
--   from public.pagos;
--
--   select marca, count(*) from public.v_yapes group by marca;


-- ============================================================
--  Lo que cambio FUERA de este archivo
--
--  supabase/functions/recibir-pago  (Edge Function):
--    1. El token ya no se compara contra TOKEN_LECTOR a secas.
--       Se busca en cuentas.lector_clave (activo = true).
--    2. Se guarda cuenta_id con la cuenta que resolvio el token.
--    3. clave_unica lleva la cuenta adelante, para que el mismo
--       monto en las dos cuentas no se tome por duplicado.
--    4. Se guarda texto_crudo, que es lo que leen la vista v_yapes
--       y el trigger del filtro de publicidad.
--    5. Respaldo: si el token no calza con ninguna lector_clave
--       pero es el de TOKEN_LECTOR, cae a la cuenta por_defecto.
--       Quita ese respaldo cuando los dos celulares ya usen su
--       propia clave.
--
--  Web: app.html arma las pestañas desde CONFIG.LECTORES, y
--  js/lector.js filtra por marca. Agregar una tercera cuenta es
--  un renglon en config.js mas una fila en `cuentas`.
-- ============================================================
