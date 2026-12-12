-- =====================================================================
-- 04-pin-e-equipe.sql  ·  PIN do balcão e tela "Equipe e acessos"
-- Rodar depois do 02-seguranca.sql. Pode rodar de novo sem problema.
--
-- O PIN nunca fica "aberto" no banco: guardamos só um embaralhado (hash bcrypt).
-- Ninguém consegue ler esse hash pelo site; o banco é quem confere o PIN
-- (função conferir_pin) e bloqueia por 1 minuto depois de 5 erros seguidos.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

alter table public.membros add column if not exists pin_erros integer not null default 0;
alter table public.membros add column if not exists pin_bloqueado_ate timestamptz;

-- O site pode ler e mudar só estas colunas (pin_hash e o controle de erros ficam escondidos).
revoke select, insert, update on public.membros from authenticated;
grant select (id, empresa_id, usuario_id, nome, papel, ativo, equipe_id, criado_em) on public.membros to authenticated;
grant insert (empresa_id, nome, papel, ativo, equipe_id) on public.membros to authenticated;
grant update (nome, papel, ativo, equipe_id) on public.membros to authenticated;

-- Lista da equipe para a tela "Equipe e acessos" (diz se tem PIN, sem mostrar o PIN).
create or replace function public.equipe_acessos(e uuid)
returns table (id uuid, nome text, papel text, ativo boolean, equipe_id text, tem_login boolean, tem_pin boolean, sou_eu boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, m.nome, m.papel, m.ativo, m.equipe_id, m.usuario_id is not null, m.pin_hash is not null,
         m.usuario_id = (select auth.uid())
  from public.membros m
  where m.empresa_id = e and public.meu_papel(e) is not null
  order by m.ativo desc, m.nome
$$;

-- Definir ou trocar o PIN: o dono (de qualquer pessoa) ou a própria pessoa.
create or replace function public.definir_pin(m uuid, pin text) returns void
language plpgsql security definer set search_path = '' as $$
declare alvo public.membros;
begin
  select * into alvo from public.membros where id = m;
  if alvo.id is null then raise exception 'Pessoa não encontrada'; end if;
  if not (public.meu_papel(alvo.empresa_id) = 'dono' or alvo.usuario_id = (select auth.uid())) then
    raise exception 'Sem permissão para mudar este PIN';
  end if;
  if pin is null or pin !~ '^[0-9]{4,8}$' then raise exception 'O PIN precisa ter de 4 a 8 números'; end if;
  update public.membros
     set pin_hash = extensions.crypt(pin, extensions.gen_salt('bf')), pin_erros = 0, pin_bloqueado_ate = null
   where id = m;
end $$;

-- Tirar o PIN de alguém (só o dono).
create or replace function public.remover_pin(m uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e uuid;
begin
  select empresa_id into e from public.membros where id = m;
  if public.meu_papel(e) is distinct from 'dono' then raise exception 'Só o dono pode remover PIN'; end if;
  update public.membros set pin_hash = null, pin_erros = 0, pin_bloqueado_ate = null where id = m;
end $$;

-- Conferir o PIN no balcão. Devolve {ok, motivo, nome, papel, equipe_id}.
create or replace function public.conferir_pin(m uuid, pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare alvo public.membros;
begin
  select * into alvo from public.membros where id = m;
  if alvo.id is null or public.meu_papel(alvo.empresa_id) is null then
    return json_build_object('ok', false, 'motivo', 'Pessoa não encontrada');
  end if;
  if not alvo.ativo or alvo.pin_hash is null then
    return json_build_object('ok', false, 'motivo', 'Esta pessoa não tem PIN ativo');
  end if;
  if alvo.pin_bloqueado_ate is not null and alvo.pin_bloqueado_ate > now() then
    return json_build_object('ok', false, 'motivo', 'Muitas tentativas. Espere 1 minuto.');
  end if;
  if alvo.pin_hash = extensions.crypt(coalesce(pin, ''), alvo.pin_hash) then
    update public.membros set pin_erros = 0, pin_bloqueado_ate = null where id = m;
    return json_build_object('ok', true, 'nome', alvo.nome, 'papel', alvo.papel, 'equipe_id', alvo.equipe_id);
  end if;
  update public.membros
     set pin_erros = case when pin_erros + 1 >= 5 then 0 else pin_erros + 1 end,
         pin_bloqueado_ate = case when pin_erros + 1 >= 5 then now() + interval '1 minute' else null end
   where id = m;
  return json_build_object('ok', false, 'motivo', 'PIN incorreto');
end $$;

revoke execute on function public.equipe_acessos(uuid), public.definir_pin(uuid, text),
  public.remover_pin(uuid), public.conferir_pin(uuid, text) from anon, public;
grant execute on function public.equipe_acessos(uuid), public.definir_pin(uuid, text),
  public.remover_pin(uuid), public.conferir_pin(uuid, text) to authenticated;

-- O dono não pode tirar o próprio papel de dono nem se desativar (para ninguém ficar trancado para fora).
create or replace function public.proteger_dono() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.usuario_id = (select auth.uid()) and old.papel = 'dono' and (new.papel <> 'dono' or not new.ativo) then
    raise exception 'Você não pode tirar o seu próprio acesso de dono';
  end if;
  return new;
end $$;
drop trigger if exists membros_proteger_dono on public.membros;
create trigger membros_proteger_dono before update on public.membros
  for each row execute function public.proteger_dono();
