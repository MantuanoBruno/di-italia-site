/* =====================================================================
   precarga.ts  ·  O que a página enxerga do programa: window.programa
   ---------------------------------------------------------------------
   Roda antes da página, num espaço separado dela. A página recebe só estas funções.
   No navegador comum, window.programa não existe, e o sistema usa os recursos do navegador.
   ===================================================================== */
import { contextBridge, ipcRenderer } from 'electron';

const naHora = (pedido: string) => (...dados: unknown[]) => {
  const r = ipcRenderer.sendSync('banco', pedido, ...dados) as { valor?: unknown; erro?: string };
  if (r.erro) throw new Error(r.erro);
  return r.valor;
};
const pedir = (canal: string) => (...dados: unknown[]) => ipcRenderer.invoke(canal, ...dados);
const grupo = (nome: string, pedidos: string[]) => Object.fromEntries(pedidos.map((p) => [p, pedir(`${nome}:${p}`)]));

contextBridge.exposeInMainWorld('programa', {
  banco: Object.fromEntries(['ler', 'guardar', 'apagar', 'temRegistros', 'lerRegistros', 'gravarRegistros', 'guardarAntigo'].map((p) => [p, naHora(p)])),
  impressao: {
    ...grupo('impressao', ['listar', 'enviar', 'falhas', 'repetir', 'descartar', 'desligadas']),
    aoMudar: (fazer: () => void) => { ipcRenderer.on('impressao:mudou', () => fazer()); },
  },
  pin: grupo('pin', ['pessoas', 'guardar', 'conferir', 'manterSo', 'esquecer', 'esquecerSeFor']),
  atualizacao: {
    ...grupo('atualizacao', ['situacao', 'procurar', 'escolherTeste', 'instalar']),
    aoMudar: (fazer: (situacao: unknown) => void) => { ipcRenderer.on('atualizacao:mudou', (_e, situacao) => fazer(situacao)); },
  },
  rede: {
    ...grupo('rede', ['pronta', 'situacao', 'ligar', 'escolherEndereco', 'novoCodigo', 'esconderCodigo', 'autorizar', 'remover', 'manterPessoas', 'testar', 'firewall', 'liberarFirewall']),
    aoMudar: (fazer: () => void) => { ipcRenderer.on('rede:mudou', () => fazer()); },
    // Um celular pediu algo: a página faz e devolve a resposta.
    atender: (fazer: (acao: string, dados: unknown, quem: unknown) => Promise<unknown>) => {
      ipcRenderer.on('rede:pedido', async (_e, id: number, acao: string, dados: unknown, quem: unknown) => { void ipcRenderer.invoke('rede:responder', id, await fazer(acao, dados, quem)); });
    },
  },
  copias: grupo('copias', ['situacao', 'fazer', 'ler', 'abrirPasta', 'escolherPastaExtra', 'tirarPastaExtra', 'lerArquivo']),
});
