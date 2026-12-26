/* =====================================================================
   acessos.js  ·  Papéis, tela "Equipe e acessos" e modo balcão (PIN)
   ---------------------------------------------------------------------
   Carregado depois do app.js. Acrescenta ao CRM:

   1. PERMISSÕES POR PAPEL: cada papel vê só algumas telas (lista PAGINAS_DO_PAPEL).
      O menu, a busca rápida (Ctrl K) e a navegação respeitam essa lista.
      Atenção: isto organiza a TELA. A proteção de verdade dos dados fica no
      banco (supabase/02-seguranca.sql), que recusa o que o papel não pode.

   2. TELA "EQUIPE E ACESSOS" (#acessos): quem tem acesso, com qual papel,
      quem tem PIN, e o entregador ligado ao cadastro da Equipe.

   3. MODO BALCÃO: um computador da loja fica conectado com uma conta, e cada
      pessoa toca no nome e digita o PIN ("Quem vai usar agora?").
      É ligado por aparelho (dono ou gerente), em Equipe e acessos.
      No celular, cada pessoa entra com o próprio login.
   ===================================================================== */
(function () {
  const NOMES_PAPEL = (window.Sessao && Sessao.NOMES_PAPEL) || {};
  const TODAS = '*';
  // Telas que cada papel pode abrir. Para mudar, edite esta lista.
  const PAGINAS_DO_PAPEL = {
    dono: TODAS,
    gerente: ['painel', 'rapido', 'pedidos', 'mesas', 'novoPedido', 'bairros', 'acerto', 'canais', 'cupons', 'relPedidos', 'clientes', 'reservas',
      'cardapio', 'categorias', 'complementos', 'estoque', 'equipe', 'faltas', 'caixa', 'faturamento', 'recebiveis', 'formas',
      'configuracoes', 'acessos', 'computador'],
    caixa: ['rapido', 'pedidos', 'mesas', 'novoPedido', 'caixa', 'clientes', 'reservas', 'acerto', 'computador'],
    atendente: ['pedidos', 'mesas', 'rapido', 'novoPedido', 'clientes', 'reservas'],
    cozinha: ['pedidos', 'estoque'],
    entregador: ['pedidos']
  };

  // Quem está usando agora: a pessoa do PIN (modo balcão) ou a do login.
  // Sem login (modo antigo, só neste navegador), tudo liberado.
  window.papelAtual = function () {
    const o = window.operadorAtual || window.usuarioAtual;
    return o ? o.papel : 'dono';
  };
  window.paginaPermitida = function (pagina) {
    const lista = PAGINAS_DO_PAPEL[papelAtual()];
    return lista === TODAS || (Array.isArray(lista) && lista.includes(pagina));
  };
  const primeiraPermitida = () => {
    const lista = PAGINAS_DO_PAPEL[papelAtual()];
    return lista === TODAS ? 'painel' : (lista && lista[0]) || 'pedidos';
  };

  /* ---------- 1. Menu, navegação e busca respeitam o papel ---------- */
  // Nova tela no menu, logo depois de "Faltas e atrasos".
  const iFaltas = MENU.findIndex(m => m[0] === 'faltas');
  MENU.splice(iFaltas + 1, 0, ['acessos', 'Equipe e acessos', 'equipe']);

  const irParaOriginal = irPara;
  irPara = function (pagina) {
    if (!PAGINAS[pagina]) pagina = 'painel';
    if (!paginaPermitida(pagina)) pagina = primeiraPermitida();
    return irParaOriginal(pagina);
  };

  const desenharMenuOriginal = desenharMenu;
  desenharMenu = function () {
    desenharMenuOriginal();
    const menu = document.getElementById('menu');
    menu.querySelectorAll('button[data-pagina]').forEach(b => { if (!paginaPermitida(b.dataset.pagina)) b.remove(); });
    // Some com os títulos de grupo que ficaram sem nenhuma tela.
    menu.querySelectorAll('.grupo').forEach(g => {
      const prox = g.nextElementSibling;
      if (!prox || prox.classList.contains('grupo')) g.remove();
    });
    const cfg = document.querySelector('.cartao-perfil [data-pagina="configuracoes"]');
    if (cfg) cfg.hidden = !paginaPermitida('configuracoes');
  };

  // O painel da direita, sem nada selecionado, mostra valores a receber: só para quem vê o financeiro.
  const desenharDetalhesOriginal = desenharDetalhes;
  desenharDetalhes = function () {
    desenharDetalhesOriginal();
    if (estado.pagina !== 'novoPedido' && !estado.selecionado && !paginaPermitida('recebiveis')) {
      document.getElementById('detalhes').innerHTML = `<h2 style="font-size:28px;margin:4px 0 12px">Detalhes</h2>
        <p style="color:var(--tinta-2)">Clique num pedido ou cliente para ver os detalhes aqui.</p>`;
    }
  };

  const resultadosPaletaOriginal = resultadosPaleta;
  resultadosPaleta = q => resultadosPaletaOriginal(q).filter(r => !r.pagina || paginaPermitida(r.pagina));

  // Depois de trocar de pessoa (PIN) ou de papel: redesenha e sai da tela proibida.
  window.aplicarPapel = function () {
    if (typeof crmIniciado !== 'undefined' && !crmIniciado) return;
    irPara(paginaPermitida(estado.pagina) ? estado.pagina : primeiraPermitida());
    atualizarCartao();
  };

  /* ---------- 2. Tela "Equipe e acessos" ---------- */
  const A = { lista: null, carregando: false, erro: '' };
  const empresaId = () => (window.usuarioAtual && usuarioAtual.empresaId) || null;
  // No modo balcão vale o papel de quem digitou o PIN (um caixa no PC do dono não vira dono).
  const ehDono = () => { const q = window.operadorAtual || window.usuarioAtual; return !!q && q.papel === 'dono'; };
  const podeBalcao = () => window.usuarioAtual && ['dono', 'gerente'].includes(usuarioAtual.papel) &&
    (!window.operadorAtual || ['dono', 'gerente'].includes(operadorAtual.papel));

  async function carregarEquipe() {
    if (!empresaId() || A.carregando) return Promise.resolve();
    A.carregando = true;
    const { data, error } = await Sessao.cliente.rpc('equipe_acessos', { e: empresaId() });
    A.carregando = false;
    if (error) { A.erro = Sessao.traduzirErro(error); A.lista = []; }
    else { A.erro = ''; A.lista = data || []; Balcao.guardarPessoas(A.lista.filter(m => m.ativo && m.tem_pin)); }
    if (estado.pagina === 'acessos') renderizar();
  }
  window.carregarEquipeAcessos = carregarEquipe;

  const linhaTotal = (rot, v) => `<div><span>${rot}</span><span>${v}</span></div>`;
  const nomeEquipe = id => { const p = (db.equipe || []).find(x => x.id === id); return p ? p.nome : ''; };
  const opcoesPapel = atual => Object.keys(NOMES_PAPEL).map(k => `<option value="${k}" ${k === atual ? 'selected' : ''}>${NOMES_PAPEL[k]}</option>`).join('');
  const opcoesEquipe = atual => `<option value="">— nenhum —</option>` + (db.equipe || []).map(p => `<option value="${esc(p.id)}" ${p.id === atual ? 'selected' : ''}>${esc(p.nome)}${p.cargo ? ' · ' + esc(p.cargo) : ''}</option>`).join('');

  PAGINAS.acessos = function () {
    if (!window.usuarioAtual) {
      return tituloPagina('Equipe e acessos', 'Quem pode entrar no sistema e o que cada um vê.') +
        `<div class="caixa"><p>Esta tela funciona com o login (banco online). Entre pelo endereço <b>/crm/</b> com o seu e-mail.</p></div>`;
    }
    if (A.lista === null) { carregarEquipe(); return tituloPagina('Equipe e acessos', 'Carregando...'); }
    const dono = ehDono();
    const linhas = A.lista.filter(m => !estado.busca || semAcento(m.nome).includes(semAcento(estado.busca))).map(m => `<tr class="${m.ativo ? '' : 'inativo'}">
      <td><b>${esc(m.nome)}</b>${m.sou_eu ? ' <span class="tag ok">você</span>' : ''}<small>${m.papel === 'entregador' && m.equipe_id ? 'Cadastro: ' + esc(nomeEquipe(m.equipe_id) || '—') : ''}</small></td>
      <td>${esc(NOMES_PAPEL[m.papel] || m.papel)}</td>
      <td>${m.tem_login ? (m.email ? `<span class="email-quebra">${esc(m.email)}</span>` : '✓ e-mail e senha') + (m.convite_pendente ? ' <span class="tag">convite pendente</span>' : '')
        : '<span style="color:var(--tinta-3)">só PIN</span>'}</td>
      <td>${m.tem_pin ? '✓ definido' : '<span style="color:var(--tinta-3)">—</span>'}</td>
      <td><span class="tag ${m.ativo ? 'ok' : ''}">${m.ativo ? 'Ativo' : 'Desativado'}</span></td>
      <td class="acoes">${dono || m.sou_eu ? `<button class="btn-ver" data-acao="acessoPin" data-id="${m.id}">PIN</button>` : ''}
        ${dono ? `<button class="btn-ver" data-acao="acessoEditar" data-id="${m.id}">Editar</button>` : ''}
        ${dono && !m.tem_login ? `<button class="btn-ver" data-acao="acessoConvidar" data-id="${m.id}" title="Convidar por e-mail">Convidar</button>` : ''}
        ${dono && m.convite_pendente ? `<button class="btn-ver" data-acao="acessoReenviar" data-id="${m.id}" title="Reenviar o convite por e-mail">Reenviar</button>` : ''}</td></tr>`);
    const balcao = Balcao.config();
    return tituloPagina('Equipe e acessos', 'Quem pode entrar no sistema, com qual papel, e o PIN do balcão.',
      dono ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-claro" data-acao="acessoNovo" style="width:auto;border:1px solid var(--linha, #e5dccd)">+ Só com PIN</button>
        <button class="btn-pri" data-acao="acessoConvidar">+ Convidar por e-mail</button></div>` : '') +
      (A.erro ? `<div class="caixa" style="color:var(--vermelho)">${esc(A.erro)}</div>` : '') +
      `<div class="tabela-acessos">` + tabela(['Pessoa', 'Papel', 'Entra com', 'PIN', 'Situação', ''], linhas, 'Ninguém cadastrado ainda.') + `</div>` +
      `<div class="config-grade" style="margin-top:18px">
        <div class="caixa"><h3>Este computador · modo balcão</h3>
          <p style="margin-top:0;color:var(--tinta-2);font-size:13px">Ligado: este aparelho fica conectado e, para usar, cada pessoa toca no nome e digita o PIN.
          Bom para o computador do caixa e o da balança. No celular, deixe desligado (cada um usa o próprio login).</p>
          ${podeBalcao() ? `<label class="chk"><input type="checkbox" id="balcaoLigar" ${balcao.ativo ? 'checked' : ''}> Usar PIN neste computador</label>
          <div class="campo" style="margin-top:10px"><label for="balcaoMin">Pedir o PIN de novo depois de</label>
            <select id="balcaoMin">${[[0, 'Nunca (só ao trocar de pessoa)'], [2, '2 minutos parado'], [5, '5 minutos parado'], [15, '15 minutos parado'], [30, '30 minutos parado']]
              .map(([v, t]) => `<option value="${v}" ${Number(balcao.minutos) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`
            : '<p>Só o dono ou o gerente liga e desliga o modo balcão.</p>'}
        </div>
        <div class="caixa"><h3>Como funcionam os papéis</h3>
          <div class="resumo-linhas" style="border:0;margin:0;padding:0">
            ${linhaTotal('Dono', 'tudo, inclusive financeiro e acessos')}
            ${linhaTotal('Gerente', 'tudo, menos contas a pagar e DRE')}
            ${linhaTotal('Caixa', 'pedidos, entregas, caixa, clientes')}
            ${linhaTotal('Atendente (salão)', 'pedidos e clientes; cancelar pede a senha do gerente')}
            ${linhaTotal('Cozinha', 'pedidos e estoque')}
            ${linhaTotal('Entregador', 'só as entregas dele')}
          </div>
          <p style="color:var(--tinta-3);font-size:12px;margin-bottom:0"><b>Convidar por e-mail</b>: a pessoa recebe um link, cria a senha e entra pelo celular
            ou por qualquer computador. <b>Só com PIN</b>: entra apenas no computador da loja em modo balcão.</p>
        </div>
      </div>`;
  };

  function formPessoa(m) {
    return `<div class="campo"><label for="ac-nome">Nome <span class="obrig">*</span></label><input id="ac-nome" type="text" maxlength="60" value="${esc((m && m.nome) || '')}"></div>
      <div class="campo"><label for="ac-papel">Papel</label><select id="ac-papel" ${m && m.sou_eu ? 'disabled' : ''}>${opcoesPapel((m && m.papel) || 'caixa')}</select></div>
      <div class="campo"><label for="ac-equipe">Qual funcionário é? (opcional; importante para entregador)</label><select id="ac-equipe">${opcoesEquipe(m && m.equipe_id)}</select></div>
      ${m ? `<label class="chk largo"><input type="checkbox" id="ac-ativo" ${m.ativo ? 'checked' : ''} ${m.sou_eu ? 'disabled' : ''}> Ativo (desmarque quando a pessoa sair da equipe)</label>`
        : `<div class="campo"><label for="ac-pin">PIN (4 a 8 números)</label><input id="ac-pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></div>`}`;
  }
  const valor = id => (document.getElementById(id) || {}).value || '';

  // Chama a função do servidor "convidar-membro" (ela usa a chave secreta, que nunca vem para o site).
  async function chamarConvite(corpo) {
    let data, error;
    try {
      ({ data, error } = await Sessao.cliente.functions.invoke('convidar-membro', {
        body: { ...corpo, empresa_id: empresaId(), redirectTo: Sessao.enderecoNovaSenha() }
      }));
    } catch (e) { error = e; } // falha de rede que "estoura" em vez de voltar como erro
    if (!error) return data || { ok: false, erro: 'Resposta vazia do servidor.' };
    // Erro com resposta do servidor (ex.: 403): a mensagem em português vem no corpo.
    try { const r = error.context && await error.context.json(); if (r && r.erro) return r; } catch (e) { /* sem corpo */ }
    return { ok: false, erro: navigator.onLine ? 'Não foi possível falar com o servidor de convites.' : 'Sem internet.' };
  }

  Object.assign(ACOES, {
    acessoNovo: () => ehDono() && janelaPersonalizada('Adicionar pessoa', formPessoa(null) +
      '<p class="largo" style="color:var(--tinta-2);font-size:13px;margin:0">Esta pessoa entra só pelo PIN, no computador em modo balcão.</p>', 'Adicionar', () => {
      const nome = valor('ac-nome').trim(), pin = valor('ac-pin');
      if (!nome) return 'Digite o nome.';
      if (pin && !/^\d{4,8}$/.test(pin)) return 'O PIN precisa ter de 4 a 8 números.';
      (async () => {
        const { data, error } = await Sessao.cliente.from('membros').insert({
          empresa_id: empresaId(), nome, papel: valor('ac-papel'), equipe_id: valor('ac-equipe') || null, ativo: true
        }).select('id').single();
        if (error) return avisar('Não foi possível adicionar: ' + Sessao.traduzirErro(error), true);
        if (pin) {
          const r = await Sessao.cliente.rpc('definir_pin', { m: data.id, pin });
          if (r.error) avisar('Pessoa criada, mas o PIN não foi salvo: ' + r.error.message, true);
        }
        avisar(`${nome} adicionado(a).`); A.lista = null; renderizar();
      })();
      return null;
    }),

    acessoEditar: el => {
      if (!ehDono()) return;
      const m = (A.lista || []).find(x => x.id === el.dataset.id); if (!m) return;
      janelaPersonalizada('Editar ' + m.nome, formPessoa(m), 'Salvar', () => {
        const nome = valor('ac-nome').trim();
        if (!nome) return 'Digite o nome.';
        const mudanca = { nome, equipe_id: valor('ac-equipe') || null };
        if (!m.sou_eu) { mudanca.papel = valor('ac-papel'); mudanca.ativo = document.getElementById('ac-ativo').checked; }
        (async () => {
          const { error } = await Sessao.cliente.from('membros').update(mudanca).eq('id', m.id);
          if (error) return avisar('Não foi possível salvar: ' + Sessao.traduzirErro(error), true);
          avisar('Salvo.'); A.lista = null; renderizar();
        })();
        return null;
      });
    },

    acessoPin: el => {
      const m = (A.lista || []).find(x => x.id === el.dataset.id); if (!m) return;
      janelaPersonalizada('PIN de ' + m.nome, `<div class="campo"><label for="ac-pin1">Novo PIN (4 a 8 números)</label><input id="ac-pin1" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></div>
        <div class="campo"><label for="ac-pin2">Repita o PIN</label><input id="ac-pin2" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></div>
        <p class="largo" style="color:var(--tinta-2);font-size:13px;margin:0">O PIN fica guardado embaralhado: nem o dono consegue ver, só trocar.</p>
        ${m.tem_pin && ehDono() ? `<button type="button" class="link largo" data-acao="acessoTirarPin" data-id="${m.id}">Tirar o PIN desta pessoa</button>` : ''}`, 'Salvar PIN', () => {
        const p1 = valor('ac-pin1'), p2 = valor('ac-pin2');
        if (!/^\d{4,8}$/.test(p1)) return 'O PIN precisa ter de 4 a 8 números.';
        if (p1 !== p2) return 'Os dois PINs estão diferentes.';
        (async () => {
          const { error } = await Sessao.cliente.rpc('definir_pin', { m: m.id, pin: p1 });
          if (error) return avisar('Não foi possível salvar o PIN: ' + error.message, true);
          lembrarPin(m.id, p1);
          avisar('PIN salvo.'); A.lista = null; renderizar();
        })();
        return null;
      });
    },

    acessoTirarPin: el => {
      if (!ehDono()) return;
      janela.close();
      (async () => {
        const { error } = await Sessao.cliente.rpc('remover_pin', { m: el.dataset.id });
        if (error) return avisar(error.message, true);
        esquecerPin(el.dataset.id);
        avisar('PIN removido.'); A.lista = null; renderizar();
      })();
    },

    // Convidar por e-mail: pessoa nova ou alguém que hoje só tem PIN (data-id).
    acessoConvidar: el => {
      if (!ehDono()) return avisar('Só o dono pode convidar pessoas.', true);
      const m = el.dataset.id ? (A.lista || []).find(x => x.id === el.dataset.id) : null;
      const corpo = formPessoa(m ? { ...m, sou_eu: false } : null).replace(/<label class="chk largo">[\s\S]*?<\/label>|<div class="campo"><label for="ac-pin">[\s\S]*?<\/div>/, '');
      janelaPersonalizada(m ? 'Convidar ' + m.nome : 'Convidar por e-mail',
        `<div class="campo largo"><label for="ac-email">E-mail da pessoa <span class="obrig">*</span></label><input id="ac-email" type="email" maxlength="120" autocomplete="off"></div>` + corpo +
        '<p class="largo" style="color:var(--tinta-2);font-size:13px;margin:0">A pessoa recebe um e-mail com um link para criar a senha. Depois entra pelo celular ou qualquer computador, em <b>/crm/</b>.</p>',
        'Enviar convite', () => {
          const email = valor('ac-email').trim(), nome = valor('ac-nome').trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Digite um e-mail válido.';
          if (!nome) return 'Digite o nome.';
          (async () => {
            avisar('Enviando convite...');
            const r = await chamarConvite({ acao: 'convidar', email, nome, papel: valor('ac-papel'), equipe_id: valor('ac-equipe') || null, membro_id: m ? m.id : null });
            if (!r.ok) return avisar(r.erro || 'Não foi possível convidar.', true);
            avisar(r.mensagem); A.lista = null; renderizar();
          })();
          return null;
        });
    },

    acessoReenviar: el => {
      if (!ehDono()) return;
      (async () => {
        avisar('Enviando de novo...');
        const r = await chamarConvite({ acao: 'reenviar', membro_id: el.dataset.id });
        avisar(r.ok ? r.mensagem : (r.erro || 'Não foi possível reenviar.'), !r.ok);
      })();
    },

    // Detalhes do funcionário > "Dar acesso ao sistema".
    acessoDoFuncionario: el => { const p = (db.equipe || []).find(x => x.id === el.dataset.id); if (p) oferecerAcesso(p, false); },

    trocarPessoa: () => Balcao.pedirPin()
  });
  /* ---------- 2b. Acesso já no cadastro do funcionário ----------
     Ao cadastrar alguém em "Funcionários e prestadores", o dono já escolhe como a pessoa vai entrar:
     convite por e-mail (celular), só PIN (computador da loja) ou "agora não". */
  const PAPEL_DO_CARGO = { 'Entregador': 'entregador', 'Gerente': 'gerente', 'Caixa': 'caixa', 'Garçom': 'atendente', 'Maître': 'atendente',
    'Barman': 'atendente', 'Cozinheiro(a)': 'cozinha', 'Pizzaiolo': 'cozinha', 'Auxiliar de cozinha': 'cozinha' };
  const papelDoCargo = cargo => PAPEL_DO_CARGO[cargo] || 'atendente';
  const acessoDe = p => (A.lista || []).find(m => m.equipe_id === p.id);

  function oferecerAcesso(p, recemCriado) {
    if (!ehDono() || !window.usuarioAtual) return;
    janelaPersonalizada((recemCriado ? 'Cadastrado! ' : '') + 'Acesso ao sistema para ' + p.nome.split(' ')[0],
      `<div class="campo largo"><label for="af-modo">Como ${esc(p.nome.split(' ')[0])} vai entrar no sistema?</label>
        <select id="af-modo"><option value="email">Login com e-mail e senha (celular ou qualquer computador)</option>
          <option value="pin">Só PIN, no computador da loja (modo balcão)</option>
          <option value="nao">Agora não (não usa o sistema)</option></select></div>
      <div class="campo largo" data-af="email"><label for="af-email">E-mail da pessoa</label><input id="af-email" type="email" maxlength="120" autocomplete="off"></div>
      <div class="campo" data-af="pin" style="display:none"><label for="af-pin">PIN (4 a 8 números)</label><input id="af-pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></div>
      <div class="campo" data-af="papel"><label for="af-papel">O que pode ver (papel)</label><select id="af-papel">${opcoesPapel(papelDoCargo(p.cargo))}</select></div>
      <p class="largo" data-af="papel" style="color:var(--tinta-2);font-size:13px;margin:0">Sugerido pela função "${esc(p.cargo)}". Por e-mail, a pessoa recebe um link para criar a senha.
        Dá para mudar depois em <b>Equipe e acessos</b>.</p>`,
      recemCriado ? 'Continuar' : 'Dar acesso', () => {
        const modo = valor('af-modo'), papel = valor('af-papel');
        if (modo === 'nao') return null;
        if (modo === 'email') {
          const email = valor('af-email').trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Digite um e-mail válido (ou escolha "Agora não").';
          (async () => {
            avisar('Enviando convite...');
            const r = await chamarConvite({ acao: 'convidar', email, nome: p.nome, papel, equipe_id: p.id, membro_id: null });
            if (!r.ok) return avisar(r.erro || 'Não foi possível convidar.', true);
            avisar(r.mensagem); A.lista = null; renderizar();
          })();
          return null;
        }
        const pin = valor('af-pin');
        if (!/^\d{4,8}$/.test(pin)) return 'O PIN precisa ter de 4 a 8 números.';
        (async () => {
          const { data, error } = await Sessao.cliente.from('membros').insert({
            empresa_id: empresaId(), nome: p.nome, papel, equipe_id: p.id, ativo: true
          }).select('id').single();
          if (error) return avisar('Não foi possível dar o acesso: ' + Sessao.traduzirErro(error), true);
          const r = await Sessao.cliente.rpc('definir_pin', { m: data.id, pin });
          if (r.error) return avisar('Pessoa criada, mas o PIN não foi salvo: ' + r.error.message, true);
          avisar(`${p.nome.split(' ')[0]} já pode entrar com o PIN.`); A.lista = null; renderizar();
        })();
        return null;
      });
  }
  // Mostra só os campos do modo escolhido.
  document.addEventListener('change', e => {
    if (e.target.id !== 'af-modo') return;
    const m = e.target.value;
    document.querySelectorAll('[data-af]').forEach(el => {
      // style.display (e não "hidden"), porque o CSS de .campo usaria display:flex por cima do hidden.
      el.style.display = (el.dataset.af === 'papel' ? m === 'nao' : el.dataset.af !== m) ? 'none' : '';
    });
  });
  // No convite pela tela Equipe e acessos: escolher o funcionário preenche o nome.
  document.addEventListener('change', e => {
    if (e.target.id !== 'ac-equipe' || !e.target.value) return;
    const p = (db.equipe || []).find(x => x.id === e.target.value), nome = document.getElementById('ac-nome');
    if (p && nome && !nome.value.trim()) nome.value = p.nome;
    const papel = document.getElementById('ac-papel');
    if (p && papel && !papel.disabled) papel.value = papelDoCargo(p.cargo);
  });

  // "+ Novo funcionário": depois de cadastrar, já pergunta sobre o acesso.
  const novoOriginal = ACOES.novo;
  ACOES.novo = el => {
    if (el.dataset.tipo === 'equipe' && ehDono() && window.usuarioAtual) {
      return abrirFormulario('equipe', null, {}, registro => setTimeout(() => oferecerAcesso(registro, true), 250));
    }
    return novoOriginal(el);
  };

  // Detalhes do funcionário: mostra se tem acesso e o botão para dar acesso.
  const detalhePessoaOriginal = detalhePessoa;
  detalhePessoa = function (p) {
    let html = detalhePessoaOriginal(p);
    if (!window.usuarioAtual || !paginaPermitida('acessos')) return html;
    if (A.lista === null) { carregarEquipe().then(() => { if (estado.selecionado && estado.selecionado.id === p.id) desenharDetalhes(); }); return html; }
    const m = acessoDe(p);
    const bloco = m
      ? `<h3>Acesso ao sistema</h3><p style="margin:0 0 8px;font-size:13.5px">${esc(NOMES_PAPEL[m.papel] || m.papel)} · ${m.tem_login ? (m.convite_pendente ? 'convite pendente' : 'e-mail e senha') : 'só PIN'}${m.ativo ? '' : ' · desativado'}</p>`
      : `<h3>Acesso ao sistema</h3><p style="margin:0 0 8px;color:var(--tinta-2);font-size:13.5px">Ainda não entra no sistema.</p>
         ${ehDono() ? `<button class="btn-sec" style="width:100%;justify-content:center" data-acao="acessoDoFuncionario" data-id="${p.id}">Dar acesso ao sistema</button>` : ''}`;
    return html.replace(/(<h3>Faltas e atrasos)/, bloco + '$1');
  };

  // Caixinha e lista do modo balcão (evento "change", porque o clique do app.js cancela o clique em caixinhas).
  function balcaoLigar(el) {
      const ligar = el.checked;
      Balcao.salvarConfig({ ...Balcao.config(), ativo: ligar });
      avisar(ligar ? 'Modo balcão ligado neste computador.' : 'Modo balcão desligado neste computador.');
      if (ligar) { Balcao.vigiar(); Balcao.pedirPin(); }
      else { window.operadorAtual = null; aplicarPapel(); }
  }
  document.addEventListener('change', e => {
    if (e.target.id === 'balcaoLigar') balcaoLigar(e.target);
    if (e.target.id === 'balcaoMin') { Balcao.salvarConfig({ ...Balcao.config(), minutos: Number(e.target.value) }); avisar('Salvo.'); }
  });

  /* ---------- 3. Modo balcão: "Quem vai usar agora?" ---------- */
  // No programa do caixa, o PIN também pode ser conferido sem internet (programa/src/pin.ts).
  // Guardar o PIN localmente é um extra: se falhar, a pessoa só fica sem o PIN offline.
  const pinLocal = window.programa ? window.programa.pin : null;
  const lembrarPin = (pessoa, pin) => { if (pinLocal && (Balcao.config().ativo || (window.Rede && Rede.ligada))) pinLocal.guardar(empresaId(), pessoa, pin).catch(e => console.warn('PIN não guardado neste computador', e)); };
  const esquecerPin = pessoa => { if (pinLocal) pinLocal.esquecer(empresaId(), pessoa); };

  const Balcao = window.Balcao = {
    chave: () => 'crm-balcao-' + (empresaId() || ''),
    config() { try { return JSON.parse(Guarda.ler(this.chave()) || '{}'); } catch (e) { return {}; } },
    salvarConfig(c) { Guarda.gravar(this.chave(), JSON.stringify(c)); },
    ligado() { return !!(window.usuarioAtual && this.config().ativo); },

    // Enquanto ninguém se identifica, o CRM fica travado: sem menu e sem telas de dinheiro por trás do painel.
    travar() {
      // Guarda onde a pessoa estava (inclusive um pedido pela metade) para voltar ao mesmo lugar depois do PIN.
      if (papelAtual() !== 'bloqueado') this.antes = { pagina: estado.pagina, rascunho: estado.rascunho };
      aoConfirmarJanela = null;
      if (janela.open) janela.close(); // uma janela aberta ficaria por cima do painel do PIN
      window.operadorAtual = { papel: 'bloqueado', nome: '', nomePapel: 'Aguardando' };
      document.querySelector('.app').inert = true;
      aplicarPapel();
    },
    liberar(operador) {
      window.operadorAtual = operador;
      document.querySelector('.app').inert = false;
      document.querySelectorAll('.painel-entrada.balcao').forEach(x => x.remove());
      Balcao.ultimoUso = Date.now();
      const antes = this.antes;
      this.antes = null;
      if (antes && !estado.rascunho) estado.rascunho = antes.rascunho;
      if (antes && antes.pagina === 'rapido') Rapido.outraPessoa();
      if (antes && (antes.rascunho || antes.pagina === 'rapido') && paginaPermitida(antes.pagina)) irPara(antes.pagina); else aplicarPapel();
      atualizarCartao();
    },
    painel(html) {
      document.querySelectorAll('.painel-entrada.balcao').forEach(x => x.remove());
      const el = document.createElement('div');
      el.className = 'painel-entrada balcao';
      el.innerHTML = `<div class="painel-entrada-caixa balcao-caixa">${html}</div>`;
      document.body.appendChild(el);
      return el;
    },
    // Lista de pessoas da última vez com internet (só nome e papel, nunca o PIN).
    chaveLista: () => 'crm-balcao-pessoas-' + (empresaId() || ''),
    pessoasGuardadas() { try { return JSON.parse(Guarda.ler(this.chaveLista()) || '[]'); } catch (e) { return []; } },

    // Sem internet. No programa, quem já usou o PIN neste computador digita o PIN normalmente.
    async semInternet() {
      if (pinLocal) {
        let comPin = [];
        try { comPin = await pinLocal.pessoas(empresaId()); } catch (e) { console.warn(e); }
        const guardadas = this.pessoasGuardadas();
        if (guardadas.some(p => comPin.includes(p.id))) {
          return this.teclado(guardadas.map(p => ({ ...p, equipe_id: p.equipeId, livre: !comPin.includes(p.id) })).filter(p => !p.livre || !['dono', 'gerente'].includes(p.papel)), async (p, pin) => {
            const r = await pinLocal.conferir(empresaId(), p.id, pin);
            if (r.semPin) { Balcao.pedirPin(); return { ok: false, motivo: '' }; }
            return r.ok ? { ...r, nome: p.nome, papel: p.papel, equipe_id: p.equipe_id, offline: true } : r;
          }, 'Sem internet. Toque no seu nome');
        }
      }
      this.semPin();
    },
    // Sem o PIN guardado não dá para conferir quem é. Para a loja não parar, a pessoa toca no nome e entra só com
    // as telas do dia a dia. Dono e gerente não aparecem: as telas deles esperam a internet voltar.
    semPin() {
      let pessoas = this.pessoasGuardadas().filter(p => !['dono', 'gerente'].includes(p.papel));
      if (!pessoas.length) pessoas = [{ id: '', nome: 'Caixa', papel: 'caixa' }];
      const el = this.painel(`<h2>Quem vai usar agora?</h2>
        <p class="balcao-pede">Sem internet: toque no seu nome. O PIN volta quando a conexão voltar.</p>
        <div class="balcao-pessoas">${pessoas.map((p, i) => `<button type="button" class="balcao-pessoa" data-i="${i}">
          <span class="av">${esc(p.nome.charAt(0).toUpperCase())}</span>${esc(p.nome.split(' ')[0])}<small>${esc(NOMES_PAPEL[p.papel] || p.papel)}</small></button>`).join('')}</div>
        <button type="button" class="btn-sec" data-tentar>Tentar com PIN</button>`);
      el.addEventListener('click', e => {
        if (e.target.closest('[data-tentar]')) return Balcao.pedirPin();
        const b = e.target.closest('.balcao-pessoa'); if (!b) return;
        Balcao.entrarSemPin(pessoas[Number(b.dataset.i)]);
      });
    },
    entrarSemPin(p) {
      this.liberar({ membroId: p.id || null, nome: p.nome, papel: p.papel, nomePapel: NOMES_PAPEL[p.papel] || p.papel, equipeId: p.equipeId || null, semPin: true, offline: true });
    },

    guardarPessoas(pessoas) {
      Guarda.gravar(this.chaveLista(), JSON.stringify(pessoas.map(m => ({ id: m.id, nome: m.nome, papel: m.papel, equipeId: m.equipe_id }))));
      if (pinLocal) pinLocal.manterSo(empresaId(), pessoas.map(m => m.id)); // esquece quem saiu ou ficou sem PIN
      if (window.programa) programa.rede.manterPessoas(pessoas.map(m => ({ pessoa: m.id, papel: m.papel }))); // e tira dos celulares
    },

    // Quem entrou sem internet é conferido quando ela volta: pode ter mudado de papel ou saído da equipe.
    async conferirQuemEntrou() {
      const op = window.operadorAtual;
      if (!Balcao.ligado() || !op || !op.offline || !navigator.onLine || this.conferindo) return;
      if (op.semPin && (janela.open || estado.pagina === 'novoPedido')) return; // no meio de um pedido: espera terminar
      this.conferindo = true;
      try {
        const { data, error } = await Sessao.comLimite(Sessao.cliente.rpc('equipe_acessos', { e: empresaId() }), 6000);
        if (error || window.operadorAtual !== op) return;
        const pessoas = data.filter(m => m.ativo && m.tem_pin), eu = pessoas.find(m => m.id === op.membroId);
        if (op.semPin || !eu || eu.papel !== op.papel) Balcao.pedirPin();
        else { op.offline = false; this.guardarPessoas(pessoas); }
      } catch (e) { /* ainda sem falar com o servidor: tenta de novo depois */ }
      finally { this.conferindo = false; }
    },

    async pedirPin() {
      if (!this.ligado()) return;
      this.travar();
      this.painel('<h2>Quem vai usar agora?</h2><p class="balcao-pede">Carregando...</p>');
      let data, error;
      try {
        if (!navigator.onLine) throw new Error('Failed to fetch');
        ({ data, error } = await Sessao.comLimite(Sessao.cliente.rpc('equipe_acessos', { e: empresaId() }), 6000));
      } catch (e) { error = e; }
      if (error) { console.warn('Não foi possível carregar a equipe', error); return this.semInternet(); }
      const pessoas = (data || []).filter(m => m.ativo && m.tem_pin);
      const jaHouvePin = this.pessoasGuardadas().length > 0;
      if (!pessoas.length && jaHouvePin) {
        // Havia PIN e não há mais: liberar agora daria a qualquer um o acesso de quem fez o login neste computador.
        this.painel(`<h2>Ninguém tem PIN</h2><p>O modo balcão está ligado, mas ninguém da equipe tem PIN. Para usar, entre de novo com e-mail e senha e cadastre o PIN em Equipe e acessos.</p>
          <button type="button" class="btn-pri" id="balcaoEntrar">Entrar com e-mail e senha</button>`);
        document.getElementById('balcaoEntrar').onclick = () => { Guarda.apagar(this.chaveLista()); Sessao.sair(); };
        return;
      }
      this.guardarPessoas(pessoas);
      if (!pessoas.length) {
        this.liberar(null);
        avisar('Modo balcão ligado, mas ninguém tem PIN ainda. Cadastre em Equipe e acessos.', true);
        return;
      }
      this.teclado(pessoas, this.conferirOnline);
    },
    // Devolve {ok, nome, papel, equipe_id}, {ok: false, motivo} ou null (sem internet).
    async conferirOnline(p, pin) {
        let r, erro, http;
        try { ({ data: r, error: erro, status: http } = await Sessao.comLimite(Sessao.cliente.rpc('conferir_pin', { m: p.id, pin }), 10000)); }
        catch (e) { erro = e; }
        if (erro) return http >= 500 || Sessao.erroDeRede(erro) ? null : { ok: false, motivo: Sessao.traduzirErro(erro) };
        if (!r) return { ok: false, motivo: 'O servidor não respondeu. Tente de novo.' };
        if (r.ok) lembrarPin(p.id, pin);
        else if (pinLocal) pinLocal.esquecerSeFor(empresaId(), p.id, pin);
        return r;
    },
    // Para os celulares dos garçons (rede.js): as mesmas pessoas e o mesmo PIN, com ou sem internet.
    async pessoasDoCelular() {
      if (navigator.onLine) {
        try {
          const { data, error } = await Sessao.comLimite(Sessao.cliente.rpc('equipe_acessos', { e: empresaId() }), 5000);
          if (!error) { const l = (data || []).filter(m => m.ativo && m.tem_pin); this.guardarPessoas(l); return l; }
        } catch (e) { /* sem internet: usa a lista guardada */ }
      }
      return this.pessoasGuardadas();
    },
    async conferirPinDoCelular(id, pin) {
      const p = this.pessoasGuardadas().find(x => x.id === id);
      if (!p) return { ok: false, semContar: true, motivo: 'Esta pessoa não tem PIN. Cadastre em Equipe e acessos.' };
      const online = navigator.onLine ? await this.conferirOnline(p, pin) : null;
      if (online) return online;
      const r = await pinLocal.conferir(empresaId(), id, pin);
      if (r.semPin) return { ok: false, semContar: true, motivo: 'Na primeira vez, este PIN precisa de internet no computador do caixa.' };
      return r.ok ? { ok: true, nome: p.nome, papel: p.papel } : r;
    },

    // Painel com os nomes e o teclado do PIN. "conferirPin(pessoa, pin)" devolve {ok, nome, papel, equipe_id} ou
    // {ok: false, motivo}; null = ficou sem internet no meio. Pessoa "livre" entra sem PIN (não tem PIN neste computador).
    teclado(pessoas, conferirPin, pedido = 'Toque no seu nome') {
      let escolhido = null, digitado = '';
      const el = this.painel(`
        <h2>Quem vai usar agora?</h2>
        <div class="balcao-pessoas">${pessoas.map(p => `<button type="button" class="balcao-pessoa" data-id="${p.id}">
          <span class="av">${esc(p.nome.charAt(0).toUpperCase())}</span>${esc(p.nome.split(' ')[0])}<small>${esc(NOMES_PAPEL[p.papel] || p.papel)}</small></button>`).join('')}</div>
        <p class="balcao-pede" id="balcaoPede">${pedido}</p>
        <div class="balcao-bolas" id="balcaoBolas"></div>
        <p class="balcao-erro" id="balcaoErro" role="alert"></p>
        <div class="balcao-teclado">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK'].map(t => `<button type="button" data-t="${t}">${t}</button>`).join('')}</div>`);
      const bolas = () => { document.getElementById('balcaoBolas').innerHTML = Array.from({ length: Math.max(4, digitado.length) }, (_, i) => `<i class="${i < digitado.length ? 'ch' : ''}"></i>`).join(''); };
      bolas();
      const conferir = async () => {
        if (!escolhido) { document.getElementById('balcaoErro').textContent = 'Toque no seu nome primeiro.'; return; }
        if (digitado.length < 4) { document.getElementById('balcaoErro').textContent = 'O PIN tem pelo menos 4 números.'; return; }
        const pin = digitado; digitado = ''; bolas();
        const pessoa = escolhido;
        document.getElementById('balcaoErro').textContent = 'Conferindo...';
        const r = await conferirPin(pessoa, pin);
        if (!el.isConnected) return; // o painel já foi trocado enquanto a resposta vinha
        if (!r) return Balcao.semInternet();
        if (!r.ok) { document.getElementById('balcaoErro').textContent = r.motivo; return; }
        Balcao.liberar({ membroId: pessoa.id, nome: r.nome, papel: r.papel, nomePapel: NOMES_PAPEL[r.papel] || r.papel, equipeId: r.equipe_id, offline: !!r.offline });
        avisar(`Olá, ${r.nome.split(' ')[0]}!`);
      };
      el.addEventListener('click', e => {
        const p = e.target.closest('.balcao-pessoa');
        if (p) {
          escolhido = pessoas.find(x => x.id === p.dataset.id); digitado = ''; bolas();
          if (escolhido.livre) return Balcao.entrarSemPin(escolhido);
          el.querySelectorAll('.balcao-pessoa').forEach(b => b.classList.toggle('sel', b === p));
          document.getElementById('balcaoPede').textContent = `${escolhido.nome.split(' ')[0]}, digite seu PIN`;
          document.getElementById('balcaoErro').textContent = '';
          return;
        }
        const t = e.target.closest('[data-t]'); if (!t) return;
        document.getElementById('balcaoErro').textContent = '';
        if (t.dataset.t === '⌫') digitado = digitado.slice(0, -1);
        else if (t.dataset.t === 'OK') return conferir();
        else if (digitado.length < 8) digitado += t.dataset.t;
        bolas();
      });
      // Teclado do computador também funciona.
      el.tabIndex = -1; el.focus();
      el.addEventListener('keydown', e => {
        // Sem isto, o Enter também "clicaria" no último número tocado com o mouse.
        if (/^\d$/.test(e.key) || ['Backspace', 'Enter'].includes(e.key)) e.preventDefault();
        if (/^\d$/.test(e.key) && digitado.length < 8) { digitado += e.key; bolas(); }
        else if (e.key === 'Backspace') { digitado = digitado.slice(0, -1); bolas(); }
        else if (e.key === 'Enter') conferir();
      });
    },

    // Pede o PIN de novo depois de X minutos parado.
    ultimoUso: Date.now(),
    vigiar() {
      if (this.vigiando) return;
      this.vigiando = true;
      ['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { Balcao.ultimoUso = Date.now(); }, true));
      setInterval(() => {
        Balcao.conferirQuemEntrou();
        const min = Number(Balcao.config().minutos) || 0;
        if (!Balcao.ligado() || !min || !window.operadorAtual || document.querySelector('.painel-entrada.balcao')) return;
        if (Date.now() - Balcao.ultimoUso > min * 60000) Balcao.pedirPin();
      }, 20000);
      // A internet voltou: quem entrou sem PIN precisa se identificar.
      window.addEventListener('online', () => Balcao.conferirQuemEntrou());
    }
  };

  /* ---------- Cartão de perfil (nome, papel, botões) ---------- */
  function atualizarCartao() {
    const quem = window.operadorAtual || window.usuarioAtual;
    if (!quem) return;
    if (typeof atualizarMarca === 'function') atualizarMarca();
    const cartao = document.querySelector('.cartao-perfil');
    if (!cartao) return;
    const small = cartao.querySelector('small');
    if (small) small.textContent = (quem.nomePapel || NOMES_PAPEL[quem.papel] || quem.papel) + (window.usuarioAtual ? ' · ' + usuarioAtual.empresa : '');
    let trocar = cartao.querySelector('.btn-trocar-pessoa');
    if (Balcao.ligado()) {
      if (!trocar) {
        trocar = document.createElement('button');
        trocar.className = 'btn-claro btn-sair btn-trocar-pessoa'; trocar.type = 'button';
        trocar.dataset.acao = 'trocarPessoa'; trocar.textContent = 'Trocar de pessoa';
        cartao.insertBefore(trocar, cartao.querySelector('.btn-sair'));
      }
    } else if (trocar) trocar.remove();
    // No modo balcão, "Sair" (desconectar o computador) é só para dono e gerente.
    cartao.querySelectorAll('.btn-sair:not(.btn-trocar-pessoa)').forEach(b => {
      b.hidden = Balcao.ligado() && window.operadorAtual && !['dono', 'gerente'].includes(operadorAtual.papel);
    });
  }
  window.atualizarCartaoPerfil = atualizarCartao;
})();
