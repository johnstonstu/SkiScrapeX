"""Make the game-ready copies of selected art from the local asset library.

Source art stays in the asset workspace (SkiScrapeX-assets/output, not in this
repository). This script crops and compresses the pieces the game uses into
game/public. Run it from the repository root:

    python tools/assets/game_textures.py ../SkiScrapeX-assets/output

Outputs:
- models/rider/board/sunset.webp: resort-race-01/striped-board.webp, a strip
  cut to the snowboard deck's proportions (0.28 m by 1.56 m, skierModel.ts) so
  the bands keep their angle and cross the deck instead of stretching along it.
- textures/signs/quickdraw-quad.webp: winter-resort-02/quickdraw-quad.webp at
  1024 px wide for the panel on the Quickdraw top terminal (liftSign.ts).
"""
import sys
from pathlib import Path

from PIL import Image

GAME_PUBLIC = Path(__file__).resolve().parents[2] / 'game' / 'public'

# The deck's top in metres (skierModel.ts: outline half-length 0.78, UV width 0.28).
DECK_WIDTH = 0.28
DECK_LENGTH = 1.56
BOARD_HEIGHT_PX = 1024
SIGN_WIDTH_PX = 1024


def board(source: Path, out: Path) -> None:
    art = Image.open(source).convert('RGB')
    w, h = art.size
    strip = round(h * DECK_WIDTH / DECK_LENGTH)
    left = (w - strip) // 2
    cropped = art.crop((left, 0, left + strip, h))
    width = round(BOARD_HEIGHT_PX * DECK_WIDTH / DECK_LENGTH)
    cropped.resize((width, BOARD_HEIGHT_PX), Image.LANCZOS).save(out, 'WEBP', quality=86, method=6)


def sign(source: Path, out: Path) -> None:
    art = Image.open(source).convert('RGB')
    w, h = art.size
    height = round(SIGN_WIDTH_PX * h / w)
    art.resize((SIGN_WIDTH_PX, height), Image.LANCZOS).save(out, 'WEBP', quality=84, method=6)


# Tree cut-outs for the forest card trial (treeCards.ts), packed side by side in one atlas.
TREE_CARDS = ['spruce-heavy', 'ridge-fir', 'aspen-clump', 'pine-snags']
CARD_CELL = (384, 768)


def bleed(img: Image.Image) -> Image.Image:
    """Spread edge colours into the transparent pixels so mipmaps don't pull in a halo."""
    from PIL import ImageFilter
    rgb = Image.new('RGB', img.size)
    alpha = img.getchannel('A')
    solid = alpha.point(lambda a: 255 if a > 8 else 0)
    filled = Image.composite(img.convert('RGB'), rgb, solid)
    mask = solid
    for _ in range(24):
        grown = filled.filter(ImageFilter.MaxFilter(3))
        grown_mask = mask.filter(ImageFilter.MaxFilter(3))
        filled = Image.composite(filled, grown, mask)
        mask = grown_mask
    out = filled.convert('RGBA')
    out.putalpha(alpha)
    return out


def tree_atlas(library: Path, out: Path) -> None:
    cw, ch = CARD_CELL
    atlas = Image.new('RGBA', (cw * len(TREE_CARDS), ch), (0, 0, 0, 0))
    rects = []
    for i, name in enumerate(TREE_CARDS):
        art = Image.open(library / 'forest-and-lift-04' / f'{name}.webp').convert('RGBA')
        art = art.crop(art.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())
        scale = min(cw / art.width, ch / art.height)
        w, h = round(art.width * scale), round(art.height * scale)
        art = art.resize((w, h), Image.LANCZOS)
        x, y = i * cw + (cw - w) // 2, ch - h  # standing on the bottom of its cell
        atlas.paste(art, (x, y))
        # u0, v0, u1, v1 with v up from the bottom (three.js flips images), and width / height.
        rects.append((name, x / atlas.width, 0.0, (x + w) / atlas.width, h / ch, round(w / h, 3)))
    bleed(atlas).save(out, 'WEBP', quality=82, method=6)
    for r in rects:
        print('  ', r)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit('usage: python tools/assets/game_textures.py <SkiScrapeX-assets/output>')
    library = Path(sys.argv[1])
    jobs = [
        (board, library / 'resort-race-01' / 'striped-board.webp', GAME_PUBLIC / 'models' / 'rider' / 'board' / 'sunset.webp'),
        (sign, library / 'winter-resort-02' / 'quickdraw-quad.webp', GAME_PUBLIC / 'textures' / 'signs' / 'quickdraw-quad.webp'),
    ]
    cards = GAME_PUBLIC / 'textures' / 'trees' / 'cards.webp'
    cards.parent.mkdir(parents=True, exist_ok=True)
    tree_atlas(library, cards)
    print(f'tree cards -> {cards.relative_to(GAME_PUBLIC)} ({cards.stat().st_size // 1024} KB)')
    for make, source, out in jobs:
        if not source.is_file():
            sys.exit(f'missing source art: {source}')
        out.parent.mkdir(parents=True, exist_ok=True)
        make(source, out)
        print(f'{source.name} ({source.stat().st_size // 1024} KB) -> {out.relative_to(GAME_PUBLIC)} ({out.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
