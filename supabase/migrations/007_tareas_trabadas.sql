-- Pedidos trabados: los que llevan 2 o más días hábiles sin cambiar de estado (Sin empezar / En curso).
-- 1) Cada tarea guarda desde cuándo está en su estado actual.
-- 2) Todos los días hábiles a las 9 (Argentina) se avisa a cada responsable en la campanita
--    y se manda un resumen a Slack.

alter table public.tareas add column if not exists estado_desde timestamptz not null default now();

-- Las que ya estaban cargadas: cuentan desde su última modificación (último movimiento del historial o creación)
update public.tareas t set estado_desde = greatest(t.creado, coalesce((select max(h.creado) from public.tarea_historial h where h.tarea_id = t.id), t.creado));

create or replace function public._estado_desde() returns trigger
language plpgsql as $$
begin
  if new.estado is distinct from old.estado then new.estado_desde := now(); end if;
  return new;
end $$;
drop trigger if exists estado_desde on public.tareas;
create trigger estado_desde before update on public.tareas for each row execute function public._estado_desde();

-- Días hábiles (lunes a viernes) transcurridos desde una fecha, en hora de Argentina
create or replace function public.dias_habiles(desde timestamptz) returns int
language sql stable as $$
  select count(*)::int from generate_series(
    (desde at time zone 'America/Argentina/Buenos_Aires')::date + 1,
    (now() at time zone 'America/Argentina/Buenos_Aires')::date, interval '1 day') d
  where extract(isodow from d) < 6
$$;
grant execute on function public.dias_habiles(timestamptz) to authenticated;

-- El aviso diario
create or replace function public.avisar_trabadas() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; resumen text := ''; sitio text; total int := 0;
begin
  for r in
    select t.id, t.titulo, t.estado, t.proyecto_id, t.privada, public.dias_habiles(t.estado_desde) as dias,
           coalesce(c.nombre, '') as cliente, tr.profile_id, p.nombre as persona
    from public.tareas t
    join public.tarea_responsables tr on tr.tarea_id = t.id
    join public.profiles p on p.id = tr.profile_id and p.rol in ('admin', 'equipo')
    left join public.clientes c on c.id = t.cliente_id
    where not t.archivada and t.estado in ('pendiente', 'curso') and public.dias_habiles(t.estado_desde) >= 2
    order by p.nombre, public.dias_habiles(t.estado_desde) desc
  loop
    -- una vez por día y por tarea
    if not exists (select 1 from public.notificaciones where para = r.profile_id and tarea_id = r.id and tipo = 'trabada'
                   and creado > now() - interval '20 hours') then
      insert into public.notificaciones (para, tipo, texto, detalle, proyecto_id, tarea_id)
      values (r.profile_id, 'trabada',
        r.titulo || ' lleva ' || r.dias || ' días ' || case r.estado when 'pendiente' then 'sin empezar' else 'en curso sin avanzar' end,
        nullif(r.cliente, ''), r.proyecto_id, r.id);
      n := n + 1;
    end if;
    if not r.privada then
      resumen := resumen || E'\n• *' || r.persona || '*: ' || r.titulo
        || case when r.cliente <> '' then ' · _' || r.cliente || '_' else '' end
        || ' — ' || r.dias || ' días ' || case r.estado when 'pendiente' then 'sin empezar' else 'en curso' end;
      total := total + 1;
    end if;
  end loop;
  if total > 0 then
    select a.sitio into sitio from public.avisos_config a where id = 1;
    perform public._slack(':hourglass_flowing_sand: *Pedidos trabados (' || total || ')* — hace 2 días hábiles o más que no cambian de estado:'
      || resumen || E'\n<' || coalesce(sitio, '') || '|Abrir la plataforma>');
  end if;
  return n;
end $$;
revoke execute on function public.avisar_trabadas() from public, anon, authenticated;

-- Todos los días hábiles a las 9:00 de Argentina (12:00 UTC)
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'avisar-trabadas';
  perform cron.schedule('avisar-trabadas', '0 12 * * 1-5', 'select public.avisar_trabadas()');
exception when others then raise notice 'pg_cron no disponible: %', sqlerrm;
end $$;
