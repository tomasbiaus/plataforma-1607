-- Referencias: reels, videos y links con portada y tags, y un link privado por cliente (/r/<token>).
-- Una referencia puede ir a varios clientes, o a ninguno (queda en la biblioteca del estudio).
create table if not exists public.referencias (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  plataforma text not null default 'web' check (plataforma in ('instagram', 'tiktok', 'youtube', 'vimeo', 'pinterest', 'web')),
  titulo text not null default '',
  autor text not null default '',
  nota text not null default '',            -- la ve el cliente
  tags text[] not null default '{}',
  portada text,                             -- ruta en el bucket "referencias"
  clientes uuid[] not null default '{}',
  creado_por uuid references public.profiles (id) on delete set null default auth.uid(),
  creado timestamptz not null default now()
);
create index if not exists referencias_clientes_idx on public.referencias using gin (clientes);

create table if not exists public.referencias_links (
  cliente_id uuid primary key references public.clientes (id) on delete cascade,
  token text not null unique,
  activo boolean not null default true,
  creado timestamptz not null default now()
);

alter table public.referencias enable row level security;
alter table public.referencias_links enable row level security;
revoke all on public.referencias, public.referencias_links from anon;
grant select, insert, update, delete on public.referencias to authenticated;
grant select on public.referencias_links to authenticated;

drop policy if exists "equipo gestiona referencias" on public.referencias;
create policy "equipo gestiona referencias" on public.referencias for all to authenticated
  using (public.es_equipo()) with check (public.es_equipo());
drop policy if exists "equipo ve links de referencias" on public.referencias_links;
create policy "equipo ve links de referencias" on public.referencias_links for select to authenticated
  using (public.es_equipo());

-- Crea el link de un cliente, o lo cambia por uno nuevo (el anterior deja de funcionar)
create or replace function public.referencias_link_nuevo(cliente uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare t text;
begin
  if not coalesce(public.es_equipo(), false) then raise exception 'Solo el equipo puede crear links'; end if;
  select clave || '-' || encode(gen_random_bytes(12), 'hex') into t from public.clientes where id = cliente;
  if t is null then raise exception 'No encontré ese cliente'; end if;
  insert into public.referencias_links (cliente_id, token) values (cliente, t)
  on conflict (cliente_id) do update set token = excluded.token, activo = true, creado = now();
  return t;
end $$;

create or replace function public.referencias_link_activo(cliente uuid, activo_ boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.es_equipo(), false) then raise exception 'Solo el equipo puede cambiar links'; end if;
  update public.referencias_links set activo = activo_ where cliente_id = cliente;
end $$;

-- Lo único que se puede leer sin cuenta: las referencias de UN cliente, sabiendo su link completo.
-- No devuelve ids de clientes ni a quién más se le mandó cada referencia.
create or replace function public.referencias_ver(token_ text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'cliente', c.nombre,
    'referencias', coalesce((
      select json_agg(json_build_object('id', r.id, 'url', r.url, 'plataforma', r.plataforma, 'titulo', r.titulo,
        'autor', r.autor, 'nota', r.nota, 'tags', r.tags, 'portada', r.portada, 'creado', r.creado) order by r.creado desc)
      from public.referencias r where l.cliente_id = any (r.clientes)), '[]'::json))
  from public.referencias_links l join public.clientes c on c.id = l.cliente_id
  where l.token = token_ and l.activo;
$$;

revoke execute on function public.referencias_link_nuevo(uuid), public.referencias_link_activo(uuid, boolean) from public, anon;
grant execute on function public.referencias_link_nuevo(uuid), public.referencias_link_activo(uuid, boolean) to authenticated;
revoke execute on function public.referencias_ver(text) from public;
grant execute on function public.referencias_ver(text) to anon, authenticated;

-- Portadas: bucket público con nombres al azar (son miniaturas de publicaciones que ya son públicas).
-- Solo el equipo sube, borra o puede listar.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('referencias', 'referencias', true, 6291456, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
      on conflict (id) do nothing;
    execute 'drop policy if exists "equipo gestiona portadas" on storage.objects';
    execute $p$ create policy "equipo gestiona portadas" on storage.objects for all to authenticated
      using (bucket_id = 'referencias' and public.es_equipo()) with check (bucket_id = 'referencias' and public.es_equipo()) $p$;
  end if;
end $$;
