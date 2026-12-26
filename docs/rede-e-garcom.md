# Rede do restaurante e garçom no celular

O programa do caixa vira um pequeno site **dentro da rede do restaurante**. O garçom abre `http://<endereço do caixa>:8095`
no navegador do celular e lança na mesa. Não instala nada e não usa internet.

## Quem faz o quê

| Arquivo | Papel |
|---|---|
| `programa/src/rede.ts` | O servidor. Confere aparelho e PIN, entrega **só** os arquivos da tela do garçom e repassa os pedidos à página do caixa |
| `crm/js/rede.js` | Na página do caixa: responde aos celulares (`RESPOSTAS`) e desenha a caixa "Celulares dos garçons" em Este computador |
| `crm/garcom/` | A tela do garçom (HTML, CSS e JS próprios; sem código dentro do HTML, a regra de segurança bloqueia) |
| `crm/js/mesas.js` | As regras da conta. O celular usa as mesmas funções do caixa: `gravar`, `gravarEstorno`, `contaPedida` |

O celular nunca grava sozinho: quem grava é sempre a página do caixa, com o cardápio, os preços e as regras dela.

## As três portas

1. **Código do QR Code**: 6 números, vale 10 minutos, no máximo 10 erros. Só serve para *pedir* autorização.
2. **Aparelho autorizado**: o dono ou o gerente autoriza na tela do caixa. O celular guarda uma chave; o programa guarda só a marca dela.
3. **PIN da pessoa**: o mesmo do modo balcão, também sem internet (depois do primeiro uso com internet). Vale 16 horas e acaba quando o programa fecha.

"Tirar acesso" vale na hora, e quem é desativado ou muda de papel em Equipe e acessos também sai (o caixa confere a cada 5
minutos, com internet). Entregador e cozinha não entram. Três senhas erradas fazem **só aquele celular** esperar 1, 2, 4... minutos.

## Como um pedido não se perde nem sai duas vezes

- O celular guarda o pedido e só mostra **Enviado** depois que o caixa gravou no disco. Até lá fica a faixa vermelha.
- Cada envio tem um número que não se repete (`uid`). Os lançamentos ganham os ids `uid-0`, `uid-1`... Se o mesmo envio
  chegar de novo, o caixa reconhece e não grava nem imprime outra vez.
- O papel só sai depois de gravar. Se o programa cair bem entre as duas coisas, o reenvio imprime com "CONFIRA: PODE SER REPETIDA".
- Se o caixa recusar (prato esgotado, preço que mudou, conta fechada), os itens voltam para o rascunho da mesa, com o motivo, e
  ficam no alto da tela de mesas até alguém enviar ou apagar.
- Item já enviado só é cancelado com a **senha do gerente**, e a cozinha recebe o papel CANCELAR.

## Número do pedido com letra

O último programa em que alguém ligou os celulares vira o **caixa principal** (`config.caixaPrincipal`) e numera 1, 2, 3. Outro computador ou
navegador usa uma letra sorteada (K1, K2). Use sempre `numeroDe(p)` para mostrar o número.

## Limites conhecidos

- O computador do caixa precisa estar ligado, com o sistema aberto. Sem ele, o pedido espera no celular.
- A conversa na rede é `http`, sem cadeado: quem estiver no mesmo Wi-Fi com ferramentas de espionagem poderia ver os dados.
  Por isso, use o Wi-Fi da equipe com senha, separado do Wi-Fi dos clientes.
- O pedido que espera fica no celular, preso ao endereço do caixa. Se o endereço mudar, o celular precisa ser autorizado de novo:
  reserve um endereço fixo para o computador no roteador.
- A letra é sorteada entre 23: dois aparelhos extras podem, raramente, tirar a mesma.
- Fechar a conta e receber continua só no caixa.
