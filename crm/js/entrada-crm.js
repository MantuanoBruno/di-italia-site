/* =====================================================================
   entrada-crm.js  ·  Porteiro do CRM (carregado no fim do index.html)
   ---------------------------------------------------------------------
   1. Confere se há alguém logado. Se não houver, manda para entrar.html.
   2. Baixa os dados do restaurante do banco online (js/nuvem.js).
   3. Na primeira vez (banco vazio), oferece levar os dados deste computador.
   4. Mostra o nome e o papel da pessoa e os botões "Sair" / "Trocar restaurante".
   5. Só então liga o CRM (iniciarCRM, no app.js).
   Enquanto isso, a página fica escondida (classe "verificando" no <html>).
   ===================================================================== */
(async function () {
  const mostrar = () => document.documentElement.classList.remove('verificando');
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Janela simples por cima de tudo (usada antes de o CRM ligar).
  function painel(html) {
    let el = document.getElementById('painelEntrada');
    if (!el) { el = document.createElement('div'); el.id = 'painelEntrada'; el.className = 'painel-entrada'; document.body.appendChild(el); }
    el.innerHTML = `<div class="painel-entrada-caixa">${html}</div>`;
    return el;
  }
  const fecharPainel = () => { const el = document.getElementById('painelEntrada'); if (el) el.remove(); };

  // Sem a biblioteca do Supabase: usa os dados deste navegador, como antes do login.
  if (!window.supabase || !window.Sessao || !window.Nuvem) {
    iniciarCRM(); mostrar();
    avisar('Sem conexão com o servidor de login. Usando os dados deste computador.', true);
    return;
  }

  const quem = await Sessao.exigirLogin();
  if (!quem) return; // foi para a tela de entrar

  // Sem internet ao abrir (quem.offline): usa a cópia dos dados guardada neste aparelho.
  let resultado;
  try { resultado = await Nuvem.preparar(quem.empresaId, { papel: quem.papel, semInternet: !!quem.offline }); }
  catch (e) {
    painel(`<h2>Não foi possível abrir os dados</h2><p>${esc(Sessao.traduzirErro(e))}</p>
      <div class="painel-entrada-botoes"><button class="btn-pri" onclick="location.reload()">Tentar de novo</button></div>`);
    document.getElementById('painelEntrada').style.visibility = 'visible';
    return;
  }

  if (resultado === 'sem-dados') {
    painel(`<h2>Sem internet</h2><p>Este aparelho ainda não tem uma cópia dos dados do restaurante.
      Conecte à internet e tente de novo.</p>
      <div class="painel-entrada-botoes"><button class="btn-pri" onclick="location.reload()">Tentar de novo</button>
        ${Sessao.empresasGuardadas().length > 1 ? '<button class="btn-sec" onclick="location.href=\'entrar.html?trocar=1\'">Trocar restaurante</button>' : ''}</div>`);
    document.getElementById('painelEntrada').style.visibility = 'visible';
    return;
  }

  if (resultado === 'vazio') {
    const ok = await primeiraVez(quem);
    if (!ok) return;
  }

  window.usuarioAtual = quem;
  montarCartaoPerfil(quem);
  iniciarCRM();
  if (typeof atualizarMarca === 'function') atualizarMarca();
  if (window.atualizarCartaoPerfil) atualizarCartaoPerfil();
  Nuvem.mostrarStatus();
  if (window.Computador) Computador.iniciar();
  if (window.Rede) Rede.iniciar().catch(e => console.error('Celulares:', e));
  mostrar();
  if (quem.offline) conferirQuandoVoltar();
  // Modo balcão (js/acessos.js): pede o PIN de quem vai usar este computador.
  if (window.Balcao && Balcao.ligado()) { Balcao.vigiar(); Balcao.pedirPin(); }

  /* ---------- Abriu sem internet: confere o acesso assim que ela voltar ---------- */
  // O papel pode ter mudado, ou a pessoa pode ter saído da equipe, enquanto o aparelho estava sem internet.
  function conferirQuandoVoltar() {
    let conferindo = false;
    const conferir = async () => {
      if (conferindo || !navigator.onLine) return;
      conferindo = true;
      try {
        if (!(await Sessao.temSessao())) return; // ainda sem falar com o servidor: tenta de novo depois
        const atual = (await Sessao.comLimite(Sessao.minhasEmpresas(), 30000)).find(x => x.empresaId === quem.empresaId);
        clearInterval(timer);
        window.removeEventListener('online', conferir);
        if (!atual) { location.replace('entrar.html'); return; }
        const mudouPapel = atual.papel !== quem.papel;
        window.usuarioAtual = atual;
        if (mudouPapel) { location.reload(); return; } // recarrega com os menus do papel novo
        if (window.atualizarCartaoPerfil) atualizarCartaoPerfil();
        Nuvem.liberarEnvio();
      } catch (e) { /* continua sem internet: tenta de novo depois */ }
      finally { conferindo = false; }
    };
    const timer = setInterval(conferir, 15000);
    window.addEventListener('online', conferir);
  }

  /* ---------- Primeira vez: o banco do restaurante está vazio ---------- */
  async function primeiraVez(quem) {
    if (quem.papel !== 'dono') {
      painel(`<h2>Restaurante ainda sem dados</h2>
        <p>O dono do restaurante ainda não enviou os dados para o sistema. Peça para ele entrar primeiro.</p>
        <div class="painel-entrada-botoes"><button class="btn-pri" id="peSair">Sair</button></div>`);
      document.getElementById('painelEntrada').style.visibility = 'visible';
      document.getElementById('peSair').onclick = () => Sessao.sair();
      return false;
    }
    // Dados de antes do banco online, guardados neste navegador.
    let antigos = null;
    try { antigos = Guarda.lerDb(CHAVE_ANTIGA); } catch (e) { /* ignora */ }
    const n = k => (antigos && Array.isArray(antigos[k]) ? antigos[k].length : 0);
    const temAntigos = antigos && antigos.versao;

    const resumo = temAntigos ? `<ul class="painel-entrada-lista">
        <li><b>${n('clientes')}</b> clientes</li><li><b>${n('pedidos')}</b> pedidos</li>
        <li><b>${n('cardapio')}</b> pratos no cardápio</li><li><b>${n('vendas')}</b> lançamentos de venda</li>
        <li><b>${n('caixas')}</b> caixas</li><li><b>${n('equipe')}</b> pessoas na equipe</li></ul>` : '';

    painel(`<h2>Bem-vindo ao banco online, ${esc(quem.nome.split(' ')[0])}!</h2>
      <p>O <b>${esc(quem.empresa)}</b> ainda não tem dados no sistema. Escolha como começar:</p>
      ${temAntigos ? `<p>Encontramos dados salvos <b>neste computador</b>:</p>${resumo}
        <p class="painel-entrada-dica">Antes de enviar, vamos baixar uma cópia de segurança (.json) para o seu computador.
        Só faça isso no computador que tem os dados <b>de verdade</b> (o do caixa).</p>`
      : '<p>Este computador não tem dados salvos do sistema.</p>'}
      <p class="msg-progresso" id="peProgresso" role="status"></p>
      <div class="painel-entrada-botoes">
        ${temAntigos ? '<button class="btn-pri" id="peEnviar">Enviar estes dados para a nuvem</button>' : ''}
        <button class="btn-sec" id="peExemplo">Começar com dados de exemplo</button>
        <button class="btn-sec" id="peSair">Agora não (sair)</button>
      </div>`);
    document.getElementById('painelEntrada').style.visibility = 'visible';

    return new Promise(resolve => {
      const prog = document.getElementById('peProgresso');
      const travar = v => document.querySelectorAll('#painelEntrada button').forEach(b => { b.disabled = v; });
      async function subir(prepararDb) {
        travar(true);
        try {
          prepararDb();
          const total = await Nuvem.enviarTudo((feito, tot) => { prog.textContent = `Enviando... ${feito} de ${tot} itens`; });
          prog.textContent = `Pronto! ${total} itens enviados.`;
          setTimeout(() => { fecharPainel(); resolve(true); }, 700);
        } catch (e) {
          prog.textContent = 'Não foi possível enviar: ' + Sessao.traduzirErro(e) + ' Nada foi apagado deste computador.';
          travar(false);
        }
      }
      const btnEnviar = document.getElementById('peEnviar');
      if (btnEnviar) btnEnviar.onclick = () => subir(() => {
        // Cópia de segurança antes de tudo.
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(antigos)], { type: 'application/json' }));
        a.download = `crm-copia-antes-da-nuvem-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        // Lê os dados antigos com as mesmas regras de sempre (carregar() completa o que faltar).
        const chaveNuvem = CHAVE;
        CHAVE = CHAVE_ANTIGA; carregar(); CHAVE = chaveNuvem;
        Guarda.gravarDb(CHAVE, db);
      });
      document.getElementById('peExemplo').onclick = () => subir(() => {
        db = dadosDeExemplo();
        Guarda.gravarDb(CHAVE, db);
      });
      document.getElementById('peSair').onclick = () => Sessao.sair();
    });
  }

  /* ---------- Cartão de perfil (embaixo do menu) ---------- */
  function montarCartaoPerfil(quem) {
    const cartao = document.querySelector('.cartao-perfil');
    if (!cartao || cartao.querySelector('.btn-sair')) return;
    const papel = cartao.querySelector('small');
    if (papel) papel.textContent = quem.nomePapel + ' · ' + quem.empresa;
    const sair = document.createElement('button');
    sair.className = 'btn-claro btn-sair';
    sair.type = 'button';
    sair.textContent = 'Sair';
    sair.addEventListener('click', confirmarSaida);
    cartao.appendChild(sair);
    if (Sessao.empresasGuardadas().length > 1) {
      const trocar = document.createElement('button');
      trocar.className = 'btn-claro btn-sair';
      trocar.type = 'button';
      trocar.textContent = 'Trocar restaurante';
      trocar.addEventListener('click', () => { location.href = 'entrar.html?trocar=1'; });
      cartao.appendChild(trocar);
    }
  }

  // Sair sem internet deixa a pessoa de fora até a conexão voltar: avisa antes.
  function confirmarSaida() {
    const n = Nuvem.pendentes, avisos = [];
    if (n) avisos.push(`Alterações que ainda não foram para a nuvem: ${n}. Elas ficam guardadas neste aparelho e são enviadas quando alguém entrar com internet.`);
    if (!navigator.onLine) avisos.push('Você está sem internet: depois de sair, só dá para entrar de novo quando ela voltar.');
    if (!avisos.length || confirm(avisos.join('\n\n') + '\n\nSair mesmo assim?')) Sessao.sair();
  }
})();
