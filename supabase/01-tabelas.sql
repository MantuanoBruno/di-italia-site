-- =====================================================================
-- 01-tabelas.sql  ·  Tabelas do CRM no Supabase
-- Como usar: Supabase > SQL Editor > colar este arquivo inteiro > Run.
-- Pode rodar de novo sem problema (usa "if not exists").
--
-- Ideia geral ("prédio com apartamentos"):
--   empresas  = cada restaurante cliente do sistema (Di Itália é o primeiro)
--   membros   = quem trabalha em cada restaurante e com qual papel
--   registros = os dados do CRM (clientes, pedidos, pratos...). Cada item é uma linha,
--               com o objeto inteiro guardado na coluna "dados" (formato JSON).
-- =====================================================================

-- Cada restaurante
create table if not exists public.empresas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  cidade     text,
  -- Opções da empresa que valem antes do login do funcionário. Ex.:
  -- {"modoEntrada": "individual"}  cada um entra com e-mail e senha
  -- {"modoEntrada": "pin"}         computador da loja logado + PIN de cada pessoa
  config     jsonb not null default '{"modoEntrada": "individual"}',
  criada_em  timestamptz not null default now()
);

-- Quem trabalha em cada restaurante
create table if not exists public.membros (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas(id) on delete cascade,
  -- Pessoa do login (auth.users). Fica vazio para quem só usa PIN no balcão.
  usuario_id  uuid references auth.users(id) on delete cascade,
  nome        text not null,
  papel       text not null check (papel in ('dono', 'gerente', 'caixa', 'atendente', 'cozinha', 'entregador')),
  ativo       boolean not null default true,
  -- Liga o membro ao cadastro de Equipe do CRM (usado para o entregador ver só as entregas dele).
  equipe_id   text,
  -- PIN do balcão, guardado "embaralhado" (hash). Nunca o número puro.
  pin_hash    text,
  criado_em   timestamptz not null default now(),
  unique (empresa_id, usuario_id)
);

-- Os dados do CRM
create table if not exists public.registros (
  empresa_id      uuid not null references public.empresas(id) on delete cascade,
  tipo            text not null,   -- nome da lista no app.js: 'clientes', 'pedidos', 'config'...
  id              text not null,   -- o mesmo id que o item já tem no CRM
  dados           jsonb not null,  -- o objeto inteiro
  apagado         boolean not null default false,  -- "lixeira": apagar só marca, não some de vez
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid default auth.uid(),
  primary key (empresa_id, tipo, id)
);

create index if not exists registros_atualizados on public.registros (empresa_id, atualizado_em);

-- Sempre que uma linha muda, anota quando e quem mudou.
create or replace function public.marcar_atualizacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end $$;

drop trigger if exists registros_marcar on public.registros;
create trigger registros_marcar before insert or update on public.registros
  for each row execute function public.marcar_atualizacao();
