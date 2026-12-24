/* =====================================================================
   arquivos.ts  ·  Entrega as telas do CRM para a janela do programa
   ---------------------------------------------------------------------
   As telas são os mesmos arquivos da pasta crm/ do site. No programa elas
   ficam no próprio computador e abrem pelo endereço app://crm/...
   Por isso o CRM abre mesmo sem internet.
   ===================================================================== */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const ESQUEMA = 'app';
export const ORIGEM = `${ESQUEMA}://crm`;

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

// Endereço do banco online: o mesmo de crm/js/supabase-config.js. Se mudar lá, mude aqui.
const BANCO = 'duloenrergkahftlkgks.supabase.co';

// O que a página pode carregar. Só os arquivos do programa e o banco online (Supabase).
// 'unsafe-inline' é necessário porque as telas de hoje têm scripts e estilos dentro do HTML.
const REGRAS_DE_SEGURANCA = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' https://${BANCO} wss://${BANCO}`,
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** Transforma o endereço pedido no caminho do arquivo. Devolve null se sair da pasta do CRM. */
export function caminhoDoArquivo(pasta: string, endereco: string): string | null {
  let url: URL;
  let pedido: string;
  try {
    url = new URL(endereco);
    pedido = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (url.host !== 'crm' || pedido.includes('\0')) return null;
  if (pedido.endsWith('/')) pedido += 'index.html';
  const arquivo = path.resolve(pasta, '.' + path.posix.normalize('/' + pedido));
  const relativo = path.relative(pasta, arquivo);
  if (!relativo || relativo.startsWith('..') || path.isAbsolute(relativo)) return null;
  return arquivo;
}

export async function responder(pasta: string, endereco: string): Promise<Response> {
  const arquivo = caminhoDoArquivo(pasta, endereco);
  if (!arquivo) return new Response('Endereço inválido', { status: 400 });
  try {
    const conteudo = await readFile(arquivo);
    return new Response(new Uint8Array(conteudo), {
      headers: {
        'Content-Type': TIPOS[path.extname(arquivo).toLowerCase()] ?? 'application/octet-stream',
        'Content-Security-Policy': REGRAS_DE_SEGURANCA,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
      },
    });
  } catch {
    return new Response('Arquivo não encontrado', { status: 404 });
  }
}
