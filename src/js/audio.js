// Encurta silêncios longos antes de transcrever. O Whisper inventa frases quando recebe silêncio,
// e as pausas longas são justamente o normal da fala dele. O áudio original continua guardado inteiro.
const TAXA = 16000, QUADRO = 480, FOLGA = 20;        // quadros de 30 ms; 0,6 s preservado de cada lado da voz

export function trechosDeVoz(pcm) {
  const n = Math.floor(pcm.length / QUADRO), nivel = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * QUADRO; j < (i + 1) * QUADRO; j++) s += pcm[j] * pcm[j];
    nivel[i] = Math.sqrt(s / QUADRO);
  }
  const ordem = [...nivel].sort((a, b) => a - b), em = p => ordem[Math.floor(p * (n - 1))] ?? 0;
  // Limiar baixo de propósito: melhor deixar ruído do que cortar uma sílaba fraca.
  const limiar = Math.min(Math.max(em(.1) * 2, .0015), em(.95) * .12);
  const trechos = [];
  for (let i = 0; i < n; i++) {
    if (nivel[i] <= limiar) continue;
    const de = Math.max(0, i - FOLGA), ate = Math.min(n, i + FOLGA + 1), u = trechos.at(-1);
    if (u && de <= u[1]) u[1] = ate; else trechos.push([de, ate]);
  }
  return trechos.map(([a, b]) => [a * QUADRO, b * QUADRO]);
}

export function paraWav(partes) {
  const total = partes.reduce((s, p) => s + p.length, 0), v = new DataView(new ArrayBuffer(44 + total * 2));
  const txt = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  txt(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); txt(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, TAXA, true); v.setUint32(28, TAXA * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, total * 2, true);
  let o = 44;
  for (const p of partes) for (const x of p) { v.setInt16(o, Math.max(-1, Math.min(1, x)) * 32767, true); o += 2; }
  return new Blob([v], { type: 'audio/wav' });
}

export async function prepararAudio(blob) {
  try {
    const bruto = await new OfflineAudioContext(1, 1, TAXA).decodeAudioData(await blob.arrayBuffer());
    const ctx = new OfflineAudioContext(1, Math.ceil(bruto.duration * TAXA), TAXA), fonte = ctx.createBufferSource();
    fonte.buffer = bruto; fonte.connect(ctx.destination); fonte.start();
    const pcm = (await ctx.startRendering()).getChannelData(0), trechos = trechosDeVoz(pcm);
    return paraWav(trechos.length ? trechos.map(([a, b]) => pcm.subarray(a, b)) : [pcm]);
  } catch (e) {
    console.warn('Enviando o áudio original:', e);
    return blob;
  }
}
