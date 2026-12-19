-- OAuth 2.1 para el conector MCP (/api/mcp): registro dinámico, código con PKCE y tokens.
-- Solo el servidor (service role) toca estas tablas. Códigos y tokens se guardan como huella (sha256), nunca en texto.
create table if not exists public.oauth_clientes (
  client_id text primary key,
  nombre text,
  redirect_uris text[] not null,
  creado timestamptz not null default now()
);
create table if not exists public.oauth_codigos (
  huella text primary key,
  client_id text not null references public.oauth_clientes (client_id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text,
  vence timestamptz not null
);
create table if not exists public.oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  client_id text not null references public.oauth_clientes (client_id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  acceso text not null unique,
  acceso_vence timestamptz not null,
  renovar text not null unique,
  renovar_vence timestamptz not null,
  scope text,
  creado timestamptz not null default now(),
  ultimo_uso timestamptz
);
alter table public.oauth_clientes enable row level security;
alter table public.oauth_codigos enable row level security;
alter table public.oauth_tokens enable row level security;
revoke all on public.oauth_clientes, public.oauth_codigos, public.oauth_tokens from anon, authenticated;

-- Si alguien cambia la contraseña, se le revocan los accesos OAuth (la clave fija de "Mi cuenta" sigue)
create or replace function public._revocar_oauth() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    delete from public.oauth_tokens where profile_id = new.id;
    delete from public.oauth_codigos where profile_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists revocar_oauth on auth.users;
create trigger revocar_oauth after update of encrypted_password on auth.users for each row execute function public._revocar_oauth();
