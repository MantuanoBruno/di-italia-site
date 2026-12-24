/* =====================================================================
   nuvem.js  ·  Liga o CRM ao banco online (Supabase)
   ---------------------------------------------------------------------
   Como funciona, em 4 ideias:

   1. AO ABRIR: baixa do banco todos os dados do restaurante e monta o
      objeto "db" que o app.js já conhece (clientes, pedidos, config...).
      Uma cópia fica no navegador (localStorage) para abrir rápido e
      para continuar funcionando se a internet cair.

   2. AO SALVAR: o app.js continua chamando salvar() como sempre.
      Depois de salvar no navegador, este arquivo compara cada item com a
      última versão que foi para o banco e envia SÓ o que mudou.
      Para comparar sem guardar tudo duas vezes, guardamos uma "impressão
      digital" (hash) de cada item: um número que muda se o item mudar.

   3. DE TEMPOS EM TEMPOS (a cada 10 s): pergunta ao banco "o que mudou
      desde a última vez?" e traz as mudanças feitas em outros aparelhos.

   4. SEM INTERNET: as mudanças ficam esperando e são enviadas sozinhas
      quando a conexão voltar. Um aviso no topo mostra a situação.

   Obs.: "db" e "CHAVE" são variáveis do app.js (declaradas com let). Scripts comuns
   da mesma página enxergam essas variáveis pelo nome, por isso usamos direto.

   Cada item vira uma linha na tabela "registros":
     tipo = nome da lista ('clientes', 'pedidos'...), id = id do item,
     dados = o item inteiro. As configurações viram tipo 'config', id 'config'.
   ===================================================================== */
