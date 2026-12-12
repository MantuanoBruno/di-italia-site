-- =====================================================================
-- 03-primeiro-restaurante.sql  ·  Cria o Di Itália e coloca o dono
-- Rodar UMA vez, depois que o dono já existir em Authentication > Users
-- (convidado pelo painel do Supabase). Troque o e-mail abaixo antes de rodar.
-- =====================================================================

with nova as (
  insert into public.empresas (nome, cidade)
  values ('Di Itália · Itaipuaçu', 'Maricá, RJ')
  returning id
)
insert into public.membros (empresa_id, usuario_id, nome, papel)
select nova.id, u.id, 'Bruno', 'dono'
from nova, auth.users u
where u.email = 'EMAIL-DO-DONO@exemplo.com';
