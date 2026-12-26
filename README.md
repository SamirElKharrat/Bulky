<p align="center">
  <img src="public/bulky.svg" width="120" alt="Gromp, el logo de Bulky">
</p>

<h1 align="center">Bulky</h1>

<p align="center">Aplicación para Windows, Mac y Android para ordenar tu bulk de <b>Riftbound</b>, el juego de cartas de League of Legends.</p>

---

Bulky nace para lo que pasa después de abrir sobres: montones de cartas que hay que apuntar, separar, saber cuánto valen y decidir qué hacer con ellas. Escribes el código de la carta, la ves, pulsas Intro y sigues con la siguiente. Todo se guarda en tu aparato y, si quieres, también en tu Google Drive para tener lo mismo en el PC y en el móvil.

## Qué puedes hacer

**Añadir cartas rápido**
- Escribe el número de la carta y la expansión juntos: `0704` es la carta 070 de la expansión 4 (Vendetta).
- Elige idioma (EN, KO, CN, FR) y si es foil, y pasa el montón a una lista antes de guardarlo.
- O pega una lista entera en casi cualquier formato y se reconoce sola.

**Escáner** (solo Android)
- Apunta a la carta con la cámara: la reconoce por el código impreso y, si no se lee, por la ilustración. Funciona sin internet.
- Enseña el precio al momento y deja las cartas en una lista para guardarlas de golpe, todas o solo las que marques.

**Expansiones**
- Todas las expansiones con su imagen oficial: Origins, Spiritforged, Unleashed, Vendetta y Radiance, más ediciones especiales (K/DA, T1, Worlds…).
- Porcentaje completado y valor de lo que tienes de cada una.
- Filtros por runa, coste, tipo, rareza y variantes (alt art, overnumbered, firmadas, showcase).

**Colecciones**
- Separa tu bulk como lo tienes en la vida real: carpetas, cajas, cartas para cambio. Cada una con su nombre, color y foto.
- Mueve, vende o elimina cartas en bloque, siempre con Deshacer.
- Exporta a texto o CSV.

**Buscar** (`Ctrl F`)
- Busca una carta y mira en qué colección, idioma y acabado tienes cada copia.
- Pega la lista que te pide un amigo o la de un mazo y mira al momento qué tienes completo, qué a medias y qué te falta.
- Decide carta a carta qué quitar y qué dejar, y muévelas, ponlas a la venta o elimínalas de golpe.

**Mazos**
- Constructor con arrastrar y soltar: leyenda, campeón, mazo principal, runas, campos de batalla y banquillo.
- Comprueba las reglas (40 cartas, 12 runas, 3 campos, máximo 3 copias, identidad de dominio…).
- Te dice qué cartas tienes y cuáles te faltan, y cuánto cuesta completarlo.
- Importa y exporta en los formatos de Piltover Archive, RiftAtlas, TCG Arena y Tabletop Simulator.

**Precios de Cardmarket**
- Precio mínimo, tendencia o media de 30 días, en normal y foil.
- Valor de cada colección, de cada mazo y de cada lista de venta.

**Listas de venta**
- Pasa cartas de tus colecciones a una lista, ponles tu precio o el de Cardmarket, con redondeo opcional.
- Comparte un enlace para que el comprador marque lo que quiere.

**Noticias**
- Lo último de la web oficial de Riftbound, con aviso de lo que no has leído.

**Sincronización con Google Drive** (opcional)
- Entra con Google y tendrás las mismas cartas, colecciones, mazos y listas de venta en todos tus aparatos. Las fotos que pongas tú y el aspecto de la app se quedan en cada uno.
- Si cambias cosas en dos aparatos a la vez, Bulky te pregunta con cuál quedarte. La otra versión se puede recuperar durante 5 días desde Ajustes.

**Y además**
- En español, inglés, francés y chino.
- Tema claro y oscuro, color de la app a elegir y tamaño de letra.
- Copia de seguridad completa en un archivo: cartas, colecciones, mazos, listas de venta, fotos y ajustes.
- Copias automáticas en el propio dispositivo: una al día (sin fotos) y otra completa antes de restaurar.
- Puedes poner tus propias fotos a las expansiones, colecciones y cartas.

## Tus datos

Todo lo que apuntas se queda en tu aparato. No hace falta cuenta y Bulky no tiene servidores propios. Si entras con Google, tus datos se guardan en una carpeta oculta de tu propio Drive; Bulky no puede ver el resto de tus archivos.

Además, Bulky se conecta a internet para:
- descargar los precios públicos de Cardmarket y las noticias de la web de Riftbound;
- buscar versiones nuevas en GitHub y, en Android, bajar las fotos de las cartas la primera vez (unos 130 MB);
- cargar los tipos de letra de Google Fonts y alguna imagen de la web de Riot;
- importar un mazo cuando pegas un enlace de Piltover Archive.

El escáner de Android lee las cartas en el propio móvil y no envía las imágenes, pero las librerías de Google que usa le mandan datos técnicos de uso. Está todo explicado en la [política de privacidad](https://bulky-rouge.vercel.app/privacidad).

## Descarga

Los instaladores están en la sección [Releases](../../releases) de este repositorio:

| Sistema | Archivo |
|---|---|
| Windows 10 y 11 | instalador `.exe` o `.msi` |
| Mac (chip Apple o Intel) | `.dmg` |
| Android 7 o superior | `.apk` |

Bulky aún es una versión preliminar. Windows, Mac y Android pueden avisar al instalarla porque no viene de una tienda ni lleva una firma que reconozcan.

## Para desarrollar

Hecho con [Tauri 2](https://tauri.app) (Rust), React y TypeScript. Hacen falta Node y Rust; para Android, también el SDK y el NDK de Android.

```sh
npm install
npm run app            # abre la app de escritorio en desarrollo
npm run dev            # solo la interfaz, en el navegador
npm test               # pruebas
npm run app:build      # instaladores de escritorio
npm run build:android  # apk de Android
```

| Carpeta | Qué hay |
|---|---|
| `src/core` | Lógica: datos, precios, mazos, ventas, sincronización y escáner |
| `src/views`, `src/ui` | Pantallas y componentes |
| `src-tauri` | Parte nativa: Rust y, en `gen/android`, Kotlin |
| `web` | Web pública: portada, listas de venta y privacidad |
| `scripts` | Importar cartas, precios y fotos, y compilar |
| `docs` | Publicar versiones, configurar Google y diseños |

## Aviso

Bulky es un proyecto de fans, gratuito y sin ánimo de lucro. No está hecho, respaldado ni patrocinado por Riot Games. Riftbound, League of Legends y todo lo relacionado son marcas registradas de Riot Games, Inc. Las imágenes de las cartas y de las expansiones pertenecen a Riot Games. Los precios vienen de los datos públicos de Cardmarket.
