// Tudo o que muda entre app instalado (Android/iOS) e navegador fica aqui.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Clipboard } from '@capacitor/clipboard';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const nativo = Capacitor.isNativePlatform();
export { TextToSpeech };

// ---------- rede: no app instalado, o pedido sai pelo sistema e não sofre bloqueio de CORS ----------
export async function pedir(url, { metodo = 'POST', cabecalhos = {}, json, formulario, limiteMs = 60000 } = {}) {
  if (!nativo) {
    const corpo = new FormData();
    for (const c of formulario ?? []) c.arquivo ? corpo.append(c.nome, c.valor, c.arquivo) : corpo.append(c.nome, c.valor);
    const r = await fetch(url, {
      method: metodo, signal: AbortSignal.timeout(limiteMs),
      headers: json ? { ...cabecalhos, 'Content-Type': 'application/json' } : cabecalhos,
      body: json ? JSON.stringify(json) : formulario ? corpo : undefined,
    });
    if (!r.ok) throw new ErroServico(r.status);
    return r.json();
  }
  const pedido = { url, method: metodo, headers: { ...cabecalhos }, connectTimeout: 15000, readTimeout: limiteMs, responseType: 'json' };
  if (json) { pedido.headers['Content-Type'] = 'application/json'; pedido.data = json; }
  if (formulario) {
    pedido.headers['Content-Type'] = 'multipart/form-data; boundary=----VozClara' + Date.now();
    pedido.dataType = 'formData';
    pedido.data = await Promise.all(formulario.map(async c => c.arquivo
      ? { key: c.nome, value: await paraBase64(c.valor), type: 'base64File', contentType: c.valor.type, fileName: c.arquivo }
      : { key: c.nome, value: c.valor, type: 'string' }));
  }
  const r = await CapacitorHttp.request(pedido);
  if (r.status < 200 || r.status > 299) throw new ErroServico(r.status);
  return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
}

export class ErroServico extends Error {
  constructor(status) { super('HTTP ' + status); this.status = status; }
}

export function paraBase64(blob) {
  return new Promise((ok, erro) => {
    const l = new FileReader();
    l.onload = () => ok(l.result.slice(l.result.indexOf(',') + 1)); l.onerror = () => erro(l.error);
    l.readAsDataURL(blob);
  });
}

// ---------- área de transferência ----------
let pendente = null;
export async function copiar(texto) {
  if (nativo) return Clipboard.write({ string: texto }).catch(() => {});
  pendente = texto;
  tentarCopiar();
}
// No navegador do celular, copiar só é permitido quando o dedo SAI da tela; por isso há nova tentativa.
const tentarCopiar = () => { if (pendente !== null) { const t = pendente; navigator.clipboard?.writeText(t).then(() => { if (pendente === t) pendente = null; }, () => {}); } };
if (!nativo) for (const e of ['pointerup', 'touchend', 'keyup', 'click']) addEventListener(e, tentarCopiar, true);

// ---------- tela sempre acesa ----------
export async function manterTelaLigada() {
  try {
    if (nativo) await KeepAwake.keepAwake();
    else if (document.visibilityState === 'visible') await navigator.wakeLock?.request('screen');
  } catch { /* sem suporte: a tela segue o ajuste do aparelho */ }
}

// iPhone/iPad: faz bipes e voz saírem no alto-falante mesmo com a chave de silêncio ligada.
export function sessaoDeAudio(tipo) { try { if (navigator.audioSession) navigator.audioSession.type = tipo; } catch { /* iOS antigo */ } }

export async function entregarArquivo(nome, blob) {
  if (nativo) {
    const { uri } = await Filesystem.writeFile({ path: nome, data: await paraBase64(blob), directory: Directory.Cache });
    return Share.share({ title: nome, files: [uri] });
  }
  const arquivo = new File([blob], nome, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [arquivo] })) return navigator.share({ files: [arquivo] });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nome });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
