# Fases 3 y 4: Bulky en Android, con tu colección sincronizada (Bulky 0.5.0)

## Para qué

El dueño de Bulky quiere llevar su colección en el móvil para consultarla en tiendas: saber si ya tiene una carta antes de comprarla o cambiarla, ver precios y mazos. Y quiere poder hacer en el móvil **lo mismo que en el PC**, no solo mirar.

Para eso el móvil tiene que tener los datos del PC desde el primer momento. Por eso se juntan la fase 3 (app de Android) y la fase 4 (sincronizar el móvil): una app de Android sin tu colección no sirve para lo que se quiere.

## Objetivos

- Una app de Android (`.apk`) con todas las pantallas del PC: expansiones, añadir cartas, buscar, colecciones, mazos, ventas, noticias y ajustes.
- Entrar con Google en el móvil y sincronizar con el mismo archivo de Drive que el PC (`bulky-datos.json` en la carpeta oculta de la app), con las mismas reglas que la fase 2.
- Funciona sin internet: en una tienda sin cobertura se ve y se edita todo. Los cambios se suben al volver la conexión.
- Fotos de las cartas guardadas en el móvil, para verlas sin internet.
- Instalación gratis desde GitHub (la misma página de versiones que el PC).

## Fuera de esta fase

- Google Play (cuesta 25 $; se puede añadir más adelante).
- iPhone.
- El escáner con la cámara. La pestaña «Escáner» sigue abriendo «Añadir cartas».
- Juntar automáticamente los cambios de dos aparatos (la opción 2 de abajo).
- Diseño específico para tablet; se usa el diseño adaptable que ya existe.

## Lo que no puede pasar

- Perder datos: ni al sincronizar, ni porque Android borre la app de memoria, ni al actualizar la app.
- Tener que volver a entrar con Google cada poco.
- Que la app no sirva sin cobertura.
- Que algún secreto (secreto de Google, clave de firma de Android) acabe en git.

## Restricciones

- Coste cero.
- Tauri 2, con el mismo código React y Rust del PC. Lo que solo sirve en escritorio se separa por plataforma, sin duplicar pantallas.
- La interfaz en español (y en/fr/zh), como siempre.
- El dueño hace todos los commits.
- El identificador de la app de escritorio (`app.bulksort.desktop`) no se cambia: de él dependen dónde guarda Windows los datos del PC.

## Enfoques

### Cómo hacer la app

- **A. App de Android con Tauri** (elegida). El mismo código compilado para Android, instalado desde un `.apk`. Funciona todo lo del PC, porque las descargas de precios y noticias las hace Rust, igual que en el escritorio. Coste: instalar Android Studio una vez y adaptar las piezas de escritorio (sesión de Google, entrar con Google, abrir enlaces, guardar archivos).
- **B. Web instalable (PWA) desde la web de Vercel.** Sin Android Studio, y también serviría en iPhone. Descartada: los precios y las noticias no se pueden pedir desde el navegador (harían falta funciones en Vercel), Google pide volver a entrar mucho más a menudo, y el navegador puede borrar los datos si falta espacio.

### Qué pasa si el PC y el móvil cambian cosas a la vez

- **1. Como en la fase 2: elegir una versión** (elegida). Sale el aviso de conflicto («Este aparato / PC de casa») y se elige una. La otra se guarda 7 días en Drive y se puede recuperar. No hay trabajo extra, y es el sistema ya probado.
- **2. Juntar los cambios solo**, sumando las copias de cartas con los apuntes de cambios de la fase 1. Se deja para más adelante si el choque resulta frecuente. El archivo de Drive ya lleva número de formato (`sync`) para poder añadirlo sin rehacer nada.

## Decisiones tomadas

### Identidad y firma

- **Identificador de Android: `app.bulksort.mobile`.** Se pone solo para Android, con la configuración por plataforma de Tauri, para no tocar el del PC. Es para siempre: el cliente de Google para Android va atado a él.
- **El `.apk` se firma siempre con la misma clave**, creada una vez:
  - La clave (`*.jks` / `*.keystore`) y sus contraseñas nunca van a git: se añaden a `.gitignore`.
  - En el PC del dueño, en un archivo fuera de git.
  - En GitHub, como secretos de Actions.
  - Si la clave se pierde, los móviles no podrán actualizar la app sin desinstalarla, y entrar con Google dejará de funcionar. Por eso se documenta dónde guardar una copia.

### Entrar con Google en Android

