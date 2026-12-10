# Fase 5: escáner de cartas en el móvil (fase A: por el código impreso)

## Para qué

El dueño abre sobres y pasa cada carta por debajo del móvil para **saber qué vale** y **apuntarla en su colección**. Hoy tiene que escribir el código a mano en «Añadir cartas». El escáner hace eso solo: pones la carta bajo la cámara, Bulky la reconoce, enseña su precio y la deja en una lista que al final guardas de golpe. El modelo es el escáner de ManaBox.

Planteamiento técnico de referencia (8 dic.), con la maqueta de la pantalla: artifact [«Escáner de Bulky»](https://claude.ai/artifact/Gys4o2964uYsLzNDa866ZD) (privado del dueño). Este documento manda donde difieran; en particular, allí la misma carta contaba otra vez al quitarla y ponerla, y aquí no.

## Se hace por fases

- **Fase A (este documento):** escáner completo reconociendo la carta **por el código impreso** (por ejemplo `OGN • 001/298`), leído con el lector de texto de Google en el propio móvil.
- **Fase B (diseño aparte, más adelante):** añadir la **ilustración** como segunda pista (huella del dibujo comparada con las fotos de todas las cartas). Solo se hace si los fallos medidos en la fase A lo justifican, y donde lo justifiquen. La fase A deja preparado el hueco: la decisión recibe «pistas con nota», y la fase B añade una pista más sin rehacer la pantalla.

## Objetivos (fase A)

- Pestaña «Escáner» del móvil: abre la cámara directamente, sin botón de disparo.
- Cada carta reconocida sale arriba un momento con imagen, nombre, código y **precio** (el que esté elegido en Ajustes → Precios), vibra y baja a una **bandeja** con el total de la sesión.
- La bandeja es la misma lista que «Añadir cartas»: al terminar, «Guardar en…» con el diálogo de colecciones de siempre.
- La sesión sobrevive a cerrar la app.
- Funciona sin internet y sin coste.
- Se prueba **solo en el móvil**: nada de prototipo en el PC.

## Fuera de la fase A

- El escáner en el PC (no lo tendrá nunca) y en iPhone.
- Reconocer por la ilustración (fase B).
- Detectar el foil: ningún escáner lo hace de forma fiable; es un interruptor.
- Detectar el idioma solo (ver «Idioma» abajo).
- Varias cartas a la vez en el visor.

## Lo que no puede pasar

- **Añadir una carta equivocada sin avisar.** Si hay duda, se pregunta.
- **Contar dos veces** la misma carta sin que el usuario lo pida.
- Que la cámara siga encendida (batería) fuera de la pantalla del escáner o con la app en segundo plano.
- Perder la sesión de escaneo a medias.

## Cómo se usa

1. Tocas «Escáner» en la barra de abajo. Se abre la cámara a pantalla completa con los controles arriba y la bandeja abajo.
2. Pones una carta debajo. Al reconocerla: vibración (y sonido si está activado), aparece arriba un aviso con la carta y su precio durante unos 2 s, y la carta entra en la bandeja (arriba del todo).
3. **Regla de «una sola vez»** (decidida por el dueño): la carta que acabas de escanear **no se vuelve a contar**, aunque la quites y la vuelvas a poner, hasta que se escanee **otra carta distinta**. Para más copias de la misma, se pulsa **+** en su fila de la bandeja. Ejemplo: A, A, B, A → la bandeja queda con A×2 y B×1 (la segunda A se ignora; la tercera cuenta porque entre medias se leyó B). Detalles (decisión mía):
   - «La misma carta» = misma clave del catálogo (`OGN-007a`, etc.); cambiar idioma o foil entre medias no la convierte en otra.
   - Una lectura dudosa («¿Es esta?») cuenta como carta leída, con su primera opción como clave. Una lectura que no se reconoce no cuenta y no cambia nada.
   - Se olvida al salir del escáner: al volver a entrar, la primera carta siempre cuenta.
4. En la bandeja:
   - Cada fila: miniatura, nombre, código, idioma, foil, cantidad, precio, botones − y +.
   - Tocar una fila abre la ficha de corrección: variante (las otras cartas con el mismo número), idioma, foil y cantidad.
   - Deslizar a la izquierda (o el botón −) quita; hay «Deshacer» para lo último quitado.
   - Cabecera: «Esta sesión · N cartas · Total X €».
   - Botón «Guardar en…» → `DestinationDialog` actual → `saveAddList`.
   - **Filas en naranja sin resolver** (decisión mía): «Guardar en…» no guarda mientras quede alguna; avisa «Confirma las N cartas marcadas» y lleva a la primera. Nunca se guarda una opción a ciegas. Vale igual en «Añadir cartas», que comparte la lista: allí se ven las filas pendientes con sus opciones.
5. Botón «Escribir código»: abre «Añadir cartas» (la vista actual) para las cartas que no se dejan leer. Lo que se añade ahí va a la misma lista.
6. Atrás (botón del móvil o ✕): sale del escáner a la vista anterior. La lista se queda.

### Controles de arriba

- **Foil** (sí/no): se aplica a las cartas que se escaneen a partir de ese momento. (El catálogo no sabe qué cartas son solo foil, así que no se marca nada solo.)
- **Idioma** (EN, KO, CN, FR): el de las siguientes cartas. **Empieza siempre en inglés (EN)** al abrir el escáner (decidido por el dueño); se puede cambiar para la sesión.
- **Expansión**: «Todas» o una fija. Fijada, solo acepta códigos de esa expansión (evita confusiones y acelera).
- **Linterna** y **sonido**.

Foil, expansión, linterna y sonido se recuerdan entre sesiones; el idioma vuelve a inglés.

### Idioma

**Decidido por el dueño:** el idioma lo elige el usuario con el control de arriba (empieza en inglés) y se puede cambiar en cada carta de la lista. El idioma impreso junto al código (`VEN • 037/166 • EN`) solo viene en las cartas en inglés (las chinas no lo traen), así que no se usa para decidir; el lector lo reconoce pero lo ignora.

## Cómo reconoce (fase A)

Todo en el móvil, sin internet:

1. **Cámara:** CameraX con enfoque continuo. Se analizan fotogramas a la resolución que el lector necesite (orientativo: 1280×720), los que dé tiempo (orientativo: 5–10 por segundo).
2. **Lectura:** ML Kit Text Recognition, modelo latino **incluido en la app** (no el que se descarga de Play Services), para que funcione sin internet desde el primer momento. Gratis.
3. **Buscar el código** entre las líneas leídas, con los formatos reales del catálogo:
   - normal `OGN-001/298`, alternativa `OGN-007a/298`, overnumbered `OGN-299/298`, firmada `OGN-299*/298`, runa `VEN-R01`, showcase `VEN-SP1/006`, promo `OGN-P001`, y las ediciones especiales.
   - En la carta el separador es un punto o espacio (`OGN • 001/298`), no un guion. El constructor debe **comprobar con cartas reales** cómo se imprime cada tipo (sobre todo promos, runas y firmadas) antes de fijar los patrones.
   - Correcciones típicas de lectura: `O`↔`0`, `I`/`l`↔`1`, `S`↔`5`, `B`↔`8`, solo donde el formato espera letra o número.
   - El total impreso (`/298`) debe cuadrar con el de la expansión: si no cuadra, la lectura no vale.
4. **Segunda comprobación con el nombre:** si además se lee el nombre de la carta (texto grande de arriba), se compara con el nombre del catálogo. Coincide → más seguridad; contradice → duda; no se lee → no suma ni resta. El catálogo solo tiene nombres en inglés, así que en cartas de otros idiomas esta pista simplemente no aporta.
5. **Estabilidad:** una lectura solo cuenta cuando el mismo código sale en **varios fotogramas seguidos** (orientativo: 3), para no añadir lecturas a medias mientras la carta se mueve.

### Cuándo se añade sola y cuándo pregunta

Cada candidata lleva una nota (0–1) que suma las pistas. En la fase A las pistas son el código y el nombre; en la fase B se suma la ilustración.

- **Se añade sola:** código válido, estable, existe en el catálogo (y en la expansión fijada, si hay), y el nombre no lo contradice.
- **Pregunta «¿Es esta?»** (la carta entra en la bandeja marcada en naranja, con las opciones en fila para elegir de un toque):
  - el código existe pero hay variantes que la lectura no separa bien (por ejemplo, no se ve si hay `a` o `*`);
  - el nombre leído contradice el código;
  - la carta vale **más de 10 €** con el precio elegido (el de foil si el interruptor Foil está puesto) **y** tiene otras variantes con el mismo número: confirma cuál es, porque un error ahí cuesta dinero. Si el código no tiene variantes o la carta no tiene precio (muchas promos no lo tienen), esta regla no aplica.
- **No se añade:** si tras unos segundos con texto delante no hay código válido, aparece «No la leo bien: acerca el código o escríbelo» con acceso a «Escribir código».

Los umbrales exactos (fotogramas, notas, tiempos) los fija el constructor y se ajustan con las pruebas en el móvil.

## Pantalla y piezas

- **Plugin propio de Android** en Kotlin (como `GoogleAuthPlugin.kt`) con CameraX y ML Kit. Expone: arrancar/parar la cámara, linterna, y un canal de eventos con lo leído (líneas de texto con su posición, o ya filtradas: lo decide el constructor). El permiso de cámara se pide al entrar por primera vez; si se niega, la pantalla lo explica y tiene un botón a los ajustes del sistema.
- **La vista de la cámara** va **detrás** de la web (WebView con fondo transparente mientras el escáner está abierto), y encima la interfaz web dibuja controles, aviso y bandeja. Decisión mía: así la interfaz es la misma React de siempre. Si el fondo transparente da problemas en el WebView de Tauri, alternativa aceptable: el plugin devuelve fotogramas reducidos para pintarlos en la web, siempre que se mantenga la fluidez.
- **Decidir** (de lectura a carta), la **regla de una sola vez** y la **bandeja** van en TypeScript. El lector del código es nuevo (el `keyFromCode` actual no entiende promos con sufijo, runas con letra, fichas ni showcase), pero debe dar las mismas claves del catálogo, con pruebas automáticas sobre textos de ejemplo. Así se puede probar la lógica sin cámara.
- La lista (`useAddList`) pasa a **guardarse** en el almacenamiento de la app para sobrevivir al cierre. Afecta también a «Añadir cartas», y es lo que se quiere. Cada fila puede llevar ahora «pendiente de confirmar» y sus opciones. Como la lista ya no se pierde, el aviso actual de «tienes cartas sin guardar» al salir de «Añadir cartas» se sustituye por un número en la pestaña Escáner con las cartas sin guardar (decisión mía).
- La cámara se para al salir del escáner, al ir a segundo plano y al bloquear la pantalla; se reanuda al volver.
- En el PC la pestaña no existe (ya es así), y la barra de abajo del móvil pasa a abrir el escáner en lugar de «Añadir cartas». «Añadir cartas» sigue disponible desde el botón «Escribir código» y desde donde se llegue hoy.

## Cómo se medirá (en el móvil)

- **Modo pruebas** (activable desde Ajustes → Acerca de, oculto para el resto): muestra sobre la cámara el texto leído, el código interpretado y la nota.
- **Contadores de la sesión**: cartas añadidas solas, preguntadas, corregidas después en la bandeja y quitadas. Se pueden copiar como texto para pasármelos.
- Prueba del dueño: escanear sus sobres reales (con y sin funda, con luz de casa) y pasar los contadores. Objetivos:
  - Acierto a la primera en cartas normales: 98 % o más.
  - Errores añadidos sin preguntar: menos de 1 de cada 200.
  - De poner la carta a verla en la bandeja: menos de 1 s.
  - Cartas contadas dos veces sin querer: 0.
- Si la lectura del código se queda corta en algún caso (fundas, variantes, promos), eso decide qué cubre la fase B.

## Lo que se deja al constructor

- Los patrones exactos del código tras verlo en cartas reales, y la tabla de confusiones de letras.
- Resolución, fotogramas por segundo y umbrales.
- La forma exacta de los eventos del plugin.
- El diseño visual detallado, siguiendo el estilo de la app y la maqueta del artifact.
- Sonido y vibración concretos.
