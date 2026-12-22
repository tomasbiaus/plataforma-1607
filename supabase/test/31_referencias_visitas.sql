-- Correr después de 30_referencias.sql
\set ON_ERROR_STOP 1
create or replace function pg_temp.como(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
select token as t from referencias_links where cliente_id = '10000000-0000-0000-0000-000000000001' \gset
select pg_temp.como(''); set role anon;
select referencias_visita(:'t', '90000000-0000-0000-0000-000000000001', true);
select referencias_visita(:'t', '90000000-0000-0000-0000-000000000001', true);
select referencias_visita(:'t', '90000000-0000-0000-0000-000000000002', false);
select referencias_visita('inventado', '90000000-0000-0000-0000-000000000003', false);
do $$ begin perform * from referencias_entradas; raise exception 'FALLA'; exception when insufficient_privilege then raise notice 'ok anon no ve entradas'; end $$;
do $$ begin perform * from referencias_visitas; raise exception 'FALLA'; exception when insufficient_privilege then raise notice 'ok anon no ve visitas'; end $$;
reset role; select pg_temp.como('00000000-0000-0000-0000-00000000000c'); set role authenticated;
select 'cliente logueado no ve entradas' t, count(*) = 0 from referencias_entradas;
reset role; select pg_temp.como('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select referencias_visita(:'t', '90000000-0000-0000-0000-000000000004', false);
select 'equipo ve 2 entradas, 2 dispositivos' t, count(*) = 1 and min(veces) = 2 and min(dispositivos) = 2, min(recientes::text) from referencias_entradas;
do $$ begin insert into referencias_visitas (cliente_id, visitante) values ('10000000-0000-0000-0000-000000000001', gen_random_uuid()); raise exception 'FALLA'; exception when insufficient_privilege then raise notice 'ok nadie inventa visitas'; end $$;
reset role;
