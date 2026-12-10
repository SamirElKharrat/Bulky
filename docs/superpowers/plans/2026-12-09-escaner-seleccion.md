# Escáner: guardar solo las seleccionadas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** marcar filas en la lista del escáner y guardar solo esas en la colección elegida.

**Architecture:** la selección vive en `ScannerView` (conjunto de índices). `saveAddList(coll, only?)` guarda las filas
indicadas, las quita de la lista y deja el resto. Sin `only`, todo igual que antes.

**Tech Stack:** React + TypeScript, zustand, vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-escaner-seleccion-design.md`

## Global Constraints

- Sin selección, el comportamiento actual no cambia.
- Textos nuevos en es (clave) y traducidos en `src/i18n/en.json`, `fr.json`, `zh.json`.
- Se prueba en el móvil (APK firmada), nada en el PC.

## Review Focus

- Fila pendiente marcada: no se guarda nada y se avisa (test `solo_marcadas_con_pendiente_no_guarda`).
- Quitar una fila o deshacer con cartas marcadas: la selección se vacía (no apunta a otra carta).
- Índices fuera de rango en `only`: se ignoran (test `solo_marcadas_ignora_indices_que_no_existen`).

---

### Task 1: Guardar una parte de la lista

**Files:** Modify `src/core/addList.ts`; Test `src/core/addList.test.ts`

**Interfaces:**
- Produces: `saveAddList(coll: string, only?: number[]): { ok: false; pending: number } | { ok: true; text: string }`

- [ ] **Step 1: Tests** en `addList.test.ts`:
  - `solo_marcadas_se_guardan`: lista [A×1, B×2, C×1], `saveAddList(coll, [0, 2])` → ok; en la colección A y C; en la lista queda solo B×2; texto «Añadidas 2 copias de 2 cartas a …».
  - `solo_marcadas_con_pendiente_no_guarda`: fila 1 con `options`, `saveAddList(coll, [1])` → `{ ok: false, pending: 1 }`, lista intacta.
  - `solo_marcadas_ignora_indices_que_no_existen`: `[0, 9]` guarda solo la 0.
  - Una pendiente NO marcada no impide guardar las marcadas.
- [ ] **Step 2:** `npx vitest run src/core/addList` → FAIL.
- [ ] **Step 3:** Implementar: filtrar filas por `only` (si existe), pendientes contadas solo entre ellas; quitar de la lista solo las guardadas.
- [ ] **Step 4:** `npm test` → todo PASS.

### Task 2: Selección en la lista del escáner

**Files:** Modify `src/views/ScannerView.tsx`, `src/styles.css`, `src/i18n/{en,fr,zh}.json`

**Interfaces:** Consumes `saveAddList(coll, only?)`.

- [ ] **Step 1:** Estado `sel: Set<number>`; círculo `scan-pick` a la izquierda de cada fila (`aria-pressed`, etiqueta «Seleccionar»).
- [ ] **Step 2:** Resumen: botón «Seleccionar todas» / «Ninguna»; con selección, «{n} marcadas · {v}».
- [ ] **Step 3:** Botón: «Guardar {n} en…» con selección (n = copias marcadas), si no «Guardar en…». `DestinationDialog copies` = copias a guardar; `onPick` llama `saveAddList(coll, sel.size ? [...sel] : undefined)` y vacía la selección.
- [ ] **Step 4:** Vaciar la selección al quitar/deshacer/quitar todas (cualquier cambio de longitud de la lista).
- [ ] **Step 5:** `npm test`, `npx tsc --noEmit -p .` limpios; compilar, instalar y probar en el móvil.
- [ ] **Step 6:** `git add` (el dueño hace el commit): `feat(escáner): guardar solo las cartas seleccionadas`.
