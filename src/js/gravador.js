// Grava sem cortar. Por padrão NADA encerra a fala além do botão (ou do limite de segurança).
import { sessaoDeAudio } from './plataforma.js';

const esperar = ms => new Promise(r => setTimeout(r, ms));

export class Gravador {
  async iniciar({ silencioAutoS, limiteS, aoNivel, aoEncerrar }) {
    sessaoDeAudio('play-and-record');
    this.fluxo = await navigator.mediaDevices.getUserMedia({ audio: {
      channelCount: 1,
      autoGainControl: true,       // ajuda voz fraca
      noiseSuppression: false,     // o supressor confunde fala arrastada com ruído e apaga sílabas
      echoCancellation: false,
    } });
    const tipo = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    this.gravador = new MediaRecorder(this.fluxo, tipo ? { mimeType: tipo, audioBitsPerSecond: 64000 } : {});
    this.partes = [];
    this.gravador.ondataavailable = e => e.data.size && this.partes.push(e.data);
    this.gravador.start(1000);
    this.inicio = performance.now();
    this.fluxo.getAudioTracks()[0].onended = () => aoEncerrar('microfone');

    this.ctx = new AudioContext();
    this.ctx.resume();
    const analisador = this.ctx.createAnalyser();
    analisador.fftSize = 8192;      // janela maior que o intervalo de leitura: nenhum som escapa
    this.ctx.createMediaStreamSource(this.fluxo).connect(analisador);
    const amostras = new Float32Array(analisador.fftSize);
    this.pico = 0; this.mediu = false;
    let piso = .01, ultimaVoz = null;
    this.relogio = setInterval(() => {
      analisador.getFloatTimeDomainData(amostras);
      const nivel = Math.sqrt(amostras.reduce((s, x) => s + x * x, 0) / amostras.length);
      const agora = performance.now();
      if (this.ctx.state === 'running') this.mediu = true;   // sem medidor, não acusa microfone mudo
      this.pico = Math.max(this.pico, nivel);
      // Piso de ruído: desce rápido, sobe devagar. Assim a sala barulhenta não vira "voz".
      piso = nivel < piso ? nivel : Math.min(piso * 1.01 + 1e-6, .05);
      if (nivel > Math.max(piso * 2.5, .006)) ultimaVoz = agora;
      aoNivel(Math.min(1, nivel * 9));
      // O silêncio só conta depois que ele começou a falar: pode demorar o quanto quiser para iniciar.
      if (silencioAutoS && ultimaVoz && agora - ultimaVoz > silencioAutoS * 1000) aoEncerrar('silencio');
      else if (agora - this.inicio > limiteS * 1000) aoEncerrar('limite');
    }, 100);
  }

  async parar() {
    clearInterval(this.relogio);
    await esperar(250);            // não corta a última sílaba
    if (this.gravador.state !== 'inactive') {
      await new Promise(fim => { this.gravador.onstop = fim; this.gravador.stop(); });
    }
    this.fluxo.getTracks().forEach(t => { t.onended = null; t.stop(); });
    this.ctx.close();
    sessaoDeAudio('playback');     // volta ao alto-falante, com volume cheio
    return { audio: new Blob(this.partes, { type: this.gravador.mimeType }),
             mudo: this.mediu && this.pico < .0008, segundos: (performance.now() - this.inicio) / 1000 };
  }
}
