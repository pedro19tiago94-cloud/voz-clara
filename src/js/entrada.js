// Um único portão para toque, mouse, teclado, acionador externo e leitor de tela.
// Controles de apresentação (PageUp/PageDown) e interfaces de acionador (Espaço/Enter) já funcionam.
const TECLA_SIM = new Set([' ', '1', 'PageDown', 'ArrowRight']);
const TECLA_NAO = new Set(['Enter', '2', 'PageUp', 'ArrowLeft', 'Escape']);

export function ligarEntrada({ ajustes, aoAcionar }) {
  let ultimoContato = -1e9, ativo = null, espera = null, ultimoFisico = -1e9;

  // Com a pergunta do familiar aberta, a tela dele não reage a nada.
  const suspenso = () => !!document.querySelector('dialog[open]');

  function comecar(alvo, quem) {
    const agora = performance.now();
    ultimoFisico = agora;
    if (ativo !== null) return;                     // segundo dedo ou palma apoiada: ignora
    ativo = quem;
    // Debounce que se renova: uma rajada de toques por tremor vale UM toque.
    const repique = agora - ultimoContato < ajustes.debounce_ms;
    ultimoContato = agora;
    if (repique) return;
    if (ajustes.contato_minimo_ms) espera = setTimeout(() => aoAcionar(alvo), ajustes.contato_minimo_ms);
    else aoAcionar(alvo);                           // age ao encostar: não exige soltar no lugar certo
  }
  function terminar(quem) {
    if (ativo !== quem) return;
    ativo = null; ultimoContato = ultimoFisico = performance.now();
    clearTimeout(espera);
  }
  function soltarTudo() { ativo = null; clearTimeout(espera); }

  addEventListener('pointerdown', e => {
    if (suspenso()) return;
    const alvo = e.target.closest?.('[data-alvo]');
    e.preventDefault();
    if (alvo) comecar(alvo.dataset.alvo, 'p' + e.pointerId);
  });
  addEventListener('pointerup', e => terminar('p' + e.pointerId));
  addEventListener('pointercancel', e => terminar('p' + e.pointerId));
  addEventListener('blur', soltarTudo);

  addEventListener('keydown', e => {
    const alvo = TECLA_SIM.has(e.key) ? 'sim' : TECLA_NAO.has(e.key) ? 'nao' : null;
    if (suspenso() || !alvo || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) comecar(alvo, 'k' + e.key);      // segurar a tecla não repete
  }, true);
  addEventListener('keyup', e => {
    if (suspenso() || (!TECLA_SIM.has(e.key) && !TECLA_NAO.has(e.key))) return;
    e.preventDefault(); terminar('k' + e.key);
  }, true);

  // Leitores de tela geram "click" sem toque nem tecla.
  addEventListener('click', e => {
    const alvo = e.target.closest?.('[data-alvo]');
    if (!alvo || performance.now() - ultimoFisico < 1000) return;
    comecar(alvo.dataset.alvo, 'leitor');
    // O contato do leitor é instantâneo: não pode cancelar o contato mínimo.
    ativo = null;
  });
  addEventListener('contextmenu', e => e.preventDefault());
}
