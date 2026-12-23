# BitRevs

> **BitRevs has no personality, you personalize BitRevs.**

BitRevs es una web personal para puntuar y reseñar **música** (álbumes y cada canción), **películas** y **series**.
No es una página fija: cada persona tiene un BitRevs distinto, con sus colores, su forma de calcular notas,
lo que ve en cada tarjeta y el orden de su Inicio. Por eso casi todo es configurable en **Ajustes**.

- **En producción:** https://bitrevs.com (Firebase Hosting, rama `main`)
- **Repositorio:** `marcbalastegui/bit-revs` (antes `ITB2526-MarcBalastegui/bit-revs`, que redirige)
- **Autor:** Marc Balastegui
- **Idioma:** toda la interfaz, los comentarios del código y los mensajes de commit van en **español**.

---

## Índice

1. [Para quien lee esto (incluido otro Claude)](#1-para-quien-lee-esto-incluido-otro-claude)
2. [Qué hace BitRevs](#2-qué-hace-bitrevs)
3. [Tecnología](#3-tecnología)
4. [Estructura del proyecto](#4-estructura-del-proyecto)
5. [Cómo se carga una página](#5-cómo-se-carga-una-página)
6. [Datos (Firestore)](#6-datos-firestore)
7. [Ajustes (`brSettings`)](#7-ajustes-brsettings)
8. [Lógica de puntuación y rankings](#8-lógica-de-puntuación-y-rankings)
9. [Integraciones](#9-integraciones)
10. [Convenciones de código](#10-convenciones-de-código)
11. [Desarrollo local y pruebas](#11-desarrollo-local-y-pruebas)
12. [Despliegue y flujo de trabajo](#12-despliegue-y-flujo-de-trabajo)
13. [Límites y problemas conocidos](#13-límites-y-problemas-conocidos)
14. [Fase social: compartir, comparar y borrar cuenta](#14-fase-social-compartir-comparar-y-borrar-cuenta)
15. [Hoja de ruta](#15-hoja-de-ruta)

---

## 1. Para quien lee esto (incluido otro Claude)

Esta sección resume lo que hay que saber antes de tocar nada.

- **El lema manda.** Antes de dejar algo fijo en el código, pregúntate si podría ser una opción de Ajustes.
  Las opciones nuevas van **apagadas o neutras por defecto**, y si se puede, con **vista previa** al momento
  (como las paletas de color o Ajustes → Tarjetas).
- **Sin build, sin frameworks, sin módulos.** Es HTML + CSS + JavaScript "vanilla". Los scripts son globales
  y dependen del **orden de carga** (sección 5). No introduzcas `import`/`export`, npm ni bundlers.
- **Marc hace los commits y los push él mismo** desde VS Code. No hagas push. Después de **cada** cambio de código,
  dale el **mensaje de commit listo para copiar**: *conventional commits* en castellano, como los últimos del repo
  (`feat(home): ...`, `fix(header): ...`, `style(ui): ...`).
- **Hay dos Claude trabajando en BitRevs**: *Kernel* (la cuenta original) y *Shell* (la cuenta nueva). Ninguno recuerda
  lo que hace el otro. Se coordinan en la nota `Kernel y Shell` del vault de Obsidian de Marc: antes de tocar código,
  léela; al terminar, deja una entrada con lo que has cambiado. Y trabaja siempre sobre la carpeta actual,
  nunca sobre una copia vieja, o borrarás el trabajo del otro.
- **No rompas datos existentes.** Los documentos de Firestore son del usuario real. Cualquier cambio de formato
  necesita ser compatible hacia atrás (leer el campo viejo si el nuevo no existe).
- **Escapa siempre** el texto del usuario al meterlo en HTML con `esc()` (sección 10).
- **Respeta los finales de línea.** El repo mezcla archivos CRLF y LF. Al editar, conserva los que tenga cada archivo
  para que el diff solo muestre cambios reales.
- **Pendientes vivos:** `PENDIENTES.md` en la raíz tiene lo hecho, lo pendiente, las ideas y el plan de la fase social.
  Léelo junto a este README.

---

## 2. Qué hace BitRevs

| Página | Para qué |
|---|---|
| `index.html` | Redirige a la página de inicio elegida en Ajustes (por defecto `home.html`). |
| `auth.html` | Inicio de sesión / registro (Firebase Auth): email y contraseña, enlace por correo sin contraseña y contraseña olvidada. |
| `home.html` | Inicio: muro de portadas animado, estadísticas, consejos "¿Sabías que...?", últimas añadidas, mejores reviews, tus artículos (los 3 últimos publicados; no sale si no hay), línea de tiempo (una fila arrastrable), revisitar reviews antiguas (según tu última escucha en Spotify), pendientes de reseñar (lo que más escuchas y no tienes), artistas, directores, y géneros y países como tarjetas con mosaico. Secciones ordenables y ocultables. |
| `music.html` | Cuadrícula de álbumes, singles y EPs. Filtros, orden (también por minutos y reproducciones de Spotify), vista normal / mini. Añadir álbum, con sugerencias de Spotify. |
| `album.html?id=` | Detalle del álbum: canciones con nota (y reproducciones de Spotify), "Cuándo lo escuchas" (stats.fm, por hora y día), estrella de favorita, interludios, reviews por canción, créditos, factores personalizados, historial de cambios de nota, la canción más escuchada infravalorada y cuántas escuchas tenía al puntuarlo. |
| `artist.html?name=` | Página de artista: foto, banner, mejores/peores canciones y álbumes, tarjeta "En Spotify". |
| `genre.html?g=` | Género musical. |
| `compare.html`, `compare-artists.html` | Comparar álbumes o artistas. |
| `movies.html` | Películas: filtros (género, país, años), orden, orden manual arrastrando entre notas iguales. |
| `series.html` | Series. |
| `media-detail.html?type=movies\|series&id=` | Detalle de película o serie. |
| `director.html?name=`, `movie-genre.html?g=`, `country.html?country=` | Agrupaciones de películas. |
| `collections.html` | Colecciones mixtas (álbumes, películas, series, artistas). `?id=` abre una. |
| `friends.html` | Amigos (botón con personas en la cabecera, con el número de solicitudes): buscar por @usuario, solicitudes recibidas y enviadas, tus amigos. `?add=usuario` lo busca al entrar. |
| `articles.html` | Artículos (diario personal): el último publicado en grande y el resto en rejilla. Pestañas Publicados / Borradores (`?tab=drafts`). |
| `article.html` | Un artículo: `?id=` para leerlo, `&edit=1` para editarlo, `?new=1` para escribir uno. Editor por bloques (ver sección 9). |
| `lists.html` | Listas ordenadas de álbumes o canciones (`?id=` abre una). Una lista marcada como **Top** sube sus elementos en los rankings. |
| `top.html` | Top 100 de canciones (y peores), con histórico diario guardado en este navegador, y pestaña "Más escuchado" (Spotify). |
| `wrapped.html` | Resumen tipo "Wrapped". Filtros por tipo (Todo / Música / Películas / Series), año y mes, que van en la URL (`?year=2025&month=03&type=movies`). Con stats.fm (o el historial de Spotify): "Tus escuchas" (reproducciones, horas, artistas, álbumes y canciones del periodo), "Lo que dices vs lo que escuchas" (nota frente a reproducciones) y "Lo que más pones vs lo que mejor puntúas", también por año y por mes. En las barras de distribución de notas, top 3 al pasar el ratón y lista completa al hacer clic. |
| `profile.html` | Perfil: avatar, banner, bio, filas de lo mejor. Personalizable (fondo, fuentes, bloques y pestaña del navegador): `profile-style.js` lo aplica, `profile-canvas.js` es el lienzo libre y `profile-editor.js`, el panel. |
| `about.html` | Sobre BitRevs: lema, qué es, quién la hace y créditos (incluida la frase obligatoria de TMDB). Pública: no pide iniciar sesión. Se abre desde el menú del avatar. |
| `settings.html` | Ajustes (sección 7). Incluye backup, CSV, optimizar imágenes, importar desde Letterboxd e importar el historial de Spotify. |
| `migrate.html` | Herramienta antigua para subir datos locales (IndexedDB) a Firebase. |

Las cabeceras de todas las páginas son iguales: el logo, el menú y el menú del avatar (Perfil / Ajustes)
los pinta `js/core/header.js`. Junto al avatar hay dos botones que pinta `bitrevs-ui.js`:

- **Spotify**, con un menú: "Importar historial" y "Conectar / Desconectar cuenta".
- **Letterboxd** (tres círculos de colores): se ve en gris si no has importado en los últimos días (Ajustes → Datos).

Solo puede haber un menú de la cabecera abierto a la vez.

---

## 3. Tecnología

- **Frontend:** HTML, CSS y JavaScript sin frameworks. Fuente **Inter** (y Playfair Display en Wrapped).
- **Backend:** **Firebase** (SDK *compat* v9.23 desde el CDN de gstatic):
  - **Auth:** email y contraseña, o **enlace por correo** (`sendSignInLinkToEmail`, vuelve a `auth.html`; el correo se
    guarda en `localStorage` `br_emailForSignIn` y, si abres el enlace en otro navegador, se pide). Necesita activar
    "Vínculo de correo electrónico (acceso sin contraseña)" en Firebase → Authentication → Método de acceso.
    "¿Has olvidado la contraseña?" usa `sendPasswordResetEmail`. Correos en español (`languageCode = 'es'`).
    Para no pintar una página vacía antes de saber si hay sesión, `settings.js` (en el `<head>`) manda a `auth.html`
    si falta la marca `br_signed_in` de `localStorage`, que ponen `auth-guard.js` y `auth.js` y se quita al cerrar sesión.
  - **Firestore:** todos los datos del usuario.
  - **Cloud Storage** (`bitrevs.firebasestorage.app`, US-EAST1): portadas, fotos, banners e imágenes de artículos.
    `saveItemToDB` las sube solas al guardar y el campo (`coverBase64`, `photo`…) se queda con la URL (ver sección 7).
  - Proyecto `bitrevs`, plan **Blaze** (pago por uso con las cuotas gratis de Spark; presupuesto con aviso a 1 €). La configuración pública está en `js/core/firebase-config.js`
    (la `apiKey` de Firebase web es pública por diseño; la seguridad está en las reglas de Firestore).
- **Hosting:** Firebase Hosting con el dominio `bitrevs.com` (DNS en Cloudflare). Estático, sin servidor. GitHub Pages
  se apagó el 8 dic 2026.
- **APIs externas:**
  - **Spotify Web API** (PKCE, sin servidor) para sugerencias al añadir álbumes.
  - **Historial ampliado de Spotify** (archivos que exporta Spotify, sin API) para reproducciones y minutos.
  - **TMDB** (opcional, con clave del usuario) para completar películas importadas de Letterboxd.
  - `flagcdn.com` para banderas de países.

---

## 4. Estructura del proyecto

```
bit-revs/
├── *.html                 Una página por archivo, todas en la raíz
├── assets/favicon.png
├── css/
│   ├── style.css          Global: variables de color (claro/oscuro), cabecera, tarjetas, modales,
│   │                      mini-cuadrícula, tarjetas personalizables, aviso de error de Firebase, móvil
│   └── pages/*.css        Un archivo por página (se carga después de style.css)
├── js/
│   ├── core/              Compartido por todas las páginas
│   │   ├── settings.js         brSettings: ajustes del usuario + tema (se carga en <head>)
│   │   ├── header.js           Logo, menú, menú del avatar (justo después de </header>)
│   │   ├── firebase-config.js  initializeApp → brAuth, brDB
│   │   ├── auth-guard.js       Sin sesión → auth.html
│   │   ├── bitrevs-ui.js       Diálogos, filas deslizables, vista normal/mini, buscador, botón Spotify
│   │   └── db.js               Acceso a Firestore + utilidades (notas, colores, escapado, imágenes...)
│   ├── pages/*.js         Lógica de cada página (+ letterboxd-import.js, usado por Ajustes)
│   ├── spotify/
│       ├── spotify-auth.js     Login PKCE, tokens en localStorage
│       ├── spotify-api.js      Guardados, recientes, búsqueda, canciones de un álbum
│       └── history-import.js   Importar el historial ampliado (.zip o .json), usado por Ajustes
│   └── statsfm/
│       └── statsfm-sync.js     Sincronizar a mano con stats.fm (se carga al pulsar el botón)
├── .github/workflows/
│   ├── firebase-hosting-merge.yml  Publica en bitrevs.com (Firebase Hosting) en cada push a main
│   ├── firebase-hosting-pull-request.yml  Vista previa de Firebase en cada pull request
├── firebase.json / .firebaserc   Configuración de Firebase Hosting (qué se publica, caché, URLs sin .html)
├── scripts/stamp-version.sh      Pone la versión del commit en los ?v=dev (solo en GitHub Actions)
├── PENDIENTES.md          Estado del proyecto, ideas y plan
└── README.md
```

---

## 5. Cómo se carga una página

El orden importa porque todo es global:

```html
<head>
    <link rel="stylesheet" href="css/style.css">
    <link rel="stylesheet" href="css/pages/<página>.css">
    <script src="js/core/settings.js"></script>          <!-- 1. aplica el tema antes de pintar -->
</head>
<body>
<header>
    <div class="header-right"> ...botones propios + avatar #global-header-avatar... </div>
</header>
<script src="js/core/header.js"></script>               <!-- 2. logo + menú -->

<main> ... </main>

<script src="https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore-compat.js"></script>
<script src="js/core/firebase-config.js"></script>      <!-- 3. brAuth, brDB -->
<script src="js/core/auth-guard.js"></script>           <!-- 4. -->
<script src="js/core/bitrevs-ui.js"></script>           <!-- 5. -->
<script src="js/core/db.js"></script>                   <!-- 6. -->
<script src="js/pages/<página>.js"></script>            <!-- 7. -->
</body>
```

- `db.js`, al cargar el DOM, trae los ajustes de la nube (`brSettings.syncFromCloud()`) y pinta el avatar de la cabecera.
- Para añadir una sección al menú solo se toca `header.js` (`REVIEW_LINKS`, `MAIN_LINKS`, `SECTION_BY_PAGE`).
- Los importadores (`letterboxd-import.js`, `history-import.js`) solo se cargan en `settings.html`. Desde otras páginas,
  los botones de la cabecera llevan a Ajustes (por ejemplo `settings.html?spotify=import`).
- Todos los `<script>` y `<link>` propios llevan `?v=dev` (por ejemplo `js/core/db.js?v=dev`). Al publicar, el workflow
  de GitHub Actions lo cambia por el commit (`?v=a1b2c3d4`), así el navegador baja los archivos nuevos en vez de usar
  los de caché. **Al añadir un script o una hoja de estilos nueva, ponle también `?v=dev`.**

---

## 6. Datos (Firestore)

Todo vive bajo el usuario: `users/{uid}/{colección}/{docId}`. Las funciones genéricas están en `db.js`:

```js
await saveItemToDB(store, item)      // crea id si no tiene (contador en _meta/counters)
await getAllItemsFromDB(store)       // toda la colección (ojo: 1 lectura por documento)
await getItemByIdFromDB(store, id)
await deleteItemFromDB(store, id)
userCol(store)                       // referencia directa a users/{uid}/{store}
```

`saveItemToDB` quita los `undefined` (Firestore los rechaza). Si una lectura falla por permisos o cupo,
`brReportDbError` muestra un aviso arriba de la página en vez de dejar listas vacías.

| Colección | Id del documento | Campos principales |
|---|---|---|
| `albums` | `id` numérico | `title`, `artist`, `featuredArtists[]`, `year`, `type` (`''` álbum, `Deluxe`, `EP`, `Single`), `genres[]`, `rating` (calculada), `reviewDate` (YYYY-MM-DD), `coverBase64`, `favorite`, `spotifyId`, `factors` `{ [idFactor]: 0-10 \| null }`, `ratingHistory[]` (cambios de nota con fecha; de ahí sale "1st / 2nd listen"), `spotifyStats` y `statsfm` (ver sección 9), `tracks[]` |
| ↳ `tracks[]` | (dentro del álbum) | `title`, `rating`, `favorite` (estrella), `isInterlude` (no cuenta), `review`, `artist`, `credits`, `plays` y `msPlayed` (Spotify) |
| `movies` | `id` (`Date.now()`) | `title`, `year`, `rating` (string "8.5"), `director`, `genre` ("Drama, Thriller"), `country` (nombre en español), `duration` (min), `watchDate`, `reviewDate`, `review`, `actors`, `coverBase64`, `manualRank`. Si viene de Letterboxd: `source: 'letterboxd'`, `letterboxdUrl`, `tmdbId` |
| `series` | `id` | `title`, `year`, `rating`, `creator`, `genre`, `duration` (min/ep), `seasons`, `favSeason`, `startDate`, `endDate`, `quote`, `review`, `coverBase64` |
| `lists` | `id` | `name`, `description`, `genre`, `itemType`, `isTop`, `items[]` (álbum: `{ id }`; canción: `{ type: 'track', albumId, trackTitle, trackRating }`) |
| `collections` | `id` | `name`, `banner`, `items[]` (álbumes, películas, series, artistas) |
| `articles` | `id` | `title`, `subtitle`, `status` (`draft` / `published`), `createdAt`, `updatedAt`, `publishedAt`, `coverImageId`, `coverThumb` (miniatura de 480 px para la lista), `coverStyle` (`card` en tarjeta o `full` a pantalla completa fundida con el fondo), `blocks[]` |
| `articleImages` | `id` | `articleId`, `data` (imagen a 1600 px). Cada imagen en su documento, por el límite de 1 MB |
| `artists` | nombre del artista (con `/` → `\|`) | `name`, `photo`, `banner` |
| `directors` | `id` | `name`, `photo` |
| `userProfile` | `config` | `userName`, `bio`, `avatarData`, `bannerData` |
| `userProfile` | `settings` | los ajustes (sección 7) |
| `activity` | `{tipo}-{id}` (`album-12`, `movie-…`, `series-…`, `article-…`) | `type`, `refId`, `title`, `sub`, `cover` (solo URL `https://`), `rating`, `isNew`, `at` (ISO). Lo que ven tus amigos en su feed; ver sección 9 |
| `_meta` | `counters` | último id usado por colección |

Fuera de `users/{uid}` (las pueden leer otros usuarios con sesión; ver `firestore.rules`):

| Colección | Id | Campos |
|---|---|---|
| `usernames` | el @usuario | `uid`, `createdAt`. Reserva el nombre: no se puede repetir |
| `friendRequests` | `{de}_{para}` | `from`, `to`, `createdAt`. Solicitud pendiente: se borra al aceptar, rechazar o cancelar |
| `friendships` | `{uidMenor}_{uidMayor}` | `users` (los dos uid ordenados), `since`. Solo se crea si había solicitud de la otra persona |
| `profiles` | uid | `uid`, `username`, `displayName`, `avatarUrl` (solo si está en Storage), `bio`, `privacy` (`friends` por defecto, `private`, `public`), `updatedAt`. Se elige en Ajustes → Perfil público (`claimUsername`, transacción que libera el anterior) y se actualiza solo al guardar el perfil (`syncPublicProfile`) |

**Imágenes:** se reducen en el navegador con `resizeImageToDataURL(fileOBlob, IMAGE_SIZES.x)` (`cover` 600, `photo` 500,
`avatar` 400, `frame` 1280, `banner` 1600) y las páginas las guardan como data URL, como siempre. Al guardar,
**`saveItemToDB` las sube a Cloud Storage** (`moveImagesToStorage` en `db.js`, campos en `IMAGE_FIELDS` más
`scenes[].image`) y el campo se queda con la URL de descarga. Por eso `coverBase64` puede ser una URL `https://` o un
data URL (si Storage falla, se queda dentro del documento). Ruta: `users/{uid}/covers/…` (portadas) o
`users/{uid}/images/…`, con nombre nuevo en cada subida y caché de un año; la imagen sustituida se borra, y borrar un
documento borra sus imágenes. Ajustes → Datos → **Pasar imágenes a Storage** migra las antiguas. Ojo: el backup en
JSON lleva las URLs, no las imágenes.

**Backup:** Ajustes → Datos exporta e importa un `.json` (formato v4) con todas las colecciones y los ajustes.
También exporta a CSV (separador `;`, coma decimal) para Excel en español.

---

## 7. Ajustes (`brSettings`)

`js/core/settings.js` define `window.brSettings`. Los ajustes se guardan en Firestore (`userProfile/settings`)
y se cachean en `localStorage` (`bitrevs_settings`) para leerlos al instante sin esperar a la red.

```js
brSettings.get('ranking.minArtistTracks')      // valor o el de por defecto
await brSettings.set('display.theme', 'dark')  // caché + nube; lanza el evento 'br-settings-changed'
await brSettings.setMany({ 'a.b': 1, 'c.d': 2 })
setting('display.palette', 'classic')          // atajo de db.js con valor de reserva
```

Grupos de `DEFAULTS`:

| Grupo | Claves |
|---|---|
| `ranking` | `trackTiebreaker` (album-rating / alphabetical / added), `trackTiebreakerDir`, `starFirst`, `useTopLists`, `mediaTiebreaker`, `includeSingles`, `includeEPs`, `minArtistTracks`, `minDirectorMovies` |
| `albumRating` | `method` (mean / median / trimmed), `factors[]` `{ id, name, weight %, scope: 'all' \| 'selected' }`, `replay` `{ enabled, weight }` (factor "Volver a escucharlo", apagado por defecto) |
| `display` | `theme` (light / dark / auto), `palette` (classic, traffic, cool, sunset, mono), `decimals` (auto / always), `rowsMax` (25 / 50) |
| `defaults` | `startPage`, `musicSort`, `musicType`, `moviesSort`, `seriesSort`, `musicView`, `moviesView`, `seriesView` |
| `cards` | `albums`, `movies`, `series`: qué se ve en cada tarjeta. Definidos en `CARD_FIELDS` (básicos encendidos, extras apagados; en álbumes hay extras de escucha y reproducciones de Spotify) |
| `home` | `sections[]` `{ id, visible }` (orden = orden en pantalla; lista en `HOME_SECTIONS`), `tips` |
| `backup` | `lastBackupAt`, `reminderDays` |
| `spotifyHistory` | `lastImportAt`, `unreviewed[]` (lo que más escuchas y no tienes), `artists[]` (primera escucha, reproducciones y minutos por artista) |
| `statsfm` | `user`, `lastSyncAt`, `artists[]` (reproducciones y minutos de tus artistas), `unreviewed[]` (lo que más escuchas y no tienes, con portada) |
| `letterboxd` | `lastImportAt`, `staleDays` (días hasta que el botón de la cabecera se apaga; 0 = nunca) |

**Añadir un ajuste nuevo:**

1. Añádelo a `DEFAULTS` en `js/core/settings.js` con su valor por defecto. `merge()` rellena el valor en los usuarios que ya tienen ajustes guardados.
2. Píntalo en `js/pages/settings.js` con los helpers `row()`, `toggleControl()`, `selectControl()`, `segmentedControl()` o `numberControl()`.
3. Léelo donde haga falta con `setting('grupo.clave', porDefecto)`.

**Tarjetas personalizables:** cada elemento de una tarjeta lleva la clase `cf-<clave>` (`cf-rating`, `cf-year`...).
`applyCardPrefs(grid, 'albums')` pone `data-hide="rating year"` en la cuadrícula y el CSS los oculta.
Los extras se generan solo si `cardOn(kind, key)` es `true`.

---

## 8. Lógica de puntuación y rankings

Todo está en `db.js`, para que todas las páginas ordenen igual.

**Nota de un álbum** (`albumRatingDetails` / `computeAlbumRating`):

- La base son las canciones que no son interludio: media, mediana o media sin la peor, según Ajustes.
- Los factores personalizados (por ejemplo "Concepto", 20 %) solo cuentan si el álbum tiene valor para ellos:
  `final = base · (100 − Σ%) / 100 + Σ(valor · %) / 100`
- Hay un factor opcional más, **"Volver a escucharlo"**, que usa `spotifyStats.replayScore` (0 a 10). Está apagado por defecto.
- La nota se guarda en el álbum al editarlo. Si cambian el método o los factores, Ajustes tiene "Recalcular todos los álbumes".

**Orden de canciones** (`compareTrackRanking`), usado en Top 100, Wrapped, artista y género:

1. Nota.
2. Estrella de favorita (solo en "mejores"; desactivable).
3. Veces que aparece en listas marcadas como Top (`computeTopBoost`; desactivable).
4. Desempate de Ajustes: nota del álbum, A-Z o fecha en que se añadió.

**Otras reglas:**

- `deduplicateTracks` quita canciones repetidas entre álbumes (normal + deluxe) por título + artista principal, y conserva la estrella si cualquiera de las copias la tiene.
- `releaseCountsInRankings` decide si cuentan los singles y EPs.
- Películas y series con la misma nota se desempatan con `compareMediaTiebreak` (A-Z, año, añadido u orden manual).

**Colores de nota:** `getColorByRating(nota)` usa la paleta elegida (`RATING_PALETTES`), con tramos
10 · 9 · 8 · 7 · 6 · 5 · 4 · 2 · 0. Formato de nota: `formatRating()`.

---

## 9. Integraciones

### Spotify (`js/spotify/`)

- Usa el flujo **Authorization Code con PKCE** en el navegador, sin servidor.
  - `CLIENT_ID` en `spotify-auth.js`.
  - `redirect_uri` = la página `music.html` del sitio actual (siempre con `.html`, aunque la dirección se vea sin él).
    Cada URL usada debe estar registrada en el dashboard de Spotify (por ejemplo `https://bitrevs.com/music.html`).
- Se conecta desde el botón de la cabecera de Música o desde Ajustes → Cuenta. `music.html?spotify=connect` abre el login.
- En el modal de añadir álbum: pestañas Guardados / Recientes, Álbumes / Sencillos y búsqueda con *debounce*.
  Al elegir uno se rellena el formulario y se descarga la portada.
- La app está en **modo desarrollo** de Spotify: solo pueden usarla las cuentas añadidas a mano en el dashboard.
  La Web API **no da número de reproducciones**; para eso está previsto importar el *historial ampliado*
  (ver Hoja de ruta).

### Historial ampliado de Spotify (`js/spotify/history-import.js`)

- Se pide en Spotify: Cuenta → Privacidad → Descargar tus datos → "Historial de streaming ampliado". Llega por correo
  y puede tardar hasta 30 días.
- Se importa desde el menú de Spotify de la cabecera o desde Ajustes. Acepta el **.zip tal cual** (tiene un lector de ZIP
  propio con `DecompressionStream`) o los `Streaming_History_Audio_*.json`, de una o varias descargas, sin contar dos
  veces las escuchas repetidas.
- Cruza cada escucha con tus álbumes por artista y título (sin "(Deluxe)", "- Remaster", "feat."...). Una reproducción
  cuenta a partir de 30 segundos, como en Spotify.
- Guarda en cada álbum `spotifyStats`:
  - `plays`, `msPlayed`, `skips`;
  - `firstPlayed`, `lastPlayed`, `byYear`, `updatedAt`;
  - `playsBeforeReview` (escuchas antes del día en que lo puntuaste);
  - `replayScore` (0 a 10: cuánto lo vuelves a poner frente a tus otros álbumes).
- Guarda `plays` y `msPlayed` en cada canción reconocida, y en Ajustes (`spotifyHistory`) los álbumes pendientes de reseñar
  y los datos por artista.
- Cada importación sustituye a la anterior: el historial ampliado siempre viene completo.
- Con los datos de Marc: 155.188 escuchas, 68.980 de más de 30 s, de septiembre de 2022 a agosto de 2026.

### stats.fm (`js/statsfm/statsfm-sync.js`)

- **Sincronización manual**: botón de stats.fm en la cabecera (menú: Sincronizar ahora, última sync, cambiar usuario)
  o Ajustes → Datos. El script se carga solo al pulsar (con el mismo `?v=` que `bitrevs-ui.js`).
- API pública, sin token y con CORS: `https://api.stats.fm/api/v1/users/{usuario}/top/{tracks|artists|albums}?range=lifetime`
  con `limit=500` (máximo) y `offset`. Hasta 10.000 canciones (20 páginas, unos 11 s). El perfil tiene que ser público.
- **Reproducciones de un álbum = suma de sus canciones** con el total de cada canción en stats.fm, emparejando por título
  (`looseTitle`, sin "(feat.)" ni "- Remaster") y artista. Así cuentan también el single o la otra edición de la misma
  canción. Una canción homónima de otro de tus álbumes del mismo artista ("Intro") no se suma.
- Guarda `album.statsfm = { plays, msPlayed, matchedTracks, replayScore, updatedAt }`, `track.sfPlays` / `track.sfMs`
  y, en Ajustes, `statsfm.artists` y `statsfm.unreviewed`. Solo escribe los álbumes que cambian.
- **stats.fm manda**: para leer reproducciones usa SIEMPRE `albumPlayStats(album)` y `trackPlayStats(album, track)`
  (`db.js`). Devuelven stats.fm si hay datos y, si no, el historial. Fechas (`firstPlayed`, `lastPlayed`), `byYear` y
  `playsBeforeReview` siguen viniendo del historial, porque stats.fm no las da en el top. `spotifyArtistStats` y
  `unreviewedAlbums()` también priorizan stats.fm.
- **Wrapped por año y por mes** (`statsfmSync.period`, sin guardar nada en la base de datos): al abrir un periodo se
  piden en directo los mismos tops con `after` / `before` (milisegundos, hora local) en vez de `range`, más
  `/streams/stats` (totales) y `/streams/stats/dates` (qué años y meses tienen escuchas, para activar sus botones).
  Las fechas a medida necesitan **stats.fm Plus**. Las reproducciones de cada álbum se cuentan igual que en la
  sincronización (suma de sus canciones, `matchAlbums`). Caché en memoria y `sessionStorage` durante 30 min.
  Si stats.fm falla, el Wrapped del año vuelve al historial de Spotify (`spotifyStats.byYear`).
- **Cuándo escuchas** (`statsfmSync.when`): `/streams/stats/dates` da escuchas por hora (`hours`, 0-23, hora local con
  `timeZone`) y por día (`weekDays`, **1 = lunes … 7 = domingo**; en el código, 0 = lunes). Por álbum:
  `/streams/albums/{id}/stats/dates`, con los ids de stats.fm sacados de tu top de álbumes (`period.albumIds`, por
  título y artista; se suman edición normal y deluxe). Franjas: madrugada 0-6, mañana 6-12, tarde 12-21, noche 21-24.
  Un álbum es "de noche" si su parte de escuchas en esa franja es la que más supera tu reparto general (y al menos
  1,4 veces). En Wrapped: tarjeta "Cuándo escuchas" y "Tu álbum de cada momento" (de tus 15 álbumes puntuados más
  escuchados, uno por franja y otro del finde, sin repetir). En la página del álbum, "Cuándo lo escuchas".

### Ver el BitRevs de otra persona (solo lectura)

- Con `?u=usuario` en perfil, álbum, artículo, Música, Películas, Series, ficha de peli o serie, Top y Wrapped
  (`VIEW_PAGES` en `db.js`). Todas las lecturas de `db.js` esperan a `viewReady()`: si puedes verlo, `BR_VIEW_UID` hace
  que `userCol()` lea de su BitRevs; si no, la página muestra `viewBlockedHtml()`. En las páginas que no lo gestionan
  solas, `db.js` pone el aviso arriba y `brFixLinks()` añade `?u=` a los enlaces (`<a href>` y `onclick="…location.href='…'"`)
  de páginas que lo admiten y desactiva los demás (artista, género, comparar…). Para navegar desde JS: `brGo(url)`.
- Todo lo que escribe pasa por `assertWritable()` y falla en ese modo; lo tuyo (ajustes, cabecera, tu perfil) usa `myCol()`.
  `body.br-readonly` oculta lo marcado con la clase `br-edit`. `viewHref(url)` conserva el `?u=` en los enlaces.
- El aviso de arriba (`viewingBarHtml()`) lleva su propio menú: Perfil, Música, Películas, Series, Top y Wrapped,
  todos con `?u=`. El menú de la cabecera siempre lleva a lo tuyo.
- Se pinta con **su** paleta y su forma de puntuar: `setting()` mira antes `BR_VIEW_SETTINGS` para `display.palette`,
  `albumRating`, `ranking` y `cards`.
- Las reglas (`firestore.rules`, `canView`) dejan leer sus álbumes, pelis, series, artistas, directores, listas,
  colecciones, imágenes de artículos, `userProfile/config` y `settings`, y solo los artículos publicados. Privacidad:
  `friends` (sus amigos), `public` (cualquiera con cuenta), `private` (nadie). Su Wrapped usa su usuario de stats.fm
  (`statsfm` y `spotifyHistory` también salen de sus ajustes).

### Feed: novedades de tus amigos

- Cada vez que guardas una nota nueva o distinta (álbum, peli o serie) o publicas un artículo, `saveItemToDB` llama a
  `recordActivity` (sin esperar) y escribe `users/{uid}/activity/{tipo}-{id}`: un documento por elemento, así que si
  cambias la nota otra vez sube arriba en vez de repetirse. Puntuar un álbum canción a canción cambia su nota muchas
  veces: durante 24 h sigue saliendo como "puntuó", no "cambió la nota". Volver a borrador o borrar el elemento borra
  su actividad.
- `ensureActivitySeeded()` (Inicio y Amigos): la primera vez apunta tus 30 últimas reviews con su fecha y tus
  artículos publicados, para que tus amigos no vean un feed vacío. Marca en `localStorage` (`br_activity_seeded_{uid}`).
- `getFriendsFeed(limit, porAmigo)` lee las amistades y, de cada amigo, su `activity` ordenada por `at`; lo junta y
  ordena. `feedItemHtml(item)` pinta cada fila (enlace con `?u=`). Se ve en Amigos → Novedades (40) y en Inicio →
  "Novedades de tus amigos" (6, se ordena u oculta en Ajustes → Inicio; sin amigos no sale).
- Reglas: `activity` está en la lista de colecciones que puede leer quien puede ver tu BitRevs (`canView`). Si un
  amigo es privado, su lectura falla y simplemente no sale.

### Artículos (`js/pages/article.js`, `js/pages/articles.js`)

- Diario personal: borradores y publicados (al publicar se guarda `publishedAt`). Menú: icono `article` tras Colecciones.
- **Bloques** (`blocks[]`): `p { html }`, `h { text }` (subtítulo), `quote { html }`, `hr`, `image { imageId, caption }`,
  `card { ref: { type: album | track | movie | series | list | collection, id, track? } }` y `embed { url }`
  (YouTube con `youtube-nocookie.com`, o Spotify: track, album, playlist, artist, episode, show).
- El texto con formato solo guarda **negrita, cursiva, enlaces http(s) y saltos de línea** (`cleanInline`, que se
  aplica al guardar y al pintar). Pegar siempre pega texto plano.
- Las **tarjetas** guardan solo la referencia: al leer se busca el elemento en tu biblioteca, así la nota es la de
  ahora. Si lo borras, sale "Este elemento ya no está en tu BitRevs".
- **Imágenes**: mientras editas van en memoria (`data`); al guardar, cada una se sube a `articleImages` y el bloque
  se queda con su `imageId`. Las que quitas se borran al guardar; borrar el artículo borra todas.

### Letterboxd + TMDB (`js/pages/letterboxd-import.js`)

- Letterboxd no tiene API pública. Se importa su exportación (Settings → Data → Export) desde Ajustes → Datos
  o desde el botón de Letterboxd de la cabecera.
- Lee `ratings.csv`, `diary.csv`, `reviews.csv` y, opcionalmente, `watched.csv`. Detecta cada archivo por sus columnas.
- Convierte las notas: estrellas × 2 (de 0,5 a 5 pasa a de 1 a 10).
- Fechas: `Watched Date` se guarda como `watchDate` y también como `reviewDate`.
- Duplicados: no toca las películas que ya existen con el mismo título y año. También compara con el título
  en español y el original de TMDB.
- Con una clave **TMDB** (v3 *API Key* o token v4) completa portada, director, géneros, país (con `Intl.DisplayNames`
  en español) y duración. La clave se guarda solo en `localStorage` (`bitrevs_tmdb_key`).

---

## 10. Convenciones de código

- **Español** en la interfaz, los comentarios, los nombres de ajustes visibles y los commits. Los nombres de funciones y variables mezclan inglés y español; sigue lo que ya haya en el archivo.
- **Escapar HTML:** `esc(texto)` para todo lo que venga del usuario o de APIs, tanto en el contenido como en los atributos entre comillas. Para parámetros de URL, `encodeParam()`.
- **Fechas** como `YYYY-MM-DD` en hora local: usa `localDateStr()` y no `toISOString()`, que se desplaza por la zona horaria. Para mostrarlas, `formatShortDate()`.
- **Estilos:**
  - Usa las variables CSS de `:root`: `--bg-primary`, `--bg-secondary`, `--bg-card`, `--bg-input`, `--text-main`, `--text-muted`, `--accent-red`, `--border-color`, `--shadow-subtle`.
  - El modo oscuro redefine esas variables en `:root[data-theme="dark"]`. Evita colores fijos si no tienen versión oscura.
  - Lo global va en `style.css`; lo de una página, en `css/pages/<página>.css`. Las reglas de móvil de una página también van en su CSS (si van en `style.css`, las pisa el CSS de la página, que se carga después).
  - En móvil el punto de corte principal es `max-width: 860px`, y hay que comprobar que nada desborde a 390 px de ancho.
- **Sin emojis ni símbolos de texto** como iconos. Usa los iconos de `style.css`: `<span class="icon icon-<nombre>"></span>`
  (SVG como máscara, toman el color del texto). Para uno nuevo, añade su `.icon-<nombre>` junto a los demás.
- **Desplegables:** `bitrevs-ui.js` da a todos los `<select>` el estilo de los menús de BitRevs (en móvil se deja la lista
  nativa). El `<select>` sigue siendo el de siempre: valor y eventos `change` funcionan igual. Para dejar uno nativo:
  `<select data-native>`.
- **Menús que se abren:** emiten el evento `br-header-menu-open` y los demás se cierran. Cualquier menú nuevo debe hacerlo.
- **Gráficas de barras con detalle:** `chartBarAttrs`, `chartBarTipHtml` y `chartItemRowHtml` (en `db.js`) añaden el top 3
  al pasar el ratón y la lista completa al hacer clic.
- **Utilidades de Spotify** en `db.js`: `normName` y `looseTitle` (normalizar para cruzar nombres), `formatPlayTime`,
  `formatPlays`, `timeAgoEs`, `spotifyArtistStats`, `albumListenLabel`.
- **Reproducciones:** nunca leas `album.spotifyStats` ni `track.plays` directamente; usa `albumPlayStats(album)` y
  `trackPlayStats(album, track)`, que dan prioridad a stats.fm.
- **Diálogos:** `brAlert(msg, título)` y `await brConfirm(msg, título)` (de `bitrevs-ui.js`), no `alert`/`confirm`.
- **Filas deslizables:** `brRenderScrollRow(contenedor, items, renderItem, { step, max })` carga más elementos al deslizar, hasta `display.rowsMax`.
- **Vista normal / mini:** `.view-toggle` con `data-grid` y `data-setting`; la mini-cuadrícula es `.album-grid.mini-grid`.
- **Almacenamiento local** solo para cosas de este navegador (cachés, preferencias pequeñas), siempre dentro de `try/catch`. Lo que tenga que seguir al usuario entre dispositivos va en Firestore.

---

## 11. Desarrollo local y pruebas

No hay que instalar nada. Sirve la carpeta con cualquier servidor estático:

```bash
python -m http.server 8765
# http://localhost:8765/home.html
```

- Firebase funciona en local (inicia sesión con tu cuenta).
- Para Spotify en local hay que registrar `http://127.0.0.1:8765/music.html` (o la URL que uses) como *redirect URI*. Spotify no acepta `localhost`, pero sí `127.0.0.1`.
- **Pruebas sin tocar datos reales:** en el desarrollo se ha usado un arnés con **Playwright**:
  - Un mock de `firebase` (auth + firestore en memoria con datos de ejemplo) sustituye al SDK del CDN.
  - Scripts que abren cada página y comprueban:
    - errores de JS, recursos 404 y redirecciones;
    - desbordes en móvil (390 px);
    - modo oscuro;
    - escapado de HTML (títulos con `<script>` y comillas).
  - Ese arnés no está en el repo; si se quiere conservar, iría en una carpeta `tests/`.

---

## 12. Despliegue y flujo de trabajo

- **Despliegue:** cada push a `main` lanza `.github/workflows/firebase-hosting-merge.yml` (GitHub Actions). No hay
  build: `scripts/stamp-version.sh` pone la versión del commit en los `?v=dev` y la carpeta se publica en Firebase
  Hosting (`bitrevs.com`). El progreso se ve en la pestaña Actions del repo.
- **Flujo:**
  1. Los cambios se hacen en la carpeta local (`D:\Marc Data\019 MarcVerse\bit-revs`).
  2. Marc revisa, hace **commit y push desde VS Code**.
  3. El workflow publica la web en uno o dos minutos. Si no ves el cambio, recarga con Ctrl+F5.
- **Mensajes de commit** en castellano con *conventional commits* y ámbito: `feat(spotify): ...`, `fix(header): ...`,
  `style(home): ...`. Un commit por cambio con sentido propio.
- **Reglas de seguridad:** están en el repo, `firestore.rules` (cada usuario solo lee y escribe `users/{su uid}/**`) y
  `storage.rules` (portadas públicas, resto solo con sesión; cada uno escribe solo en su carpeta, solo imágenes de
  menos de 3 MB). **No se publican con el push**: cuando cambien, desde la carpeta del proyecto en el PC:
  `npx firebase-tools deploy --only firestore:rules,storage`. No las edites en la consola o se perderán en el siguiente deploy.

---

## 13. Límites y problemas conocidos

- **Cuotas gratis de Firebase** (BitRevs está en Blaze: lo que pase de aquí se paga, con aviso de presupuesto a 1 €):
  50.000 lecturas, 20.000 escrituras y 20.000 borrados al día, y 1 GiB almacenado.
  - Las páginas leen colecciones enteras (`getAllItemsFromDB`): cada documento es una lectura.
  - Con muchas visitas o recargas se puede agotar el cupo diario, que se reinicia a medianoche hora del Pacífico.
- **Si la web sale vacía** ("No se encontraron álbumes"), lo más probable es el cupo diario de lecturas o unas reglas
  de Firestore caducadas. El aviso de `brReportDbError` dice cuál de los dos es. Pasó una vez en noviembre de 2026 y
  se arregló solo.
- **Imágenes en base64** dentro de los documentos: cada lectura descarga las portadas. Es otra razón para Cloud Storage.
- **`top.html`** guarda el histórico diario del Top en `localStorage`: solo existe en ese navegador.
- **Spotify en modo desarrollo:** solo funciona con cuentas añadidas a mano en el dashboard.

---

## 14. Fase social: compartir, comparar y borrar cuenta


### Cloud Functions (`functions/`)

- Carpeta `functions/` (Node 22, `firebase-functions` v6 y `firebase-admin`), con `package-lock.json` en el repo y
  `node_modules/` ignorado. Configuradas en `firebase.json` (`functions`) y fuera del hosting (`functions/**` ignorado).
- **No se publican con el push.** Desde la carpeta del proyecto: `cd functions; npm install; cd ..` (solo la primera vez
  o si cambian las dependencias) y `npx.cmd firebase-tools deploy --only functions,firestore:rules`.
- **`share`** (`us-central1`, como mucho 2 instancias, 256 MiB, 10 s): sirve `bitrevs.com/s/{id}` por el rewrite `/s/**`.
- **`deleteAccount`** (llamable con `onCall`, 1 instancia, 512 MiB, 300 s): borra una cuenta entera.

### Compartir con enlace

- Botón **Compartir** en el álbum, en la ficha de película o serie y en los artículos publicados (`brShareItem` en
  `bitrevs-ui.js`): ventana con el enlace, Copiar, Compartir… (menú del móvil) y Desactivar enlace (dos toques).
- Datos en `shares/{id}` (id de 10 caracteres): `{ uid, username, ref: 'album-12', type, refId, title, sub, cover,
  rating, review, createdAt, updatedAt }`. Solo su dueño lo lee y lo borra (`validShare` en `firestore.rules`).
- `db.js`: `createShare` (un enlace por elemento; pide @usuario), `deleteShare`, `refreshShares` (en `saveItemToDB`: el
  enlace lleva la nota de ahora; un artículo que vuelve a borrador deja de compartirse) y `deleteSharesOf` (al borrar).
- La función `share` devuelve las etiquetas `og:` (portada, "★ 9,4 · Reseña de Marc: «…»") y redirige con JS al
  elemento en el BitRevs del dueño (`?u=`). Quien no puede verlo según su privacidad solo ve la vista previa y el acceso.
- Al iniciar sesión vuelves a la página que te mandó a acceder: `auth.html?next=<ruta>` (`afterLoginUrl` en `auth.js`,
  solo acepta rutas de la propia web; también con el enlace por correo).

### Comparar con un amigo (`compare-friend.html?con=usuario`)

- Usa `?con=` y no `?u=`: con `?u=` toda la web leería del amigo.
- `loadFriendForCompare(username)` (`db.js`) lee a la vez lo suyo (`users/{uid}/…` y sus ajustes) y lo tuyo.
- Cruce de álbumes por `spotifyId` y, si no, por título (`looseTitle`) + artista (`normName`); películas y series por
  título + año. **Afinidad = 100 − 20 × diferencia media**, con un mínimo de 3 cosas en común.
- Muestra: afinidad, quién puntúa más alto, en qué coincidís y en qué chocáis, canciones de los álbumes en común, lo que
  le encanta al otro y no has puntuado, y los criterios (paleta, cálculo de la nota del álbum, factores, decimales).
- Se entra desde Amigos, desde el perfil de la otra persona y desde la barra "Estás viendo…" (enlaces con
  `data-br-keep`, que `brFixLinks` respeta).

### Vista de amigo en todas las páginas

- `VIEW_PAGES` (en `db.js` y su copia en `settings.js`) incluye también artista, listas, colecciones, artículos (solo
  publicados), género, país, director y género de películas, en solo lectura.

### Privacidad y borrar cuenta

- Ajustes → Perfil público explica qué ve cada quién con cada opción (`PRIVACY_TEXT` en `settings.js`).
- Ajustes → Cuenta → **Borrar cuenta**: pide escribir tu @usuario (o `BORRAR` si no tienes) y haber entrado hace menos de
  10 minutos (si no, te hace entrar otra vez y vuelve a `settings.html?borrar=1`). Ofrece exportar los datos antes.
- La función `deleteAccount` comprueba de nuevo las dos cosas (15 minutos en el servidor) y borra `users/{uid}/**`,
  `profiles`, `usernames`, `shares`, `friendships`, `friendRequests` (de los dos lados), Storage `users/{uid}/` y la
  cuenta de Auth. Si falla a medias, repetirla borra lo que falte.

### Otros cambios

- **Reproducciones en el álbum:** pastilla gris "▶ 130" junto a la nota (`.track-plays`, icono `icon-play`); al pasar
  el ratón, reproducciones, tiempo y fuente.
- **Hosting:** `firebase.json` ya no publica `**/*.md`, `Claude outputs/**`, `**/*-1.*` ni `functions/**`.
- **Spotify:** desde el 8 dic 2026 hay niveles **Personal** (el de BitRevs: 5 usuarios, dueño con Premium, uso no
  comercial) y **Business** (empresa registrada con verificación KYB; ya no pide 250.000 usuarios). En BitRevs solo
  necesita Spotify conectado el panel de "Nueva reseña" de Música; sin él, el álbum se añade a mano. Detalle en
  `PENDIENTES.md`.
- **Editar una canción conserva todos sus datos** (14 dic): antes se perdían las reproducciones de stats.fm y del
  historial al ponerle nota. Los interludios llevan la etiqueta junto al título y dejan hueco en la columna de la nota.

---

## 15. Hoja de ruta

El estado al día está en `PENDIENTES.md`. Resumen (14 dic 2026):

**Estado: casi terminado.** La fase social está completa (7 de 7): @usuario y privacidad, imágenes en Cloud Storage,
amigos y vista de amigo, feed, compartir con enlace, comparar con un amigo y borrar cuenta. Lo que queda es opcional.

**Decidido (7 dic 2026): dónde vive BitRevs.**

- **El BitRevs público** vive en **Firebase Hosting con dominio propio** (`bitrevs.com`). Motivo: funciona siempre y
  rápido desde cualquier sitio, con HTTPS automático, sin mantenimiento y sin abrir la red de casa a internet.
- **En Sistema Marc** (el homelab de Marc) habrá **una copia de BitRevs como proyecto de aprendizaje** (Docker,
  PostgreSQL, Keycloak...), cuando el homelab llegue a esa fase. No sustituye al público ni comparte sus datos.

**Lo que queda (opcional)**

- **Clave de TMDB en el servidor** (Cloud Function intermediaria): obligatorio antes de abrir al público.
- **Catálogo de música sin login de Spotify** para "Nueva reseña" (o el nivel Business de Spotify).
- **Carga parcial**: ahora cada página lee la colección entera.
- Código de 6 cifras por correo (el enlace por correo ya cubre lo mismo).

**Ideas apuntadas**

- **IA integrada:** preguntas sobre tus propios datos ("¿qué álbum ha cambiado más de nota?").
- **Estilos compartibles:** paleta + factores + vista que otro usuario pueda copiar.
