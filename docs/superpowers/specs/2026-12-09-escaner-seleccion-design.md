# Escáner: guardar solo las cartas seleccionadas

Estado: aprobado (2026-12-09).

## Para qué

Al escanear un montón, las cartas van a colecciones distintas. Hoy «Guardar en…» manda toda la lista a una sola
colección. El dueño quiere marcar unas, guardarlas en una colección y repetir con el resto en otra.

## Qué se hace

- Cada fila de la lista del escáner lleva un círculo a la izquierda para marcarla. Tocar la carta sigue abriendo su detalle.
- Con alguna marcada, el botón dice «Guardar N en…» (N = copias marcadas) y guarda solo esas. Las demás se quedan.
- Sin ninguna marcada, «Guardar en…» guarda todas, como hasta ahora.
- Junto al total, «Seleccionar todas» / «Ninguna». Con cartas marcadas, el resumen muestra también lo que suman.
- Tras guardar se quitan de la lista solo las guardadas y se desmarca todo; el mensaje dice cuántas y a qué colección.
- Las filas pendientes (naranjas, «¿Cuál es?») no se pueden guardar hasta resolverlas, también si están marcadas.

## Fuera

- La lista de añadir de Buscar no cambia.
- La selección no se guarda al cerrar la app (la lista sí).

## Enfoques

1. **Elegido:** selección en la vista (índices marcados) y `saveAddList(coll, only?)` que guarda solo esas filas.
   Pequeño, reutiliza el selector de colección y el guardado actuales.
2. Selección guardada en cada carta de la lista (`AddItem.selected`): sobreviviría a cerrar la app, pero toca el
   formato guardado y la lista de Buscar sin necesidad.

## Decisiones del constructor

- Al cambiar la lista (quitar una fila, deshacer) la selección se vacía, para que un índice no apunte a otra carta.
- Textos nuevos traducidos a en/fr/zh.
