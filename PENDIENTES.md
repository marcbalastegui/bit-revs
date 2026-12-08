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

## Pendiente (sin la parte social)

1. **Activar el plan Blaze** en Firebase con alerta de presupuesto (lo hace Marc con su tarjeta).
2. **GitHub Pages**: decidir si se queda de copia o se apaga (`pages.yml` sigue publicando con cada push).
3. **Quitar el `.html` de las direcciones** (`bitrevs.com/artist` en vez de `artist.html`). En Firebase Hosting es
   `"cleanUrls": true` en `firebase.json`; hay que revisar los enlaces internos y el Redirect URI de Spotify
   (`music.html`), que tiene que coincidir exacto.
4. **La cabecera se descuadra según la página**: en la del artista, el botón "Comparar" va en la cabecera y empuja
   el buscador. Moverlo junto al nombre del artista, como "+ Añadir" en Música, Películas y Series.
5. **Iconos en el menú principal**: en vez de texto, icono de música, de películas, de series... y Wrapped con un icono
   que se distinga de los demás (otro color, degradado o similar).
6. **Inicio de sesión con código por correo**: que BitRevs envíe un código de identificación al email. Firebase trae
   de serie el "enlace mágico" por correo; un código de 6 cifras propio necesita Cloud Functions (plan Blaze) y un
   servicio de envío de correos.
7. **"Sobre BitRevs"**: un apartado sobre la página y su creador (en Ajustes o en el menú del avatar).
8. **API de stats.fm**: sacar las reproducciones por canción y sumarlas por álbum, para tener las dos cosas.
   Motivo: en BitRevs sale un álbum con unas 100 reproducciones, pero en stats.fm una sola canción suya pasa de 130.
   Posibles causas: el historial importado acaba en agosto de 2026 y stats.fm sigue contando hasta hoy, y stats.fm
   junta la canción aunque esté en el single, la versión deluxe o un recopilatorio, mientras que el importador
   cuenta por álbum. Antes de nada: probar si la API responde desde el navegador (CORS) y si el perfil es público.

## Decisiones tomadas

- **7 dic 2026, dónde vive BitRevs**: el BitRevs público va en **Firebase Hosting con dominio propio**.
  En Sistema Marc habrá una copia como proyecto de aprendizaje, sin sus datos, cuando el homelab llegue a esa fase.

## Ideas para más adelante

- **Artículos**: posts con titular, subtítulo e imagen de cabecera, texto con formato, imágenes dentro
  y tarjetas enlazadas a tus películas, series, álbumes y listas (con portada y tu nota, que se actualiza
  sola). Ej.: "El cine japonés cambió mi vida". Encaja con el feed social; también puede existir antes
  como diario personal.
- **IA integrada** (fase social): preguntarle cosas como "¿qué álbum ha cambiado más de nota?".
- **Hora y día de cada escucha** de Spotify: "Blonde es tu álbum de madrugada".

## Fase social (7 pasos)

1. Base: Firebase Hosting con dominio propio y publicar al hacer push (hoy lo hace GitHub Actions en GitHub Pages;
   pasará a Firebase Hosting).
2. Datos multiusuario: nombre de usuario único, portadas en Cloud Storage, carga parcial, reglas solo amigos.
3. Amigos: buscar, solicitudes, ver su BitRevs (solo lectura).
4. Compartir álbum/review con enlace y vista previa (WhatsApp).
5. Feed.
6. Comparar con un amigo (notas y también criterios: paleta, factores...).
7. Privacidad, borrar cuenta, cuota ampliada de Spotify.

Ideas con el lema en mente: ver el BitRevs de un amigo con su paleta y su forma de puntuar;
compartir "estilos" (paleta + factores + vista) que otros puedan copiar.
