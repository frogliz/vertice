-- Vértice: tira permissões que o app não usa. Não lê, não muda e não apaga nenhum registro.
-- Pode rodar mais de uma vez. Desfazer: veja o final do arquivo.
begin;

-- O app só lê, cria e atualiza a própria linha. Apagar e "truncate" ficam proibidos para usuários logados.
revoke delete, truncate, references, trigger on table public.vertice_states from authenticated;
revoke all on table public.vertice_states from anon, public;

-- Tabelas internas de backup e segurança: já ficam fora da API, mas ganham RLS como segunda camada.
-- O dono (postgres), usado pelo backup automático, continua com acesso normal.
alter table if exists vertice_backup.snapshots enable row level security;
alter table if exists vertice_security.rate enable row level security;
alter table if exists vertice_security.events enable row level security;

commit;

-- Conferir:
-- select grantee, privilege_type from information_schema.role_table_grants
--  where table_schema = 'public' and table_name = 'vertice_states' and grantee in ('anon','authenticated');
-- Esperado: authenticated com SELECT, INSERT e UPDATE. Nada para anon.

-- Desfazer (só se algo parar de funcionar):
-- grant delete on table public.vertice_states to authenticated;
-- alter table vertice_backup.snapshots disable row level security;
