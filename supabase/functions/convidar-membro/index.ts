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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Sites para onde o link do e-mail pode levar (secret opcional SITES_PERMITIDOS, separados por vírgula).
const SITES = (Deno.env.get('SITES_PERMITIDOS') || 'https://diitalia-itaipuacu.netlify.app').split(',').map((x) => x.trim());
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
  try {
    return await atender(req);
  } catch (e) {
    console.error(e);
    return erro('Erro no servidor de convites. Tente de novo.', 500);
  }
});

async function atender(req: Request): Promise<Response> {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chaveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Quem está pedindo? (o login vem no cabeçalho Authorization)
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: quem, error: erroLogin } = await admin.auth.getUser(token);
  if (erroLogin || !quem?.user) return erro('Entre de novo no sistema e tente outra vez.', 401);

  let corpo: Record<string, unknown> = {};
  try { corpo = await req.json(); } catch (_) { return erro('Pedido inválido'); }
  const texto = (v: unknown) => (typeof v === 'string' ? v : '');
  const acao = texto(corpo.acao) || 'convidar';
  const empresa = texto(corpo.empresa_id);
  const membroId = texto(corpo.membro_id);
  const equipeId = texto(corpo.equipe_id).slice(0, 100) || null;
  if (!UUID.test(empresa)) return erro('Restaurante não informado');
  if (membroId && !UUID.test(membroId)) return erro('Pessoa inválida');

  // 2. Só o dono (ativo) do restaurante pode convidar.
  const { data: eu, error: erroEu } = await admin.from('membros').select('papel, ativo')
    .eq('empresa_id', empresa).eq('usuario_id', quem.user.id).maybeSingle();
  if (erroEu) throw erroEu;
  if (!eu || !eu.ativo || eu.papel !== 'dono') return erro('Só o dono do restaurante pode convidar pessoas.', 403);

  // Para onde o link do e-mail leva: só páginas do CRM nos sites permitidos.
  let destino: string | undefined;
  try {
    const u = new URL(texto(corpo.redirectTo));
    if (SITES.includes(u.origin) && u.pathname.startsWith('/crm/')) destino = u.href;
  } catch (_) { /* sem destino: o Supabase usa o Site URL */ }

  // Manda o e-mail certo para a situação da conta.
  async function enviarEmail(email: string, nome: string, conta: { confirmado: boolean; tem_senha: boolean } | null) {
    if (!conta || !conta.confirmado) {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: destino, data: { nome } });
      if (error) throw new Erro(traduzir(error.message));
      return data?.user?.id as string;
    }
    if (!conta.tem_senha) { // clicou no convite mas não criou a senha: manda o link de criar senha
      const { error } = await admin.auth.resetPasswordForEmail(email, { redirectTo: destino });
      if (error) throw new Erro(traduzir(error.message));
    }
    return null;
  }
  async function contaDoEmail(email: string) {
    const { data, error } = await admin.rpc('usuario_por_email', { em: email });
    if (error) throw new Erro('Falta rodar o supabase/05-convites.sql no banco.');
    return (data && data[0]) || null;
  }

  try {
    // ---- Reenviar o convite ----
    if (acao === 'reenviar') {
      const { data: m, error: e1 } = await admin.from('membros').select('usuario_id, nome')
        .eq('id', membroId).eq('empresa_id', empresa).maybeSingle();
      if (e1) throw e1;
      if (!m?.usuario_id) return erro('Esta pessoa não tem convite por e-mail.');
      const { data: u } = await admin.auth.admin.getUserById(m.usuario_id);
      const email = u?.user?.email;
      if (!email) return erro('Conta não encontrada.');
      const conta = await contaDoEmail(email);
      if (conta && conta.ja_entrou && conta.tem_senha) {
        return erro('Esta pessoa já criou a senha. Se esqueceu, use "Esqueci minha senha" na tela de entrar.');
      }
      await enviarEmail(email, m.nome, conta);
      return resposta({ ok: true, mensagem: `E-mail enviado de novo para ${email}.` });
    }

    // ---- Convidar ----
    const email = texto(corpo.email).trim().toLowerCase();
    const nome = texto(corpo.nome).trim().slice(0, 60);
    const papel = texto(corpo.papel);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return erro('E-mail inválido.');
    if (!nome) return erro('Digite o nome.');
    if (!PAPEIS.includes(papel)) return erro('Papel inválido.');

    // Se for para uma pessoa que já existe (só PIN), confere ANTES de mandar qualquer e-mail.
    if (membroId) {
      const { data: alvo, error: e2 } = await admin.from('membros').select('id, usuario_id')
        .eq('id', membroId).eq('empresa_id', empresa).maybeSingle();
      if (e2) throw e2;
      if (!alvo) return erro('Pessoa não encontrada neste restaurante.');
      if (alvo.usuario_id) return erro('Esta pessoa já tem um e-mail ligado.');
    }

    // A pessoa já tem conta? (pode trabalhar em outro restaurante, por exemplo)
    const existente = await contaDoEmail(email);
    let usuarioId: string, contaNova = false, mensagem: string;
    if (existente) {
      usuarioId = existente.id;
      const { data: jaMembro, error: e3 } = await admin.from('membros').select('id')
        .eq('empresa_id', empresa).eq('usuario_id', usuarioId).maybeSingle();
      if (e3) throw e3;
      if (jaMembro) return erro('Este e-mail já tem acesso a este restaurante.');
      await enviarEmail(email, nome, existente);
      mensagem = existente.confirmado && existente.tem_senha
        ? `${email} já tem conta: é só entrar com o e-mail e a senha que já usa.`
        : `Convite enviado para ${email}.`;
    } else {
      const id = await enviarEmail(email, nome, null);
      if (!id) return erro('Não foi possível convidar.');
      usuarioId = id; contaNova = true;
      mensagem = `Convite enviado para ${email}. A pessoa cria a senha pelo link do e-mail.`;
    }

    // 3. Liga a conta ao restaurante: numa pessoa que já existe (só PIN) ou numa nova.
    let falha: { message: string } | null = null;
    if (membroId) {
      const { data, error } = await admin.from('membros')
        .update({ usuario_id: usuarioId, nome, papel, equipe_id: equipeId })
        .eq('id', membroId).eq('empresa_id', empresa).is('usuario_id', null).select('id');
      falha = error || (!data?.length ? { message: 'Esta pessoa já tem um e-mail ligado.' } : null);
    } else {
      const { error } = await admin.from('membros')
        .insert({ empresa_id: empresa, usuario_id: usuarioId, nome, papel, equipe_id: equipeId, ativo: true });
      falha = error;
    }
    if (falha) {
      if (contaNova) { // desfaz a conta criada agora
        const { error } = await admin.auth.admin.deleteUser(usuarioId);
        if (error) console.error('Conta órfã ' + usuarioId, error);
      }
      return erro('Não foi possível ligar a pessoa ao restaurante: ' + falha.message, 500);
    }
    return resposta({ ok: true, mensagem });
  } catch (e) {
    if (e instanceof Erro) return erro(e.message);
    throw e;
  }
}

// Erro com mensagem pronta para mostrar ao dono.
class Erro extends Error {}

function traduzir(m: string): string {
  if (/rate limit|too many/i.test(m)) return 'Limite de e-mails por hora atingido. Tente de novo mais tarde.';
  if (/already been registered|email_exists|already exists/i.test(m)) return 'Este e-mail já tem conta.';
  if (/smtp|sending/i.test(m)) return 'O e-mail não pôde ser enviado (confira o SMTP no Supabase).';
  return m;
}
