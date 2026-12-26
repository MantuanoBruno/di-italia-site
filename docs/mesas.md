# Mesas (`crm/js/mesas.js`, tela `#mesas`)

A conta da mesa é um **pedido do tipo `Mesa`** que continua recebendo itens até ser fechada. Por ser um pedido,
ela já entra no caixa, no faturamento, nos relatórios e na nuvem sem código separado.

## Situações
- Aberta = `status: 'Em preparo'`. Fechada = `Finalizado` (cria as vendas). Não aparece no quadro de pedidos.
- `contaEm` e `contaTotal`: quando a conta foi impressa e com que valor. A mesa fica dourada enquanto o total for esse.
- `data`: vira o dia em que a conta foi paga (a mesa pode abrir antes da meia-noite).
- `juntadaEm`: a conta foi toda para outra mesa. Fica como `Cancelado`, mas não conta como cancelamento.

## Listas que só crescem
| Lista | O que guarda |
|---|---|
| `lancamentos` | cada item enviado para o preparo, com `em` (hora) e `por` (quem) |
| `baixas` | unidades que saíram: `tipo: 'estorno'` (com motivo) ou `'saida'` (transferência) |
| `historico` | o que aconteceu, em texto |

`itens` é calculado: lançamentos menos baixas (`recalcular()`). **Nunca mude `itens` direto numa mesa.**
Como nada é apagado, dois computadores que mexeram na mesma mesa são juntados somando as listas
(`juntarVersoes()`, chamada pelo `nuvem.js`).

## Dois computadores na mesma mesa
- **Dados simples** (`GRUPOS`: mesa, pessoas, cliente, serviço, desconto): cada grupo conta quantas vezes mudou, em
  `versoes`. Vale o lado que mudou mais vezes; a hora só desempata. Assim um relógio errado não atrapalha.
  Mude sempre por `mudar(p, dados)`, que conta sozinho.
- **Situação e pagamento** (`DA_SITUACAO`): dinheiro recebido vale mais que conta aberta ou cancelada. Se os dois
  receberam, fica o recebimento de maior valor e o histórico avisa para conferir o caixa. As vendas são refeitas a
  partir da conta que valeu (`acertarVendas()` no `app.js`).
- **Item novo numa conta já paga** no outro computador: vai para outra conta aberta ("sobra"), com aviso.
- **O mesmo item em duas contas** (uma foi paga e a outra o recebeu por transferência, ou os dois o transferiram):
  `tirarRepetidos()` tira da conta de destino e escreve o motivo. Se ela já foi paga, avisa no histórico.

## Regras
- Configurações > Mesas: quantidade (0 = não usa), taxa de serviço sugerida e motivos de estorno.
- Taxa de serviço: % sobre itens − desconto. O cliente pode recusar (`semServico`).
- Formas de pagamento: as do Balcão. Dá para dividir em várias; uma linha sem valor recebe o resto.
- Estorno, cancelamento e reabertura pedem a senha do gerente (`pinCancelar`). Desconto segue `descontoLivre`.
- Atendente lança, transfere e imprime a conta, mas não recebe.
- Cupom e uso de cashback não valem em mesas. O cliente escolhido na mesa **ganha** cashback normalmente.
- Caixa rápido: opção Mesa; F7 imprime a conta e F4 estorna.
