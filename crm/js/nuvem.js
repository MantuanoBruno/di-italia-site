/* =====================================================================
   nuvem.js  ·  Liga o CRM ao banco online (Supabase)
   ---------------------------------------------------------------------
   Como funciona, em 4 ideias:

   1. AO ABRIR: baixa do banco todos os dados do restaurante e monta o
      objeto "db" que o app.js já conhece (clientes, pedidos, config...).
      Uma cópia fica neste aparelho (js/guarda.js) para abrir rápido e
      para continuar funcionando se a internet cair.

   2. AO SALVAR: o app.js continua chamando salvar() como sempre.
      Depois de salvar no aparelho, este arquivo compara cada item com a
      última versão que foi para o banco e envia SÓ o que mudou.
      Para comparar sem guardar tudo duas vezes, guardamos uma "impressão
      digital" (hash) de cada item: um número que muda se o item mudar.

   3. DE TEMPOS EM TEMPOS (a cada 10 s): pergunta ao banco "o que mudou
      desde a última vez?" e traz as mudanças feitas em outros aparelhos.

   4. SEM INTERNET: as mudanças ficam esperando e são enviadas sozinhas
      quando a conexão voltar. Um aviso no topo mostra a situação.

   Regra de ouro: uma mudança só é esquecida depois que o banco confirma que gravou.
   Servidor fora do ar, demora ou login vencido nunca descartam nada: a mudança espera.

   Obs.: "db" e "CHAVE" são variáveis do app.js (declaradas com let). Scripts comuns
   da mesma página enxergam essas variáveis pelo nome, por isso usamos direto.

   Cada item vira uma linha na tabela "registros":
     tipo = nome da lista ('clientes', 'pedidos'...), id = id do item,
     dados = o item inteiro. As configurações viram tipo 'config', id 'config'.
   ===================================================================== */
