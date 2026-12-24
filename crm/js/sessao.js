/* =====================================================================
   sessao.js  ·  Login, empresa escolhida e papel de quem está usando
   ---------------------------------------------------------------------
   Usado pelas 3 telas: entrar.html, nova-senha.html e index.html (o CRM).
   Precisa carregar antes: a biblioteca do Supabase (js/vendor/) e supabase-config.js.
   A biblioteca fica salva no próprio projeto (e não num link externo) para a tela
   abrir mesmo se aquele site estiver fora do ar.

   Guarda no navegador (localStorage):
     crm-lembrar  '1' = continuar conectado; '0' = sai ao fechar o navegador
     crm-empresa  id do restaurante escolhido (para quem tem mais de um)
     crm-perfil   nome, papel e restaurantes da última entrada com internet
                  (para saber quem está usando quando a internet cair)
   ===================================================================== */
(function () {
  const CHAVE_LEMBRAR = 'crm-lembrar';
  const CHAVE_EMPRESA = 'crm-empresa';
  const CHAVE_PERFIL = 'crm-perfil';
  const ESPERA_LOGIN = 6000; // sem resposta do servidor nesse tempo (ms), segue com o que está guardado aqui
  const ESPERA_LONGA = 60000; // sem nada guardado neste aparelho, só resta esperar mais

  // Nomes dos papéis como aparecem na tela.
  const NOMES_PAPEL = {
    dono: 'Dono', gerente: 'Gerente', caixa: 'Caixa', atendente: 'Atendente (salão)',
    cozinha: 'Cozinha', entregador: 'Entregador'
  };

  // "Continuar conectado": se desmarcado, a sessão fica no sessionStorage,
  // que o navegador apaga sozinho quando é fechado.
  const lembrar = () => localStorage.getItem(CHAVE_LEMBRAR) !== '0';

  function criarCliente() {
    const cfg = window.CRM_SUPABASE;
    return window.supabase.createClient(cfg.url, cfg.chavePublica, {
      auth: { storage: lembrar() ? window.localStorage : window.sessionStorage, persistSession: true, detectSessionInUrl: true }
    });
  }

  // Se a biblioteca não carregou, as telas mostram o aviso de "sem conexão".
  let cliente = window.supabase ? criarCliente() : null;

  const erroDeRede = e => !!e && (/fetch|network|timeout|aborted|sem resposta/i.test(e.message || String(e)) ||
    e.name === 'AuthRetryableFetchError' || e.status === 0 || e.status >= 500);

  // Espera no máximo "ms" por uma resposta do servidor.
  function comLimite(promessa, ms) {
    let t;
    return Promise.race([
      promessa,
      new Promise((_, falhar) => { t = setTimeout(() => falhar(new Error('Failed to fetch (sem resposta do servidor)')), ms); })
    ]).finally(() => clearTimeout(t));
  }

  // Lê o login guardado neste aparelho sem falar com a internet. Devolve o id da pessoa, ou null.
  // (O Supabase guarda a sessão na chave "sb-<projeto>-auth-token".)
  function usuarioGuardado() {
    try {
      const chave = 'sb-' + new URL(window.CRM_SUPABASE.url).hostname.split('.')[0] + '-auth-token';
      const s = JSON.parse((lembrar() ? localStorage : sessionStorage).getItem(chave) || 'null');
      return (s && s.refresh_token && s.user && s.user.id) || null;
    } catch (e) { return null; }
  }

  // Quem estava usando na última vez com internet. Só vale se o login guardado for da mesma pessoa.
  function perfilGuardado() {
    try {
      const p = JSON.parse(localStorage.getItem(CHAVE_PERFIL) || 'null');
      const id = usuarioGuardado();
      return p && id && p.usuarioId === id && Array.isArray(p.lista) ? p.lista : null;
    } catch (e) { return null; }
  }

  // Traduz as mensagens de erro do Supabase (vêm em inglês).
  function traduzirErro(erro) {
    const m = (erro && (erro.message || erro.error_description || String(erro))) || '';
    if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/email not confirmed/i.test(m)) return 'Este e-mail ainda não foi confirmado. Abra o convite que chegou no seu e-mail.';
    if (/rate limit|too many/i.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
    if (/password should be at least|weak password/i.test(m)) return 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.';
    if (/same.*password|different from the old/i.test(m)) return 'A nova senha precisa ser diferente da anterior.';
    if (/failed to fetch|network/i.test(m)) {
      return navigator.onLine
        ? 'O servidor do sistema não respondeu. Se outros sites abrem neste aparelho, o banco online pode estar pausado ou fora do ar: avise o dono do restaurante.'
        : 'Sem conexão com a internet. Confira a rede e tente de novo.';
    }
    if (/expired|invalid.*(token|link)|otp/i.test(m)) return 'Este link expirou ou já foi usado. Peça um novo em "Esqueci minha senha".';
    return 'Não foi possível concluir: ' + m;
  }

  // Lista os restaurantes em que a pessoa logada trabalha (só os ativos).
  async function minhasEmpresas() {
    const { data: { user }, error: erroUsuario } = await cliente.auth.getUser();
    if (!user) {
      if (erroDeRede(erroUsuario)) throw erroUsuario; // sem internet não é o mesmo que "sem acesso"
      return [];
    }
    const { data, error } = await cliente
      .from('membros')
      .select('id, nome, papel, equipe_id, empresa_id, empresas(nome, cidade, config)')
      .eq('usuario_id', user.id)
      .eq('ativo', true);
    if (error) throw error;
    const lista = (data || []).map(m => ({
      membroId: m.id, nome: m.nome, papel: m.papel, nomePapel: NOMES_PAPEL[m.papel] || m.papel,
      equipeId: m.equipe_id, empresaId: m.empresa_id,
      empresa: (m.empresas && m.empresas.nome) || 'Restaurante',
      cidade: (m.empresas && m.empresas.cidade) || '',
      configEmpresa: (m.empresas && m.empresas.config) || {}
    }));
    try { localStorage.setItem(CHAVE_PERFIL, JSON.stringify({ usuarioId: user.id, lista })); }
    catch (e) { console.warn('Não foi possível guardar o perfil para uso sem internet', e); }
    return lista;
  }

  window.Sessao = {
    NOMES_PAPEL,
    traduzirErro,
    erroDeRede,
    comLimite,
    get cliente() { return cliente; },

    async entrar(email, senha, continuarConectado) {
      localStorage.setItem(CHAVE_LEMBRAR, continuarConectado ? '1' : '0');
      cliente = criarCliente(); // recria para usar o lugar certo de guardar a sessão
      const { error } = await cliente.auth.signInWithPassword({ email, password: senha });
      if (error) throw error;
    },

    async sair() {
      // 'local' apaga o login deste aparelho na hora, mesmo sem internet, e não derruba os outros aparelhos da pessoa.
      try { await comLimite(cliente.auth.signOut({ scope: 'local' }), ESPERA_LOGIN); } catch (e) { /* o login daqui já foi apagado */ }
      localStorage.removeItem(CHAVE_EMPRESA);
      localStorage.removeItem(CHAVE_PERFIL);
      location.replace('entrar.html');
    },

    async pedirNovaSenha(email) {
      const destino = this.enderecoNovaSenha();
      const { error } = await cliente.auth.resetPasswordForEmail(email, { redirectTo: destino });
      if (error) throw error;
    },

    async trocarSenha(senha) {
      const { error } = await cliente.auth.updateUser({ password: senha });
      if (error) throw error;
    },

    // No site, usa o próprio endereço. No programa instalado (app://), usa o endereço do CRM na internet.
    enderecoNovaSenha() {
      const base = /^https?:$/.test(location.protocol) ? location.href : window.CRM_SUPABASE.enderecoCrm;
      return new URL('nova-senha.html', base).href;
    },

    async temSessao() {
      const { data } = await cliente.auth.getSession();
      return !!data.session;
    },

    minhasEmpresas,
    // Restaurantes da pessoa, lidos deste aparelho (servem para trocar de restaurante sem internet).
    empresasGuardadas() { return perfilGuardado() || []; },
    escolherEmpresa(id) { localStorage.setItem(CHAVE_EMPRESA, id); },
    empresaEscolhida() { return localStorage.getItem(CHAVE_EMPRESA); },

    // Usada no index.html (o CRM): sem login → tela de entrar.
    // Devolve {nome, papel, empresa, ...} de quem está usando.
    // Sem internet, usa o login e o perfil guardados neste aparelho e devolve também offline: true.
    async exigirLogin() {
      const semRede = () => {
        const p = (perfilGuardado() || []).find(x => x.empresaId === this.empresaEscolhida());
        return p ? { ...p, offline: true } : null;
      };
      // Só desiste cedo se der para trabalhar com o que está guardado aqui. Num aparelho novo com internet lenta, espera.
      const temCopia = !!semRede() && !!localStorage.getItem('crm-nuvem-' + this.empresaEscolhida());
      let lista;
      try {
        if (!navigator.onLine) throw new Error('Failed to fetch (sem internet)');
        lista = await comLimite((async () => {
          const { data, error } = await cliente.auth.getSession();
          if (data.session) return minhasEmpresas();
          if (erroDeRede(error)) throw error;
          return null; // ninguém logado
        })(), temCopia ? ESPERA_LOGIN : ESPERA_LONGA);
      } catch (e) {
        console.warn('Sem falar com o servidor de login: usando o perfil guardado', e);
        const guardado = semRede();
        if (guardado) return guardado;
        location.replace('entrar.html');
        return null;
      }
      if (!lista) { location.replace('entrar.html'); return null; }
      const escolhida = lista.find(x => x.empresaId === this.empresaEscolhida());
      if (escolhida) return escolhida;
      if (lista.length === 1) { this.escolherEmpresa(lista[0].empresaId); return lista[0]; }
      // Nenhum restaurante, ou mais de um sem escolha: a tela de entrar resolve.
      location.replace('entrar.html');
      return null;
    }
  };
})();
