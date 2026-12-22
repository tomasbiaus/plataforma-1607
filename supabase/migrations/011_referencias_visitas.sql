-- Entradas al link privado de referencias: cuándo lo abrieron y desde qué tipo de dispositivo.
-- No guarda IP, ubicación ni nombre. "visitante" es un código al azar que queda en el navegador de quien entra.
create table if not exists public.referencias_visitas (
  id bigint generated always as identity primary key,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  visitante uuid not null,
  celular boolean not null default false,
  creado timestamptz not null default now()
);
create index if not exists referencias_visitas_idx on public.referencias_visitas (cliente_id, creado desc);
alter table public.referencias_visitas enable row level security;
revoke all on public.referencias_visitas from anon, authenticated;
grant select on public.referencias_visitas to authenticated;
create policy "equipo ve visitas" on public.referencias_visitas for select to authenticated using (public.es_equipo());

-- La llama la página del cliente al abrirse. Volver a entrar o recargar dentro de los 30 minutos cuenta como la misma visita.
create or replace function public.referencias_visita(token_ text, visitante_ uuid, celular_ boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if coalesce(public.es_equipo(), false) then return; end if;   -- el estudio no suma
  select cliente_id into c from public.referencias_links where token = token_ and activo;
  if c is null or visitante_ is null then return; end if;
  if exists (select 1 from public.referencias_visitas where cliente_id = c and visitante = visitante_ and creado > now() - interval '30 minutes') then return; end if;
  if (select count(*) from public.referencias_visitas where cliente_id = c and creado > now() - interval '1 hour') >= 100 then return; end if;  -- tope contra abusos
  insert into public.referencias_visitas (cliente_id, visitante, celular) values (c, visitante_, coalesce(celular_, false));
end $$;
revoke execute on function public.referencias_visita(text, uuid, boolean) from public;
grant execute on function public.referencias_visita(text, uuid, boolean) to anon, authenticated;

-- Resumen por cliente (respeta los permisos de quien consulta)
create or replace view public.referencias_entradas with (security_invoker = true) as
  select cliente_id, count(*)::int as veces, count(distinct visitante)::int as dispositivos, max(creado) as ultima,
    to_json((array_agg(json_build_object('cuando', creado, 'celular', celular) order by creado desc))[1:8]) as recientes
  from public.referencias_visitas group by cliente_id;
revoke all on public.referencias_entradas from anon, authenticated;
grant select on public.referencias_entradas to authenticated;
