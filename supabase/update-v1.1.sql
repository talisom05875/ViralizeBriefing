-- Viralize Briefing v1.1: exclusão administrativa com integridade referencial.
-- Execute uma vez no SQL Editor do projeto já existente.
-- Este script NÃO apaga nenhum cliente nem briefing ao ser executado.
begin;

create or replace function public.vb_admin_delete_brief(p_brief uuid)
returns jsonb
language plpgsql security invoker
set search_path = public
as $$
declare
  paths jsonb;
begin
  perform 1 from public.vb_briefs where id=p_brief for update;
  if not found then return jsonb_build_object('deleted',false,'paths','[]'::jsonb); end if;
  select coalesce(jsonb_agg(f.object_path),'[]'::jsonb) into paths
    from public.vb_files f where f.brief_id=p_brief;
  -- O cascade das chaves estrangeiras remove comentários e metadados dos arquivos.
  delete from public.vb_briefs where id=p_brief;
  return jsonb_build_object('deleted',true,'paths',paths);
end;
$$;

create or replace function public.vb_admin_delete_client(p_client uuid)
returns jsonb
language plpgsql security invoker
set search_path = public
as $$
declare
  paths jsonb;
begin
  -- Bloqueia o cliente e seus briefings enquanto a exclusão é efetuada.
  perform 1 from public.vb_clients where id=p_client for update;
  if not found then return jsonb_build_object('deleted',false,'paths','[]'::jsonb); end if;
  perform 1 from public.vb_briefs where client_id=p_client order by id for update;
  select coalesce(jsonb_agg(f.object_path),'[]'::jsonb) into paths
    from public.vb_files f
    join public.vb_briefs b on b.id=f.brief_id where b.client_id=p_client;
  delete from public.vb_briefs where client_id=p_client;
  delete from public.vb_clients where id=p_client;
  return jsonb_build_object('deleted',true,'paths',paths);
end;
$$;

-- Somente o backend, que utiliza a chave secreta, pode executar estas funções.
revoke all on function public.vb_admin_delete_brief(uuid), public.vb_admin_delete_client(uuid) from public, anon, authenticated;
grant execute on function public.vb_admin_delete_brief(uuid), public.vb_admin_delete_client(uuid) to service_role;
commit;
