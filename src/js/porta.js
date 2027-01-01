// Passagem discreta para a tela do familiar. Três barreiras contra abertura sem querer:
// só existe na tela "pronto", exige segurar 3 segundos e depois uma conta simples.
const $ = id => document.getElementById(id);

export function ligarPortaFamiliar() {
  const botao = $('porta'), dialogo = $('conta');
  let espera, fechar, certo;
  const perguntar = () => {
    const a = 2 + Math.floor(Math.random() * 7), b = 2 + Math.floor(Math.random() * 7);
    certo = a + b;
    $('pergunta').textContent = `Área do familiar. Quanto é ${a} + ${b}?`;
    $('resposta').value = '';
    dialogo.showModal(); $('resposta').focus();
    fechar = setTimeout(() => dialogo.close(), 20000);       // aberto por engano: some sozinho
  };
  botao.addEventListener('pointerdown', () => { espera = setTimeout(perguntar, 3000); botao.classList.add('segurando'); });
  for (const e of ['pointerup', 'pointercancel', 'pointerleave']) addEventListener(e, () => { clearTimeout(espera); botao.classList.remove('segurando'); }, true);
  botao.addEventListener('click', e => { if (e.detail === 0) perguntar(); });      // leitor de tela e teclado
  dialogo.addEventListener('close', () => clearTimeout(fechar));
  $('voltar').addEventListener('click', () => dialogo.close());
  dialogo.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    if (Number($('resposta').value) === certo) location.href = 'familiar.html'; else dialogo.close();
  });
}
