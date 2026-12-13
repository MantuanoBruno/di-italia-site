// =====================================================================
// Edge Function "convidar-membro"  ·  roda no servidor do Supabase
// ---------------------------------------------------------------------
// Por que no servidor? Para criar a conta de outra pessoa e mandar o e-mail
// de convite é preciso a CHAVE SECRETA do Supabase. Ela nunca pode ir para o
// site (qualquer um veria no navegador). Aqui ela fica guardada pelo Supabase.
//
// O site chama esta função com o login de quem está usando. A função confere
// se essa pessoa é DONO do restaurante e só então:
//   acao "convidar": cria o convite (ou reaproveita a conta, se o e-mail já
//                    existir) e liga a pessoa ao restaurante com o papel escolhido;
//   acao "reenviar": manda o e-mail de convite de novo (quem ainda não entrou).
//
// Publicar: painel do Supabase > Edge Functions > convidar-membro (colar este
// arquivo) com "Verify JWT" DESLIGADO: a conferência do login é feita aqui.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const PAPEIS = ['dono', 'gerente', 'caixa', 'atendente', 'cozinha', 'entregador'];
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const erro = (mensagem: string, status = 400) => resposta({ ok: false, erro: mensagem }, status);

function chaveSecreta(): string {
  // Projetos novos: SUPABASE_SECRET_KEYS (JSON). Projetos antigos: SUPABASE_SERVICE_ROLE_KEY.
  try {
    const chaves = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    if (chaves.default) return chaves.default;
  } catch (_) { /* segue para a chave antiga */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return erro('Use POST', 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chaveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Quem está pedindo? (o login vem no cabeçalho Authorization)
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: quem, error: erroLogin } = await admin.auth.getUser(token);
  if (erroLogin || !quem?.user) return erro('Entre de novo no sistema e tente outra vez.', 401);

  let corpo: Record<string, string> = {};
  try { corpo = await req.json(); } catch (_) { return erro('Pedido inválido'); }
  const acao = corpo.acao || 'convidar';
  const empresa = String(corpo.empresa_id || '');
  if (!empresa) return erro('Restaurante não informado');

  // 2. Só o dono (ativo) do restaurante pode convidar.
  const { data: eu } = await admin.from('membros').select('papel, ativo')
    .eq('empresa_id', empresa).eq('usuario_id', quem.user.id).maybeSingle();
  if (!eu || !eu.ativo || eu.papel !== 'dono') return erro('Só o dono do restaurante pode convidar pessoas.', 403);

  // Para onde o link do e-mail leva (tem que estar na lista de URLs permitidas do Supabase).
  const destino = /^https:\/\//.test(corpo.redirectTo || '') ? corpo.redirectTo : undefined;

  // ---- Reenviar o convite ----
  if (acao === 'reenviar') {
    const { data: m } = await admin.from('membros').select('usuario_id, nome')
      .eq('id', corpo.membro_id).eq('empresa_id', empresa).maybeSingle();
    if (!m?.usuario_id) return erro('Esta pessoa não tem convite por e-mail.');
    const { data: u } = await admin.auth.admin.getUserById(m.usuario_id);
    if (!u?.user?.email) return erro('Conta não encontrada.');
    if (u.user.last_sign_in_at) return erro('Esta pessoa já entrou no sistema. Se esqueceu a senha, use "Esqueci minha senha".');
    const { error } = await admin.auth.admin.inviteUserByEmail(u.user.email, { redirectTo: destino, data: { nome: m.nome } });
    if (error) return erro(traduzir(error.message));
    return resposta({ ok: true, mensagem: `Convite enviado de novo para ${u.user.email}.` });
  }

  // ---- Convidar ----
  const email = String(corpo.email || '').trim().toLowerCase();
  const nome = String(corpo.nome || '').trim().slice(0, 60);
  const papel = String(corpo.papel || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro('E-mail inválido.');
  if (!nome) return erro('Digite o nome.');
  if (!PAPEIS.includes(papel)) return erro('Papel inválido.');

  // A pessoa já tem conta? (pode trabalhar em outro restaurante, por exemplo)
  const { data: achados, error: erroBusca } = await admin.rpc('usuario_por_email', { em: email });
  if (erroBusca) return erro('Falta rodar o supabase/05-convites.sql no banco.', 500);
  const existente = achados && achados[0];
  let usuarioId: string, contaNova = false, mensagem: string;

  if (existente) {
    usuarioId = existente.id;
    const { data: jaMembro } = await admin.from('membros').select('id')
      .eq('empresa_id', empresa).eq('usuario_id', usuarioId).maybeSingle();
    if (jaMembro) return erro('Este e-mail já tem acesso a este restaurante.');
    if (!existente.confirmado) {
      const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: destino, data: { nome } });
      if (error) return erro(traduzir(error.message));
      mensagem = `Convite enviado para ${email}.`;
    } else {
      mensagem = `${email} já tem conta: é só entrar com o e-mail e a senha que já usa.`;
    }
  } else {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: destino, data: { nome } });
    if (error || !data?.user) return erro(traduzir(error?.message || 'Não foi possível convidar.'));
    usuarioId = data.user.id; contaNova = true;
    mensagem = `Convite enviado para ${email}. A pessoa cria a senha pelo link do e-mail.`;
  }

  // 3. Liga a conta ao restaurante: numa pessoa que já existe (só PIN) ou numa nova.
  let falha = null;
  if (corpo.membro_id) {
    const { data, error } = await admin.from('membros')
      .update({ usuario_id: usuarioId, nome, papel, equipe_id: corpo.equipe_id || null })
      .eq('id', corpo.membro_id).eq('empresa_id', empresa).is('usuario_id', null).select('id');
    falha = error || (!data?.length ? { message: 'Esta pessoa já tem um e-mail ligado.' } : null);
  } else {
    const { error } = await admin.from('membros')
      .insert({ empresa_id: empresa, usuario_id: usuarioId, nome, papel, equipe_id: corpo.equipe_id || null, ativo: true });
    falha = error;
  }
  if (falha) {
    if (contaNova) await admin.auth.admin.deleteUser(usuarioId); // desfaz a conta criada agora
    return erro('Não foi possível ligar a pessoa ao restaurante: ' + falha.message, 500);
  }
  return resposta({ ok: true, mensagem });
});

function traduzir(m: string): string {
  if (/rate limit|too many/i.test(m)) return 'Limite de e-mails por hora atingido. Tente de novo mais tarde.';
  if (/already been registered/i.test(m)) return 'Este e-mail já tem conta.';
  if (/smtp|sending/i.test(m)) return 'O e-mail não pôde ser enviado (confira o SMTP no Supabase).';
  return m;
}
