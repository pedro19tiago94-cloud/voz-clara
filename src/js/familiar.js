import { bipe, prepararSom } from './som.js';
import * as memoria from './memoria.js';
import { MODOS, testarServicos } from './interpretar.js';
import { entregarArquivo, nativo, sessaoDeAudio } from './plataforma.js';
import { falar, listarVozes, prepararVoz } from './voz.js';

const $ = s => document.querySelector(s);
let perfil, servicos;
let apagarRecado;
function recado(texto) { $('#recado').textContent = texto; clearTimeout(apagarRecado); apagarRecado = setTimeout(() => $('#recado').textContent = '', 4000); }
const tentar = (acao, ok) => async e => {
  e?.preventDefault();
  try { await acao(e); if (ok) recado(ok); } catch (erro) { if (!erro.recado) console.error(erro); recado(erro.recado ?? 'Não foi possível concluir. Confira os valores e tente de novo.'); }
};
// Monta elementos com textContent: nada do que foi falado vira HTML.
function el(tag, props = {}, ...filhos) { const n = Object.assign(document.createElement(tag), props); n.append(...filhos); return n; }

// ---------- abas ----------
document.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-aba]').forEach(o => {
    o.toggleAttribute('aria-current', o === b);
    $('#' + o.dataset.aba).hidden = o !== b;
  });
  if (b.dataset.aba === 'revisar') carregarRegistros();
});

// ---------- revisar ----------
const SITUACAO = { rejeitado: 'Ele disse NÃO', vazio: 'Nada foi entendido', falhou: 'Falha técnica', pendente: 'Sem resposta dele', confirmado: 'Ele confirmou' };

async function carregarRegistros() {
  const todos = await memoria.listarRegistros();
  const pendentes = todos.filter(r => !r.revisado && r.status !== 'confirmado');
  $('#contagem').textContent = pendentes.length ? `(${pendentes.length})` : '';
  const mostrar = $('#todas').checked ? todos : pendentes;
  $('#lista').replaceChildren(...mostrar.slice(0, 60).map(cartao));
  if (!mostrar.length) $('#lista').append(el('p', { textContent: 'Nada para revisar. As frases que ele recusar aparecem aqui.' }));
}

function cartao(r) {
  const correcao = el('input', { value: r.correcao ?? r.sugestao ?? r.final ?? '' });
  const errado = el('input'), certo = el('input');
  const dl = el('dl', {}, el('dt', { textContent: 'O computador ouviu' }), el('dd', { textContent: r.bruto || 'nada' }));
  if (r.hipoteses.length) dl.append(el('dt', { textContent: 'Interpretou como' }), el('dd', { textContent: r.hipoteses.join(' / ') }));
  if (r.aviso) dl.append(el('dt', { textContent: 'Aviso técnico' }), el('dd', { textContent: r.aviso }));
  const rotulo = el('label', { textContent: 'O que ele quis dizer' }, correcao);
  if (r.sugestao && !r.correcao) rotulo.append(el('small', { textContent: 'Sugestão: é o que ele confirmou logo depois. Confira antes de salvar.' }));

  const revisar = texto => memoria.atualizarRegistro(r.id, { correcao: texto?.trim() || null, revisado: true }).then(carregarRegistros);
  const a = el('article', {},
    el('h2', { textContent: `${new Date(r.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: ${SITUACAO[r.status]}` }));
  if (r.audio) {
    const ouvir = el('button', { textContent: 'Ouvir a fala dele', onclick: tentar(async () => {
      const som = await memoria.lerAudio(r.id);
      if (!som) throw Object.assign(new Error(), { recado: 'O áudio desta fala não está mais guardado.' });
      const tocador = el('audio', { controls: true, src: URL.createObjectURL(som) });
      ouvir.replaceWith(tocador); await tocador.play();
    }) });
    a.append(el('div', { className: 'botoes' }, ouvir));
  }
  a.append(dl, rotulo,
    el('div', { className: 'botoes' },
      el('button', { className: 'principal', textContent: 'Salvar correção', onclick: tentar(async () => {
        if (!correcao.value.trim()) { correcao.focus(); throw new Error('vazio'); }
        await revisar(correcao.value);
      }, 'Correção guardada. Já vale na próxima fala.') }),
      el('button', { textContent: 'Deixar sem correção', onclick: tentar(() => revisar(null)) }),
      el('button', { textContent: 'Apagar fala e áudio', onclick: tentar(async () => {
        if (!confirm('Apagar esta fala e o áudio? Não dá para desfazer.')) return;
        await memoria.apagarRegistro(r.id); await carregarRegistros();
      }) })),
    el('form', { className: 'ensinar', onsubmit: tentar(async () => {
      await guardarTermo(certo.value, [errado.value], ''); errado.value = certo.value = '';
    }, 'Palavra guardada no dicionário.') },
      el('label', { textContent: 'Quando sair' }, errado), el('label', { textContent: 'entenda' }, certo),
      el('button', { textContent: 'Ensinar palavra' })));
  errado.required = certo.required = true;
  return a;
}
$('#todas').onchange = carregarRegistros;

