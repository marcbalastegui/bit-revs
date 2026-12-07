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
- README.md con la documentación del proyecto (también en el vault: `20 Proyectos/BitRevs - README`).

## Pendiente (sin la parte social)

1. **Revisar por qué la web publicada no lee datos** ("No se encontraron álbumes").
   Probable: reglas de Firestore caducadas (modo prueba), cupo diario de lecturas o caché de GitHub Pages.
2. **Versión en los `<script>` y `<link>`** (`?v=...`) para que GitHub Pages no sirva archivos viejos.
3. **Decidir dónde vive BitRevs**: Firebase (pública), dentro de Sistema Marc (homelab) o en los dos.
   Afecta al paso 1 de la fase social.

## Ideas para más adelante

- **Artículos**: posts con titular, subtítulo e imagen de cabecera, texto con formato, imágenes dentro
  y tarjetas enlazadas a tus películas, series, álbumes y listas (con portada y tu nota, que se actualiza
  sola). Ej.: "El cine japonés cambió mi vida". Encaja con el feed social; también puede existir antes
  como diario personal.
- **IA integrada** (fase social): preguntarle cosas como "¿qué álbum ha cambiado más de nota?".
- **Hora y día de cada escucha** de Spotify: "Blonde es tu álbum de madrugada".

## Fase social (7 pasos)

1. Base: arreglar lecturas, Firebase Hosting con dominio propio, publicar al hacer push.
2. Datos multiusuario: nombre de usuario único, portadas en Cloud Storage, carga parcial, reglas solo amigos.
3. Amigos: buscar, solicitudes, ver su BitRevs (solo lectura).
4. Compartir álbum/review con enlace y vista previa (WhatsApp).
5. Feed.
6. Comparar con un amigo (notas y también criterios: paleta, factores...).
7. Privacidad, borrar cuenta, cuota ampliada de Spotify.

Ideas con el lema en mente: ver el BitRevs de un amigo con su paleta y su forma de puntuar;
compartir "estilos" (paleta + factores + vista) que otros puedan copiar.
