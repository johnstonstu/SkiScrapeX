"""Make the game-ready copies of selected art from the local asset library.

Source art stays in the asset workspace (SkiScrapeX-assets/output, not in this
repository). This script crops and compresses the pieces the game uses into
game/public. Run it from the repository root:

    python tools/assets/game_textures.py ../SkiScrapeX-assets/output

Outputs:
- models/rider/board/sunset.webp: resort-race-01/striped-board.webp, a strip
  cut to the snowboard deck's proportions (0.28 m by 1.56 m, skierModel.ts) so
  the bands keep their angle and cross the deck instead of stretching along it.
- models/rider/board/sunset-ski.webp: the same art cut to a ski (0.13 m by 1.83 m).
- textures/wood/silver-cedar.webp: the resort-race-01 cedar siding tile at 512 px,
  on the Quickdraw top operator hut.
- textures/signs/quickdraw-quad.webp: winter-resort-02/quickdraw-quad.webp at
  1024 px wide for the panel on the Quickdraw top terminal (liftSign.ts).
"""
import sys
from pathlib import Path

from PIL import Image

GAME_PUBLIC = Path(__file__).resolve().parents[2] / 'game' / 'public'

# Top sheets in metres (skierModel.ts): the deck's outline is 1.56 m long with UVs
# 0.28 m across; a ski is 1.83 m long and about 0.13 m across at its widest.
DECK = (0.28, 1.56)
SKI = (0.13, 1.83)
TOP_SHEET_HEIGHT_PX = 1024
SIGN_WIDTH_PX = 1024
# Repeating wood tiles: metres per tile are set in the game (woodTiles.ts).
TILE_PX = 512


def strip(size: tuple[float, float]):
    """A centre strip of portrait art cut to a top sheet's width:length, so stripes keep their angle."""
    across, length = size

    def make(source: Path, out: Path) -> None:
        art = Image.open(source).convert('RGB')
        w, h = art.size
        cut = round(h * across / length)
        left = (w - cut) // 2
        cropped = art.crop((left, 0, left + cut, h))
        width = max(16, round(TOP_SHEET_HEIGHT_PX * across / length))
        cropped.resize((width, TOP_SHEET_HEIGHT_PX), Image.LANCZOS).save(out, 'WEBP', quality=86, method=6)
    return make


def tile(source: Path, out: Path) -> None:
    """A seamless square tile (the library's tiles match at opposite edges), downsized."""
    Image.open(source).convert('RGB').resize((TILE_PX, TILE_PX), Image.LANCZOS).save(out, 'WEBP', quality=82, method=6)


def sign(source: Path, out: Path) -> None:
    art = Image.open(source).convert('RGB')
    w, h = art.size
    height = round(SIGN_WIDTH_PX * h / w)
    art.resize((SIGN_WIDTH_PX, height), Image.LANCZOS).save(out, 'WEBP', quality=84, method=6)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit('usage: python tools/assets/game_textures.py <SkiScrapeX-assets/output>')
    library = Path(sys.argv[1])
    jobs = [
        (strip(DECK), library / 'resort-race-01' / 'striped-board.webp', GAME_PUBLIC / 'models' / 'rider' / 'board' / 'sunset.webp'),
        (strip(SKI), library / 'resort-race-01' / 'striped-board.webp', GAME_PUBLIC / 'models' / 'rider' / 'board' / 'sunset-ski.webp'),
        (tile, library / 'resort-race-01' / 'silver-cedar.webp', GAME_PUBLIC / 'textures' / 'wood' / 'silver-cedar.webp'),
        (sign, library / 'winter-resort-02' / 'quickdraw-quad.webp', GAME_PUBLIC / 'textures' / 'signs' / 'quickdraw-quad.webp'),
    ]
    for make, source, out in jobs:
        if not source.is_file():
            sys.exit(f'missing source art: {source}')
        out.parent.mkdir(parents=True, exist_ok=True)
        make(source, out)
        print(f'{source.name} ({source.stat().st_size // 1024} KB) -> {out.relative_to(GAME_PUBLIC)} ({out.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