window.Nuvem = (function () {
  const INTERVALO_BUSCA = 10000;   // de quanto em quanto tempo busca novidades (ms)
  const ESPERA_ENVIO = 700;        // espera o usuário parar de mexer antes de enviar (ms)
  const ESPERA_REPETIR = 15000;    // se o envio falhar, tenta de novo depois desse tempo (ms)
  const LOTE = 300;                // quantas linhas por envio
  const LIMITE_PEDIDO = 30000;     // desiste de um pedido sem resposta depois desse tempo (ms)
  const VALE_O_DA_NUVEM = ['cardapio', 'categorias', 'grupos', 'formas', 'bairros', 'faixas', 'canais', 'cupons', 'turnos'];
  const LIMITE_ABRIR = 10000;      // ao abrir: com cópia local, espera o servidor só até aqui (ms)

  let ativo = false;
  let empresaId = null;
  let marcas = new Map();          // "tipo|id" -> impressão digital do que está no banco
  let ultimo = null;               // data/hora da mudança mais recente que já recebemos
  let timerEnvio = null, timerBusca = null, timerRetentar = null;
  let enviando = false, repetirEnvio = false;
  let envios = 0;                  // conta os envios, para descartar uma busca que ficou velha no caminho
  let pendentes = 0, avisouPermissao = new Set();
  let problema = '';               // '' | 'internet' | 'servidor' | 'login' (o que está impedindo de falar com o banco)
  let papel = null, papelDaCopia = null; // papel de quem está usando e papel de quem baixou a cópia deste aparelho
  let acessoConferido = true;      // abriu sem internet? Só envia depois de conferir se a pessoa ainda tem acesso
  let marcasGuardadas = '';        // último controle gravado (para não gravar igual de novo)
  let formatoAntigo = false;       // as marcas lidas são de uma versão anterior do sistema
  let naoGravou = false;           // a última gravação neste aparelho falhou (ex.: disco cheio)
  let recuperada = false;          // os dados voltaram de uma cópia de segurança e ainda não foram comparados com a nuvem
  let configBase = null;           // as configurações (em texto) como estavam no banco na última vez

  const cliente = () => window.Sessao.cliente;
  const chaveMarcas = () => 'crm-sinc-' + empresaId;
  const chaveEspera = () => 'crm-espera-' + empresaId;

  // Impressão digital (hash FNV-1a de 32 bits): rápida e pequena.
  function marca(texto) {
    let h = 0x811c9dc5;
    for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }

  // O Postgres devolve os campos em outra ordem. Por isso a impressão digital é feita com os campos em ordem
  // alfabética: o mesmo item dá sempre o mesmo número, venha daqui ou da nuvem.
  const emOrdem = v => Array.isArray(v) ? v.map(emOrdem) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(c => [c, emOrdem(v[c])])) : v;
  const textoEmOrdem = v => JSON.stringify(emOrdem(v));
  const jaFeitas = new WeakMap(); // item -> { texto, m }: refaz a conta só do que mudou
  function marcaDe(item) {
    const texto = JSON.stringify(item), feita = jaFeitas.get(item);
    if (feita && feita.texto === texto) return feita.m;
    const m = marca(JSON.stringify(emOrdem(JSON.parse(texto))));
    jaFeitas.set(item, { texto, m });
    return m;
  }

  // Grava neste aparelho os dados e, junto, o que já está na nuvem. Nunca um sem o outro: se as marcas fossem
  // gravadas e os dados não, na próxima vez o item que falta aqui pareceria "apagado" e sumiria da nuvem.
  function guardar(mudouAlgo = true) {
    const texto = JSON.stringify({ formato: 2, ultimo, papel: papelDaCopia, configBase, marcas: [...marcas] });
    if (!mudouAlgo && !naoGravou && texto === marcasGuardadas) return true;
    try {
      Guarda.gravarDb(CHAVE, db, { chave: chaveMarcas(), texto });
      marcasGuardadas = texto; naoGravou = false;
    } catch (e) {
      console.warn('Não foi possível gravar neste aparelho', e);
      naoGravou = true; marcasGuardadas = '';
      // No navegador (limite de 5 MB): com tudo já na nuvem, uma cópia velha só atrapalha. Melhor nenhuma.
      if (!Guarda.noPrograma && !diferencas(db).length) { Guarda.apagar(CHAVE); Guarda.apagar(chaveMarcas()); naoGravou = false; }
    }
    return !naoGravou;
  }
  function lerMarcas() {
    try {
      const s = JSON.parse(Guarda.ler(chaveMarcas()) || 'null');
      if (s) {
        formatoAntigo = s.formato !== 2;
        marcas = new Map(s.marcas || []); ultimo = s.ultimo || null;
        papelDaCopia = s.papel || null; configBase = s.configBase || null;
        return true;
      }
    } catch (e) { if (Guarda.noPrograma) throw e; } // no programa, seguir sem as marcas perderia o que falta enviar
    marcas = new Map(); ultimo = null; papelDaCopia = null; configBase = null; return false;
  }

  // Marcas de versões anteriores (campos fora de ordem): refaz as dos itens que não mudaram. As outras continuam
  // diferentes, ou seja, "falta enviar".
  function atualizarMarcasAntigas(d) {
    if (!formatoAntigo) return;
    linhasDoDb(d).forEach(l => {
      const k = l.tipo + '|' + l.id;
      if (marcas.get(k) === marca(JSON.stringify(l.dados))) marcas.set(k, marcaDe(l.dados));
    });
    formatoAntigo = false;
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
      const m = marcaDe(l.dados);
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
  const AVISO_PROBLEMA = { internet: 'Sem internet', servidor: 'Servidor fora do ar', login: 'Entre de novo para enviar' };
  function atualizarStatus() {
    const esperando = `${pendentes} alteraç${pendentes > 1 ? 'ões' : 'ão'} esperando`;
    if (naoGravou) status('NÃO está gravando neste ' + (Guarda.noPrograma ? 'computador: libere espaço no disco' : 'navegador: não feche a página'), 'erro');
    else if (problema) status(AVISO_PROBLEMA[problema] + (pendentes ? ' · ' + esperando : ''), 'erro');
    else if (enviando) status('Salvando...', 'enviando');
    else if (pendentes) status(esperando, 'enviando');
    else status('Salvo na nuvem', 'ok');
    // Login vencido: o próprio aviso vira o caminho para entrar de novo (o que falta enviar continua guardado).
    const el = document.getElementById('statusNuvem');
    if (el) {
      el.classList.toggle('clicavel', problema === 'login');
      el.onclick = problema === 'login' ? () => { location.href = 'entrar.html'; } : null;
    }
  }

  // Separa os erros. Só 42501 (código do Postgres) quer dizer "sem permissão"; o resto pode dar certo depois.
  function tipoDeErro(erro, codigoHttp) {
    if (erro.code === '42501') return 'permissao';
    if (codigoHttp >= 500) return 'servidor';
    if (!codigoHttp || /fetch|network|timeout|timed out|abort/i.test(erro.message || '')) return 'internet';
    return 'outro';
  }
  const prazo = (ms = LIMITE_PEDIDO) => AbortSignal.timeout(ms);

  // Só fala com o banco se o login estiver valendo. Com login vencido o banco recusaria os dados.
  // Devolve '' (tudo certo), 'internet' (não deu para conferir) ou 'login' (precisa entrar de novo).
  async function conferirLogin() {
    if (!navigator.onLine) return 'internet';
    try {
      const { data, error } = await window.Sessao.comLimite(cliente().auth.getSession(), LIMITE_PEDIDO);
      if (data.session) return acessoConferido ? '' : 'internet';
      return error && window.Sessao.erroDeRede(error) ? 'internet' : 'login';
    } catch (e) { return 'internet'; }
  }

  /* ---------- Configurações: junta campo por campo ---------- */
  // "config" é um item só com muitos campos. Se dois aparelhos mudarem campos diferentes, os dois ficam.
  // Compara com configBase para saber quem mudou o quê. Mudou nos dois lados? Vale a deste aparelho.
  function juntarConfig(remota) {
    const local = db.config, original = remota;
    // O app completa as configurações com os valores padrão. Completa também os outros dois lados: senão um
    // padrão pareceria uma escolha feita aqui e apagaria a escolha de verdade feita em outro aparelho.
    const base = configBase ? completarConfig(JSON.parse(configBase)) : null;
    remota = completarConfig(remota);
    if (base && local) {
      const igual = (a, b) => textoEmOrdem(a) === textoEmOrdem(b);
      const numero = Number(local.proximoNumero) || 1, dia = local.dataNumero || '';
      new Set([...Object.keys(remota), ...Object.keys(base)]).forEach(c => {
        if (igual(remota[c], base[c]) || !igual(local[c], base[c])) return;
        if (c in remota) local[c] = remota[c]; else delete local[c];
      });
      // Número do próximo pedido: o maior do dia mais recente, para não repetir número.
      if (!igual(remota.proximoNumero, base.proximoNumero) || !igual(remota.dataNumero, base.dataNumero)) {
        const diaRemoto = remota.dataNumero || '', numeroRemoto = Number(remota.proximoNumero) || 1;
        if (diaRemoto === dia || local.numeracaoContinua) local.proximoNumero = Math.max(numero, numeroRemoto);
        else local.proximoNumero = diaRemoto > dia ? numeroRemoto : numero;
        local.dataNumero = diaRemoto > dia ? diaRemoto : dia;
      }
    }
    configBase = JSON.stringify(original);
    marcas.set('config|config', marcaDe(original));
  }
  // Antes de enviar as configurações, vê se outro aparelho mudou alguma coisa nelas.
  async function atualizarConfigAntesDeEnviar() {
    const { data, error, status: http } = await cliente().from('registros').select('dados')
      .eq('empresa_id', empresaId).eq('tipo', 'config').eq('id', 'config').eq('apagado', false).abortSignal(prazo());
    if (error) return tipoDeErro(error, http);
    if (data.length && (!configBase || textoEmOrdem(data[0].dados) !== textoEmOrdem(JSON.parse(configBase)))) {
      juntarConfig(data[0].dados);
      guardar();
    }
    return '';
  }
  // Cardápio, preços e outros cadastros: se mudaram aqui (ex.: sem internet) e também na nuvem, vale o da nuvem,
  // onde o dono e o gerente editam. Nos pedidos, clientes e caixa vale o deste aparelho.
  async function darVezAoCardapioDaNuvem() {
    const mudou = diferencas(db).filter(l => VALE_O_DA_NUVEM.includes(l.tipo) && marcas.has(l._k));
    const trocados = [];
    for (const tipo of new Set(mudou.map(l => l.tipo))) {
      const ids = mudou.filter(l => l.tipo === tipo).map(l => l.id);
      for (let i = 0; i < ids.length; i += 50) {
        const { data, error, status: http } = await cliente().from('registros').select('id, dados, apagado')
          .eq('empresa_id', empresaId).eq('tipo', tipo).in('id', ids.slice(i, i + 50)).abortSignal(prazo());
        if (error) return tipoDeErro(error, http);
        data.forEach(r => {
          const k = tipo + '|' + r.id, m = r.apagado ? null : marcaDe(r.dados);
          if (marcas.get(k) === m) return;
          porNoDb(db, { tipo, id: r.id, dados: r.dados, apagado: r.apagado });
          if (m) marcas.set(k, m); else marcas.delete(k);
          trocados.push(r.dados.nome || '');
        });
      }
    }
    if (trocados.length) {
      guardar(); redesenhar();
      if (typeof avisar === 'function') avisar(`Outro aparelho já tinha mudado: ${trocados.filter(Boolean).slice(0, 3).join(', ') || 'um cadastro'}. Ficou o que está na nuvem.`, true);
    }
    return '';
  }

  // Conta de mesa: dois aparelhos podem lançar itens nela ao mesmo tempo. Em vez de valer um dos lados, junta os dois.
  const ehContaDeMesa = (l, local) => l.tipo === 'pedidos' && !l.apagado && local && local.tipo === 'Mesa' && l.dados.tipo === 'Mesa';
  // "conferir" recebe o id das contas que mudaram de situação (fechada, reaberta...): as vendas delas são acertadas no fim.
  function receberMesa(l, conferir, local = db.pedidos.find(p => p.id === l.id)) {
    const situacao = p => p.status + '|' + (p.fechamentoId || ''), antes = situacao(local);
    const { conta, sobra, avisos } = Mesas.juntarVersoes(local, l.dados);
    if (situacao(conta) !== antes || situacao(conta) !== situacao(l.dados)) conferir.add(l.id);
    porNoDb(db, { ...l, dados: conta });
    avisos.forEach(a => avisar(a, true));
    if (!sobra || db.pedidos.some(p => p.id === sobra.id)) return;
    db.pedidos.push({ ...sobra, ...novaNumeracao() });
    avisar(`A mesa ${sobra.mesa} foi fechada em outro computador, mas ainda havia itens novos: eles ficaram numa conta aberta.`, true);
  }
  // Antes de enviar uma conta que mudou aqui, busca como ela está na nuvem.
  async function juntarMesasAntesDeEnviar() {
    const ids = diferencas(db).filter(l => ehContaDeMesa(l, l.dados) && marcas.has(l._k)).map(l => l.id);
    const conferir = new Set();
    let juntou = false;
    for (let i = 0; i < ids.length; i += 50) {
      const { data, error, status: http } = await cliente().from('registros').select('id, dados')
        .eq('empresa_id', empresaId).eq('tipo', 'pedidos').eq('apagado', false).in('id', ids.slice(i, i + 50)).abortSignal(prazo());
      if (error) return tipoDeErro(error, http);
      data.forEach(r => {
        const l = { tipo: 'pedidos', ...r }, m = marcaDe(r.dados);
        if (marcas.get('pedidos|' + r.id) === m || !ehContaDeMesa(l, db.pedidos.find(p => p.id === r.id))) return;
        receberMesa(l, conferir); marcas.set('pedidos|' + r.id, m); juntou = true;
      });
    }
    if (juntou) { Mesas.depoisDeReceber(conferir); guardar(); redesenhar(); }
    return '';
  }

  /* ---------- Depois de voltar para uma cópia de segurança ---------- */
  // Os dados deste computador estão "no passado". Enviar direto poderia desfazer na nuvem algo mais novo.
  // Compara com o que está lá: só vale o daqui se, na nuvem, o item continua como estava na época da cópia.
  async function conciliar(limite) {
    const linhas = await baixarTudo(limite, true); // com os apagados: o que foi apagado na nuvem não pode voltar
    const naNuvem = new Map(linhas.map(l => [l.tipo + '|' + l.id, l.apagado ? 'apagado' : marcaDe(l.dados)]));
    const minhas = diferencas(db).filter(l => {
      const la = naNuvem.get(l._k);
      return l.tipo !== 'config' && (la === undefined ? !l.apagado : la === marcas.get(l._k));
    });
    const mesasDaqui = diferencas(db).filter(l => ehContaDeMesa(l, l.dados) && !minhas.includes(l)).map(l => l.dados); // mudaram nos dois lados
    const vivas = linhas.filter(l => !l.apagado), config = vivas.find(l => l.tipo === 'config');
    const d = dbDasLinhas(vivas);
    minhas.forEach(l => porNoDb(d, l));
    marcas = new Map([...naNuvem].filter(([, m]) => m !== 'apagado'));
    ultimo = maisRecente(linhas);
    if (config) { juntarConfig(config.dados); d.config = db.config; } // campo a campo, com o maior número de pedido
    else d.config = db.config;
    db = Object.assign(bancoVazio(), d);
    const conferir = new Set();
    mesasDaqui.forEach(p => { const la = db.pedidos.find(x => x.id === p.id); if (la && ehMesa(la)) receberMesa({ tipo: 'pedidos', id: p.id, dados: structuredClone(la) }, conferir, p); });
    if (mesasDaqui.length) Mesas.depoisDeReceber(conferir);
    recuperada = false;
    if (guardar()) Guarda.recuperacaoConferida(CHAVE);
    carregar(); // completa as listas que não vieram da nuvem
    if (window.usuarioAtual) redesenhar();
  }
  // Põe (ou apaga) uma linha dentro do "db".
  // Um item que já existe é atualizado por dentro, sem trocar o objeto: uma janela aberta (ex.: Sangria) continua
  // mexendo no item de verdade, e não numa versão que já saiu da lista.
  function trocarPorDentro(item, novo) {
    if (item === novo) return;
    Object.keys(item).forEach(c => { if (!(c in novo)) delete item[c]; });
    Object.assign(item, novo);
  }
  function porNoDb(d, l) {
    if (l.tipo === 'config') { if (!l.apagado) { if (d.config) trocarPorDentro(d.config, l.dados); else d.config = l.dados; } return; }
    const lista = d[l.tipo] = d[l.tipo] || [], i = lista.findIndex(x => String(x.id) === l.id);
    if (l.apagado) { if (i >= 0) lista.splice(i, 1); }
    else if (i >= 0) trocarPorDentro(lista[i], l.dados); else lista.push(l.dados);
  }
  const maisRecente = linhas => linhas.reduce((m, l) => (!m || l.atualizado_em > m ? l.atualizado_em : m), null);

  /* ---------- Enviar ---------- */
  // Devolve as linhas que o banco recusou por falta de permissão.
  async function enviar() {
    const recusadas = [];
    if (!ativo) return recusadas;
    if (enviando) { repetirEnvio = true; return recusadas; }
    clearTimeout(timerRetentar);
    pendentes = diferencas(db).length;
    if (!pendentes && !recuperada) { if (naoGravou) guardar(); atualizarStatus(); return recusadas; }
    enviando = true; envios++;
    atualizarStatus();
    let falha = '';
    try { falha = await enviarMudancas(recusadas); }
    catch (e) { console.warn('Falha ao enviar', e); falha = 'outro'; }
    enviando = false;
    problema = falha === 'outro' ? '' : falha;
    pendentes = diferencas(db).length;
    guardar(false);
    atualizarStatus();
    if (falha || naoGravou) timerRetentar = setTimeout(enviar, ESPERA_REPETIR);
    else if (repetirEnvio) { repetirEnvio = false; enviar(); }
    repetirEnvio = false;
    return recusadas;
  }

  // Envia tudo o que mudou. Devolve '' se deu certo, ou o tipo da falha.
  async function enviarMudancas(recusadas) {
    let falha = await conferirLogin();
    if (falha) return falha;
    if (recuperada) {
      try { await conciliar(LIMITE_PEDIDO); }
      catch (e) { return e.motivo === 'servidor' ? 'servidor' : 'internet'; }
    }
    if (diferencas(db).some(l => l.tipo === 'config')) {
      falha = await atualizarConfigAntesDeEnviar();
      if (falha === 'internet' || falha === 'servidor') return falha;
    }
    falha = await darVezAoCardapioDaNuvem();
    if (falha === 'internet' || falha === 'servidor') return falha;
    falha = await juntarMesasAntesDeEnviar();
    if (falha === 'internet' || falha === 'servidor') return falha;
    // Um envio por lista: se uma lista falhar, as outras vão mesmo assim.
    const porTipo = {};
    diferencas(db).forEach(l => { (porTipo[l.tipo] = porTipo[l.tipo] || []).push(l); });
    for (const tipo of Object.keys(porTipo)) {
      for (let i = 0; i < porTipo[tipo].length; i += LOTE) {
        const parte = porTipo[tipo].slice(i, i + LOTE);
        const textoConfig = tipo === 'config' ? JSON.stringify(parte[0].dados) : null;
        const { error, status: http } = await cliente().from('registros').upsert(
          parte.map(l => ({ empresa_id: empresaId, tipo: l.tipo, id: l.id, dados: textoConfig ? JSON.parse(textoConfig) : l.dados, apagado: l.apagado })),
          { onConflict: 'empresa_id,tipo,id' }
        ).abortSignal(prazo());
        if (error) {
          const motivo = tipoDeErro(error, http);
          if (motivo === 'internet') return motivo;
          console.warn('Banco recusou', tipo, error);
          if (motivo !== 'permissao') { falha = motivo; break; } // continua pendente: tenta de novo depois
          // Sem permissão (ex.: atendente tentando mudar o cardápio): avisa uma vez e não insiste.
          recusadas.push(...parte);
          // Mudança de outra pessoa (ex.: o dono, sem internet): guarda já, antes de dar por resolvida aqui.
          if (papelDaCopia && papelDaCopia !== papel) guardarNaEspera(parte, papelDaCopia, false);
          if (!avisouPermissao.has(tipo) && typeof avisar === 'function') {
            avisouPermissao.add(tipo);
            avisar(`Seu usuário não tem permissão para alterar "${tipo}". Essa mudança não foi salva na nuvem.`, true);
          }
        } else if (textoConfig) configBase = textoConfig;
        parte.forEach(l => { if (l._m) marcas.set(l._k, l._m); else marcas.delete(l._k); });
        guardar(false); // a cada lote: se o programa fechar no meio, não repete o que já foi
      }
    }
    return falha;
  }

  /* ---------- Receber o que mudou em outros aparelhos ---------- */
  async function buscarNovidades() {
    if (!ativo || enviando || document.hidden) return;
    const enviosAntes = envios;
    const semLogin = await conferirLogin();
    if (semLogin) { problema = semLogin; atualizarStatus(); return; }
    if (recuperada) { enviar(); return; } // antes de tudo, compara com a nuvem
    // Volta 5 segundos para não perder nada que foi gravado "ao mesmo tempo".
    const desde = ultimo ? new Date(new Date(ultimo).getTime() - 5000).toISOString() : '1970-01-01T00:00:00Z';
    const data = [];
    for (let de = 0; ; de += 1000) { // de 1000 em 1000 (limite do banco por pedido)
      const r = await cliente().from('registros')
        .select('tipo, id, dados, apagado, atualizado_em')
        .eq('empresa_id', empresaId).gte('atualizado_em', desde)
        .order('atualizado_em', { ascending: true }).order('tipo').order('id').range(de, de + 999)
        .abortSignal(prazo());
      if (r.error) {
        const motivo = tipoDeErro(r.error, r.status);
        problema = motivo === 'internet' || motivo === 'servidor' ? motivo : '';
        atualizarStatus();
        return;
      }
      data.push(...r.data);
      if (r.data.length < 1000) break;
    }
    problema = '';
    // Enviamos algo enquanto a resposta vinha? Ela pode estar velha e desfaria a mudança: a próxima busca resolve.
    if (envios !== enviosAntes) { atualizarStatus(); return; }
    let mudouAlgo = false, juntou = false;
    const d = db, conferir = new Set();
    data.forEach(l => {
      if (!ultimo || l.atualizado_em > ultimo) ultimo = l.atualizado_em;
      const k = l.tipo + '|' + l.id;
      const m = l.apagado ? null : marcaDe(l.dados);
      if ((marcas.get(k) || null) === m) return; // já temos essa versão
      // Mudança local ainda não enviada? A deste aparelho vale (vai ser enviada em seguida).
      const local = l.tipo === 'config' ? d.config : (d[l.tipo] || []).find(x => String(x.id) === l.id);
      if (ehContaDeMesa(l, local)) { receberMesa(l, conferir); marcas.set(k, m); mudouAlgo = juntou = true; return; }
      const marcaLocal = local ? marcaDe(local) : null;
      if (marcaLocal !== (marcas.get(k) || null)) {
        if (l.tipo === 'config' && !l.apagado) { juntarConfig(l.dados); mudouAlgo = true; }
        if (!VALE_O_DA_NUVEM.includes(l.tipo)) return;
      }
      if (l.tipo === 'config' && !l.apagado) configBase = JSON.stringify(l.dados);
      porNoDb(d, l);
      if (m) marcas.set(k, m); else marcas.delete(k);
      mudouAlgo = true;
      if (l.tipo === 'pedidos' && !l.apagado && l.dados.tipo === 'Mesa') juntou = true; // conta nova: pode ter item repetido
    });
    if (juntou) Mesas.depoisDeReceber(conferir);
    guardar(mudouAlgo);
    atualizarStatus();
    if (mudouAlgo) redesenhar();
    if (juntou) pendentes = diferencas(db).length; // a conta juntada pode ter itens que a nuvem ainda não tem
    if (pendentes) enviar(); // sobrou algo de quando a conexão estava ruim
  }

  // Redesenha a tela, mas não no meio de uma digitação ou com uma janela aberta.
  let redesenhoPendente = false, apertando = false;
  document.addEventListener('pointerdown', () => { apertando = true; }, true);
  for (const fim of ['pointerup', 'pointercancel']) window.addEventListener(fim, () => { apertando = false; if (redesenhoPendente) setTimeout(redesenhar, 300); }, true);
  function redesenhar() {
    const foco = document.activeElement || {};
    // A busca do topo fica fora da parte redesenhada: não atrapalha. Um clique pela metade se perderia.
    const ocupado = (typeof janela !== 'undefined' && janela.open) || apertando || (foco.id !== 'busca' && /INPUT|TEXTAREA|SELECT/.test(foco.tagName || ''));
    if (ocupado) { redesenhoPendente = true; return; }
    redesenhoPendente = false;
    if (typeof renderizar === 'function') renderizar();
  }
  document.addEventListener('focusout', () => { if (redesenhoPendente) setTimeout(redesenhar, 300); });
  document.addEventListener('close', () => { if (redesenhoPendente) setTimeout(redesenhar, 300); }, true);

  /* ---------- Baixar tudo ---------- */
  async function baixarTudo(limite, comApagados = false) {
    const todas = [];
    for (let de = 0; ; de += 1000) {
      let pedido = cliente().from('registros').select('tipo, id, dados, apagado, atualizado_em').eq('empresa_id', empresaId);
      if (!comApagados) pedido = pedido.eq('apagado', false);
      const { data, error, status: http } = await pedido
        .order('tipo').order('id').range(de, de + 999).abortSignal(prazo(limite));
      if (error) throw Object.assign(new Error(error.message || 'Sem resposta do servidor'), { motivo: tipoDeErro(error, http) });
      todas.push(...data);
      if (data.length < 1000) break;
    }
    return todas;
  }

  function comecarBuscas() {
    clearInterval(timerBusca);
    timerBusca = setInterval(buscarNovidades, INTERVALO_BUSCA);
    window.addEventListener('focus', buscarNovidades);
    window.addEventListener('online', async () => { problema = ''; await enviar(); buscarNovidades(); });
    window.addEventListener('offline', () => { problema = 'internet'; atualizarStatus(); });
  }

  /* ---------- Mudanças que quem está usando não pode enviar ---------- */
  // Ex.: o dono mudou o cardápio sem internet e, depois, um atendente entrou neste computador.
  // As mudanças do dono ficam guardadas aqui e são enviadas quando alguém com o papel de dono entrar.
  function lerEspera() {
    try { return JSON.parse(Guarda.ler(chaveEspera()) || '[]'); } catch (e) { return []; }
  }
  function guardarNaEspera(linhas, doPapel, sabeVersao = true) {
    const espera = new Map(lerEspera().map(l => [l._k, l]));
    // "base" = versão que está no banco agora. Se mudar até lá, a do banco vale.
    linhas.forEach(l => espera.set(l._k, { tipo: l.tipo, id: l.id, dados: l.dados, apagado: l.apagado, _k: l._k, papel: doPapel, base: (sabeVersao && marcas.get(l._k)) || null }));
    Guarda.gravar(chaveEspera(), JSON.stringify([...espera.values()]));
  }
  // Põe de volta no "db" as mudanças guardadas para este papel. O envio normal leva para o banco.
  function aplicarEspera() {
    const espera = lerEspera(), minhas = espera.filter(l => l.papel === papel);
    if (!minhas.length) return false;
    minhas.forEach(l => {
      const agora = marcas.get(l._k) || null;
      if (l.base && agora !== l.base) { console.warn('Mudança guardada ficou velha; vale a do banco', l._k); return; }
      porNoDb(db, l);
    });
    if (!guardar()) return true; // não gravou: a lista de espera fica para a próxima vez
    const resto = espera.filter(l => l.papel !== papel);
    if (resto.length) Guarda.gravar(chaveEspera(), JSON.stringify(resto)); else Guarda.apagar(chaveEspera());
    return true;
  }

  return {
    get ativo() { return ativo; },
    get pendentes() { return ativo ? pendentes : 0; },

    // Prepara o banco do restaurante escolhido. Devolve:
    //   'ok'      dados baixados (ou cópia local, se sem internet)
    //   'vazio'   o restaurante ainda não tem nada no banco (primeira vez)
    //   'sem-dados' sem internet e sem cópia neste aparelho
    // Opções: papel de quem está usando, e semInternet: true para nem tentar falar com o banco.
    async preparar(empresa, opcoes = {}) {
      empresaId = empresa;
      papel = opcoes.papel || null;
      CHAVE = 'crm-nuvem-' + empresaId; // a cópia local de cada restaurante fica separada
      const temMarcas = lerMarcas();
      let local = null;
      // No programa, não conseguir ler é grave: melhor parar e avisar do que baixar da nuvem por cima do que faltava enviar.
      try { local = Guarda.lerDb(CHAVE); } catch (e) { if (Guarda.noPrograma) throw e; }
      if (local && temMarcas) atualizarMarcasAntigas(local);
      recuperada = !!local && Guarda.foiRecuperado(CHAVE);
      // A cópia tem só o que o papel de quem baixou podia ver. Para outro papel, ela não serve de tela.
      const doPapel = papelDaCopia || papel;
      const copiaServe = !!local && doPapel === papel;
      const abrirComCopia = motivo => {
        problema = motivo;
        if (!copiaServe) { ativo = false; db = null; return 'sem-dados'; }
        db = local; ativo = true;
        pendentes = diferencas(db).length;
        comecarBuscas();
        return 'ok';
      };

      acessoConferido = !opcoes.semInternet;
      if (opcoes.semInternet) return abrirComCopia('internet');

      // 1) Sobrou mudança deste aparelho sem enviar (ex.: a internet caiu)? Envia primeiro.
      let paraGuardar = [];
      if (local && temMarcas) {
        db = local; ativo = true;
        let recusadas;
        try { recusadas = await (copiaServe ? window.Sessao.comLimite(enviar(), LIMITE_ABRIR) : enviar()); }
        catch (e) { return abrirComCopia('internet'); } // demorou: abre já, e o envio continua por trás
        if (problema) return abrirComCopia(problema);
        if (copiaServe && pendentes) return abrirComCopia('');
        if (!copiaServe) paraGuardar = recusadas.concat(diferencas(db));
      }

      // 2) Baixa tudo do banco.
      let linhas;
      try { linhas = await baixarTudo(copiaServe ? LIMITE_ABRIR : 2 * LIMITE_PEDIDO); }
      catch (e) {
        if (copiaServe) return abrirComCopia(e.motivo === 'servidor' ? 'servidor' : 'internet');
        ativo = false; db = null;
        if (paraGuardar.length) guardarNaEspera(paraGuardar, doPapel, false); // as recusadas já não estão nas marcas
        if (e.motivo !== 'internet') throw e;
        problema = 'internet';
        return 'sem-dados';
      }
      if (!linhas.length) { ativo = false; return 'vazio'; }

      marcas = new Map(linhas.map(l => [l.tipo + '|' + l.id, marcaDe(l.dados)]));
      ultimo = maisRecente(linhas);
      if (paraGuardar.length) guardarNaEspera(paraGuardar, doPapel);
      db = dbDasLinhas(linhas);
      configBase = db.config ? JSON.stringify(db.config) : null;
      papelDaCopia = papel;
      guardar();
      problema = ''; pendentes = 0;
      ativo = true;
      if (aplicarEspera()) enviar();
      comecarBuscas();
      return 'ok';
    },

    // Primeira vez: envia o "db" inteiro que está na memória (migração ou exemplo).
    async enviarTudo(aoProgredir) {
      marcas = new Map(); ultimo = null; papelDaCopia = papel;
      ativo = true;
      guardar(); // se o programa fechar no meio do envio, na próxima vez ele continua daqui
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
          guardar();
          feito += parte.length;
          if (aoProgredir) aoProgredir(feito, total);
        }
      }
      ultimo = new Date().toISOString();
      configBase = db.config ? JSON.stringify(db.config) : null;
      guardar();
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

    // O salvar() do app.js não conseguiu gravar no aparelho: avisa no topo e tenta de novo.
    falhouGravar() { naoGravou = true; atualizarStatus(); },

    // Abriu sem internet e ela voltou: o acesso foi conferido (js/entrada-crm.js), pode enviar e buscar.
    async liberarEnvio() { acessoConferido = true; await enviar(); buscarNovidades(); },

    mostrarStatus: atualizarStatus,
    redesenhar, // redesenha quando ninguém está digitando
    enviarAgora: enviar,
    buscarAgora: buscarNovidades
  };
})();

// Antes de fechar a aba com mudanças sem enviar, o navegador pergunta "Sair do site?".
window.addEventListener('beforeunload', e => {
  const el = document.getElementById('statusNuvem');
  if (window.Nuvem.ativo && el && el.dataset.tipo === 'enviando') { e.preventDefault(); e.returnValue = ''; }
});
