# Mesas (`crm/js/mesas.js`, tela `#mesas`)

A conta da mesa é um **pedido do tipo `Mesa`** que continua recebendo itens até ser fechada. Por ser um pedido,
ela já entra no caixa, no faturamento, nos relatórios e na nuvem sem código separado.

## Situações
- Aberta = `status: 'Em preparo'`. Fechada = `Finalizado` (cria as vendas). Não aparece no quadro de pedidos.
- `contaEm`: hora em que a conta foi impressa (a mesa fica dourada). Lançar outro item apaga.
- `juntadaEm`: a conta foi toda para outra mesa. Fica como `Cancelado`, mas não conta como cancelamento.

## Listas que só crescem
| Lista | O que guarda |
|---|---|
| `lancamentos` | cada item enviado para o preparo, com `em` (hora) e `por` (quem) |
| `baixas` | unidades que saíram: `tipo: 'estorno'` (com motivo) ou `'saida'` (transferência) |
| `historico` | o que aconteceu, em texto |

`itens` é calculado: lançamentos menos baixas (`recalcular()`). **Nunca mude `itens` direto numa mesa.**
Como nada é apagado, dois computadores que mexeram na mesma mesa são juntados somando as listas
(`juntarVersoes()`, chamada pelo `nuvem.js`). Dado simples (mesa, pessoas, serviço): vale o de `mudadoEm` mais
recente. Situação e pagamento: vale o de `situacaoEm` mais recente. Se um fechou a conta e o outro tinha itens
novos, esses itens viram outra conta aberta, com aviso.

## Regras
- Configurações > Mesas: quantidade (0 = não usa), taxa de serviço sugerida e motivos de estorno.
- Taxa de serviço: % sobre itens − desconto. O cliente pode recusar (`semServico`).
- Formas de pagamento: as do Balcão. Dá para dividir em várias; uma linha sem valor recebe o resto.
- Estorno, cancelamento e reabertura pedem a senha do gerente (`pinCancelar`). Desconto segue `descontoLivre`.
- Atendente lança, transfere e imprime a conta, mas não recebe.
- Cupom e uso de cashback não valem em mesas. O cliente escolhido na mesa **ganha** cashback normalmente.
- Caixa rápido: opção Mesa; F7 imprime a conta e F4 estorna.
