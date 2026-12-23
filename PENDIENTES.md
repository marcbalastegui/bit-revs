# Pendientes de BitRevs

> **BitRevs has no personality, you personalize BitRevs.**
> No es una página fija: cada uno tiene un BitRevs distinto. Todo lo que pueda ser una elección
> debería serlo (con valores por defecto neutros), y cada ajuste debería enseñar al momento cómo queda.

## Hecho

- Consejos "¿Sabías que...?" en Inicio (se pueden pasar, cerrar o desactivar en Ajustes → Inicio).
- Ajustes → Tarjetas: qué se ve en cada tarjeta de álbumes, películas y series, con vista previa.
  Incluye ocultar la nota (también solo en la mini-cuadrícula) y extras apagados por defecto
  (mejor/peor canción, nº de canciones, fecha de puntuación, fecha vista, actores, temporada favorita...).
- Wrapped por año, por mes y por tipo (Todo / Música / Películas / Series), con resumen y mes más activo.
- Importar desde Letterboxd (CSV + TMDB) en Ajustes → Datos.
- Aviso visible cuando Firebase rechaza las lecturas (en vez de "No se encontraron álbumes").
- Historial ampliado de Spotify (Shell): importar el .zip o los .json; reproducciones, minutos y escuchas por álbum
  y canción. Se usa en Wrapped ("Lo que dices vs lo que escuchas"), Inicio (Pendientes de reseñar, Revisita),
  Top ("Más escuchado"), artista ("En Spotify"), álbum, orden de Música y el factor opcional "Volver a escucharlo".
- Cabecera (Shell): botón de Letterboxd y menú de Spotify (importar historial, conectar o desconectar).
- Inicio (Shell): muro de portadas animado, línea de tiempo en una fila arrastrable, géneros y países con mosaico.
- Interfaz (Shell): iconos SVG en toda la app, desplegables con estilo propio, barras de notas con top 3 y lista,
  extra de tarjeta "1st / 2nd / 3rd listen".
- Versión en los `<script>` y `<link>` (`?v=`) y publicación con GitHub Actions, para no ver archivos viejos de caché.
- La web publicada vuelve a leer los datos (el fallo de "No se encontraron álbumes" ya no pasa).
- README.md con la documentación del proyecto (también en el vault: `20 Proyectos/BitRevs - README`).
- Dominio `bitrevs.com` (Cloudflare, DNS only) y Firebase Hosting, con `.git` y carpetas ocultas fuera de la publicación.
- Publicación automática en Firebase Hosting con cada push a `main` (`firebase-hosting-merge.yml`, pone la versión del commit).
- Direcciones sin `.html` (`bitrevs.com/artist`), con el Redirect URI de Spotify siempre en `music.html`.
- GitHub Pages apagado (8 dic): sin `pages.yml`; la web solo vive en `bitrevs.com`.
- **Wrapped con stats.fm** (Kernel, 8 dic): cada año y mes pide en directo tus escuchas a stats.fm (con Plus, fechas a
  medida): tarjeta "Tus escuchas", más escuchado vs mejor puntuado y nota frente a reproducciones. Los meses sin
  reviews pero con escuchas también se pueden abrir. Sin stats.fm, sigue el historial de Spotify.
- **Cuándo escuchas** (Kernel, 8 dic): con stats.fm, escuchas por hora y por día. En Wrapped, tarjeta "Cuándo
  escuchas" (hora punta, día, reparto por franjas) y "Tu álbum de cada momento" (madrugada, mañana, tarde, noche y
  finde). En cada álbum, "Cuándo lo escuchas" con una frase ("Es tu álbum de noche: …").
- **Wrapped** (Kernel, 8 dic): título "Wrapped" con el degradado del icono, aurora sutil con grano detrás.
- **Tema claro** (Kernel, 8 dic): `--border-color` se apuntaba a sí misma y no se veía ningún borde; ahora `#e6e6eb`.
- **Entrar con enlace por correo** (Kernel, 8 dic): sin contraseña, gratis (sin Blaze). También "¿Has olvidado la
  contraseña?". Hay que activar el vínculo de correo en Firebase → Authentication → Método de acceso.
- **Blaze** activado (8 dic) con presupuesto de aviso a 1 €. Storage creado en US-EAST1 (cuota gratis).
- **Imágenes en Cloud Storage** (Kernel, 8 dic): `saveItemToDB` sube las imágenes al guardar y deja la URL; botón
  en Ajustes → Datos para pasar las antiguas. Reglas en el repo (`firestore.rules`, `storage.rules`), se publican con
  `npx firebase-tools deploy --only firestore:rules,storage`.
