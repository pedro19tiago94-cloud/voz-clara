// Bipes abaixo de 1 kHz: agudos são os primeiros a se perder com a idade.
// Cada evento difere em RITMO e DIREÇÃO, não só em nota.
const PADROES = {
  ouvindo:     [[440, .13], [660, .2]],                 // sobe
  parou:       [[660, .13], [440, .2]],                 // desce
  processando: [[330, .06]],                            // tique, repetido
  confirmado:  [[523, .11], [659, .11], [784, .28]],    // três notas subindo
  erro:        [[200, .28], [0, .08], [200, .28]],      // dois graves longos
  espera:      [[300, .07], [0, .05], [300, .07]],      // toc-toc: "ainda não"
};
let ctx, volume = .6, tique;

export function prepararSom(v) { volume = v ?? volume; }

// No celular o som só é liberado por um toque; isto aproveita o primeiro.
export function destravarSom() { ctx ??= new AudioContext(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); }

export async function bipe(nome) {
  ctx ??= new AudioContext();
  if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 300))]);
  let t = ctx.currentTime + .02;
  for (const [freq, dur] of PADROES[nome]) {
    if (freq) {
      const osc = ctx.createOscillator(), ganho = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.value = freq;
      ganho.gain.setValueAtTime(0, t);
      ganho.gain.linearRampToValueAtTime(volume, t + .012);
      ganho.gain.setValueAtTime(volume, t + dur - .02);
      ganho.gain.linearRampToValueAtTime(0, t + dur);
      osc.connect(ganho).connect(ctx.destination);
      osc.start(t); osc.stop(t + dur);
    }
    t += dur;
  }
  await new Promise(r => setTimeout(r, (t - ctx.currentTime) * 1000));
}

export function iniciarTique() { pararTique(); bipe('processando'); tique = setInterval(() => bipe('processando'), 1500); }
export function pararTique() { clearInterval(tique); }
