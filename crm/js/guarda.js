/* =====================================================================
   guarda.js  ·  Onde os dados ficam guardados neste aparelho
   ---------------------------------------------------------------------
   O resto do sistema só fala com "Guarda" e não precisa saber onde está:

   - No programa do caixa: num banco SQLite (programa/src/banco.ts), sem limite de 5 MB e
     protegido contra queda de energia. Cada item é uma linha; só o que mudou é gravado.
   - No navegador: no localStorage, como sempre foi.

   ler/gravar/apagar   → anotações. O valor é sempre JSON (JSON.stringify): o programa confere isso ao abrir, e um texto
                         solto parece arquivo estragado e faz voltar a cópia de segurança (programa/src/banco.ts)
   lerDb/gravarDb      → os dados do restaurante (o objeto "db" inteiro)
   ===================================================================== */
window.Guarda = (function () {
  const banco = window.programa ? window.programa.banco : null;
  const META = '_', LISTAS = 'listas'; // linha que anota a versão e quais listas existem (mesmo vazias)
  const gravados = new Map();          // chave -> (tipo|id -> texto do item como está no disco)

  // Antes do SQLite, o programa também usava o localStorage. Traz de lá uma vez e apaga a cópia velha.
  function trazerDoLocalStorage(chave, trazer) {
    const antigo = localStorage.getItem(chave);
    if (antigo === null) return null;
    const valor = trazer(antigo);
    localStorage.removeItem(chave);
    return valor;
  }

  // Transforma o "db" em linhas: "tipo|id" -> [tipo, id, texto].
  function linhas(d) {
    const saida = new Map(), listas = [];
    const por = (tipo, id, valor) => saida.set(tipo + '|' + id, [tipo, id, JSON.stringify(valor)]);
    Object.keys(d).forEach(tipo => {
      if (!Array.isArray(d[tipo])) return;
      listas.push(tipo);
      d[tipo].forEach(item => { if (item && item.id) por(tipo, String(item.id), item); });
    });
    if (d.config) por('config', 'config', d.config);
    por(META, LISTAS, { versao: d.versao, listas });
    return saida;
  }
  function dbDosRegistros(registros) {
    const d = { versao: 3 };
    registros.forEach(({ tipo, id, dados }) => {
      const valor = JSON.parse(dados);
      if (tipo === META) { d.versao = valor.versao; valor.listas.forEach(l => { d[l] = d[l] || []; }); }
      else if (tipo === 'config' && id === 'config') d.config = valor;
      else (d[tipo] = d[tipo] || []).push(valor);
    });
    return d;
  }
  function lerDoBanco(chave) {
    const registros = banco.lerRegistros(chave);
    gravados.set(chave, new Map(registros.map(r => [r.tipo + '|' + r.id, r.dados])));
    return registros.length ? dbDosRegistros(registros) : null;
  }

  // "anotacao" = { chave, texto } gravado junto com os dados: ou entram os dois, ou nenhum. No navegador não dá para
  // juntar, então os dados vão primeiro: se faltar a anotação, o item só é enviado de novo (não some).
  function gravarDb(chave, d, anotacao) {
    if (!banco) {
      localStorage.setItem(chave, JSON.stringify(d));
      if (anotacao) localStorage.setItem(anotacao.chave, anotacao.texto);
      return;
    }
    if (!gravados.has(chave)) lerDoBanco(chave);
    const antes = gravados.get(chave), agora = linhas(d), mudancas = [];
    agora.forEach((l, k) => { if (antes.get(k) !== l[2]) mudancas.push(l); });
    antes.forEach((_texto, k) => {
      if (agora.has(k)) return;
      const i = k.indexOf('|');
      mudancas.push([k.slice(0, i), k.slice(i + 1), null]);
    });
    if (!mudancas.length && !anotacao) return;
    banco.gravarRegistros(chave, mudancas, anotacao); // se der erro aqui, "gravados" não muda e a próxima vez tenta tudo de novo
    mudancas.forEach(([tipo, id, texto]) => { if (texto === null) antes.delete(tipo + '|' + id); else antes.set(tipo + '|' + id, texto); });
  }

  return {
    noPrograma: !!banco,
    dbDosRegistros,

    ler(chave) {
      if (!banco) return localStorage.getItem(chave);
      const valor = banco.ler(chave);
      return valor !== null ? valor : trazerDoLocalStorage(chave, texto => { banco.guardar(chave, texto); return texto; });
    },
    gravar(chave, texto) { if (banco) banco.guardar(chave, texto); else localStorage.setItem(chave, texto); },
    apagar(chave) { if (banco) banco.apagar(chave); localStorage.removeItem(chave); },

    temDb(chave) { return (!!banco && banco.temRegistros(chave)) || localStorage.getItem(chave) !== null; },
    lerDb(chave) {
      if (!banco) return JSON.parse(localStorage.getItem(chave) || 'null');
      const d = lerDoBanco(chave);
      if (d) { localStorage.removeItem(chave); return d; }
      return trazerDoLocalStorage(chave, texto => {
        banco.guardarAntigo(chave, texto); // o texto original fica num arquivo na pasta de cópias, por garantia
        let antigo = null;
        try { antigo = JSON.parse(texto); } catch (e) { console.warn('Dados antigos ilegíveis; ficaram na pasta de cópias', e); }
        if (antigo) gravarDb(chave, antigo);
        return antigo;
      });
    },
    gravarDb,

    // O arquivo estragou e o programa voltou para uma cópia de segurança? (programa/src/banco.ts)
    foiRecuperado: chave => !!banco && banco.ler('recuperado:' + chave) !== null,
    recuperacaoConferida(chave) { if (banco) banco.apagar('recuperado:' + chave); }
  };
})();
