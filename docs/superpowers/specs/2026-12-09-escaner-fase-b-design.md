# Escáner, fase B: reconocer la carta por la ilustración

Estado: aprobado e implementado · 9 dic. 2026 · sigue a `2026-12-09-escaner-design.md` (fase A, lectura del código).

## Por qué

La fase A solo reconoce una carta si lee bien el código impreso (`OGN • 001/298`). Con brillos, fundas, la carta inclinada o el código pequeño, no la reconoce aunque la carta esté perfectamente a la vista. El dueño quiere que funcione como ManaBox: pones la carta y la reconoce por cómo es.

## Qué se quiere

- Reconocer la carta **por la ilustración** cuando el código no se lee.
- Usar la ilustración para **confirmar la versión** cuando el dibujo cambia (normal frente a alternativa, overnumbered, showcase).
- Todo en el móvil, sin internet, gratis.

## Lo que no

- Distinguir versiones con **el mismo dibujo** que solo cambian en un sello (normal frente a promo con sello «PROMO»): eso sigue siendo cosa del código y de la marca «• P» / el texto «PROMO» (fase A).
- Top 8 / Champion: no existen en el catálogo; no hay a qué compararlas.
- Varias cartas a la vez, PC, iPhone.

## Lo que no puede pasar

- Que la ilustración **cambie una carta bien leída por código**: si el código se lee limpio, manda el código.
- Que entre una carta **equivocada** por un dibujo parecido: la ilustración solo decide sola si está claramente por encima de la segunda opción, varias fotos seguidas.
- Que el escáner vaya a tirones: la comparación no puede frenar la cámara.

## Enfoques

- **A. Huella neuronal (elegido por el dueño).** Un modelo pequeño de Google (MediaPipe *Image Embedder*, MobileNet V3 small, gratuito) convierte cada imagen en una huella de números. Las huellas de las 1761 cartas se calculan una vez en el PC y van dentro de la app; en el móvil se calcula la de la carta que se ve y se busca la más parecida. Aguanta brillos, inclinación, luz y fundas. Cuesta más trabajo y hace la app más grande: unos 2 MB de huellas más la librería de MediaPipe (estimado 6–15 MB; se mide en el primer paso y, si se pasa, se usa TensorFlow Lite a secas, más ligero, con el mismo modelo).
- B. Hash simple de la imagen (reducirla a pocos píxeles). Diminuto y rápido de hacer, pero falla justo donde falla el código (brillo, inclinación). Descartado.
- C. Comparar puntos característicos (OpenCV). Muy pesado para el móvil y para la app. Descartado.

## Cómo funciona

### En el PC: el índice de huellas

- Script `scripts/scan-index.py` (Python, `mediapipe` con versión fijada) que recorre `public/cards/*.webp` y, por cada carta, calcula la huella de **la ilustración** (la parte de arriba de la carta, sin los textos de reglas, que se parecen entre cartas) y la de **la carta entera**.
- Las cartas apaisadas (77 campos de batalla) se giran antes para que todas estén de pie, igual que lo que verá la cámara.
- Las huellas se guardan **cuantizadas** (1 byte por número) en un fichero dentro de la app Android (`assets/scan/`), con la lista de códigos en el mismo orden. Unos 2 MB.
- Se vuelve a generar cuando cambia el catálogo (junto a `npm run import:cards`); si una carta nueva no está en el índice, simplemente no se reconoce por dibujo (sí por código).

### En el móvil: la comparación

- En `ScannerPlugin.kt`, cuando el detector de objetos da el recuadro de la carta (ya existe, es el marco rosa), se recorta ese trozo de la foto, se gira de pie y se calcula su huella con el mismo modelo (MediaPipe Tasks para Android).
- Se compara con las 1761 del índice (producto escalar, rápido) y se envían a la app las **3 más parecidas con su nota** (0–1), junto con las líneas de texto que ya se envían.
- Para no frenar la cámara: como mucho unas 4 comparaciones por segundo, y solo si hay recuadro de carta.

### En la app: la decisión

- **Código leído limpio** → entra esa carta, como hoy. La ilustración no la cambia.
- **Código leído y la ilustración apunta, con nota alta, a otra versión del mismo número con dibujo distinto** (p. ej. se lee `007` pero el dibujo es el de la `007a`) → entra la versión del dibujo.
- **Sin código** → entra la carta de la ilustración si su nota pasa un mínimo **y** saca suficiente ventaja a la segunda, en 3 fotos seguidas (el mismo «esperar a que sea estable» de hoy).
- Después, igual que hoy: sello «PROMO» o marca «• P» → su promo; foil según rareza; idioma el elegido; nunca pregunta.
- Los umbrales (nota mínima y ventaja) se ajustan con cartas reales.

### Pruebas y ajuste

- Pruebas automáticas de la decisión (código manda, ilustración sin código, ventaja insuficiente → nada, versión por dibujo).
- Comprobación de que el móvil y el PC calculan la misma huella: el modo pruebas calcula en el móvil la huella de unas cuantas imágenes del catálogo y la compara con el índice (debe salir casi idéntica).
- El modo pruebas enseña las 3 cartas más parecidas y sus notas, para ajustar los umbrales con tus cartas.

## Decidido

- Enfoque A (el dueño).
- El código, cuando se lee limpio, manda (mi propuesta, coherente con «no puede entrar una carta equivocada»).
- Huellas calculadas en el PC y metidas en la app (mi propuesta: el móvil no tiene que calcular 1761 huellas al abrir).

## Medido con cartas reales (9 dic. 2026)

- **Recorte:** la carta se reduce a 240×336 en el PC y en el móvil antes de recortar la ilustración (0.12–0.88 × 0.12–0.48). Con la imagen del catálogo a tamaño completo, la carta correcta salía en 2.º o 3.er puesto.
- **Mismo dibujo:** el 24 % de las cartas comparte dibujo con otra versión (promo con sello, firmada «*», MP/MB, reimpresiones). El PC las agrupa (parecido ≥ 0,90, o ≥ 0,78 con el mismo número) y el móvil las cuenta como una sola opción, la normal. Sin esto, esas cartas nunca sacaban ventaja.
- **Umbrales:** nota mínima 0,50 y ventaja sobre la segunda de 0,08, en dos lecturas seguidas que coincidan. Los aciertos medidos tienen ventajas de 0,10 a 0,29; los fallos, de 0,00 a 0,05.
- **Funda:** el brillo del plástico baja mucho la nota; sin funda o inclinando la carta, entra.
- **Release:** R8 rompía MediaPipe; `proguard-rules.pro` conserva `com.google.mediapipe`, `com.google.protobuf` y `com.google.common.flogger`.

## Lo que se deja al constructor

- El recorte exacto de la ilustración y si se usan las dos huellas (ilustración y carta entera) o solo una.
- Los umbrales, tras medir con cartas reales.
- El formato exacto del fichero del índice.

## Necesita permiso del dueño

- Instalar `mediapipe` en el Python del PC (pip) y descargar el modelo `mobilenet_v3_small` de Google (`storage.googleapis.com/mediapipe-models`, ~4 MB).
- Añadir a la app Android la librería `com.google.mediapipe:tasks-vision`.
