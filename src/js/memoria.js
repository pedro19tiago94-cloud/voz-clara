// Memória no próprio aparelho (IndexedDB). Nada aqui sai dele, a não ser pela cópia de segurança.
//   geral/perfil   nome, contexto, dicionário, ajustes
//   geral/servicos serviço escolhido e chaves (fica FORA da cópia de segurança)
//   registros/<id> uma tentativa de fala         audios/<id> o áudio dela
import { paraBase64 } from './plataforma.js';

export const AJUSTES = {
  modo_botao: 'duas', debounce_ms: 900, contato_minimo_ms: 0, silencio_auto_s: 0, limite_gravacao_s: 180,
  varredura_s: 4, velocidade_confirmacao: .9, velocidade_publico: 1, voz_confirmacao: '', voz_publico: '',
  volume_bipes: .6, instrucoes_faladas: true, leitor_de_tela: false, guardar_audio: true,
};

const esperar = pedido => new Promise((ok, erro) => { pedido.onsuccess = () => ok(pedido.result); pedido.onerror = () => erro(pedido.error); });
let banco;
function abrir() {
  return banco ??= new Promise((ok, erro) => {
    const p = indexedDB.open('voz-clara', 1);
    p.onupgradeneeded = () => ['geral', 'registros', 'audios'].forEach(n => p.result.createObjectStore(n));
    p.onsuccess = () => { navigator.storage?.persist?.(); ok(p.result); };
    p.onerror = () => erro(p.error);
  });
}
async function usar(loja, modo, acao) {
  const t = (await abrir()).transaction(loja, modo);
  const fim = new Promise((ok, erro) => { t.oncomplete = ok; t.onabort = t.onerror = () => erro(t.error); });
  const r = await esperar(acao(t.objectStore(loja)));
  if (modo === 'readwrite') await fim;
  return r;
}
const ler = (loja, chave) => usar(loja, 'readonly', l => l.get(chave));
const gravar = (loja, chave, valor) => usar(loja, 'readwrite', l => l.put(valor, chave));
const apagar = (loja, chave) => usar(loja, 'readwrite', l => l.delete(chave));

export async function lerPerfil() {
  const p = await ler('geral', 'perfil');
  return { nome: '', contexto: '', dicionario: [], ...p, ajustes: { ...AJUSTES, ...p?.ajustes } };
}
export const salvarPerfil = perfil => gravar('geral', 'perfil', perfil);
export const lerServicos = async () => ({ modo: '', chave_stt: '', chave_llm: '', url: '', modelo_stt: '', modelo_llm: '', ...await ler('geral', 'servicos') });
export const salvarServicos = s => gravar('geral', 'servicos', s);

// ---------- registros ----------
export const lerRegistro = id => id ? ler('registros', id) : undefined;
export const lerAudio = async id => {
  const a = await ler('audios', id);
  return a && new Blob([a.dados], { type: a.tipo });
};
export async function listarRegistros() {
  return (await usar('registros', 'readonly', l => l.getAll())).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
}
export async function criarRegistro(id, audio, tentativaDe, guardar) {
  // ArrayBuffer em vez de Blob: versões do Safari perdem Blobs guardados.
  if (guardar) await gravar('audios', id, { tipo: audio.type, dados: await audio.arrayBuffer() });
  await gravar('registros', id, { id, criado_em: new Date().toISOString(), audio: guardar, tentativa_de: tentativaDe,
    bruto: '', hipoteses: [], status: 'falhou', final: null, sugestao: null, correcao: null, revisado: false, aviso: null });
}
export async function atualizarRegistro(id, campos) {
  const novo = { ...await lerRegistro(id), ...campos };
  await gravar('registros', id, novo);
  return novo;
}
export async function apagarRegistro(id) { await apagar('audios', id); await apagar('registros', id); }

export async function cadeia(id) {       // tentativas anteriores da MESMA frase
  const itens = [];
  while (id && itens.length < 4 && !itens.some(r => r.id === id)) {
    const r = await lerRegistro(id);
    if (!r) break;
    itens.push(r); id = r.tentativa_de;
  }
  return itens;
}
export async function registrarResultado(id, resultado, indice = 0) {
  const r = await lerRegistro(id);
  if (resultado === 'rejeitado') return atualizarRegistro(id, { status: 'rejeitado' });
  const final = r.hipoteses[indice];
  // As recusadas antes desta provavelmente queriam dizer o mesmo: vira SUGESTÃO para o familiar, nunca aprendizado automático.
  for (const a of await cadeia(r.tentativa_de)) await atualizarRegistro(a.id, { sugestao: final });
  return atualizarRegistro(id, { status: 'confirmado', final });
}

// ---------- dicionário e exemplos ----------
export const normalizar = t => (t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');

function semelhanca(a, b) {              // pares de letras em comum: tolera grafia embolada
  const pares = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1); return m; };
  const x = pares(a), y = pares(b); let comum = 0;
  for (const [k, n] of x) comum += Math.min(n, y.get(k) ?? 0);
  return 2 * comum / Math.max(1, a.length + b.length - 2);
}
export async function exemplosPara(bruto, limite = 8) {
  const alvo = normalizar(bruto);
  return (await listarRegistros()).flatMap(r => {
    const certo = r.correcao || (r.status === 'confirmado' ? r.final : null);
    if (!certo || !r.bruto || normalizar(certo) === normalizar(r.bruto)) return [];
    const nota = semelhanca(alvo, normalizar(r.bruto)) + (r.correcao ? .15 : 0);   // correção do familiar vale mais
    return [{ nota, bruto: r.bruto, certo }];
  }).sort((a, b) => b.nota - a.nota).slice(0, limite);
}
export function aplicarDicionario(texto, dicionario) {
  const mapa = new Map(dicionario.flatMap(t => t.variacoes.map(v => [v.trim().toLowerCase(), t.termo])).filter(([v]) => v));
  if (!mapa.size) return texto;
  const opcoes = [...mapa.keys()].sort((a, b) => b.length - a.length).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return texto.replace(new RegExp(`(?<![\\p{L}\\p{N}])(${opcoes.join('|')})(?![\\p{L}\\p{N}])`, 'giu'), m => mapa.get(m.toLowerCase()));
}

// ---------- cópia de segurança (sem as chaves) ----------
export async function exportar() {
  const audios = {};
  const registros = await listarRegistros();
  for (const r of registros) { const a = r.audio && await lerAudio(r.id); if (a) audios[r.id] = { tipo: a.type, base64: await paraBase64(a) }; }
  return new Blob([JSON.stringify({ formato: 'voz-clara-1', perfil: await lerPerfil(), registros, audios })], { type: 'application/json' });
}
export async function importar(texto) {
  const c = JSON.parse(texto);
  if (c.formato !== 'voz-clara-1' || !Array.isArray(c.registros) || !Array.isArray(c.perfil?.dicionario)) throw new Error('arquivo não reconhecido');
  await salvarPerfil(c.perfil);
  for (const r of c.registros) {
    const a = c.audios?.[r.id];
    if (a) await gravar('audios', r.id, { tipo: a.tipo, dados: Uint8Array.from(atob(a.base64), x => x.charCodeAt(0)).buffer });
    await gravar('registros', r.id, r);
  }
  return c.registros.length;
}
