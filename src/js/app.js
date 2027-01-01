// Máquina de estados da tela dele.
// pronto -> ouvindo -> processando -> lendo -> confirmar -> falando -> dito
import { bipe, destravarSom, iniciarTique, pararTique, prepararSom } from './som.js';
import { interpretar } from './interpretar.js';
import { lerPerfil, lerServicos, registrarResultado } from './memoria.js';
import { copiar, manterTelaLigada, nativo, sessaoDeAudio } from './plataforma.js';
import { ligarPortaFamiliar } from './porta.js';
import { Gravador } from './gravador.js';
import { calar, falar, prepararVoz } from './voz.js';
import { ligarEntrada } from './entrada.js';

const $ = id => document.getElementById(id);
const tela = $('tela');
const UNICO = { pronto: 'APERTE E FALE', ouvindo: 'OUVINDO', processando: 'PENSANDO', falando: 'FALANDO' };
const DUPLO = {
  lendo: ['SIM', 'NÃO'], confirmar: ['SIM', 'NÃO'],
  dito: ['REPETIR', 'NOVA FRASE'], erro: ['TENTAR DE NOVO', 'NOVA FRASE'],
};

let ajustes, estado = 'pronto', rodada = 0, gravador = null;
let envio = null;          // { id, audio, tentativaDe }: guardado para reenviar sem ele repetir a fala
let hipoteses = [], indice = 0, tentativasSeguidas = 0;
let destaque = null, destaqueAnterior = null, trocouEm = 0;

function mudar(novo, frase) {
  estado = novo;
  tela.dataset.estado = novo;
  delete tela.dataset.varredura;
  destaque = null;
  const duplo = novo in DUPLO;
  $('unico').hidden = duplo; $('duplo').hidden = !duplo;
  if (duplo) {
    if (frase !== undefined) $('frase').textContent = frase;
    for (const [i, id] of ['sim', 'nao'].entries()) {
      $(id).querySelector('span').textContent = DUPLO[novo][i];
      $(id).setAttribute('aria-label', DUPLO[novo][i].toLowerCase());
    }
  } else {
    $('titulo').textContent = UNICO[novo];
    $('unico').setAttribute('aria-label', { pronto: 'Falar', ouvindo: 'Terminar de falar' }[novo] ?? UNICO[novo].toLowerCase());
  }
  if (ajustes?.leitor_de_tela) $('aviso').textContent = duplo ? DUPLO[novo].join(' ou ') : UNICO[novo];
}

// ---------- ouvir ----------
async function ouvir(tentativaDe = null) {
  const minha = ++rodada;
  calar();
  mudar('processando');                       // ainda não está gravando: a tela não mente
  try {
    gravador = new Gravador();
    await gravador.iniciar({
      silencioAutoS: ajustes.silencio_auto_s, limiteS: ajustes.limite_gravacao_s,
      aoNivel: n => tela.style.setProperty('--nivel', n.toFixed(2)),
      aoEncerrar: () => minha === rodada && estado === 'ouvindo' && terminarDeOuvir(),
    });
  } catch {
    return falhar('Não consegui usar o microfone. Peça ajuda para conferir.', null);
  }
  envio = { id: novoId(), tentativaDe };
  mudar('ouvindo');
  bipe('ouvindo');                            // só toca quando JÁ está gravando
}

async function terminarDeOuvir() {
  const minha = ++rodada;
  mudar('processando');
  const gravacao = await gravador.parar();
  await bipe('parou');
  if (minha !== rodada) return;
  if (gravacao.mudo) return falhar('Não ouvi nenhum som. O microfone pode estar desligado.', null);
  envio.audio = gravacao.audio;
  enviar();
}

async function enviar() {
  const minha = ++rodada;
  mudar('processando');
  iniciarTique();
  try {
    hipoteses = await interpretar(envio.id, envio.audio, envio.tentativaDe);
  } catch {
    pararTique();
    if (minha === rodada) falhar('Não consegui entender agora. Sua fala está guardada.', envio);
    return;
  }
  pararTique();
  if (minha !== rodada) return;
  if (!hipoteses.length) return tentarDeNovo('Não entendi.');
  ler(0);
}

// ---------- confirmar por áudio ----------
async function ler(i) {
  const minha = ++rodada;
  indice = i;
  mudar('lendo', hipoteses[i]);
  const inicio = i === 0 ? 'Entendi: ' : 'Então seria: ';
  const comandos = ajustes.instrucoes_faladas && ajustes.modo_botao === 'duas' ? ' Sim, à esquerda. Não, à direita.' : '';
  const ouviu = await falar(`${inicio}${comPonto(hipoteses[i])} Está certo?${comandos}`);
  if (minha !== rodada) return;
  // Sem voz não existe confirmação: ele estaria dizendo SIM a algo que não ouviu.
  if (!ouviu) return falhar('', envio, 'SEM VOZ NO COMPUTADOR');
  mudar('confirmar');
  varrer('Sim', 'Não', () => ler(indice));
}

