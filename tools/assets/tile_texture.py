#!/usr/bin/env python3
"""Turn a generated image into a small seamless game texture.

  python3 tools/assets/tile_texture.py in.png out.jpg --size 512 [--normal out_n.jpg] [--strength 2]

Steps: greyscale -> make it tile -> resize -> save (+ optional normal map from height).
Making it tile: if the picture repeats on a clear period (plaid, quilting, weave),
crop to a whole number of periods; otherwise cross-fade the edges with a
half-offset copy so the wrap seam disappears. Prints a seam score before/after
(edge step / typical neighbour step; ~1 means invisible).
Raw generations stay outside the repo; only the outputs get committed.
"""
import argparse
import numpy as np
from PIL import Image


def seam_score(a):
    inner = np.mean(np.abs(np.diff(a, axis=1))) + np.mean(np.abs(np.diff(a, axis=0)))
    edge = np.mean(np.abs(a[:, 0] - a[:, -1])) + np.mean(np.abs(a[0, :] - a[-1, :]))
    return edge / max(inner, 1e-6)


def period(a, axis):
    """Strongest repeat length along an axis (pixels), with its correlation, or (None, 0)."""
    profile = a - a.mean()
    n = profile.shape[axis]
    spec = np.fft.rfft(profile, axis=axis)
    corr = np.fft.irfft(spec * np.conj(spec), n=n, axis=axis)
    corr = corr.mean(axis=1 - axis)
    corr /= corr[0] + 1e-9
    lo, hi = max(24, n // 16), n // 2
    lag = lo + int(np.argmax(corr[lo:hi]))
    return lag, float(corr[lag])


def crop_to_period(a, min_corr):
    out = a
    for axis in (0, 1):
        lag, c = period(out, axis)
        if c < min_corr:
            continue
        n = out.shape[axis]
        whole = (n // lag) * lag
        start = (n - whole) // 2
        out = out[start:start + whole] if axis == 0 else out[:, start:start + whole]
    return out


def crossfade(a, band=0.18):
    h, w = a.shape
    shifted = np.roll(np.roll(a, h // 2, axis=0), w // 2, axis=1)
    def ramp(n):
        x = np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * band)
        return np.clip(x, 0, 1)
    weight = np.outer(ramp(h), ramp(w))
    weight = weight * weight * (3 - 2 * weight)
    return a * weight + shifted * (1 - weight)


def normal_from_height(a, strength):
    gx = (np.roll(a, -1, axis=1) - np.roll(a, 1, axis=1)) * 0.5 * strength
    gy = (np.roll(a, -1, axis=0) - np.roll(a, 1, axis=0)) * 0.5 * strength
    n = np.stack([-gx, gy, np.ones_like(a)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).round().astype(np.uint8)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('src')
    p.add_argument('dst')
    p.add_argument('--size', type=int, default=512)
    p.add_argument('--mode', choices=['auto', 'period', 'crossfade', 'none'], default='auto')
    p.add_argument('--min-corr', type=float, default=0.55)
    p.add_argument('--normal')
    p.add_argument('--strength', type=float, default=2.0)
    p.add_argument('--quality', type=int, default=88)
    args = p.parse_args()

    a = np.asarray(Image.open(args.src).convert('L'), dtype=np.float64) / 255.0
    before = seam_score(a)
    mode = args.mode
    if mode == 'auto':
        mode = 'none' if before < 1.6 else 'period'
    if mode == 'period':
        a = crop_to_period(a, args.min_corr)
        if seam_score(a) > 1.6:
            mode = 'period+crossfade'
            a = crossfade(a)
    elif mode == 'crossfade':
        a = crossfade(a)
    img = Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8))
    img = img.resize((args.size, args.size), Image.LANCZOS)
    out = np.asarray(img, dtype=np.float64) / 255.0
    print(f'{args.src}: seam {before:.2f} -> {seam_score(out):.2f} ({mode})')
    img.save(args.dst, quality=args.quality, optimize=True)
    if args.normal:
        Image.fromarray(normal_from_height(out * args.size / 64, args.strength)).save(args.normal, quality=args.quality, optimize=True)


if __name__ == '__main__':
    main()
