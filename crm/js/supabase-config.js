/* =====================================================================
   supabase-config.js  ·  Endereço do banco online e chave PÚBLICA
   ---------------------------------------------------------------------
   A "publishable key" pode ficar aqui no código: ela só identifica o projeto.
   Quem protege os dados são as regras do banco (supabase/02-seguranca.sql).
   NUNCA coloque aqui a "secret key" (ou service_role): essa é a chave mestra.
   ===================================================================== */
window.CRM_SUPABASE = {
  url: 'https://duloenrergkahftlkgks.supabase.co',
  // Endereço do CRM na internet. O programa instalado usa nos links dos e-mails (convite e senha),
  // porque quem recebe o e-mail abre o link no navegador, e não no programa.
  enderecoCrm: 'https://diitalia-itaipuacu.netlify.app/crm/',
  chavePublica: 'sb_publishable_8IJjcagQieUEzRngVs4MtQ_agd6IIVi'
};
