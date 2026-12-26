// Desenha um papel nesta página escondida e devolve a altura dele em pixels, para a folha sair do tamanho certo.
function mostrarPapel({ html, largura, fonteGrande }) {
  const papel = document.getElementById('papel');
  papel.innerHTML = html;
  papel.dataset.largura = largura;
  papel.classList.toggle('fonte-grande', fonteGrande);
  return Math.ceil(papel.getBoundingClientRect().height);
}
