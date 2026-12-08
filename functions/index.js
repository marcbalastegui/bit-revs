// Cloud Functions de BitRevs
//
// share: sirve bitrevs.com/s/{id} (rewrite en firebase.json). Devuelve una página con la vista previa
// (og:title, og:description, og:image) que leen WhatsApp, Telegram, Discord... y que en un navegador lleva
// enseguida al elemento en el BitRevs de quien lo compartió (?u=). Ahí deciden las reglas de siempre:
// sus amigos (o cualquiera con cuenta si es público) lo ven; el resto, solo la vista previa y "Acceder".
//
// Los datos salen de shares/{id}, que la web crea y mantiene al día (db.js, createShare / refreshShares).
// El @usuario se lee en el momento de profiles/{uid}, por si lo has cambiado después de compartir.
//
// Publicar (desde la carpeta del proyecto):  cd functions && npm install && cd ..
//                                            npx firebase-tools deploy --only functions
// Límites para no gastar: como mucho 2 instancias, 256 MiB y 10 s; las respuestas se guardan 5 min en la CDN.

const { onRequest } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');

admin.initializeApp();
setGlobalOptions({ region: 'us-central1', maxInstances: 2, memory: '256MiB', timeoutSeconds: 10 });

const SITE = 'https://bitrevs.com';
const DEFAULT_IMAGE = `${SITE}/assets/favicon.png`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ratingText = r => (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace('.', ',');

function targetOf(d, username) {
    const u = encodeURIComponent(username);
    const id = encodeURIComponent(d.refId);
    switch (d.type) {
        case 'album':   return `/album?id=${id}&u=${u}`;
        case 'movie':   return `/media-detail?type=movies&id=${id}&u=${u}`;
        case 'series':  return `/media-detail?type=series&id=${id}&u=${u}`;
        case 'article': return `/article?id=${id}&u=${u}`;
        default:        return '/';
    }
}

function page({ title, description, image, url, target, type, status }) {
    const big = image !== DEFAULT_IMAGE;
    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:site_name" content="BitRevs">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:locale" content="es_ES">
<meta name="twitter:card" content="${big ? 'summary_large_image' : 'summary'}">
<meta name="theme-color" content="#E63946">
<link rel="icon" type="image/png" href="/assets/favicon.png">
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#555;text-align:center}a{color:#E63946;font-weight:700}</style>
</head>
<body>
<p>${status === 404 ? 'Este enlace ya no existe.<br><br>' : 'Abriendo en BitRevs…<br><br>'}<a href="${esc(target)}">${status === 404 ? 'Ir a BitRevs' : 'Abrir'}</a></p>
${status === 404 ? '' : `<script>location.replace(${JSON.stringify(target)});</script>`}
</body>
</html>`;
}

exports.share = onRequest(async (req, res) => {
    const id = (req.path.match(/^\/s\/([A-Za-z0-9]{10})\/?$/) || [])[1];
    const url = `${SITE}/s/${id || ''}`;
    try {
        const snap = id ? await admin.firestore().doc(`shares/${id}`).get() : null;
        if (!snap?.exists) {
            res.status(404).set('Cache-Control', 'public, max-age=60, s-maxage=60').send(page({
                title: 'BitRevs', description: 'Este enlace ya no existe.', image: DEFAULT_IMAGE, url, target: '/', type: 'website', status: 404,
            }));
            return;
        }
        const d = snap.data();
        const prof = await admin.firestore().doc(`profiles/${d.uid}`).get().catch(() => null);
        const username = prof?.exists && prof.data().username ? prof.data().username : d.username;
        const author = prof?.exists && prof.data().displayName ? prof.data().displayName : `@${username}`;

        const title = d.sub ? `${d.title} · ${d.sub}` : d.title;
        const what = d.type === 'article' ? `Artículo de ${author}` : `Reseña de ${author}`;
        const rating = typeof d.rating === 'number' && d.rating > 0 ? `★ ${ratingText(d.rating)} · ` : '';
        const review = d.review ? `: «${d.review}»` : '';
        res.status(200).set('Cache-Control', 'public, max-age=60, s-maxage=300').send(page({
            title, description: `${rating}${what}${review}`, image: d.cover || DEFAULT_IMAGE, url,
            target: targetOf(d, username), type: d.type === 'article' ? 'article' : 'website', status: 200,
        }));
    } catch (err) {
        console.error('share', id, err);
        res.status(500).set('Cache-Control', 'no-store').send(page({
            title: 'BitRevs', description: 'Reseñas de música, películas y series.', image: DEFAULT_IMAGE, url, target: '/', type: 'website', status: 404,
        }));
    }
});
