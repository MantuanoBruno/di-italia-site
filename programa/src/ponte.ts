/* =====================================================================
   ponte.ts  ·  O lado do programa que atende os pedidos da página
   ---------------------------------------------------------------------
   A página não mexe no computador: ela pede por aqui (via precarga.ts) e só recebe o que está
   nesta lista. Antes de atender, confere se o pedido veio mesmo das telas do programa.
   ===================================================================== */
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ORIGEM } from './arquivos';
import type { Atualizacao } from './atualizacao';
import type { Banco, Mudanca } from './banco';
import { lerCopia, type Copias } from './copias';
import { impressorasDesligadas, type Impressao, type Papel } from './impressao';
import type { Pins } from './pin';
import { liberarFirewall, situacaoDoFirewall, type Perguntas, type Rede } from './rede';

type Partes = { banco: Banco; copias: Copias; impressao: Impressao; pins: Pins; atualizacao: Atualizacao; rede: Rede; perguntas: Perguntas };

function exigirPagina(evento: IpcMainEvent | IpcMainInvokeEvent): void {
  const quadro = evento.senderFrame;
  if (!quadro || quadro.parent || !quadro.url.startsWith(ORIGEM + '/')) throw new Error('Pedido recusado');
}

export function ligarPonte({ banco, copias, impressao, pins, atualizacao, rede, perguntas }: Partes): void {
  // Pedidos que a página espera na hora: ao salvar, ela só continua depois de gravado no disco.
  const naHora: Record<string, (...dados: never[]) => unknown> = {
    ler: (chave: string) => banco.lerGuardado(chave),
    guardar: (chave: string, valor: string) => { banco.guardar(chave, valor); },
    apagar: (chave: string) => { banco.apagarGuardado(chave); },
    temRegistros: (restaurante: string) => banco.temRegistros(restaurante),
    lerRegistros: (restaurante: string) => banco.lerRegistros(restaurante),
    gravarRegistros: (restaurante: string, mudancas: Mudanca[], anotacao?: { chave: string; texto: string }) => { banco.gravarRegistros(restaurante, mudancas, anotacao); },
    // Dados da versão antiga do programa, antes do banco: ficam num arquivo, por garantia.
    guardarAntigo: (chave: string, texto: string) => {
      mkdirSync(copias.pasta, { recursive: true });
      writeFileSync(path.join(copias.pasta, `antes-do-banco-${chave.replace(/[^\w-]/g, '')}.json`), texto);
    },
  };
  ipcMain.on('banco', (evento, pedido: string, ...dados) => {
    try {
      exigirPagina(evento);
      if (!Object.hasOwn(naHora, pedido)) throw new Error('Pedido desconhecido');
      evento.returnValue = { valor: naHora[pedido](...dados as never[]) };
    } catch (erro) {
      console.error('Banco:', pedido, erro);
      evento.returnValue = { erro: erro instanceof Error ? erro.message : String(erro) };
    }
  });

  const atender = (canal: string, fazer: (evento: IpcMainInvokeEvent, ...dados: never[]) => unknown) =>
    ipcMain.handle(canal, (evento, ...dados) => { exigirPagina(evento); return fazer(evento, ...dados as never[]); });
  const janelaDe = (evento: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(evento.sender)!;

  atender('impressao:listar', (evento) => impressao.listar(evento.sender));
  atender('impressao:enviar', (_e, restaurante: string, papeis: Papel[]) => {
    if (!papeis.every((p) => typeof p?.html === 'string' && typeof p.impressora === 'string')) throw new Error('Papel inválido');
    return impressao.enviar(restaurante, papeis);
  });
  atender('impressao:falhas', (_e, restaurante: string) => impressao.falhas(restaurante));
  atender('impressao:repetir', (_e, id: number, novo?: Papel) => impressao.repetir(id, novo));
  atender('impressao:descartar', (_e, id: number) => impressao.descartar(id));
  atender('impressao:desligadas', () => impressorasDesligadas());

  atender('pin:pessoas', (_e, restaurante: string) => pins.pessoas(restaurante));
  atender('pin:guardar', (_e, restaurante: string, pessoa: string, pin: string) => pins.guardar(restaurante, pessoa, pin));
  atender('pin:conferir', (_e, restaurante: string, pessoa: string, pin: string) => pins.conferir(restaurante, pessoa, pin));
  atender('pin:esquecerSeFor', (_e, restaurante: string, pessoa: string, pin: string) => pins.esquecerSeFor(restaurante, pessoa, pin));
  atender('pin:manterSo', (_e, restaurante: string, pessoas: string[]) => pins.manterSo(restaurante, pessoas));
  atender('pin:esquecer', (_e, restaurante: string, pessoa: string) => pins.esquecer(restaurante, pessoa));

  atender('atualizacao:situacao', () => atualizacao.situacao());
  atender('atualizacao:procurar', () => atualizacao.procurar());
  atender('atualizacao:escolherTeste', (_e, sim: boolean) => atualizacao.escolherTeste(sim === true));
  atender('atualizacao:instalar', () => atualizacao.instalar());

  atender('rede:pronta', (_e, restaurante: string) => rede.pronta(restaurante));
  atender('rede:situacao', () => rede.situacao());
  atender('rede:ligar', async (_e, sim: boolean) => { await rede.ligar(sim === true); return rede.situacao(); });
  atender('rede:escolherEndereco', (_e, endereco: string) => { rede.escolherEndereco(String(endereco)); return rede.situacao(); });
  atender('rede:novoCodigo', () => { rede.novoCodigo(); return rede.situacao(); });
  atender('rede:esconderCodigo', () => rede.esconderCodigo());
  atender('rede:autorizar', (_e, id: string, nome: string) => rede.autorizar(id, nome));
  atender('rede:remover', (_e, id: string) => rede.remover(id));
  atender('rede:manterPessoas', (_e, pessoas: { pessoa: string; papel: string }[]) => rede.manterPessoas(pessoas));
  atender('rede:testar', () => rede.testar());
  atender('rede:firewall', () => situacaoDoFirewall(rede.situacao().porta));
  atender('rede:liberarFirewall', () => liberarFirewall(rede.situacao().porta));
  atender('rede:responder', (_e, id: number, resposta: unknown) => perguntas.responder(id, resposta));

  // O SQLite grava primeiro num arquivo ao lado (-wal) e depois junta: os dois contam no tamanho.
  const tamanho = () => ['', '-wal'].reduce((n, fim) => n + (statSync(banco.arquivo + fim, { throwIfNoEntry: false })?.size ?? 0), 0);
  atender('copias:situacao', () => ({ ...copias.situacao(), arquivo: banco.arquivo, tamanho: tamanho(), versao: app.getVersion() }));
  atender('copias:fazer', async () => { await copias.fazer(); return copias.situacao(); });
  atender('copias:ler', (_e, nome: string, restaurante: string) => copias.ler(nome, restaurante));
  atender('copias:abrirPasta', () => { mkdirSync(copias.pasta, { recursive: true }); return shell.openPath(copias.pasta); });
  atender('copias:tirarPastaExtra', () => { copias.pastaExtra = null; });
  atender('copias:escolherPastaExtra', async (evento) => {
    const r = await dialog.showOpenDialog(janelaDe(evento), { title: 'Onde guardar a segunda cópia?', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    copias.pastaExtra = r.filePaths[0];
    await copias.fazer();
    return copias.situacao();
  });
  atender('copias:lerArquivo', async (evento, restaurante: string) => {
    const r = await dialog.showOpenDialog(janelaDe(evento), { title: 'Escolha a cópia de segurança', filters: [{ name: 'Cópia de segurança', extensions: ['db'] }], properties: ['openFile'] });
    return r.canceled ? null : lerCopia(r.filePaths[0], restaurante);
  });
}
