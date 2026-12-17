-- Claves personales para conectar un asistente de IA (Instinct, Claude, etc.) por MCP: /api/mcp
-- La clave se muestra una sola vez; en la base solo queda su huella (sha256).
create table if not exists public.claves_api (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  nombre text not null default 'Asistente',
  huella text not null unique,
  pista text not null,               -- últimos 4 caracteres, para reconocerla
  creado timestamptz not null default now(),
  ultimo_uso timestamptz
);
alter table public.claves_api enable row level security;
grant select, delete on public.claves_api to authenticated;
drop policy if exists "cada uno ve sus claves" on public.claves_api;
create policy "cada uno ve sus claves" on public.claves_api for select to authenticated using (profile_id = auth.uid());
drop policy if exists "cada uno borra sus claves" on public.claves_api;
create policy "cada uno borra sus claves" on public.claves_api for delete to authenticated using (profile_id = auth.uid());

create or replace function public.crear_clave_api(nombre_ text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare clave text;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and rol in ('admin', 'equipo')) then
    raise exception 'Solo el equipo puede crear claves';
  end if;
  clave := '1607_' || encode(gen_random_bytes(24), 'hex');
  insert into public.claves_api (profile_id, nombre, huella, pista)
  values (auth.uid(), coalesce(nullif(trim(nombre_), ''), 'Asistente'), encode(digest(clave, 'sha256'), 'hex'), right(clave, 4));
  return clave;
end $$;
grant execute on function public.crear_clave_api(text) to authenticated;