- La forma del PC (abrir el navegador y esperar la respuesta en `127.0.0.1`) **está bloqueada por Google en Android**, y las direcciones propias de app (`bulky://`) también están restringidas para apps nuevas. Ver [la guía de migración del flujo loopback](https://developers.google.com/identity/protocols/oauth2/resources/loopback-migration) y [el anuncio sobre las direcciones propias](https://developers.googleblog.com/en/improving-user-safety-in-oauth-flows-through-new-oauth-custom-uri-scheme-restrictions/).
- Se usa **la entrada nativa de Google en Android** (Google Identity Services): sale la ventana de Google del propio móvil para elegir la cuenta y dar permiso.
  - Se piden los mismos permisos: correo y `drive.appdata`.
  - Devuelve un token de acceso.
  - Cuando caduca (cada hora), se pide otro sin molestar al usuario, porque el permiso ya está dado.
- Hace falta un **cliente de Google de tipo Android** en el mismo proyecto de Google Cloud, con el identificador `app.bulksort.mobile` y la huella SHA-1 de la clave de firma. Lo crea el dueño siguiendo una guía nueva en `docs/google-cloud.md`. El cliente de escritorio sigue igual.
- En Android **no se usa el llavero** (el crate `keyring` no tiene soporte para Android). El permiso lo recuerda Google en el móvil; la app solo guarda el correo, como ya hace.
- Las llamadas a Drive se siguen haciendo desde Rust (`drive_find`, `drive_read`…). Solo cambia de dónde sale el token de acceso: en el PC, del token de renovación guardado; en Android, de la entrada nativa.
- **«Salir» solo desconecta este aparato** (decisión mía). Olvida la sesión y el correo aquí, pero no le quita el permiso a Bulky en tu cuenta de Google.
  - Motivo: el PC y el móvil son la misma app para Google, así que quitar el permiso desde uno desconectaría también el otro.
  - **Esto cambia el PC:** hoy su «Salir» le quita el permiso a Bulky (`google_sign_out` revoca el token); pasa a solo olvidar la sesión en ese PC.
  - Para quitarle el permiso a Bulky en todos los aparatos sigue el camino de siempre, `myaccount.google.com/permissions`. Ajustes y la página de privacidad lo explican en una línea.

### Sincronización en el móvil

- Las mismas reglas y la misma pantalla de carga que en el PC (`src/core/sync/`). No se duplica nada.
- **Cuándo sincroniza:**
  - al abrir la app;
  - al volver a la app (Android la reanuda);
  - 5 s después de un cambio;
  - al salir de la app (pasar a segundo plano), intentando subir lo pendiente.

  En Android no hay «cerrar la ventana», así que el aviso de cierre del PC se sustituye por el paso a segundo plano.
- **Sin cobertura:** la app funciona normal, la nube marca «Cambios sin subir» y sube en cuanto vuelve la conexión, como ya hace el PC.

### Datos en el móvil

- Los datos viven en el almacenamiento de la app (IndexedDB del WebView de Android, como en el PC). Android no lo borra al actualizar la app; solo al desinstalarla o al borrar sus datos a mano.
- **Fotos de las cartas: se bajan la primera vez que se abre la app** (decisión mía), en vez de ir dentro del `.apk`.
  - Se usa el paquete que ya prepara el workflow «Publicar versión» (trabajo `fotos`): `cards-pack.zip` con la carpeta `cards/` y `data/local-images.json`, y `cards-pack.json` con versión, número de fotos, tamaño y huella sha256. Dirección fija: `https://github.com/<repo>/releases/latest/download/cards-pack.zip`.
  - Motivos:
    - el `.apk` pesa unos 20 MB en vez de 150;
    - las fotos de expansiones nuevas llegan sin reinstalar la app;
    - actualizar la app no vuelve a bajar las fotos si el paquete no ha cambiado (se compara la huella).
  - La primera apertura necesita conexión (unos 131 MB; mejor con wifi) y enseña el progreso. Mientras no estén, la app funciona y las cartas salen sin foto. Si se corta, se sigue después, sin empezar de cero si se puede.
  - Las fotos se guardan en el almacenamiento propio de la app, que Android no borra al actualizarla.

### Funciones que hoy son de escritorio

| Función | En Android |
|---|---|
| Precios de Cardmarket y noticias | Igual que en el PC (las descarga Rust). |
| Abrir enlaces (GitHub, Cardmarket…) | Se abren con el navegador del móvil, con el plugin `opener` de Tauri. |
| Copia de seguridad: guardar y restaurar | Elegir dónde guardar o qué archivo abrir con el selector de archivos de Android. Si guardar no se puede hacer así, se comparte el archivo («Compartir» de Android). |
| Buscar actualizaciones | Mira las versiones de GitHub igual que el PC. Si hay una nueva, abre la página para descargar el `.apk`. |
| Exportar mazos o listas a archivo (`save_file`) | Igual que la copia de seguridad. |

### Publicar

- El workflow «Publicar versión» añade un trabajo de Android que compila el `.apk` firmado y lo sube a la misma versión de GitHub que los instaladores de PC.
- La página de descargas de la web (`web/index.html`) añade el botón «Descargar para Android».
- Instalarlo pide permitir «instalar apps de fuentes desconocidas»; la web lo explica en una línea.

### Versión

- **0.5.0**, con su entrada en Novedades.

## Lo que decide quien lo construya

- Cómo se organiza la entrada nativa de Google: un plugin de Tauri propio (Kotlin) o uno existente, si cubre pedir `drive.appdata` y devolver el token de acceso (`AuthorizationClient`). Iniciar sesión solo con Credential Manager no basta: hace falta el permiso de Drive.
- La versión mínima de Android.
- El botón «atrás» de Android: cierra ventanas y vuelve a la pantalla anterior antes de salir de la app.
- Márgenes de la barra de estado y la barra de gestos (ya se usa `env(safe-area-inset-*)`).
- Cómo separar el código por plataforma (`#[cfg(target_os = "android")]` en Rust, y en TypeScript una comprobación de plataforma).

## Cómo se prueba

- Las pruebas que ya existen (Vitest y `cargo test`) siguen pasando.
- Pruebas nuevas para lo que cambie de lógica: sincronizar al pasar a segundo plano y la elección del token por plataforma.
- En un móvil de verdad, con el `.apk` firmado:
  1. Instalar, ver que se bajan las fotos con su progreso, entrar con Google y ver que la colección del PC aparece.
  2. Modo avión: ver y editar todo; la nube marca «Cambios sin subir».
  3. Quitar el modo avión: se sube solo y el PC lo ve al abrir.
  4. Cambiar algo en el PC y en el móvil sin conexión: sale el aviso de conflicto, y la versión descartada aparece en «Versiones anteriores».
  5. Cerrar la app a lo bruto (quitarla de recientes) con cambios: al volver no se ha perdido nada.
  6. Actualizar a un `.apk` más nuevo: los datos, la sesión y las fotos siguen, sin volver a bajarlas.
7. «Salir» en el móvil: el PC sigue conectado y sincronizando.