- **Feed: novedades de tus amigos** (Kernel, 8 dic): al puntuar o publicar se apunta en `users/{uid}/activity`;
  sale en Amigos → Novedades y en Inicio. La primera vez se apuntan tus 30 últimas reviews. Hay que publicar las
  reglas (`npx firebase-tools deploy --only firestore:rules`).
- **Amigos, paso 3 de la fase social** (Kernel, 8 dic): botón en la cabecera con solicitudes pendientes, `friends.html`
  (buscar por @usuario, enviar, aceptar, rechazar, cancelar, quitar). Ver el perfil de un amigo y sus álbumes y
  artículos en solo lectura, con su paleta. Reglas: `friendRequests`, `friendships` y lectura según la privacidad.
- **@usuario y perfil público** (Kernel, 8 dic): Ajustes → Perfil público (único, minúsculas, números, punto y _),
  privacidad (solo amigos por defecto). Colecciones `usernames` y `profiles`, con sus reglas. Sale en tu perfil.
- **Inicio: Tus artículos** (Kernel, 8 dic): los 3 últimos publicados (el último en grande). Se ordena u oculta en
  Ajustes → Inicio; sin artículos publicados no sale.
- **Artículos** (Kernel, 8 dic): diario personal con icono propio en el menú. Borradores y publicados, imagen de
  cabecera, texto con formato, subtítulos, citas, imágenes con pie, tarjetas de BitRevs (álbum, canción, película,
  serie, lista o colección, con tu nota al día) y vídeos de YouTube o Spotify. Listas y colecciones se abren con `?id=`.
- Cabecera igual en todas las páginas: "Comparar" del artista va en su banner.
- Menú principal con iconos (nombre al pasar el ratón) y Wrapped con degradado; sin el desplegable "Reviews".
- Tarjetas: brillo en el borde que sigue al ratón en vez de subir. Comparar: las cantidades se marcan como "Más" en gris.
- Comparar (álbumes y artistas): las canciones perfectas van en porcentaje ("50 %", con "4 de 8 canciones" debajo)
  y gana el porcentaje más alto, así el disco más largo no tiene ventaja (pregunta de Shell, 8 dic).
- **"Sobre BitRevs"** (Kernel, 8 dic): `about.html` (pública, sin iniciar sesión), en el menú del avatar. Lema, qué es,
  gratis, quién la hace y créditos con los logos oficiales (`assets/logos/`) de TMDB (con su frase obligatoria), Spotify,
  stats.fm y Letterboxd, más Firebase y flagcdn.
- **stats.fm** (Kernel, 8 dic): botón en la cabecera y en Ajustes → Datos para sincronizar a mano. Reproducciones de cada
  álbum = suma de sus canciones con el total de stats.fm (cuenta también el single). stats.fm manda sobre el historial
  en toda la app; fechas y años siguen saliendo del historial. También artistas y "Pendientes de reseñar".

- **Vista de amigo completa** (Shell, 8 dic): también artista, listas, colecciones, artículos (solo publicados), género,
  país, director y género de pelis, en solo lectura.
- **Compartir con enlace** (Shell, 8 dic): botón Compartir en álbumes, películas, series y artículos publicados →
  `bitrevs.com/s/…`. Vista previa (portada, nota y reseña) con la Cloud Function `share`; al abrirlo entra quien puede
  ver tu BitRevs según tu privacidad, el resto solo ve la vista previa. El enlace lleva tu nota de ahora y se puede
  desactivar. Al iniciar sesión vuelves a la página que te mandó a acceder (`?next=`).

- **Comparar con un amigo** (Shell, 8 dic): `compare-friend.html?con=usuario`, desde Amigos, su perfil o la barra
  "Estás viendo…". Afinidad (100 − 20 × diferencia media), quién puntúa más alto, coincidencias y choques, canciones,
  "le encanta y no has puntuado" y sus criterios frente a los tuyos. Cada nota, con la paleta de su dueño.

- **Reproducciones en el álbum** (Shell, 8 dic): pastilla gris "▶ 130" junto a la nota, en vez de "· 130 repr.".
  Al pasar el ratón: reproducciones, tiempo y fuente.
- **Privacidad y borrar cuenta** (Shell, 8 dic): Ajustes → Perfil público explica qué ve cada quién con cada opción;
  Ajustes → Cuenta → Borrar cuenta (pide escribir tu @usuario y haber entrado hace menos de 10 min; ofrece exportar antes).
  Lo borra todo la Cloud Function `deleteAccount`.

## Pendiente (sin la parte social)

