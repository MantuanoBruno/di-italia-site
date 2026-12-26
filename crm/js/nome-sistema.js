/* =====================================================================
   nome-sistema.js  ·  Nome do sistema que aparece nas telas
   ---------------------------------------------------------------------
   Nome TEMPORÁRIO, escolhido em 24/12/2026. Para trocar:
     1. mude o texto abaixo (título das telas e menu);
     2. mude "productName" em programa/package.json (programa instalado).
   ===================================================================== */
window.NOME_SISTEMA = 'Sistema de gestão de restaurante com PDV e CRM integrado';

// As telas marcam com data-nome-sistema o lugar onde o nome aparece, e o título da aba termina com ele.
document.title = [document.title, window.NOME_SISTEMA].filter(Boolean).join(' · ');
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-nome-sistema]').forEach(el => { el.textContent = window.NOME_SISTEMA; });
});
