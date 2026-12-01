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


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit('usage: python tools/assets/game_textures.py <SkiScrapeX-assets/output>')
    library = Path(sys.argv[1])
    jobs = [
        (board, library / 'resort-race-01' / 'striped-board.webp', GAME_PUBLIC / 'models' / 'rider' / 'board' / 'sunset.webp'),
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
