-- Correr después de 10_pruebas_rls.sql (usa los mismos usuarios)
\set ON_ERROR_STOP 1
create or replace function pg_temp.como(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
grant execute on function pg_temp.como(text) to authenticated, anon;
select pg_temp.como('00000000-0000-0000-0000-00000000000b'); set role authenticated;
insert into referencias (url, plataforma, titulo, tags, clientes) values
 ('https://www.instagram.com/reel/A/', 'instagram', 'para meso', '{pan}', '{10000000-0000-0000-0000-000000000001}'),
 ('https://www.instagram.com/reel/B/', 'instagram', 'para los dos', '{luz}', '{10000000-0000-0000-0000-000000000001,10000000-0000-0000-0000-000000000002}'),
 ('https://www.instagram.com/reel/C/', 'instagram', 'biblioteca', '{}', '{}');
select referencias_link_nuevo('10000000-0000-0000-0000-000000000001') as t1 \gset
select referencias_link_nuevo('10000000-0000-0000-0000-000000000002') as t2 \gset
reset role; select pg_temp.como(''); set role anon;
select 'meso ve 2' t, json_array_length(referencias_ver(:'t1')->'referencias');
select 'jack ve 1' t, json_array_length(referencias_ver(:'t2')->'referencias');
select 'no filtra clientes' t, referencias_ver(:'t2')::text !~ '10000000';
select 'token inventado = null' t, referencias_ver('meso') is null;
do $$ begin perform * from referencias; raise exception 'FALLA'; exception when insufficient_privilege then raise notice 'ok anon no lee la tabla'; end $$;
do $$ begin perform * from referencias_links; raise exception 'FALLA'; exception when insufficient_privilege then raise notice 'ok anon no lee los links'; end $$;
do $$ begin perform referencias_link_nuevo('10000000-0000-0000-0000-000000000001'); raise exception 'FALLA'; exception when insufficient_privilege then raise notice 'ok anon no crea links'; end $$;
reset role; select pg_temp.como('00000000-0000-0000-0000-00000000000d'); set role authenticated;
select 'cliente logueado no ve la tabla' t, count(*) = 0 from referencias;
select 'cliente logueado no ve links' t, count(*) = 0 from referencias_links;
do $$ begin perform referencias_link_nuevo('10000000-0000-0000-0000-000000000001'); raise exception 'FALLA'; exception when raise_exception then if sqlerrm = 'FALLA' then raise; end if; raise notice 'ok cliente no crea links: %', sqlerrm; end $$;
reset role; select pg_temp.como('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select referencias_link_activo('10000000-0000-0000-0000-000000000002', false);
select 'pausado = null' t, referencias_ver(:'t2') is null;
select referencias_link_nuevo('10000000-0000-0000-0000-000000000001') as t3 \gset
select 'el viejo deja de andar' t, referencias_ver(:'t1') is null and referencias_ver(:'t3') is not null;
reset role;
