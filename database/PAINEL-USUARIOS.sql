-- Vértice: painel de usuários do dono. Só lê. Não muda nenhum registro.
-- Devolve e-mail, nome, datas e se é fundador. Nunca devolve valores financeiros.
create or replace function public.vertice_admin_users()
returns table (
  id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  confirmed boolean,
  last_sign_in_at timestamptz,
  last_activity_at timestamptz,
  founder boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Confere no próprio banco (não só no token) se quem chamou é o dono.
  if auth.uid() is null or not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and coalesce((u.raw_app_meta_data ->> 'vertice_owner')::boolean, false)
  ) then
    raise exception 'VERTICE_NOT_OWNER' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text, left(coalesce(u.raw_user_meta_data ->> 'display_name', ''), 60),
      u.created_at, u.email_confirmed_at is not null, u.last_sign_in_at, s.updated_at,
      coalesce((u.raw_app_meta_data ->> 'vertice_founder')::boolean, false)
        or coalesce((u.raw_app_meta_data ->> 'vertice_owner')::boolean, false)
    from auth.users u
    left join public.vertice_states s on s.user_id = u.id
    where u.deleted_at is null
    order by u.created_at desc;
end;
$$;
revoke all on function public.vertice_admin_users() from public, anon;
grant execute on function public.vertice_admin_users() to authenticated;
notify pgrst, 'reload schema';

-- Selo de fundador (conta do dono).
-- update auth.users set raw_app_meta_data = raw_app_meta_data || '{"vertice_founder": true}'::jsonb
--  where coalesce((raw_app_meta_data ->> 'vertice_owner')::boolean, false);