// ---------- dicionário ----------
async function guardarTermo(termo, variacoes, significado) {
  termo = termo.trim(); variacoes = variacoes.map(v => v.trim()).filter(Boolean);
  const existente = perfil.dicionario.find(t => t.termo.toLowerCase() === termo.toLowerCase());
  if (existente) {
    existente.variacoes = [...new Set([...existente.variacoes, ...variacoes])];
    if (significado) existente.significado = significado;
  } else perfil.dicionario.push({ termo, variacoes, significado, categoria: 'geral' });
  await salvarPerfil(); mostrarTermos();
}
const salvarPerfil = async () => { await memoria.salvarPerfil(perfil); };

function mostrarTermos() {
  $('#termos').replaceChildren(...[...perfil.dicionario].sort((a, b) => a.termo.localeCompare(b.termo)).map(t => el('li', {},
    el('div', {}, el('strong', { textContent: t.termo }),
      el('small', { textContent: [t.variacoes.length && `sai como: ${t.variacoes.join(', ')}`, t.significado].filter(Boolean).join('. ') })),
    el('button', { textContent: 'Remover', ariaLabel: `Remover ${t.termo}`, onclick: tentar(async () => {
      perfil.dicionario = perfil.dicionario.filter(o => o !== t && o.termo !== t.termo); await salvarPerfil(); mostrarTermos();
    }, 'Palavra removida.') }))));
}
$('#novo-termo').onsubmit = tentar(async e => {
  const f = e.target;
  await guardarTermo(f.termo.value, f.variacoes.value.split(','), f.significado.value.trim());
  f.reset(); f.termo.focus();
}, 'Palavra guardada.');

// ---------- sobre ele e ajustes ----------
$('#pessoa').onsubmit = tentar(async e => {
  perfil.nome = e.target.nome.value; perfil.contexto = e.target.contexto.value; await salvarPerfil();
}, 'Salvo.');

const form = $('#ajustes');
function lerAjustes() {
  const a = { ...perfil.ajustes };
  for (const campo of form.querySelectorAll('[name]')) {
    a[campo.name] = campo.type === 'checkbox' ? campo.checked : ['number', 'range'].includes(campo.type) ? Number(campo.value) : campo.value;
  }
  return a;
}
function preencherAjustes() {
  for (const campo of form.querySelectorAll('[name]')) {
    const v = perfil.ajustes[campo.name];
    if (campo.type === 'checkbox') campo.checked = v;
    else {
      // Mantém a opção salva visível mesmo que o aparelho não a liste agora.
      if (campo.tagName === 'SELECT' && v && ![...campo.options].some(o => o.value === v)) campo.append(new Option(`${v.slice(0, 40)} (salva)`, v));
      campo.value = v;
    }
    campo.nextElementSibling?.matches('output') && (campo.nextElementSibling.value = v);
  }
}
form.oninput = e => e.target.nextElementSibling?.matches('output') && (e.target.nextElementSibling.value = e.target.value);
form.onsubmit = tentar(async () => { perfil.ajustes = lerAjustes(); await salvarPerfil(); }, 'Ajustes salvos.');

