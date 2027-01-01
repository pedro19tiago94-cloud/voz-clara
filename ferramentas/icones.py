"""Desenha o ícone e preenche os projetos Android e iOS. Só é preciso rodar se mudar o desenho."""
import glob, os
from PIL import Image, ImageDraw
AM, PR = (255, 214, 10), (0, 0, 0)
def desenho(tam, escala, fundo=PR):
    g = 4; im = Image.new("RGBA", (tam * g, tam * g), fundo if fundo is None else (*fundo, 255)) if fundo else Image.new("RGBA", (tam * g, tam * g), (0, 0, 0, 0))
    d = ImageDraw.Draw(im); c = tam * g / 2; r = c * escala
    d.ellipse([c - r, c - r, c + r, c + r], fill=AM)
    for dx, h in ((-.46, .22), (0, .58), (.46, .34)):
        x, w = c + dx * r, r * .115
        d.rounded_rectangle([x - w, c - h * r, x + w, c + h * r], radius=w, fill=PR)
    return im.resize((tam, tam), Image.LANCZOS)
os.makedirs("src/icones", exist_ok=True)
for nome, t, e in (("192", 192, .86), ("512", 512, .86), ("mascara-512", 512, .62), ("apple-180", 180, .74)):
    desenho(t, e).convert("RGB").save(f"src/icones/{nome}.png")
for f in glob.glob("android/app/src/main/res/mipmap-*/*.png"):
    t = Image.open(f).width
    frente = "foreground" in f
    desenho(t, .52 if frente else .86, None if frente else PR).save(f)
for f in glob.glob("android/app/src/main/res/drawable*/splash.png") + glob.glob("ios/App/App/Assets.xcassets/Splash.imageset/*.png"):
    Image.new("RGB", Image.open(f).size, PR).save(f, optimize=True)
desenho(1024, .74).convert("RGB").save("ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")
