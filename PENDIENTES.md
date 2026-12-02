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

## Pendiente (sin la parte social)

1. **Importar el historial ampliado de Spotify** a los álbumes (minutos, reproducciones...).
   Esperando el archivo `Streaming_History_Audio_*.json` para ver el formato.
2. **Revisar por qué la web publicada no lee datos** ("No se encontraron álbumes").
   Probable: reglas de Firestore caducadas (modo prueba) o cupo diario de lecturas.

## Ideas para más adelante

- **Artículos**: posts con titular, subtítulo e imagen de cabecera, texto con formato, imágenes dentro
  y tarjetas enlazadas a tus películas, series, álbumes y listas (con portada y tu nota, que se actualiza
  sola). Ej.: "El cine japonés cambió mi vida". Encaja con el feed social; también puede existir antes
  como diario personal.
- **IA integrada** (fase social): preguntarle cosas como "¿qué álbum ha cambiado más de nota?".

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