document.querySelectorAll('.testar-voz').forEach(b => b.onclick = async () => {
  prepararVoz(lerAjustes());
  const ok = await falar('Entendi: quero ligar para o Marcelo. Está certo?') && await falar('Quero ligar para o Marcelo.', { publico: true });
  if (!ok) recado('Nenhuma voz em português respondeu. Instale uma nos ajustes de fala do aparelho.');
});
$('#ouvir-bipes').onclick = async () => {
  prepararSom(Number(form.volume_bipes.value));
  for (const [nome, texto] of [['ouvindo', 'Comecei a ouvir'], ['parou', 'Parei de ouvir'], ['processando', 'Processando'], ['confirmado', 'Confirmado'], ['erro', 'Erro'], ['espera', 'Espere, ainda não']]) {
    $('#nome-bipe').textContent = texto; await bipe(nome); await new Promise(r => setTimeout(r, 900));
  }
  $('#nome-bipe').textContent = '';
};
// ---------- preparar ----------
const fs = $('#servicos');
const CAMPOS = ['chave_stt', 'chave_llm', 'url', 'modelo_stt', 'modelo_llm'];
function mostrarCampos() {
  const modo = fs.modo.value;
  fs.querySelectorAll('[data-para]').forEach(d => d.hidden = !d.dataset.para.split(' ').includes(modo));
  fs.modelo_stt.placeholder = MODOS[modo].stt?.modelo ?? ''; fs.modelo_llm.placeholder = MODOS[modo].llm?.modelo ?? '';
  $('#privacidade').textContent = {
    demo: 'Nada sai do aparelho.',
    groq: 'A cada frase, a voz dele e o texto vão para a Groq. Combine isso com ele.',
    groq_claude: 'A cada frase, a voz dele vai para a Groq e o texto vai para a Anthropic. Combine isso com ele.',
    outro: 'A cada frase, a voz dele e o texto vão para o endereço acima. Combine isso com ele.',
  }[modo];
}
fs.modo.onchange = mostrarCampos;
fs.onsubmit = tentar(async () => {
  const modo = fs.modo.value, novo = { modo };
  for (const c of CAMPOS) novo[c] = fs[c].value.trim();
  if (modo === 'outro') { novo.chave_stt = fs.chave_outro.value.trim(); novo.chave_llm = ''; }
  const falta = { groq: ['chave_stt'], groq_claude: ['chave_stt', 'chave_llm'], outro: ['url', 'modelo_stt', 'modelo_llm'], demo: [] }[modo].find(c => !novo[c]);
  if (falta) { fs[falta].closest('details')?.setAttribute('open', ''); fs[falta].focus(); throw Object.assign(new Error(falta), { recado: 'Falta preencher este campo.' }); }
  await memoria.salvarServicos(servicos = novo);
  $('#resultado-teste').textContent = 'Testando…';
  $('#resultado-teste').textContent = (await testarServicos(novo)).join('\n');
}, 'Salvo.');

$('#permitir').onclick = async () => {
  try {
    (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop());
    recado('Microfone permitido.');
  } catch { recado('O microfone está bloqueado. Libere em Ajustes do aparelho, no item Voz Clara.'); }
};
$('#exportar').onclick = tentar(async () => entregarArquivo(`voz-clara-copia-${new Date().toISOString().slice(0, 10)}.json`, await memoria.exportar()).catch(e => { if (!/abort|cancel/i.test(e.name + e.message)) throw e; }));
$('#importar').onclick = () => $('#arquivo').click();
$('#arquivo').onchange = tentar(async e => {
  const arquivo = e.target.files[0]; e.target.value = '';
  if (!arquivo || !confirm('Restaurar troca o dicionário e os ajustes atuais pelos da cópia. Continuar?')) return;
  const n = await memoria.importar(await arquivo.text()).catch(() => { throw Object.assign(new Error(), { recado: 'Este arquivo não é uma cópia do Voz Clara.' }); });
  await carregar(); recado(`Cópia restaurada: ${n} falas.`);
});

// Instruções de instalação: só aparecem no navegador, nunca no app já instalado.
function mostrarInstalacao() {
  if (nativo || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('#instalar').hidden = false;
  $('#como-instalar').textContent = apple
    ? 'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início. Abra pelo ícone novo antes de preencher o resto: o app instalado tem memória separada da do Safari.'
    : 'No Chrome, abra o menu de três pontos e toque em Instalar app ou Adicionar à tela inicial.';
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); $('#botao-instalar').hidden = false; $('#botao-instalar').onclick = () => e.prompt(); });
}

async function carregar() {
  [perfil, servicos] = await Promise.all([memoria.lerPerfil(), memoria.lerServicos()]);
  $('#pessoa').nome.value = perfil.nome; $('#pessoa').contexto.value = perfil.contexto;
  fs.modo.value = servicos.modo || 'groq';
  for (const c of CAMPOS) fs[c].value = servicos[c];
  fs.chave_outro.value = servicos.modo === 'outro' ? servicos.chave_stt : '';
  mostrarCampos(); preencherAjustes(); mostrarTermos();
}

(async () => {
  sessaoDeAudio('playback');
  mostrarInstalacao();
  if (!nativo && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
  fs.modo.append(...Object.entries(MODOS).map(([v, m]) => new Option(m.nome, v)));
  const vozes = await listarVozes().catch(() => []);
  form.querySelectorAll('.vozes').forEach(s => s.append(new Option('Escolher automaticamente', ''), ...vozes.map(v => new Option(v.name, v.name))));
  await carregar(); await carregarRegistros();
  document.querySelector(servicos.modo && servicos.modo !== 'demo' ? '[data-aba=revisar]' : '[data-aba=preparar]').click();
})().catch(e => { console.error(e); recado('Não consegui abrir a memória deste aparelho. A navegação privada impede que ela funcione.'); });
