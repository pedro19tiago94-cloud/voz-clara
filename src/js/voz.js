// Fala com a voz do próprio aparelho. falar() devolve true só se houve som.
import { nativo, TextToSpeech } from './plataforma.js';

let cfg = {}, pedido = 0;
export function prepararVoz(ajustes) { cfg = ajustes; }

export function calar() {
  pedido++;
  if (nativo) TextToSpeech.stop().catch(() => {}); else window.speechSynthesis?.cancel();
}

export async function listarVozes() {
  let vozes;
  if (nativo) vozes = (await TextToSpeech.getSupportedVoices()).voices.map((v, indice) => ({ name: v.name, lang: v.lang, local: v.localService, indice }));
  else {
    const s = window.speechSynthesis;
    if (!s) return [];
    if (!s.getVoices().length) await new Promise(r => { s.addEventListener('voiceschanged', r, { once: true }); setTimeout(r, 1500); });
    vozes = s.getVoices();
  }
  return [...vozes].filter(v => v.lang.replace('_', '-').toLowerCase().startsWith('pt'));
}

export async function falar(texto, { publico = false } = {}) {
  calar();
  const meu = pedido;
  const velocidade = publico ? cfg.velocidade_publico : cfg.velocidade_confirmacao;
  const preferida = publico ? cfg.voz_publico : cfg.voz_confirmacao;
  const vozes = await listarVozes().catch(() => []);
  const br = vozes.filter(v => /br/i.test(v.lang));
  const voz = vozes.find(v => v.name === preferida) ?? br.find(v => /natural|premium|enhanced|aprimorad|google|online/i.test(v.name)) ?? br[0] ?? vozes[0];
  if (meu !== pedido) return false;
  if (nativo) return falarNativo(texto, velocidade, voz, meu);
  if (!voz) return false;
  // Frase por frase: alguns navegadores travam em falas longas.
  for (const parte of texto.match(/[^.!?]+[.!?]*/g) ?? [texto]) {
    if (meu !== pedido) return false;
    if (!parte.trim()) continue;
    const ok = await new Promise(fim => {
      const u = new SpeechSynthesisUtterance(parte.trim());
      Object.assign(u, { voice: voz, lang: voz.lang, rate: velocidade });
      let comecou = false;
      // Vigia: se o navegador "esquecer" de avisar o fim, a tela não fica presa.
      const vigia = setTimeout(() => fim(comecou), 5000 + parte.length * 160 / velocidade);
      const sair = v => { clearTimeout(vigia); fim(v); };
      u.onstart = () => { comecou = true; };
      u.onend = () => sair(true);
      u.onerror = () => sair(false);
      speechSynthesis.speak(u);
    });
    if (!ok) return false;
  }
  return meu === pedido;
}

async function falarNativo(texto, velocidade, voz, meu) {
  const limite = new Promise(r => setTimeout(r, 6000 + texto.length * 170 / velocidade, 'demorou'));
  const opcoes = { text: texto, lang: 'pt-BR', rate: velocidade, volume: 1, category: 'playback' };
  const fala = o => Promise.race([TextToSpeech.speak(o).then(() => 'ok'), limite]);
  let r = await fala(voz ? { ...opcoes, voice: voz.indice } : opcoes).catch(() => 'erro');
  // A voz escolhida pode ter sido removida ou depender de internet: tenta a padrão do aparelho.
  if (r === 'erro' && voz && meu === pedido) r = await fala(opcoes).catch(() => 'erro');
  return r === 'ok' && meu === pedido;
}
