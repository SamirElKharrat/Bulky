# Escáner fase B (ilustración) — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que el escáner reconozca la carta por su ilustración cuando el código no se lee, y confirme la versión cuando el dibujo cambia.

**Architecture:** un script de Python calcula en el PC la huella (embedding de MediaPipe, MobileNet V3 small) de la ilustración de cada carta y la guarda en `assets/scan/` de la app Android. En el móvil, `ScannerPlugin.kt` recorta la carta con el recuadro del detector de objetos, calcula su huella con el mismo modelo y manda las 3 más parecidas por el canal; `decideFrame` las usa según las reglas del diseño.

**Tech Stack:** Python 3.13 + `mediapipe` + Pillow (PC), Kotlin + `com.google.mediapipe:tasks-vision` + JUnit 4 (Android), TypeScript + Vitest (app).

**Spec:** `docs/superpowers/specs/2026-12-09-escaner-fase-b-design.md`

## Global Constraints

- El código, si se lee limpio, manda; la ilustración solo lo cambia por otra versión **del mismo número con dibujo distinto** y nota alta.
- Sin código, la ilustración solo decide si pasa la nota mínima **y** saca ventaja a la segunda, en 3 fotos seguidas (`Stabilizer`).
- Mismo modelo y mismo recorte en el PC y en el móvil: `mobilenet_v3_small` (float32), región de la ilustración = fracciones fijas de la carta de pie.
- Como mucho ~4 comparaciones por segundo; nunca bloquear el análisis de texto.
- Nada de internet en el móvil; gratis; el índice va dentro del APK.
- No se hace commit: se prepara con `git add` y se propone el mensaje (lo hace el dueño).

## Review Focus

- Carta apaisada (campo de batalla) en la cámara: el recorte de pie debe coincidir con el del índice (girado igual).
- Dos cartas con el mismo dibujo (normal/promo): la ilustración no debe elegir entre ellas; manda el código/sello.
- Sin recuadro de carta (detector no la ve): no se compara nada y no se inventa una carta.
- Índice que no coincide con el catálogo (carta nueva sin huella): esa carta sigue entrando por código, sin errores.
- Móvil lento: la comparación no puede dejar de leer el código (se salta fotos, no las encola).

---

### Task 1: Índice de huellas en el PC

**Files:**
- Create: `scripts/scan_index.py`, `scripts/test_scan_index.py`
- Create (generados): `src-tauri/gen/android/app/src/main/assets/scan/model.tflite`, `.../assets/scan/index.bin`, `.../assets/scan/index.json`
- Modify: `package.json` (script `scan:index`)

**Interfaces:**
- Produces: `index.json` = `{ "model": "mobilenet_v3_small", "dim": number, "art": [x0, y0, x1, y1], "keys": string[] }`; `index.bin` = `keys.length × dim` bytes **int8**, cada fila = huella L2-normalizada × 127 redondeada. `art` = fracciones de la carta de pie que se recortan (decididas aquí y copiadas en el móvil).
- Produces (Python): `art_region(img: PIL.Image) -> PIL.Image` (gira a de pie si es apaisada y recorta `ART`), `quantize(v: list[float]) -> bytes`.

- [ ] **Step 1: Pruebas** (`unittest`): `test_apaisada_se_pone_de_pie` (imagen 880×630 → recorte más alto que ancho), `test_recorte_de_la_ilustracion` (imagen 630×880 con la mitad de arriba roja y la de abajo azul → el recorte es casi todo rojo), `test_quantize_normaliza` (`quantize([3,4])` → bytes `[76, 102]`).
- [ ] **Step 2:** `python -m unittest scripts/test_scan_index.py` → falla (no existe el módulo).
- [ ] **Step 3:** Implementar. `ART = (0.06, 0.05, 0.94, 0.55)` (punto de partida; ajustable en la tarea 4). Descargar el modelo de `https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float/latest/mobilenet_v3_small.tflite` a `assets/scan/model.tflite` si no está. Recorrer las claves de `public/data/local-images.json`, abrir `public/cards/<clave>.webp`, `art_region`, embedder de MediaPipe (`l2_normalize=True`, `quantize=False`), `quantize`, escribir `index.bin`/`index.json`. Cartas sin imagen: se saltan y se cuentan.
- [ ] **Step 4:** pruebas en verde; `npm run scan:index` → informa N cartas, dim, tamaño; `index.bin` ≈ N×dim bytes.
- [ ] **Step 5:** `git add` de lo anterior (el modelo y el índice también: van en el APK).

### Task 2: Huella y comparación en el móvil

**Files:**
- Create: `src-tauri/gen/android/app/src/main/java/app/bulksort/mobile/ArtIndex.kt`, `src-tauri/gen/android/app/src/test/java/app/bulksort/mobile/ArtIndexTest.kt`
- Modify: `ScannerPlugin.kt`, `build.gradle.kts` (`com.google.mediapipe:tasks-vision`, la versión estable más reciente), `src-tauri/src/scanner.rs` (`Read` gana `art`)

