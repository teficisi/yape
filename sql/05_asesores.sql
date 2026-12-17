-- ============================================================
--  05_asesores.sql
--  Los asesores de venta, en su propia tabla.
--
--  Antes salian de `perfiles`, que esta atada a auth.users y a un
--  rol. Eso obligaba a crear una cuenta solo para poder asignarle
--  una venta a alguien. Un asesor no necesita entrar al sistema:
--  necesita existir en una lista.
--
--  Dar de alta un asesor nuevo:
--    insert into public.asesores (nombre) values ('Juan Perez');
--
--  Idempotente: se puede volver a correr sin romper nada.
-- ============================================================

create table if not exists public.asesores (
  id        bigserial   primary key,
  nombre    text        not null unique,
  activo    boolean     not null default true,
  creado_en timestamptz not null default now()
);

comment on table public.asesores is
  'Asesores de venta. Sin cuenta ni rol: solo un nombre para asignar la venta.';

alter table public.asesores enable row level security;

drop policy if exists "asesores visibles con sesion" on public.asesores;
create policy "asesores visibles con sesion"
  on public.asesores for select to authenticated using (true);

drop policy if exists "asesores editables con sesion" on public.asesores;
create policy "asesores editables con sesion"
  on public.asesores for all to authenticated using (true) with check (true);

-- Arranque: los nombres que ya estaban en perfiles, sin su rol.
insert into public.asesores (nombre)
select btrim(nombres || ' ' || coalesce(apellidos, ''))
from public.perfiles
where activo
on conflict (nombre) do nothing;


-- ------------------------------------------------------------
-- Los cursos de prueba, visibles en las dos sedes
-- ------------------------------------------------------------
-- Con sede null, el asistente los muestra en cualquier sede.
update public.cursos set sede = null where id in ('TEST3', 'TEST5');


-- ------------------------------------------------------------
-- Verifica
-- ------------------------------------------------------------
--   select id, nombre, activo from public.asesores order by nombre;
--   select id, nombre, precio, sede from public.cursos order by precio;
