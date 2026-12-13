-- =====================================================================
-- 05-convites.sql  ·  Convidar pessoas por e-mail (para usar no celular)
-- Rodar depois do 04-pin-e-equipe.sql. Pode rodar de novo sem problema.
--
-- Quem envia o convite é a Edge Function "convidar-membro"
-- (supabase/functions/convidar-membro/index.ts), porque só o servidor pode
-- usar a chave secreta do Supabase. Este arquivo só prepara o banco:
--   1. a lista da equipe passa a mostrar o e-mail e se o convite está pendente;
--   2. uma função que só o servidor usa, para achar uma conta pelo e-mail.
-- =====================================================================

-- 1. Lista da equipe com e-mail e "convite pendente" (a pessoa ainda não criou a senha).
begin;
drop function if exists public.equipe_acessos(uuid);
create function public.equipe_acessos(e uuid)
returns table (id uuid, nome text, papel text, ativo boolean, equipe_id text, tem_login boolean, tem_pin boolean,
               sou_eu boolean, email text, convite_pendente boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, m.nome, m.papel, m.ativo, m.equipe_id, m.usuario_id is not null, m.pin_hash is not null,
         m.usuario_id = (select auth.uid()),
         -- O e-mail só aparece para o dono e o gerente.
         case when public.meu_papel(e) in ('dono', 'gerente') then u.email::text end,
         -- Pendente = ainda não entrou OU entrou pelo link mas não criou a senha.
         u.id is not null and (u.last_sign_in_at is null or coalesce(u.encrypted_password, '') = '')
  from public.membros m
  left join auth.users u on u.id = m.usuario_id
  where m.empresa_id = e and public.meu_papel(e) is not null
  order by m.ativo desc, m.nome
$$;
revoke execute on function public.equipe_acessos(uuid) from anon, public;
grant execute on function public.equipe_acessos(uuid) to authenticated;
commit;

-- 2. Achar a conta de um e-mail. Só o servidor (chave secreta) pode chamar.
drop function if exists public.usuario_por_email(text);
create function public.usuario_por_email(em text)
returns table (id uuid, confirmado boolean, ja_entrou boolean, tem_senha boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email_confirmed_at is not null, u.last_sign_in_at is not null, coalesce(u.encrypted_password, '') <> ''
  from auth.users u where lower(u.email) = lower(trim(em)) limit 1
$$;
revoke execute on function public.usuario_por_email(text) from anon, authenticated, public;
grant execute on function public.usuario_por_email(text) to service_role;

-- 3. A função do servidor (chave secreta = papel service_role) precisa ler e gravar em membros.
--    Neste projeto novo o Supabase não dá essa permissão sozinho, então damos só o necessário.
grant select, insert, update on public.membros to service_role;