1. **Código de 6 cifras por correo** (opcional): el enlace por correo ya está hecho; un código propio necesitaría
   Cloud Functions (plan Blaze) y un servicio de envío de correos.

## Decisiones tomadas

- **7 dic 2026, dónde vive BitRevs**: el BitRevs público va en **Firebase Hosting con dominio propio**.
  En Sistema Marc habrá una copia como proyecto de aprendizaje, sin sus datos, cuando el homelab llegue a esa fase.

## Plan de lanzamiento (Marc, 8 dic 2026)

- **Salir al público a mediados de 2027 o en 2028.**
- Cuentas de **TikTok, Instagram y YouTube** para promocionarla, y anunciarla en todos los sitios posibles.
- **Totalmente gratis.** Un **Patreon** para donaciones voluntarias. De momento, sin plan Pro.
- Antes de abrirla: **una sola clave de TMDB para todos**, desde el servidor (Cloud Function, plan Blaze), para que nadie
  tenga que crearse una clave ni la nuestra quede a la vista. TMDB es gratis mientras el propósito principal no sea
  ganar dinero; con Patreon, confirmarlo con TMDB al lanzar.

## Personalización completa del perfil (23 dic 2026)

1. ✔ Base: panel "Personaliza tu perfil" con vista previa. Acento libre, fondo (color, degradado, imagen o portada, con
   desenfoque, velo y grano), fuentes de títulos y textos, bloques que se ordenan, ocultan y renombran, y pestaña del
   navegador (icono y título). Se guarda en `userProfile/config` (`style` y `bgData`); sin `style`, el perfil no cambia.
   Lo que llega de otra persona pasa siempre por `normalizeProfileStyle()` (`js/pages/profile-style.js`).
2. ✔ **Lienzo libre** (`js/pages/profile-canvas.js`): todo se arrastra, escala, gira y superpone. Portadas, frases, lyrics (6
   líneas como mucho, por derechos de autor), escenas de tus fichas, imágenes, cajas, nombre, foto, bio, banner y los
   bloques de siempre. Encuadre y zoom de cada imagen, deshacer, y tres puntos de partida (Cuaderno, Órbita, En blanco).
   Se guarda en `style.canvas`. El móvil se coloca solo, o a mano si se retoca. El diseño clásico sigue siendo el de por defecto.
3. Pendiente: más puntos de partida, copiar el estilo de un amigo, seleccionar varios elementos a la vez.

Descartado: CSS libre (seguridad entre usuarios).

## Ideas para más adelante

- **Artículos en la fase social**: compartirlos con enlace (en el feed de tus amigos ya salen al publicarlos).
- **IA integrada** (fase social): preguntarle cosas como "¿qué álbum ha cambiado más de nota?".

## Fase social (7 pasos)

1. ✔ Base: Blaze, Firebase Hosting con `bitrevs.com` y publicar al hacer push.
2. ✔ Datos multiusuario: @usuario único, imágenes en Cloud Storage, reglas en el repo. (Falta: carga parcial.)
3. ✔ Amigos: buscar, solicitudes y ver todo su BitRevs en solo lectura (perfil, Música, álbumes, Películas, Series, Top, Wrapped y artículos).
4. ✔ Compartir álbum, película, serie o artículo con enlace y vista previa (WhatsApp).
5. ✔ Feed: novedades de tus amigos (Amigos e Inicio).
6. ✔ Comparar con un amigo: afinidad, en qué coincidís y chocáis (álbumes, canciones, películas y series), lo que le encanta y no has puntuado, y criterios (paleta, cálculo de la nota, factores).
7. ✔ Privacidad (Ajustes explica qué ve cada quién) y borrar cuenta (Cloud Function `deleteAccount`).
   Spotify (revisado el 14 dic 2026): el 8 dic Spotify cambió a niveles **Personal** (antes modo desarrollo: 5 usuarios,
   dueño con Premium, uso no comercial) y **Business** (antes cuota ampliada: ya no pide 250.000 usuarios, sí una empresa
   registrada que pase la verificación KYB). En BitRevs, lo único que necesita Spotify conectado es el panel de "Nueva
   reseña" de Música (buscar álbum, "Me gusta", recientes, portada, canciones y géneros); sin él se añade a mano.
   Para el lanzamiento: nivel Business o una fuente de catálogo sin login (Deezer, MusicBrainz...) para ese panel.
   Las escuchas, para todos: stats.fm (perfil público) y el historial exportado de Spotify.

Ideas con el lema en mente: ver el BitRevs de un amigo con su paleta y su forma de puntuar;
compartir "estilos" (paleta + factores + vista) que otros puedan copiar.