function confirmar() {
  const frase = hipoteses[indice];
  copiar(frase);                              // dentro do gesto dele, como o navegador exige
  registrar('confirmado', indice);
  tentativasSeguidas = 0;
  dublar(frase, true);
}

function recusar() {
  calar();
  if (indice + 1 < hipoteses.length) return ler(indice + 1);   // outra hipótese cansa menos que repetir a fala
  registrar('rejeitado');
  tentarDeNovo('Tudo bem.');
}

async function tentarDeNovo(inicio) {
  const minha = ++rodada, anterior = envio.id;
  mudar('falando');
  await bipe('erro');
  tentativasSeguidas++;
  await falar(`${inicio} ${tentativasSeguidas >= 2 ? 'Tente com poucas palavras.' : 'Pode falar de novo.'}`);
  if (minha === rodada) ouvir(anterior);
}

// ---------- dublar para terceiros ----------
async function dublar(frase, comBipe) {
  const minha = ++rodada;
  mudar('falando');
  if (comBipe) await bipe('confirmado');
  await falar(comPonto(frase), { publico: true });
  if (minha !== rodada) return;
  mudar('dito', frase);
  varrer('Repetir', 'Nova frase', null);
}

async function falhar(mensagem, paraReenviar, texto) {
  const minha = ++rodada;
  envio = paraReenviar;
  mudar('erro', texto ?? mensagem);
  await bipe('erro');
  if (mensagem && minha === rodada) await falar(mensagem);
  if (minha === rodada) varrer('Tentar de novo', 'Nova frase', null);
}

// ---------- modo de um botão só: o sistema oferece cada opção em voz alta ----------
async function varrer(opcaoSim, opcaoNao, aoRetomar) {
  if (ajustes.modo_botao !== 'uma') return;
  const minha = rodada;
  retomar = null;
  for (let volta = 0; volta < 3; volta++) {
    for (const [lado, nome] of [['sim', opcaoSim], ['nao', opcaoNao]]) {
      destaqueAnterior = destaque; destaque = lado; trocouEm = performance.now();
      tela.dataset.varredura = lado;
      await falar(nome + '.');
      if (minha !== rodada) return;
      await new Promise(r => setTimeout(r, ajustes.varredura_s * 1000));
      if (minha !== rodada) return;
    }
  }
  // Depois de três voltas fica em silêncio; o próximo toque recomeça a oferta.
  destaque = null; tela.dataset.varredura = 'parada';
  retomar = aoRetomar ?? (() => { rodada++; varrer(opcaoSim, opcaoNao, null); });
}
let retomar = null;

// ---------- entrada ----------
function acionar(alvo) {
  if (ajustes.modo_botao === 'uma' && estado in DUPLO) {
    if (estado !== 'lendo' && !destaque && retomar) { const f = retomar; retomar = null; return f(); }
    // Reação lenta: toque até meio segundo após a troca vale para a opção anterior.
    alvo = performance.now() - trocouEm < 500 && destaqueAnterior ? destaqueAnterior : destaque;
  }
  const acoes = {
    pronto: () => ouvir(),
    ouvindo: terminarDeOuvir,
    lendo: () => alvo === 'nao' ? recusar() : bipe('espera'),   // NÃO a qualquer hora; SIM só após ouvir tudo
    confirmar: () => alvo === 'nao' ? recusar() : alvo === 'sim' && confirmar(),
    dito: () => alvo === 'nao' ? ouvir() : alvo === 'sim' && dublar($('frase').textContent, false),
    erro: () => alvo === 'sim' && envio?.audio ? enviar() : alvo && ouvir(),
  };
  (acoes[estado] ?? (() => bipe('espera')))();
}

// ---------- utilidades ----------
const comPonto = f => /[.!?]$/.test(f) ? f : f + '.';
const novoId = () => new Date().toISOString().slice(0, 19).replace(/\D/g, '') + '-' + Math.random().toString(36).slice(2, 10).padEnd(8, '0');
const registrar = (resultado, i) => registrarResultado(envio.id, resultado, i).catch(console.error);

async function iniciar() {
  const servicos = await lerServicos();
  if (!servicos.modo) return location.replace('familiar.html');      // primeira vez: o familiar prepara
  ajustes = (await lerPerfil()).ajustes;
  prepararSom(ajustes.volume_bipes);
  prepararVoz(ajustes);
  sessaoDeAudio('playback');
  $('demo').hidden = servicos.modo !== 'demo';
  mudar('pronto');
  ligarEntrada({ ajustes, aoAcionar: acionar });
  ligarPortaFamiliar();
  for (const e of ['pointerup', 'touchend', 'keydown', 'click']) addEventListener(e, destravarSom, true);
  document.addEventListener('visibilitychange', () => {
    manterTelaLigada();
    // Ligação ou troca de app no meio da fala: aproveita o que já foi dito em vez de perder.
    if (document.visibilityState === 'hidden' && estado === 'ouvindo') terminarDeOuvir();
  });
  manterTelaLigada();
  if (nativo) falar('Pronto. Aperte e fale.');
}
iniciar().catch(e => { console.error(e); $('titulo').textContent = 'ERRO AO ABRIR'; });
