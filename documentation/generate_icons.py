"""Generate the Lendas de Eldoria Chrome extension icons from the official art.

Source: extension/img/common/lendas-de-eldoria.png (provided by the user).
The crop contains the crown and the shield, keeping their proportions.
"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "extension" / "img" / "common" / "lendas-de-eldoria.png"
OUT = ROOT / "extension" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

art = Image.open(SRC).convert("RGBA")
# Crown + central shield/banner, centred horizontally in the artwork.
crop = art.crop((500, 20, 1275, 795))

for size in (16, 32, 48, 128):
    icon = Image.new("RGBA", (size, size), (18, 15, 14, 255))
    inner = int(size * 0.94)
    resized = crop.resize((inner, inner), Image.Resampling.LANCZOS)
    icon.alpha_composite(resized, ((size - inner) // 2, (size - inner) // 2))
    icon.save(OUT / f"icon{size}.png")

for p in sorted(OUT.glob("*.png")):
    print(p.name, Image.open(p).size)
