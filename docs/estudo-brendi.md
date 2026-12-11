# Estudo da Brendi (comparada ao Saipos e ao nosso CRM)

Data: 11/12/2026. Relatório completo (Claude Doc): https://claude.ai/artifact/TpCLo7PswugJXSSNjWheoi

Feito só olhando o painel da Brendi (app.brendi.com.br) na conta do Di Itália: nada foi salvo ou alterado.
Dados pessoais de clientes não foram copiados.

## Resumo

- **Brendi = vitrine e vendedora**: cardápio digital, atendente com IA no WhatsApp, pagamento online,
  cupons, cashback, disparos de marketing. **Saipos = balcão**: PDV, caixa, impressão, salão.
- O Di Itália usa os dois juntos: a integração Brendi → Saipos está ligada. O caixa da Brendi está aberto
  desde 09/2025 e nunca foi fechado (o caixa de verdade é no Saipos).
- **Nosso CRM já ganha** em: caixa do dia (sangria, reforço, fechamento cego, diferença), acerto de
  entregadores, senha do gerente + motivos de cancelamento, recebíveis com prazo/taxa, funcionários e reservas.
- **Nosso CRM perde** em: cardápio online para o cliente pedir, pagamento online, WhatsApp automático,
  fidelidade/campanhas, KDS, NFC-e e integrações. Quase tudo isso depende do banco online + servidor.

## O que copiar (sempre configurável por restaurante)

**Grupo A, sem servidor (bloco 5 sugerido):**
A1 entrega por faixa de km + pedido mínimo + frete grátis acima de X; A2 pedido agendado;
A3 segmentos de clientes (novato 1, candidato 2, promissor 3, fiel 4+; perdido = 180 dias sem pedir);
A4 curva do cardápio (campeões = 15% que mais faturam, promissores = 15% seguintes);
A5 comparação com o período anterior nos relatórios; A6 cashback simples (% por pedido/dia, validade);
A7 comanda configurável (partes liga/desliga, pizza por fração); A8 incentivo na comanda do iFood/99
(WhatsApp da loja + cupom); A9 bandeiras por forma, taxa extra do vale, caixinha; A10 custos fixos,
ponto de equilíbrio e DRE simples; A11 numeração diária/contínua, cronômetro, confirmar ao finalizar;
A12 busca de telas (Ctrl K).

**Grupo B, depois do banco online:** B1 cardápio digital público; B2 pagamento online (gateway);
B3 avisos automáticos no WhatsApp; B4 avaliação pós-entrega; B5 disparos por segmento com limite diário
e opção SAIR; B6 link do entregador com rastreio e QR na comanda; B7 KDS e tela de entrega na TV;
B8 webhook/API pública.

**Grupo C, deixar para depois:** atendente IA no WhatsApp (caro, plano pago à parte), agentes de gestão,
tráfego pago, roleta, raspadinha, Google Meu Negócio, ficha técnica com insumos.

## Como a Brendi cobra

- Mensalidade proporcional às vendas: mínimo R$ 60, teto R$ 300 (atingido com R$ 7.500 no ciclo).
- Pix no cardápio 0,5% + R$ 0,40; crédito 3,99% (D+30) ou +1,7% para D+0.
- WhatsApp API oficial: R$ 40/mês inclusos; número extra R$ 40/30 dias; disparo oficial R$ 0,40/msg.
- Agentes de IA: R$ 60 a R$ 750 por semana. Programa de indicação com comissão.
- Lição para o nosso preço: mensalidade que cresce com a loja (mínimo + teto) e cobrança à parte do que
  custa caro para nós (mensagens, IA, pagamento online).

## Próximo passo sugerido

1. Bloco 5 (Grupo A). 2. Banco online + login (ver `plano-implementacao.md`).
3. Cardápio digital + pagamento online. 4. WhatsApp automático.
