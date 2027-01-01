"""Testes do app em celular e iPad simulados. Uso: npm run testar  (pip install playwright)"""
import http.server, json, math, os, struct, subprocess, sys, tempfile, threading, time, wave
from functools import partial
from pathlib import Path
from playwright.sync_api import sync_playwright
RAIZ = Path(__file__).resolve().parent.parent; FOTOS = os.environ.get("FOTOS")
class Mudo(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def servir(pasta, porta):
    s = http.server.ThreadingHTTPServer(("localhost", porta), partial(Mudo, directory=str(pasta))); threading.Thread(target=s.serve_forever, daemon=True).start(); return s
site = servir(RAIZ / "www", 8811)

# fala simulada com pausa de 8 segundos no meio
wav = tempfile.mktemp(suffix=".wav")
with wave.open(wav, "w") as w:
    w.setparams((1, 2, 48000, 0, "NONE", ""))
    for seg, vol in ((1.5, .25), (8, .0008), (1.5, .05)): w.writeframes(b"".join(struct.pack("<h", int(32767 * vol * math.sin(i * .04))) for i in range(int(48000 * seg))))

VOZ = """window.ditos=[];const v={name:'Teste',lang:'pt-BR'};
Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[v],cancel(){clearTimeout(this.t);const u=this.u;this.u=null;u&&u.onerror()},
 speak(u){this.u=u;window.ditos.push(u.text);setTimeout(()=>u.onstart(),5);this.t=setTimeout(()=>{this.u=null;u.onend()},200)},addEventListener(){}}});
window.SpeechSynthesisUtterance=function(t){this.text=t};"""
falhas = []
def ok(n, c): print(("ok    " if c else "FALHA ") + n); c or falhas.append(n)
def est(p, e, t=15000):
    try: p.wait_for_selector(f'#tela[data-estado="{e}"]', timeout=t)
    except Exception: raise SystemExit(f"esperava {e}; está em {p.get_attribute('#tela','data-estado')}; erros {p.erros}")
def banco(p, loja):
    return p.evaluate("""l=>new Promise(r=>{const o=indexedDB.open('voz-clara',1);o.onsuccess=()=>{const q=o.result.transaction(l).objectStore(l).getAll();q.onsuccess=()=>r(q.result.map(x=>x.dados?{...x,dados:x.dados.byteLength}:x))}})""", loja)

with sync_playwright() as pw:
    nav = pw.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", f"--use-file-for-fake-audio-capture={wav}"])
    def ctx(w, h, url="http://localhost:8811", **k):
        c = nav.new_context(viewport={"width": w, "height": h}, has_touch=True, is_mobile=True, permissions=["microphone", "clipboard-read", "clipboard-write"], **k)
        c.add_init_script(VOZ); p = c.new_page(); p.erros = []; p.on("pageerror", lambda e: p.erros.append(str(e))); p.on("console", lambda m: m.type == "error" and p.erros.append(m.text)); return c, p
    def foto(p, n): FOTOS and p.screenshot(path=f"{FOTOS}/{n}.png")
    toque = lambda p, x, y: p.touchscreen.tap(x, y)

    c, p = ctx(390, 844); p.goto("http://localhost:8811/"); p.wait_for_url("**/familiar.html"); p.wait_for_selector("#servicos select")
    ok("primeira abertura leva o familiar à preparação", p.is_visible("#preparar")); p.wait_for_timeout(300); foto(p, "m1-preparar")
    ok("sem rolagem lateral", p.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    p.get_by_text("Salvar e testar").click(); ok("cobra a chave que falta", p.evaluate("document.activeElement.name") == "chave_stt")

    # serviço simulado
    pedidos = []; cai = {"on": False}
    def groq(r):
        q = r.request; pedidos.append((q.url, q.headers, q.post_data_buffer))
        if cai["on"]: return r.abort()
        corpo = {"text": "qué liga pro Maceu"} if "audio" in q.url else {"choices": [{"message": {"content": '{"hipoteses":["Quero ligar para o Marcelo.","Quero ligar para o Marcel."]}'}}]}
        r.fulfill(json=corpo, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"})
    c.route("https://api.groq.com/**", groq)
    p.fill("[name=chave_stt]", "gsk_teste"); p.get_by_text("Salvar e testar").click(); p.wait_for_function("document.querySelector('#resultado-teste').textContent.includes('Interpretar')")
    ok("teste dos serviços", p.inner_text("#resultado-teste").count("funcionando") == 2)
    p.click("[data-aba=dicionario]"); p.fill("[name=termo]", "Marcelo"); p.fill("[name=variacoes]", "maceu, marselo"); p.get_by_text("Guardar palavra").click(); p.wait_for_selector("#termos li"); foto(p, "m2-dicionario")

    p.click("text=Abrir a tela dele"); est(p, "pronto"); foto(p, "m3-pronto")
    ok("familiar não abre com toque simples", (p.tap("#porta"), p.wait_for_timeout(400), not p.is_visible("#conta"))[2])
    pedidos.clear(); toque(p, 200, 500); toque(p, 205, 505); est(p, "ouvindo"); p.wait_for_timeout(11500); foto(p, "m4-ouvindo"); ok("pausa de 8 s não corta a fala", p.get_attribute("#tela", "data-estado") == "ouvindo")
    toque(p, 200, 500); est(p, "confirmar"); foto(p, "m5-confirmar")
    url, cab, corpo = pedidos[0]; i = corpo.find(b"RIFF"); seg = struct.unpack("<I", corpo[i + 40:i + 44])[0] / 32000
    ok(f"silêncio encurtado antes de enviar (12 s viram {seg:.1f} s)", 3 < seg < 7)
    ok("chave e dicionário no pedido de voz", cab["authorization"] == "Bearer gsk_teste" and b"Marcelo" in corpo and b"whisper-large-v3" in corpo)
    ok("dicionário e fala no pedido de interpretação", all(t in json.loads(pedidos[1][2])["messages"][1]["content"] for t in ("maceu, marselo", "qué liga pro Maceu")))
    p.wait_for_timeout(1000); toque(p, 95, 600); est(p, "dito"); foto(p, "m6-dito")
    ok("copiado para colar em outro app", p.evaluate("navigator.clipboard.readText()") == "Quero ligar para o Marcelo.")
    r = banco(p, "registros"); ok("registro e áudio guardados no aparelho", r[0]["status"] == "confirmado" and banco(p, "audios")[0]["dados"] > 5000)
    # sem conexão e reenvio
    cai["on"] = True; p.wait_for_timeout(1000); toque(p, 300, 600); est(p, "ouvindo"); p.wait_for_timeout(1500); toque(p, 200, 500); est(p, "erro"); cai["on"] = False; p.wait_for_timeout(1400); foto(p, "m7-erro")
    toque(p, 95, 600); est(p, "confirmar"); ok("reenvia sem repetir a fala", len(banco(p, "registros")) == 2)
    # recusa + segunda tentativa
    p.wait_for_timeout(1000); toque(p, 300, 600); est(p, "confirmar"); p.wait_for_timeout(1300); ok("segunda hipótese", "Marcel." in p.inner_text("#frase")); toque(p, 300, 600); est(p, "ouvindo")
    # troca de app no meio da fala
    p.wait_for_timeout(1000); p.evaluate("Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'))")
    p.wait_for_function("document.querySelector('#tela').dataset.estado!=='ouvindo'"); ok("ligação no meio da fala não perde o áudio", True)
    est(p, "ouvindo"); ok("hipóteses já recusadas não voltam", len(banco(p, "registros")) == 3)
    # porta do familiar
    p.goto("http://localhost:8811/"); est(p, "pronto"); cx = p.locator("#porta").bounding_box(); p.mouse.move(cx["x"] + 30, cx["y"] + 20); p.mouse.down(); p.wait_for_timeout(3200); p.mouse.up()
    ok("segurar 3 s abre a pergunta", p.is_visible("#conta")); foto(p, "m8-porta"); n = [int(x) for x in p.inner_text("#pergunta").replace("?", "").split() if x.isdigit()]
    p.fill("#resposta", str(sum(n))); p.click("text=Entrar"); p.wait_for_url("**/familiar.html"); p.wait_for_selector("article")
    foto(p, "m9-revisar"); p.get_by_text("Ouvir a fala dele").first.click(); p.wait_for_selector("audio"); ok("familiar ouve o áudio", p.evaluate("new Promise(r=>setTimeout(()=>r(document.querySelector('audio').error===null),500))"))
    a = p.locator("article", has_text="Ele disse NÃO").first; a.get_by_label("O que ele quis dizer").fill("Quero ligar para a Marcela."); a.get_by_text("Salvar correção").click(); p.wait_for_timeout(400)
    p.click("[data-aba=preparar]")
    with p.expect_download() as d:
        p.evaluate("navigator.canShare=()=>false"); p.click("#exportar")
    copia = Path(d.value.path()).read_text(); ok("cópia de segurança sem as chaves", "gsk_teste" not in copia and "Quero ligar para a Marcela." in copia and len(json.loads(copia)["audios"]) == 3)
    Path("/tmp/copia.json").write_text(copia)
    p.evaluate("navigator.serviceWorker.ready"); p.wait_for_timeout(800); c.set_offline(True); p.goto("http://localhost:8811/index.html"); est(p, "pronto"); ok("abre sem internet", True); c.set_offline(False)
    ok("sem erros", not [e for e in p.erros if "ERR_FAILED" not in e]); print("     ", [e for e in p.erros][:3])

    # iPad: restaura a cópia e usa em demonstração
    c2, t = ctx(1194, 834, user_agent="Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"); t.on("dialog", lambda d: d.accept())
    t.goto("http://localhost:8811/familiar.html"); t.wait_for_selector("#instalar:not([hidden])"); ok("iPad mostra como instalar", "Compartilhar" in t.inner_text("#como-instalar"))
    t.set_input_files("#arquivo", "/tmp/copia.json"); t.wait_for_function("document.querySelector('#recado').textContent.includes('3 falas')"); ok("cópia restaurada em outro aparelho", len(banco(t, "audios")) == 3)
    t.select_option("[name=modo]", "demo"); t.get_by_text("Salvar e testar").click(); t.wait_for_timeout(500); t.click("text=Abrir a tela dele"); est(t, "pronto"); foto(t, "t1-pronto"); toque(t, 600, 400); est(t, "ouvindo"); t.wait_for_timeout(1200); t.keyboard.press("PageDown"); est(t, "confirmar"); foto(t, "t2-confirmar"); t.wait_for_timeout(1000); t.keyboard.press("PageDown"); est(t, "dito"); ok("controle de apresentação no iPad", not t.erros)

    # app instalado: troca os módulos do Capacitor por dublês e confere o que seria pedido ao sistema
    pasta = Path(tempfile.mkdtemp()); (pasta / "d.js").write_text("""
      const log=(window.nativoLog??=[]);
      export const Capacitor={isNativePlatform:()=>true};
      export const CapacitorHttp={request:async o=>{log.push(['http',o]);return {status:200,data:o.url.includes('audio')?{text:'qué água'}:{content:[{type:'text',text:'{"hipoteses":["Quero água."]}'}]}}}};
      export const TextToSpeech={speak:o=>{log.push(['fala',o]);return o.voice===1&&window.quebrarVoz?Promise.reject(new Error('x')):new Promise(r=>setTimeout(r,200))},stop:async()=>{},getSupportedVoices:async()=>({voices:[{name:'en',lang:'en-US'},{name:'Luciana',lang:'pt-BR'}]})};
      export const KeepAwake={keepAwake:async()=>log.push(['acesa'])};export const Clipboard={write:async o=>log.push(['copia',o.string])};export const Filesystem={};export const Directory={};export const Share={};""")
    subprocess.run(["cp", "-r", f"{RAIZ}/www/.", str(pasta)], check=True)
    mods = ["@capacitor/core", "@capacitor-community/text-to-speech", "@capacitor-community/keep-awake", "@capacitor/clipboard", "@capacitor/filesystem", "@capacitor/share"]
    subprocess.run(["npx", "esbuild", "src/js/app.js", "src/js/familiar.js", "--bundle", "--splitting", "--format=esm", f"--outdir={pasta}", "--log-level=error", *[f"--alias:{m}={pasta}/d.js" for m in mods]], cwd=RAIZ, check=True)
    servir(pasta, 8812); c3, n = ctx(412, 915); n.goto("http://localhost:8812/familiar.html"); n.select_option("[name=modo]", "groq_claude"); n.fill("[name=chave_stt]", "g"); n.fill("[name=chave_llm]", "a"); n.get_by_text("Salvar e testar").click(); n.wait_for_function("document.querySelector('#resultado-teste').textContent.includes('Interpretar')")
    n.goto("http://localhost:8812/"); est(n, "pronto"); n.evaluate("quebrarVoz=true"); toque(n, 200, 500); est(n, "ouvindo"); n.wait_for_timeout(1500); toque(n, 200, 500); est(n, "confirmar"); n.wait_for_timeout(1000); toque(n, 95, 600); est(n, "dito")
    l = n.evaluate("nativoLog"); h = [x[1] for x in l if x[0] == "http"]; arq = h[0]["data"][-1]
    ok("nativo: áudio vai como arquivo pelo sistema", arq["type"] == "base64File" and arq["value"].startswith("UklGR") and h[0]["dataType"] == "formData")
    ok("nativo: Claude recebe o texto", h[1]["headers"]["x-api-key"] == "a" and h[1]["data"]["model"] == "claude-haiku-5-5")
    f = [x[1] for x in l if x[0] == "fala"]; ok("nativo: voz em português, com reserva se falhar", any(x.get("voice") == 1 for x in f) and any("voice" not in x for x in f) and f[-1]["text"] == "Quero água.")
    ok("nativo: copia e mantém a tela acesa", ["copia", "Quero água."] in l and ["acesa"] in l)
print("\nFALHAS:", falhas or "nenhuma"); sys.exit(bool(falhas))
