"""Dibuja los iris de la app (apps/pacientes/assets/ojos). Fibras, criptas y borde salen de ruido en coordenadas polares.
Uso: python3 scripts/ojos.py [carpeta]. Necesita numpy y Pillow."""
import sys, os
import numpy as np
from PIL import Image

def ruido(f, c, semilla, alto, ancho):
    """Ruido suave de f filas por c columnas, continuo al dar la vuelta."""
    g = np.random.default_rng(semilla).random((f + 1, c))
    y, x = np.linspace(0, f - 1e-6, alto), np.linspace(0, c, ancho, endpoint=False)
    yi, xi = y.astype(int), x.astype(int)
    s = lambda t: t * t * (3 - 2 * t)
    ty, tx = s(y - yi)[:, None], s(x - xi)[None]
    a, b = g[yi][:, xi], g[yi][:, (xi + 1) % c]
    d, e = g[yi + 1][:, xi], g[yi + 1][:, (xi + 1) % c]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty

hexa = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
def rampa(t, paradas):
    p = [x for x, _ in paradas]; c = np.array([hexa(h) for _, h in paradas])
    return np.stack([np.interp(t, p, c[:, k]) for k in range(3)], -1)

def iris(nombre, dentro, medio, fuera, segundo=None, n=360, semilla=3):
    N = n * 2
    P, A = 700, 4096
    fibras = 0.5 * ruido(5, 420, semilla, P, A) + 0.32 * ruido(9, 900, semilla + 1, P, A) + 0.18 * ruido(16, 180, semilla + 2, P, A)
    fibras = np.clip((fibras - 0.3) / 0.4, 0, 1)
    ondas = ruido(3, 26, semilla + 3, P, A)
    criptas = np.clip((ruido(7, 64, semilla + 4, P, A) - 0.66) / 0.2, 0, 1)
    v, u = np.mgrid[0:N, 0:N]; c = (N - 1) / 2
    dx, dy = (u - c) / c, (v - c) / c
    r, a = np.hypot(dx, dy), np.arctan2(dy, dx)
    # El radio útil va de la pupila (0.36) al limbo (0.98); las fibras se curvan un poco.
    k = np.clip((r - 0.34) / 0.64, 0, 1)
    ang = ((a + 0.05 * np.sin(k * 5 + 3 * a)) / (2 * np.pi)) % 1
    fila, col = (k * (P - 1)).astype(int), (ang * A).astype(int) % A
    f, o, h = fibras[fila, col], ondas[fila, col], criptas[fila, col]
    collar = 0.26 + 0.07 * (ondas[(np.full_like(fila, P // 2)), col] - 0.5)
    base = rampa(np.clip(k + (o - 0.5) * 0.18, 0, 1), [(0, dentro), (0.3, medio), (0.72, fuera), (1, fuera)])
    if segundo:
        t = np.clip(0.5 + 0.75 * (dx * 0.75 + dy * 0.66) + (o - 0.5) * 0.5, 0, 1)[..., None]
        base = base * (1 - t) + rampa(np.clip(k, 0, 1), [(0, segundo[0]), (0.3, segundo[1]), (1, segundo[2])]) * t
    luz = 0.42 + 0.95 * f
    luz *= 1 - 0.5 * h * (k > 0.3) * (k < 0.85)
    luz += 0.3 * np.exp(-((k - collar) / 0.035) ** 2) * (0.4 + f)
    luz *= 1 - 0.85 * np.clip((r - 0.8) / 0.19, 0, 1) ** 1.6          # anillo oscuro del limbo
    luz *= 0.45 + 0.55 * np.clip((k - 0.0) / 0.12, 0, 1)               # sombra junto a la pupila
    luz *= 1 + 0.42 * np.clip(dy * 0.8 + dx * 0.25, -0.75, 1)            # la luz entra por arriba y se recoge abajo
    img = np.clip(base * luz[..., None], 0, 1)
    img = img + (1 - img) * 0.34 * (np.clip(f - 0.72, 0, 1) / 0.28)[..., None] * (k < 0.85)[..., None]
    alfa = np.clip((0.99 - r) * c / 2, 0, 1)
    out = Image.fromarray((np.dstack([np.clip(img, 0, 1), alfa]) * 255).astype(np.uint8), "RGBA").resize((n, n), Image.LANCZOS)
    out.save(os.path.join(DEST, f"{nombre}.webp"), quality=82, method=6)

DEST = sys.argv[1] if len(sys.argv) > 1 else "apps/pacientes/assets/ojos"
os.makedirs(DEST, exist_ok=True)
AZUL, MORADO = ("#BFE6F5", "#5FB2D8", "#2A6C93"), ("#F3C9EE", "#B962B4", "#6E2A78")
iris("marca", *AZUL, segundo=MORADO)
iris("azul", *AZUL, semilla=11)
iris("morado", *MORADO, semilla=23)
iris("lila", "#EFE3FB", "#B9A0E6", "#6D5BB5", semilla=31)
iris("noche", "#9FC3E8", "#3F63A8", "#1E2F6B", semilla=47)
