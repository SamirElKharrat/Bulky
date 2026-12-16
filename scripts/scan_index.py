"""
Índice de huellas de la ilustración de cada carta, para el escáner del móvil (fase B).

Calcula con MediaPipe (MobileNet V3 small) la huella del dibujo de cada carta del catálogo y la
guarda dentro de la app Android, en assets/scan/:
  model.tflite  el modelo (el móvil usa exactamente el mismo)
  index.bin     una fila por carta, `dim` bytes int8 (huella normalizada × 127)
  index.json    {"model", "dim", "art": [x0, y0, x1, y1], "keys": [...]}

Uso: npm run scan:index   (volver a ejecutarlo cuando cambie el catálogo)
"""
import json, math, re, sys, urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src-tauri/gen/android/app/src/main/assets/scan"
MODEL_URL = "https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/latest/mobilenet_v3_small.tflite"
MODEL_NAME = "mobilenet_v3_small"

# La carta de pie se reduce a CARD antes de recortar (misma nitidez que la foto del móvil) y se toma
# la zona de la ilustración ART (fracciones x0, y0, x1, y1). El móvil hace exactamente lo mismo.
# Medido con fotos reales: así la carta correcta sale primera con más ventaja que con la imagen a tamaño completo.
CARD = (240, 336)
ART = (0.12, 0.12, 0.88, 0.48)
# Campos de batalla: se miran apaisados (BF_CARD) y su dibujo es la franja central, sin el texto de arriba
# (del revés) ni el nombre de abajo a la izquierda. Con el recorte de carta normal se parecían todos entre sí.
BF_CARD = (336, 240)
BF_ART = (0.40, 0.20, 0.95, 0.70)


def art_region(img: Image.Image, turn: int = 90) -> Image.Image:
    """La ilustración de la carta: si viene apaisada se pone de pie (girando `turn` grados a la izquierda) y se recorta ART."""
    img = img.convert("RGB")
    if img.width > img.height:
        img = img.rotate(turn, expand=True)
    img = img.resize(CARD, Image.BILINEAR)
    w, h = img.size
    x0, y0, x1, y1 = ART
    return img.crop((round(x0 * w), round(y0 * h), round(x1 * w), round(y1 * h)))


# Versiones con el mismo dibujo de una misma expansión (promo con sello, firmada «*», MP/MB): la huella no las
# distingue, así que cuentan como una sola opción. Siempre con nota ≥ TWIN; con ≥ TWIN_SAME_NUMBER si
# además comparten número (p. ej. UNL-087 y UNL-P087).
TWIN = 0.90
TWIN_SAME_NUMBER = 0.78


def _number(key: str):
    m = re.match(r"^[A-Z0-9]{3}-P?(\d{3})", key)
    return m.group(1) if m else None


def _base_first(key: str):
    """La versión normal primero: sin P, sin «*», el código más corto."""
    return ("-P" in key, "*" in key, len(key), key)


def twin_reps(keys, sim, kinds=None):
    """Para cada carta, el índice de la carta que representa a su grupo de mismo dibujo."""
    n = len(keys)
    parent = list(range(n))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a in range(n):
        for b in range(a + 1, n):
            # La misma carta guardada en dos sentidos es siempre una sola opción
            if keys[a] == keys[b]:
                parent[find(a)] = find(b)
                continue
            # Solo dentro de la misma expansión (una reimpresión de otra no se puede elegir sin el código)
            # y del mismo tipo de huella (carta normal o campo de batalla)
            if keys[a][:3] != keys[b][:3] or (kinds is not None and kinds[a] != kinds[b]):
                continue
            s = sim[a][b]
            if s >= TWIN or (s >= TWIN_SAME_NUMBER and _number(keys[a]) is not None and _number(keys[a]) == _number(keys[b])):
                parent[find(a)] = find(b)
    groups = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    rep = [0] * n
    for members in groups.values():
        best = min(members, key=lambda i: _base_first(keys[i]))
        for i in members:
            rep[i] = best
    return rep


def bf_region(img: Image.Image) -> Image.Image:
    """El dibujo de un campo de batalla apaisado: se reduce a BF_CARD y se recorta BF_ART."""
    img = img.convert("RGB").resize(BF_CARD, Image.BILINEAR)
    w, h = img.size
    x0, y0, x1, y1 = BF_ART
    return img.crop((round(x0 * w), round(y0 * h), round(x1 * w), round(y1 * h)))


def art_regions(img: Image.Image) -> list:
    """Las huellas que se guardan de una carta, como (tipo, imagen): 0 = carta normal; 1 = campo de batalla,
    guardado en los dos sentidos (puede estar del revés), con la misma clave dos veces en el índice."""
    if img.width > img.height:
        return [(1, bf_region(img)), (1, bf_region(img.rotate(180)))]
    return [(0, art_region(img))]


def quantize(v) -> bytes:
    """Normaliza la huella y la guarda en int8 (×127), en bytes con signo."""
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return bytes((round(x / n * 127) & 0xFF) for x in v)


def main() -> int:
    from mediapipe.tasks.python import vision
    from mediapipe.tasks.python.core.base_options import BaseOptions
    import mediapipe as mp
    import numpy as np

    OUT.mkdir(parents=True, exist_ok=True)
    model = OUT / "model.tflite"
    if not model.exists():
        print("Descargando el modelo…")
        urllib.request.urlretrieve(MODEL_URL, model)

    images = json.loads((ROOT / "public/data/local-images.json").read_text(encoding="utf8"))
    # Ediciones especiales (K/DA, T1…): sus fotos van en public/assets
    for p in json.loads((ROOT / "public/data/specials.json").read_text(encoding="utf8"))["products"]:
        images.update({c.get("key") or f"{p['code']}-{c['n']:03d}": c["image"] for c in p["cards"] if c.get("image", "").startswith("/")})
    opts = vision.ImageEmbedderOptions(base_options=BaseOptions(model_asset_path=str(model)), l2_normalize=True, quantize=False)
    keys, kinds, rows, missing, dim = [], [], bytearray(), 0, None
    with vision.ImageEmbedder.create_from_options(opts) as embedder:
        for key, rel in images.items():
            path = ROOT / "public" / rel.lstrip("/")
            if not path.exists():
                missing += 1
                continue
            for kind, region in art_regions(Image.open(path)):
                emb = embedder.embed(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.asarray(region))).embeddings[0].embedding
                dim = dim or len(emb)
                keys.append(key)
                kinds.append(kind)
                rows += quantize(emb)
    (OUT / "index.bin").write_bytes(bytes(rows))
    X = np.frombuffer(bytes(rows), dtype=np.int8).reshape(len(keys), dim).astype(np.float32)
    X /= np.linalg.norm(X, axis=1, keepdims=True)
    rep = twin_reps(keys, (X @ X.T).tolist(), kinds)
    (OUT / "index.json").write_text(json.dumps({"model": MODEL_NAME, "dim": dim, "card": list(CARD), "art": list(ART), "bfCard": list(BF_CARD), "bfArt": list(BF_ART), "keys": keys, "rep": rep, "kind": kinds}), encoding="utf8")
    print(f"{sum(1 for i, r in enumerate(rep) if r != i)} con dibujo repetido; ", end="")
    print(f"{len(set(keys))} cartas ({len(keys)} huellas), dim {dim}, {len(rows) / 1e6:.1f} MB; sin imagen: {missing}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