window.Nuvem = (function () {
  const INTERVALO_BUSCA = 10000;   // de quanto em quanto tempo busca novidades (ms)
  const ESPERA_ENVIO = 700;        // espera o usuário parar de mexer antes de enviar (ms)
  const LOTE = 300;                // quantas linhas por envio

  let ativo = false;
  let empresaId = null;
  let marcas = new Map();          // "tipo|id" -> impressão digital do que está no banco
  let ultimo = null;               // data/hora da mudança mais recente que já recebemos
  let timerEnvio = null, timerBusca = null, timerRetentar = null;
  let enviando = false, repetirEnvio = false;
  let pendentes = 0, semInternet = false, avisouPermissao = new Set();

  const cliente = () => window.Sessao.cliente;
  const chaveMarcas = () => 'crm-sinc-' + empresaId;

  // Impressão digital (hash FNV-1a de 32 bits): rápida e pequena.
  function marca(texto) {
    let h = 0x811c9dc5;
    for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }

  function guardarMarcas() {
    try { localStorage.setItem(chaveMarcas(), JSON.stringify({ ultimo, marcas: [...marcas] })); }
    catch (e) { console.warn('Não foi possível guardar o controle de envio', e); }
  }
  function lerMarcas() {
    try {
      const s = JSON.parse(localStorage.getItem(chaveMarcas()) || 'null');
      if (s) { marcas = new Map(s.marcas || []); ultimo = s.ultimo || null; return true; }
    } catch (e) { /* ignora */ }
    marcas = new Map(); ultimo = null; return false;
  }

  // Transforma o "db" do app em linhas {tipo, id, dados}.
  function linhasDoDb(d) {
    const linhas = [];
    Object.keys(d).forEach(tipo => {
      if (!Array.isArray(d[tipo])) return;
      d[tipo].forEach(item => { if (item && item.id) linhas.push({ tipo, id: String(item.id), dados: item }); });
    });
    if (d.config) linhas.push({ tipo: 'config', id: 'config', dados: d.config });
    return linhas;
  }

  // Transforma as linhas do banco de volta no "db".
  function dbDasLinhas(linhas) {
    const d = { versao: 3 };
    linhas.forEach(l => {
      if (l.tipo === 'config') d.config = l.dados;
      else (d[l.tipo] = d[l.tipo] || []).push(l.dados);
    });
    return d;
  }

  // O que mudou desde o último envio? Devolve as linhas a enviar.
  function diferencas(d) {
    const mudou = [], vistos = new Set();
    linhasDoDb(d).forEach(l => {
      const k = l.tipo + '|' + l.id;
      vistos.add(k);
      const m = marca(JSON.stringify(l.dados));
      if (marcas.get(k) !== m) mudou.push({ ...l, apagado: false, _k: k, _m: m });
    });
    // Itens que existiam e sumiram = foram apagados (no banco só marcamos "apagado").
    marcas.forEach((m, k) => {
      if (vistos.has(k)) return;
      const i = k.indexOf('|');
      mudou.push({ tipo: k.slice(0, i), id: k.slice(i + 1), dados: { id: k.slice(i + 1) }, apagado: true, _k: k, _m: null });
    });
    return mudou;
  }

  /* ---------- Aviso no topo ("Salvo na nuvem", "Sem internet"...) ---------- */
  function status(texto, tipo) {
    let el = document.getElementById('statusNuvem');
    if (!el) {
      const topo = document.querySelector('.topo');
      if (!topo) return;
      el = document.createElement('span');
      el.id = 'statusNuvem';
      el.className = 'status-nuvem';
      el.setAttribute('role', 'status');
      topo.insertBefore(el, topo.querySelector('.btn-paleta'));
    }
    el.textContent = texto;
    el.dataset.tipo = tipo || 'ok';
  }
  function atualizarStatus() {
    if (semInternet) status(pendentes ? `Sem internet · ${pendentes} alteraç${pendentes > 1 ? 'ões' : 'ão'} esperando` : 'Sem internet', 'erro');
    else if (enviando) status('Salvando...', 'enviando');
    else if (pendentes) status(`${pendentes} alteraç${pendentes > 1 ? 'ões' : 'ão'} esperando`, 'enviando');
    else status('Salvo na nuvem', 'ok');
  }

  const ehErroDeRede = e => !e || /fetch|network|Failed|timeout|aborted/i.test(e.message || String(e)) || e.code === '' || e.status === 0;

  // Só fala com o banco se o login estiver valendo. Sem internet, o login pode vencer e não ser renovado;
  // aí o banco recusaria os dados como se fosse falta de permissão, e a mudança se perderia.
  async function temLogin() {
    try { const { data } = await cliente().auth.getSession(); return !!data.session; }
    catch (e) { return false; }
  }

  /* ---------- Enviar ---------- */
  async function enviar() {
    if (!ativo) return;
    if (enviando) { repetirEnvio = true; return; }
    const lista = diferencas(db);
    pendentes = lista.length;
    if (!lista.length) { atualizarStatus(); return; }
    enviando = true; atualizarStatus();
    if (!navigator.onLine || !(await temLogin())) {
      enviando = false; repetirEnvio = false; semInternet = true;
      atualizarStatus();
      clearTimeout(timerRetentar); timerRetentar = setTimeout(enviar, 15000);
      return;
    }
    // Um envio por lista: se faltar permissão numa lista, as outras vão mesmo assim.
    const porTipo = {};
    lista.forEach(l => { (porTipo[l.tipo] = porTipo[l.tipo] || []).push(l); });
    let falhaDeRede = false;
    for (const tipo of Object.keys(porTipo)) {
      const itens = porTipo[tipo];
      for (let i = 0; i < itens.length; i += LOTE) {
        const parte = itens.slice(i, i + LOTE);
        const { error } = await cliente().from('registros').upsert(
          parte.map(l => ({ empresa_id: empresaId, tipo: l.tipo, id: l.id, dados: l.dados, apagado: l.apagado })),
          { onConflict: 'empresa_id,tipo,id' }
        );
        if (error) {
          if (ehErroDeRede(error)) { falhaDeRede = true; break; }
          // Sem permissão (ex.: atendente tentando mudar o cardápio): avisa uma vez e não insiste.
          console.warn('Banco recusou', tipo, error);
          if (!avisouPermissao.has(tipo) && typeof avisar === 'function') {
            avisouPermissao.add(tipo);
            avisar(`Seu usuário não tem permissão para alterar "${tipo}". A mudança ficou só neste aparelho.`, true);
          }
        }
        parte.forEach(l => { if (l._m) marcas.set(l._k, l._m); else marcas.delete(l._k); });
      }
      if (falhaDeRede) break;
    }
    enviando = false;
    semInternet = falhaDeRede;
    pendentes = diferencas(db).length;
    guardarMarcas();
    atualizarStatus();
    if (falhaDeRede) { clearTimeout(timerRetentar); timerRetentar = setTimeout(enviar, 15000); }
    if (repetirEnvio) { repetirEnvio = false; enviar(); }
  }

  /* ---------- Receber o que mudou em outros aparelhos ---------- */
  async function buscarNovidades() {
    if (!ativo || enviando || document.hidden) return;
    if (!navigator.onLine || !(await temLogin())) { semInternet = true; atualizarStatus(); return; }
    // Volta 5 segundos para não perder nada que foi gravado "ao mesmo tempo".
    const desde = ultimo ? new Date(new Date(ultimo).getTime() - 5000).toISOString() : '1970-01-01T00:00:00Z';
    const data = [];
    for (let de = 0; ; de += 1000) { // de 1000 em 1000 (limite do banco por pedido)
      const r = await cliente().from('registros')
        .select('tipo, id, dados, apagado, atualizado_em')
        .eq('empresa_id', empresaId).gte('atualizado_em', desde)
        .order('atualizado_em', { ascending: true }).order('tipo').order('id').range(de, de + 999);
      if (r.error) { semInternet = ehErroDeRede(r.error); atualizarStatus(); return; }
      data.push(...r.data);
      if (r.data.length < 1000) break;
    }
    if (semInternet) { semInternet = false; enviar(); }
    let mudouAlgo = false;
    const d = db;
    data.forEach(l => {
      if (!ultimo || l.atualizado_em > ultimo) ultimo = l.atualizado_em;
      const k = l.tipo + '|' + l.id;
      const m = l.apagado ? null : marca(JSON.stringify(l.dados));
      if ((marcas.get(k) || null) === m) return; // já temos essa versão
      // Mudança local ainda não enviada? A deste aparelho vale (vai ser enviada em seguida).
      const local = l.tipo === 'config' ? d.config : (d[l.tipo] || []).find(x => String(x.id) === l.id);
      const marcaLocal = local ? marca(JSON.stringify(local)) : null;
      if (marcaLocal !== (marcas.get(k) || null)) return;
      if (l.tipo === 'config') { if (!l.apagado) d.config = l.dados; }
      else {
        const lista = d[l.tipo] = d[l.tipo] || [];
        const i = lista.findIndex(x => String(x.id) === l.id);
        if (l.apagado) { if (i >= 0) lista.splice(i, 1); }
        else if (i >= 0) lista[i] = l.dados; else lista.push(l.dados);
      }
      if (m) marcas.set(k, m); else marcas.delete(k);
      mudouAlgo = true;
    });
    guardarMarcas();
    atualizarStatus();
    if (mudouAlgo) {
      try { localStorage.setItem(CHAVE, JSON.stringify(d)); } catch (e) { /* a cópia local é só um atalho */ }
      redesenhar();
    }
  }

  // Redesenha a tela, mas não no meio de uma digitação ou com uma janela aberta.
  let redesenhoPendente = false;
  function redesenhar() {
    const ocupado = (typeof janela !== 'undefined' && janela.open) || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    if (ocupado) { redesenhoPendente = true; return; }
    redesenhoPendente = false;
    if (typeof renderizar === 'function') renderizar();
  }
  document.addEventListener('focusout', () => { if (redesenhoPendente) setTimeout(redesenhar, 300); });
  document.addEventListener('close', () => { if (redesenhoPendente) setTimeout(redesenhar, 300); }, true);

  /* ---------- Baixar tudo ---------- */
  async function baixarTudo() {
    const todas = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await cliente().from('registros')
        .select('tipo, id, dados, atualizado_em')
        .eq('empresa_id', empresaId).eq('apagado', false)
        .order('tipo').order('id').range(de, de + 999);
      if (error) throw error;
      todas.push(...data);
      if (data.length < 1000) break;
    }
    return todas;
  }

  function comecarBuscas() {
    clearInterval(timerBusca);
    timerBusca = setInterval(buscarNovidades, INTERVALO_BUSCA);
    window.addEventListener('focus', buscarNovidades);
    window.addEventListener('online', () => { semInternet = false; enviar(); buscarNovidades(); });
    window.addEventListener('offline', () => { semInternet = true; atualizarStatus(); });
  }

  return {
    get ativo() { return ativo; },

    // Prepara o banco do restaurante escolhido. Devolve:
    //   'ok'      dados baixados (ou cópia local, se sem internet)
    //   'vazio'   o restaurante ainda não tem nada no banco (primeira vez)
    //   'sem-dados' sem internet e sem cópia neste aparelho
    // Com { semInternet: true } nem tenta falar com o banco: abre logo com a cópia deste aparelho.
    async preparar(empresa, opcoes = {}) {
      empresaId = empresa;
      CHAVE = 'crm-nuvem-' + empresaId; // a cópia local de cada restaurante fica separada
      const temMarcas = lerMarcas();
      let local = null;
      try { local = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { /* ignora */ }

      if (opcoes.semInternet) {
        semInternet = true;
        if (!local) return 'sem-dados';
        db = local; ativo = true;
        pendentes = diferencas(db).length;
        comecarBuscas();
        return 'ok';
      }

      // 1) Sobrou mudança deste aparelho sem enviar (ex.: a internet caiu)? Envia primeiro.
      if (local && temMarcas) {
        db = local; ativo = true;
        await enviar();
        if (semInternet) { comecarBuscas(); return 'ok'; } // segue com a cópia local
      }

      // 2) Baixa tudo do banco.
      let linhas;
      try { linhas = await baixarTudo(); }
      catch (e) {
        if (!ehErroDeRede(e)) throw e;
        semInternet = true;
        if (local) { db = local; ativo = true; comecarBuscas(); return 'ok'; }
        return 'sem-dados';
      }
      if (!linhas.length) { ativo = false; return 'vazio'; }

      const d = dbDasLinhas(linhas);
      marcas = new Map(linhas.map(l => [l.tipo + '|' + l.id, marca(JSON.stringify(l.dados))]));
      ultimo = linhas.reduce((m, l) => (!m || l.atualizado_em > m ? l.atualizado_em : m), null);
      guardarMarcas();
      try { localStorage.setItem(CHAVE, JSON.stringify(d)); }
      catch (e) { console.warn('Cópia local não coube no navegador', e); }
      semInternet = false;
      ativo = true;
      comecarBuscas();
      return 'ok';
    },

    // Primeira vez: envia o "db" inteiro que está na memória (migração ou exemplo).
    async enviarTudo(aoProgredir) {
      marcas = new Map(); ultimo = null;
      ativo = true;
      const total = diferencas(db).length;
      if (aoProgredir) aoProgredir(0, total);
      // Envia em partes para mostrar o progresso.
      const porTipo = {};
      diferencas(db).forEach(l => { (porTipo[l.tipo] = porTipo[l.tipo] || []).push(l); });
      let feito = 0;
      for (const tipo of Object.keys(porTipo)) {
        for (let i = 0; i < porTipo[tipo].length; i += LOTE) {
          const parte = porTipo[tipo].slice(i, i + LOTE);
          const { error } = await cliente().from('registros').upsert(
            parte.map(l => ({ empresa_id: empresaId, tipo: l.tipo, id: l.id, dados: l.dados, apagado: false })),
            { onConflict: 'empresa_id,tipo,id' });
          if (error) { ativo = false; throw error; }
          parte.forEach(l => marcas.set(l._k, l._m));
          feito += parte.length;
          if (aoProgredir) aoProgredir(feito, total);
        }
      }
      ultimo = new Date().toISOString();
      guardarMarcas();
      comecarBuscas();
      return total;
    },

    // Chamada pelo salvar() do app.js.
    aposSalvar() {
      if (!ativo) return;
      clearTimeout(timerEnvio);
      timerEnvio = setTimeout(enviar, ESPERA_ENVIO);
      pendentes = Math.max(pendentes, 1);
      atualizarStatus();
    },

    mostrarStatus: atualizarStatus,
    enviarAgora: enviar,
    buscarAgora: buscarNovidades
  };
})();

// Antes de fechar a aba com mudanças sem enviar, o navegador pergunta "Sair do site?".
window.addEventListener('beforeunload', e => {
  const el = document.getElementById('statusNuvem');
  if (window.Nuvem.ativo && el && el.dataset.tipo === 'enviando') { e.preventDefault(); e.returnValue = ''; }
});
