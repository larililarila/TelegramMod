"""Генерирует иконку TelegramMod (градиентный круг + бумажный самолётик)."""
from PIL import Image, ImageDraw, ImageOps, ImageFilter

S = 1024
CX, CY = S // 2, S // 2

# --- фон с лёгким свечением ---
bg = Image.new("RGB", (S, S), "#0e1621")
glow = Image.new("L", (S, S), 0)
ImageDraw.Draw(glow).ellipse(
    [CX - 430, CY - 430, CX + 430, CY + 430], fill=80)
glow = glow.filter(ImageFilter.GaussianBlur(140))
bg = Image.composite(Image.new("RGB", (S, S), "#1c2740"), bg, glow)

# --- градиентный круг ---
grad = Image.linear_gradient("L").rotate(-45, expand=1).crop((128, 128, 384, 384)).resize((S, S))
grad = ImageOps.colorize(grad, black="#5b8def", white="#8b5cf6")

mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).ellipse([CX - 330, CY - 330, CX + 330, CY + 330], fill=255)
bg.paste(grad, (0, 0), mask)

# --- бумажный самолётик ---
d = ImageDraw.Draw(bg)
p1 = (CX + 175, CY - 125)   # нос
p2 = (CX - 175, CY + 20)    # левый край
p3 = (CX - 20, CY + 75)     # выемка
p4 = (CX + 60, CY + 155)    # хвост
d.polygon([p1, p2, p3], fill="#ffffff")
d.polygon([p1, p3, p4], fill="#cdd6ff")

bg.save("icon-1024.png")

# остальные размеры
for size, name in [(180, "apple-touch-icon.png"), (192, "icon-192.png"), (512, "icon-512.png")]:
    bg.resize((size, size), Image.LANCZOS).save(name)

bg.resize((64, 64), Image.LANCZOS).save("favicon.png")
print("icons done")
