/* =====================================================================
   entrada-crm.js  ·  Porteiro do CRM (carregado no fim do index.html)
   ---------------------------------------------------------------------
   1. Confere se há alguém logado. Se não houver, manda para entrar.html.
   2. Mostra o nome e o papel da pessoa no cartão de perfil (embaixo do menu).
   3. Coloca os botões "Sair" e "Trocar restaurante".
   Enquanto confere, a página fica escondida (classe "verificando" no <html>).
   ===================================================================== */
(async function () {
  const mostrar = () => document.documentElement.classList.remove('verificando');

  // Sem a biblioteca do Supabase (ex.: sem internet ao abrir), deixa usar o que está no navegador.
  if (!window.supabase || !window.Sessao) {
    mostrar();
    if (typeof avisar === 'function') avisar('Sem conexão com o servidor de login. Usando os dados deste computador.', true);
    return;
  }

  const quem = await Sessao.exigirLogin();
  if (!quem) return; // foi para a tela de entrar
  if (quem.offline) {
    mostrar();
    if (typeof avisar === 'function') avisar('Sem internet: usando os dados deste computador.', true);
    return;
  }

  window.usuarioAtual = quem;
  if (typeof atualizarMarca === 'function') atualizarMarca();

  const cartao = document.querySelector('.cartao-perfil');
  if (cartao) {
    const papel = cartao.querySelector('small');
    if (papel) papel.textContent = quem.nomePapel + ' · ' + quem.empresa;
    const sair = document.createElement('button');
    sair.className = 'btn-claro btn-sair';
    sair.type = 'button';
    sair.textContent = 'Sair';
    sair.addEventListener('click', () => Sessao.sair());
    cartao.appendChild(sair);
    const lista = await Sessao.minhasEmpresas().catch(() => []);
    if (lista.length > 1) {
      const trocar = document.createElement('button');
      trocar.className = 'btn-claro btn-sair';
      trocar.type = 'button';
      trocar.textContent = 'Trocar restaurante';
      trocar.addEventListener('click', () => { localStorage.removeItem('crm-empresa'); location.href = 'entrar.html'; });
      cartao.appendChild(trocar);
    }
  }
  mostrar();
})();