**Interfaces:**
- Produces (Kotlin): `class ArtIndex(keys: List<String>, dim: Int, rows: ByteArray)` con `fun top(query: FloatArray, k: Int = 3): List<Pair<String, Float>>` (nota = coseno entre la consulta normalizada y la fila int8/127, de mayor a menor); `companion fun load(assets): ArtIndex`.
- Produces (canal): cada mensaje puede llevar `art: { key: string; score: number }[]` (hasta 3), solo cuando hubo recuadro y tocaba comparar.

- [ ] **Step 1: Pruebas JUnit** `top_ordena_por_parecido` (3 filas, la consulta igual a la 2.ª → primera con nota ≈ 1), `top_normaliza_la_consulta` (consulta ×5 da las mismas notas).
- [ ] **Step 2:** `gradlew testUniversalReleaseUnitTest` (o la tarea de test de la variante) → falla.
- [ ] **Step 3:** Implementar `ArtIndex`. En el plugin: `ImageEmbedder` (modelo de assets, `l2Normalize=true`) perezoso; en `read`, si hay recuadro y han pasado ≥250 ms desde la última comparación: `img.toBitmap()`, girar `rotationDegrees`, recortar el recuadro, ponerlo de pie si es apaisado, recortar `art` de `index.json`, embedder, `top(3)` → `out.put("art", …)`. Todo dentro del mismo `busy` (si va lento se saltan fotos).
- [ ] **Step 4:** pruebas JUnit en verde; `npx tauri android build --apk --target aarch64` compila. Medir el tamaño del APK antes/después; si crece más de 15 MB, **Ruling** y cambiar a TensorFlow Lite a secas con el mismo modelo.
- [ ] **Step 5:** `git add`.

### Task 3: Decidir con la ilustración

**Files:**
- Modify: `src/core/scan/native.ts`, `src/core/scan/native.test.ts`, `src/core/scan/decide.ts`, `src/core/scan/decide.test.ts`, `src/views/ScannerView.tsx`

**Interfaces:**
- Consumes: mensajes del canal con `art?: ArtMatch[]` (Task 2).
- Produces: `export interface ArtMatch { key: string; score: number }`; `scanner.start(onLines, onBox?, onArt?)` con `onArt(art: ArtMatch[] | null)`; `decideFrame(ctx, lines, art?: ArtMatch[] | null): Verdict`; `export const ART_MIN = 0.80, ART_MARGIN = 0.05` (punto de partida, se ajustan en la tarea 4).

- [ ] **Step 1: Pruebas** en `decide.test.ts`:
  - `ilustracion_sin_codigo_entra` — `decideFrame(ctx(), ["ruido"], [{key:"OGN-017",score:0.9},{key:"OGN-150",score:0.7}])` → add `OGN-017`.
  - `ilustracion_sin_ventaja_nada` — notas 0.9 y 0.88 → none.
  - `ilustracion_baja_nada` — nota 0.6 → none.
  - `codigo_manda_sobre_ilustracion` — `["OGN • 001/298"]` + art `OGN-150` 0.95 → `OGN-001`.
  - `ilustracion_corrige_la_version_del_mismo_numero` — `["OGN • 007/298"]` + art `OGN-007A` 0.92 (ventaja suficiente) → `OGN-007A`.
  - `ilustracion_no_elige_entre_mismo_dibujo` — sin código + art `OGN-P001` 0.9, `OGN-001` 0.89 (misma ilustración) → si las dos primeras son del mismo grupo (`groupOf`) y ventaja insuficiente, entra la **no promo** (`OGN-001`), y el sello «PROMO» la cambia como hoy.
  - `sin_recuadro_sin_ilustracion` — `art` null → igual que hoy.
  - `ilustracion_de_carta_que_no_esta_en_catalogo` — art con clave desconocida → none, sin error.
  - En `native.test.ts`: `start_reenvia_la_ilustracion`.
- [ ] **Step 2:** `npx vitest run src/core/scan` → fallan.
- [ ] **Step 3:** Implementar en `decide.ts` y pasar `art` desde `ScannerView` (guardar el último `art` recibido junto a las líneas de la misma foto).
- [ ] **Step 4:** `npm test` y `npx tsc --noEmit -p .` en verde.
- [ ] **Step 5:** `git add`.

### Task 4: En el móvil: modo pruebas, comprobación y ajuste

**Files:**
- Modify: `src/views/ScannerView.tsx` (modo pruebas), `src/core/scan/decide.ts` (umbrales), `src/styles.css`, i18n si hay textos nuevos, `docs/superpowers/specs/2026-12-09-escaner-fase-b-design.md` (umbrales finales)

- [ ] **Step 1:** El modo pruebas (Ajustes → Acerca de) enseña las 3 cartas de la ilustración con su nota.
- [ ] **Step 2:** Comprobación PC = móvil: en el modo pruebas, con una carta del catálogo bien encuadrada, la primera de la ilustración debe ser esa carta con nota ≥ 0.9. Probar 5 cartas sin dejar ver el código (tapándolo con el dedo) y 3 con código: anotar notas.
- [ ] **Step 3:** Ajustar `ART_MIN`/`ART_MARGIN` (y `ART` si hace falta, regenerando el índice) con esas notas; registrar en el ledger.
- [ ] **Step 4:** `npm test` en verde; compilar, instalar el APK firmado, repetir la prueba.
- [ ] **Step 5:** `git add`; mensaje de commit propuesto al dueño.
