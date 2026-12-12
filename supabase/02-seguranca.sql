-- =====================================================================
-- 02-seguranca.sql  ·  Quem pode ver e mudar o quê (Row Level Security)
-- Rodar DEPOIS do 01-tabelas.sql. Pode rodar de novo sem problema.
--
-- A chave pública do site (publishable key) fica no código do CRM. Isso é seguro
-- porque o banco só entrega o que as regras abaixo permitem para a pessoa logada.
-- =====================================================================

alter table public.empresas  enable row level security;
alter table public.membros   enable row level security;
alter table public.registros enable row level security;

-- Visitante sem login não acessa nada. Usuário logado passa pelas regras (policies).
revoke all on public.empresas, public.membros, public.registros from anon;
grant usage on schema public to authenticated;
grant select, update                 on public.empresas  to authenticated;
grant select, insert, update, delete on public.membros   to authenticated;
grant select, insert, update, delete on public.registros to authenticated;

-- ---------- Funções de apoio ----------
-- "security definer" = a função consegue ler a tabela membros mesmo com as regras ligadas
-- (sem isso, a regra de membros dependeria dela mesma e ficaria em círculo).

-- Qual o meu papel neste restaurante? (null = não sou membro)
create or replace function public.meu_papel(e uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.papel from public.membros m
  where m.empresa_id = e and m.usuario_id = (select auth.uid()) and m.ativo
  limit 1
$$;

-- Meu id no cadastro de Equipe do CRM (para o entregador)
create or replace function public.minha_equipe(e uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.equipe_id from public.membros m
  where m.empresa_id = e and m.usuario_id = (select auth.uid()) and m.ativo
  limit 1
$$;

-- Tabela de permissões por papel. acao = 'ler' ou 'gravar'.
-- Para mudar o que um papel pode fazer, é só editar as listas aqui e rodar de novo.
-- Obs.: 'config' guarda também os contadores (número do pedido), por isso quem lança
-- pedido precisa gravar 'config'. Na fase 2 os contadores saem de lá.
create or replace function public.pode(e uuid, t text, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    case public.meu_papel(e)
      when 'dono' then true
      when 'gerente' then t not in ('contas', 'fornecedores', 'custosFixos')
      when 'caixa' then case acao
        when 'ler' then t = any (array['pedidos','clientes','caixas','vendas','recebiveis','acertos','reservas',
                                       'cardapio','categorias','grupos','formas','canais','cupons','bairros','faixas',
                                       'turnos','equipe','config'])
        else t = any (array['pedidos','clientes','caixas','vendas','recebiveis','acertos','reservas','config'])
      end
      when 'atendente' then case acao
        when 'ler' then t = any (array['pedidos','clientes','cardapio','categorias','grupos','formas','canais',
                                       'cupons','turnos','equipe','config'])
        else t = any (array['pedidos','clientes','config'])
      end
      when 'cozinha' then case acao
        when 'ler' then t = any (array['pedidos','cardapio','categorias','grupos','turnos','config'])
        else t = 'pedidos'
      end
      when 'entregador' then case acao
        when 'ler' then t = any (array['pedidos','bairros','config'])
        else t = 'pedidos'
      end
    end, false)
$$;

-- O entregador só enxerga os pedidos em que ele é o entregador.
create or replace function public.pode_linha(e uuid, t text, d jsonb, acao text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.pode(e, t, acao)
     and (public.meu_papel(e) <> 'entregador' or t <> 'pedidos'
          or d->>'entregadorId' = public.minha_equipe(e))
$$;

revoke execute on function public.meu_papel(uuid), public.minha_equipe(uuid),
  public.pode(uuid, text, text), public.pode_linha(uuid, text, jsonb, text) from anon, public;
grant execute on function public.meu_papel(uuid), public.minha_equipe(uuid),
  public.pode(uuid, text, text), public.pode_linha(uuid, text, jsonb, text) to authenticated;

-- ---------- Regras: empresas ----------
drop policy if exists empresas_ver on public.empresas;
create policy empresas_ver on public.empresas for select to authenticated
  using (public.meu_papel(id) is not null);

drop policy if exists empresas_dono_muda on public.empresas;
create policy empresas_dono_muda on public.empresas for update to authenticated
  using (public.meu_papel(id) = 'dono') with check (public.meu_papel(id) = 'dono');

-- ---------- Regras: membros ----------
-- Todo membro vê a lista de colegas do mesmo restaurante. Só o dono convida, muda e remove.
drop policy if exists membros_ver on public.membros;
create policy membros_ver on public.membros for select to authenticated
  using (public.meu_papel(empresa_id) is not null);

drop policy if exists membros_dono_inclui on public.membros;
create policy membros_dono_inclui on public.membros for insert to authenticated
  with check (public.meu_papel(empresa_id) = 'dono');

drop policy if exists membros_dono_muda on public.membros;
create policy membros_dono_muda on public.membros for update to authenticated
  using (public.meu_papel(empresa_id) = 'dono') with check (public.meu_papel(empresa_id) = 'dono');

drop policy if exists membros_dono_remove on public.membros;
create policy membros_dono_remove on public.membros for delete to authenticated
  using (public.meu_papel(empresa_id) = 'dono');

-- ---------- Regras: registros (os dados do CRM) ----------
drop policy if exists registros_ver on public.registros;
create policy registros_ver on public.registros for select to authenticated
  using (public.pode_linha(empresa_id, tipo, dados, 'ler'));

drop policy if exists registros_incluir on public.registros;
create policy registros_incluir on public.registros for insert to authenticated
  with check (public.pode_linha(empresa_id, tipo, dados, 'gravar'));

drop policy if exists registros_mudar on public.registros;
create policy registros_mudar on public.registros for update to authenticated
  using (public.pode_linha(empresa_id, tipo, dados, 'gravar'))
  with check (public.pode_linha(empresa_id, tipo, dados, 'gravar'));

-- Apagar de verdade: só o dono (os outros marcam "apagado = true").
drop policy if exists registros_apagar on public.registros;
create policy registros_apagar on public.registros for delete to authenticated
  using (public.meu_papel(empresa_id) = 'dono');
