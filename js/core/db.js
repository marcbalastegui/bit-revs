// db.js - Base de datos con Firebase Firestore

// Lee un ajuste de js/core/settings.js; si no está cargado, devuelve el valor por defecto.
function setting(path, fallback) {
    // Viendo el BitRevs de un amigo: su paleta y su forma de puntuar (no su tema ni lo demás)
    if (BR_VIEW_SETTINGS && VIEW_SETTING_KEYS.some(k => path === k || path.startsWith(k + '.'))) {
        const v = path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), BR_VIEW_SETTINGS);
        if (v !== undefined) return v;
    }
    if (window.brSettings) {
        const v = window.brSettings.get(path);
        if (v !== undefined) return v;
    }
    return fallback;
}

// ── AUTH HELPER ───────────────────────────────────────────────────────────
function waitForAuth() {
    return new Promise((resolve, reject) => {
        if (brAuth.currentUser) { resolve(brAuth.currentUser); return; }
        const unsub = brAuth.onAuthStateChanged(user => {
            unsub();
            if (user) resolve(user);
            else reject(new Error('No autenticado'));
        }, reject);
    });
}

// ── VER EL BITREVS DE OTRA PERSONA (solo lectura) ─────────────────────────
// Las páginas que lo admiten (perfil, álbum, artículo) llaman a brViewAs(@usuario) si la dirección
// lleva ?u=. Desde ahí userCol() lee del BitRevs de esa persona y cualquier escritura falla
// (assertWritable). Lo tuyo (ajustes, cabecera, tu perfil) usa siempre myCol().
let BR_VIEW_UID = null;            // uid de la persona cuyo BitRevs estás viendo, o null
let BR_VIEW_PROFILE = null;        // su perfil público (profiles/{uid})
let BR_VIEW_SETTINGS = null;       // sus ajustes, para pintar con su paleta y su forma de puntuar
const VIEW_SETTING_KEYS = ['display.palette', 'albumRating', 'ranking', 'cards', 'statsfm', 'spotifyHistory'];
let BR_VIEW_BLOCKED = null;        // si la dirección pide ver a alguien que no puedes ver: { profile, blocked }
const BR_VIEW_PARAM = new URLSearchParams(window.location.search).get('u');
// Páginas que saben mostrar el BitRevs de otra persona (con ?u=). Los enlaces a otras se desactivan.
const VIEW_PAGES = ['profile', 'album', 'article', 'music', 'movies', 'series', 'media-detail', 'top', 'wrapped',
    'artist', 'lists', 'collections', 'articles', 'genre', 'country', 'director', 'movie-genre'];   // = settings.js
const pageOf = href => (String(href).split(/[?#]/)[0].split('/').pop() || 'index').replace(/\.html$/, '').toLowerCase();

function myCol(storeName) {
    const uid = brAuth.currentUser?.uid;
    if (!uid) throw new Error('No autenticado');
    return brDB.collection('users').doc(uid).collection(storeName);
}

function userCol(storeName) {
    const uid = BR_VIEW_UID || brAuth.currentUser?.uid;
    if (!uid) throw new Error('No autenticado');
    return brDB.collection('users').doc(uid).collection(storeName);
}

function assertWritable() {
    if (BR_VIEW_UID) throw new Error('Estás viendo el BitRevs de otra persona: aquí no se puede cambiar nada.');
}

// Enlace a una página de su BitRevs conservando ?u= (o normal si es el tuyo)
function viewHref(href) {
    if (!BR_VIEW_PROFILE?.username || /[?&]u=/.test(href)) return href;
    return href + (href.includes('?') ? '&' : '?') + 'u=' + encodeURIComponent(BR_VIEW_PROFILE.username);
}

// Ir a una página: viendo a otra persona, a la suya (si existe en solo lectura) o a ningún sitio
function brGo(href) {
    if (!BR_VIEW_UID) { window.location.href = href; return; }
    if (VIEW_PAGES.includes(pageOf(href))) window.location.href = viewHref(href);
}
// La dirección a la que iría brGo(href), o '' si viendo a un amigo esa página no existe.
// Va en data-href de las tarjetas para que brA11y (bitrevs-ui.js) les ponga un enlace de verdad.
function brHref(href) {
    if (!BR_VIEW_UID) return href;
    return VIEW_PAGES.includes(pageOf(href)) ? viewHref(href) : '';
}

// Arregla los enlaces de una zona de la página para el modo "ver a otra persona":
// <a href> y onclick="window.location.href='…'" a páginas que lo admiten llevan ?u=; el resto se desactiva.
function brFixLinks(root) {
    if (!BR_VIEW_UID || !root) return;
    const internal = h => h && !/^(https?:|mailto:|#|javascript:|data:)/i.test(h);
    root.querySelectorAll('a[href]').forEach(a => {
        const h = a.getAttribute('href');
        if (!internal(h) || a.dataset.brFixed || a.hasAttribute('data-br-keep')) return;
        a.dataset.brFixed = '1';
        if (VIEW_PAGES.includes(pageOf(h))) a.setAttribute('href', viewHref(h));
        else { a.removeAttribute('href'); a.classList.add('br-no-link'); }
    });
    root.querySelectorAll('[onclick]').forEach(el => {
        const code = el.getAttribute('onclick');
        const m = code.match(/location\.href\s*=\s*'([^']+)'/);
        if (!m || el.dataset.brFixed) return;
        el.dataset.brFixed = '1';
        if (VIEW_PAGES.includes(pageOf(m[1]))) el.setAttribute('onclick', code.replace(m[1], viewHref(m[1])));
        else { el.removeAttribute('onclick'); el.classList.add('br-no-link'); }
    });
}

// Se resuelve una sola vez por página: todas las lecturas de db.js esperan a saber de quién leer
let _viewPromise = null;
function viewReady() {
    if (!BR_VIEW_PARAM) return Promise.resolve(null);
    if (!_viewPromise) _viewPromise = _brViewAs(BR_VIEW_PARAM)
        .then(v => { if (v?.blocked) BR_VIEW_BLOCKED = v; return v; })
        .catch(err => { console.error('Ver BitRevs:', err); BR_VIEW_BLOCKED = { blocked: 'missing', profile: { username: BR_VIEW_PARAM } }; return BR_VIEW_BLOCKED; });
    return _viewPromise;
}
function brViewAs(username) { return username ? _brViewAs(username) : viewReady(); }

// Si la dirección lleva ?u=usuario y no eres tú, pasa a ver su BitRevs.
// Devuelve null (es el tuyo), { profile } o { profile, blocked: 'private' | 'friends' | 'missing' }.
async function _brViewAs(username) {
    const u = normalizeUsername(username);
    if (!u) return null;
    await waitForAuth();
    const me = brAuth.currentUser.uid;
    const nameDoc = await brDB.collection('usernames').doc(u).get();
    if (!nameDoc.exists) return { blocked: 'missing', profile: { username: u } };
    const uid = nameDoc.data().uid;
    if (uid === me) return null;
    const profDoc = await brDB.collection('profiles').doc(uid).get();
    const profile = brSafe(profDoc.exists ? profDoc.data() : { uid, username: u });
    const friends = await areFriends(uid);
    if (profile.privacy === 'private' || (profile.privacy !== 'public' && !friends)) {
        return { profile, blocked: profile.privacy === 'private' ? 'private' : 'friends', friends };
    }
    BR_VIEW_UID = uid;
    BR_VIEW_PROFILE = profile;
    document.body.classList.add('br-readonly');
    try {
        const s = await userCol('userProfile').doc('settings').get();
        BR_VIEW_SETTINGS = s.exists ? brSafe(s.data()) : null;
    } catch { BR_VIEW_SETTINGS = null; }
    return { profile, friends };
}

// Enseña la página (settings.js la tapa con "Cargando…" mientras se resuelve el ?u=)
function brViewShown() { document.documentElement.classList.remove('br-view-pending'); }

// Aviso arriba de la página: "Estás viendo el BitRevs de @usuario"
function viewingBarHtml() {
    const p = BR_VIEW_PROFILE;
    if (!p) return '';
    const av = safeImg(p.avatarUrl) ? `<img src="${safeImg(p.avatarUrl)}" alt="">` : `<span class="br-viewing-initial">${esc((p.displayName || p.username || '?').charAt(0).toUpperCase())}</span>`;
    const u = encodeURIComponent(p.username);
    const here = pageOf(window.location.pathname);
    // Su menú: el de arriba de la web siempre lleva a lo tuyo
    const nav = [['profile', 'Perfil'], ['music', 'Música'], ['movies', 'Películas'], ['series', 'Series'], ['top', 'Top'],
                 ['lists', 'Listas'], ['collections', 'Colecciones'], ['articles', 'Artículos'], ['wrapped', 'Wrapped']]
        .map(([pg, label]) => `<a href="${pg}.html?u=${u}"${pg === here ? ' class="active" aria-current="page"' : ''}>${label}</a>`).join('');
    return `<div class="br-viewing">${av}<span class="br-viewing-text">Estás viendo el BitRevs de <a href="profile.html?u=${u}">${esc(p.displayName || '@' + p.username)}</a> · solo lectura</span>
        <nav class="br-viewing-nav" aria-label="Su BitRevs">${nav}<a href="compare-friend.html?con=${u}" data-br-keep class="br-viewing-compare"><span class="icon icon-swap" aria-hidden="true"></span> Comparar</a></nav></div>`;
}

// Pantalla de "no puedes verlo" para un BitRevs privado o solo para amigos
function viewBlockedHtml(view) {
    const p = view.profile || {};
    const name = esc(p.displayName || p.username || '');
    const msg = view.blocked === 'missing' ? `No existe nadie con el usuario @${esc(p.username)}.`
        : view.blocked === 'private' ? `@${esc(p.username)} tiene su BitRevs en privado.`
        : `El BitRevs de @${esc(p.username)} solo lo ven sus amigos.`;
    return `
        <div class="br-blocked">
            ${safeImg(p.avatarUrl) ? `<img src="${safeImg(p.avatarUrl)}" alt="" class="br-blocked-avatar">` : name ? `<div class="br-blocked-avatar br-blocked-initial">${name.charAt(0).toUpperCase()}</div>` : ''}
            ${name && view.blocked !== 'missing' ? `<div class="br-blocked-name">${name}</div>` : ''}
            <p>${msg}</p>
            ${view.blocked === 'friends' ? `<a class="save-btn" href="friends.html?add=${encodeURIComponent(p.username)}">Enviar solicitud de amistad</a>` : '<a class="save-btn" href="friends.html">Ir a Amigos</a>'}
        </div>`;
}

async function getNextId(storeName) {
    assertWritable();
    const uid = brAuth.currentUser?.uid;
    if (!uid) throw new Error('No autenticado');
    const counterRef = brDB.collection('users').doc(uid).collection('_meta').doc('counters');
    return brDB.runTransaction(async tx => {
        const snap = await tx.get(counterRef);
        const prev = snap.exists ? (snap.data()[storeName] || 0) : 0;
        const next = prev + 1;
        tx.set(counterRef, { [storeName]: next }, { merge: true });
        return next;
    });
}

function artistDocId(name) {
    return (name || 'unknown').replace(/\//g, '|').substring(0, 200);
}

// ── UTILIDAD: elimina undefined recursivamente (Firestore los rechaza) ────
function stripUndefined(obj) {
    if (Array.isArray(obj)) return obj.map(stripUndefined);
    if (obj !== null && typeof obj === 'object') {
        const clean = {};
        for (const [k, v] of Object.entries(obj)) {
            if (v !== undefined) clean[k] = stripUndefined(v);
        }
        return clean;
    }
    return obj;
}

// ── FUNCIONES GENÉRICAS ───────────────────────────────────────────────────
// Al cerrar sesión o borrar la cuenta: quita de este navegador todo lo de BitRevs (ajustes en caché, tokens de
// Spotify, clave de TMDB, instantáneas de Inicio...), para que la próxima cuenta que entre aquí no herede nada.
function brClearLocalData() {
    try {
        Object.keys(localStorage).filter(k => /^(bitrevs_|br_|spotify_)/.test(k)).forEach(k => localStorage.removeItem(k));
        sessionStorage.clear();
    } catch { /* sin localStorage */ }
}

// opts.quiet: no publica en el feed de tus amigos ni toca los enlaces compartidos (lo usa restaurar un backup,
// que si no llenaba el feed de "puntuó..." con todo lo restaurado)
async function saveItemToDB(storeName, item, opts = {}) {
    await waitForAuth();
    if (!(storeName === 'userProfile' && item.key === 'settings')) assertWritable();   // tus ajustes, siempre
    let docId;
    if (storeName === 'userProfile') {
        docId = item.key || 'config';
    } else if (storeName === 'artists') {
        docId = artistDocId(item.name);
    } else {
        if (!item.id) {
            item.id = await getNextId(storeName);
        }
        docId = String(item.id);
    }
    await moveImagesToStorage(storeName, docId, item);
    const ref = myCol(storeName).doc(docId);
    const seenKey = `${storeName}|${docId}`;
    const base = storeName !== 'userProfile' && _seenDocs.has(seenKey) ? JSON.parse(_seenDocs.get(seenKey)) : null;
    let prev = null, toWrite = stripUndefined(item);
    if (base) {
        // Lo leímos antes: se fusiona con lo que hay ahora en Firestore en vez de machacarlo (ver brMerge3)
        try {
            await brDB.runTransaction(async tx => {
                const snap = await tx.get(ref);
                prev = snap.exists ? snap.data() : null;
                toWrite = prev ? stripUndefined(brMerge3(base, stripUndefined(item), prev)) : stripUndefined(item);
                tx.set(ref, toWrite);
            });
        } catch (err) {
            if (err?.code !== 'unavailable') throw err;
            await ref.set(toWrite = stripUndefined(item));   // sin conexión no hay transacciones: como antes
        }
        // La página se queda con el resultado de la fusión (p. ej. las escuchas que han llegado mientras editabas)
        if (brStable(toWrite) !== brStable(item)) {
            for (const k of Object.keys(item)) delete item[k];
            Object.assign(item, structuredClone(toWrite));
        }
    } else {
        prev = ACTIVITY_TYPES[storeName] ? await ref.get().then(d => d.exists ? d.data() : null).catch(() => null) : null;
        await ref.set(toWrite);
    }
    if (storeName !== 'userProfile') _seenDocs.set(seenKey, brStable(toWrite));
    invalidateReadCache(storeName);
    if (!opts.quiet && ACTIVITY_TYPES[storeName]) recordActivity(storeName, item, prev);   // sin esperar: el feed de tus amigos
    if (!opts.quiet && SHARE_TYPES[storeName]) refreshShares(storeName, item);              // sin esperar: los enlaces, con tu nota de ahora
    return item.id;
}

// ── GUARDAR SIN PISAR (fusión a tres bandas) ──────────────────────────────
// Antes, guardar era .set() del documento entero a partir de la copia que la página leyó al abrirse. Lo que
// cambiara entretanto (escuchas de stats.fm, otra pestaña, una importación) se perdía sin avisar: así se
// borraban las escuchas al poner nota a una canción.
// Ahora se apunta cómo era cada documento al leerlo (la "base") y, al guardar, en una transacción:
//   - campo que no has tocado → lo que hay ahora en Firestore
//   - campo que solo has tocado tú → lo tuyo
//   - los dos lo habéis cambiado → lo tuyo (lo último que ha pulsado una persona)
// Las canciones se emparejan por título, así que la nota (tuya) y las escuchas (de stats.fm) se suman.
const _seenDocs = new Map();   // `${colección}|${docId}` → JSON de cómo lo leyó esta página
function brStable(v) {          // JSON con las claves ordenadas: Firestore no devuelve los campos en el mismo orden
    return JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
        ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x);
}
function rememberSeen(storeName, docs) {
    if (BR_VIEW_UID || storeName === 'userProfile') return;   // solo lo tuyo, que es lo único que guardas
    for (const d of docs) {
        if (!d) continue;
        const id = storeName === 'artists' ? artistDocId(d.name) : d.id != null ? String(d.id) : null;
        if (id) _seenDocs.set(`${storeName}|${id}`, brStable(d));
    }
}
function brMerge3(base, mine, latest) {
    const same = (a, b) => brStable(a) === brStable(b);
    const out = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(latest)])) {
        const b = base[k], m = mine[k], l = latest[k];
        let v;
        if (same(m, b))      v = l;                   // no lo has tocado
        else if (same(l, b)) v = m;                   // solo tú
        else if (k === 'tracks' && Array.isArray(b) && Array.isArray(m) && Array.isArray(l)) v = brMergeTracks(b, m, l);
        else                 v = m;                   // los dos: gana lo tuyo
        if (v !== undefined) out[k] = v;
    }
    return out;
}
function brMergeTracks(b, m, l) {
    const keysOf = arr => { const n = {}; return arr.map(t => { const k = String(t?.title ?? '').trim().toLowerCase(); n[k] = (n[k] || 0) + 1; return `${k}#${n[k]}`; }); };
    const kb = keysOf(b), km = keysOf(m), kl = keysOf(l);
    const B = new Map(kb.map((k, i) => [k, b[i]])), M = new Map(km.map((k, i) => [k, m[i]])), L = new Map(kl.map((k, i) => [k, l[i]]));
    const iChangedList = kb.join('\n') !== km.join('\n');   // has añadido, quitado, movido o renombrado canciones
    return (iChangedList ? km : kl).map(k => {
        const bt = B.get(k), mt = M.get(k), lt = L.get(k);
        if (bt && mt && lt && typeof bt === 'object' && typeof mt === 'object' && typeof lt === 'object') return brMerge3(bt, mt, lt);
        return iChangedList ? mt : lt;
    });
}

// ── CACHÉ DE LECTURAS (en memoria, mientras dura la página) ───────────────
// Antes, cada tecla del buscador de Música, Películas o Series volvía a leer la colección entera de Firestore
// (500 álbumes = 500 lecturas por tecla; la cuota gratis es de 50.000 al día para todo el proyecto).
// Ahora la primera lectura de cada colección se guarda y las siguientes salen de aquí. Se vacía en cada escritura
// de db.js (guardar, borrar, artistas, configuración, actividad) y al recargar la página.
// Cada llamada recibe su propia copia (structuredClone): si una página modifica un álbum, no afecta a las demás.
const _readCache = new Map();          // `${quién}|${colección}` → Promise con el array
const readCacheKey = store => `${BR_VIEW_UID || 'yo'}|${store}`;
function invalidateReadCache(store) {
    for (const k of [..._readCache.keys()]) if (!store || k.endsWith(`|${store}`)) _readCache.delete(k);
}

async function getAllItemsFromDB(storeName) {
    try {
        await waitForAuth();
        await viewReady();
        if (BR_VIEW_BLOCKED) return [];
        const key = readCacheKey(storeName);
        if (!_readCache.has(key)) {
            const p = userCol(storeName).get().then(snap => {
                const docs = snap.docs.map(d => d.data());
                rememberSeen(storeName, docs);
                return brSafeIfViewing(docs);
            });
            _readCache.set(key, p);
            p.catch(() => _readCache.delete(key));   // si falla, la próxima vez se vuelve a intentar
        }
        return structuredClone(await _readCache.get(key));
    } catch (err) {
        console.error(`getAllItemsFromDB(${storeName}) falló:`, err);
        brReportDbError(err);
        return [];
    }
}

async function getItemByIdFromDB(storeName, id) {
    try {
        await waitForAuth();
        await viewReady();
        if (BR_VIEW_BLOCKED && storeName !== 'userProfile') return null;
        let docId;
        if (storeName === 'artists')     docId = artistDocId(String(id));
        else if (storeName === 'userProfile') docId = String(id) || 'config';
        else                             docId = String(id);
        const doc = await userCol(storeName).doc(docId).get();
        if (doc.exists) rememberSeen(storeName, [doc.data()]);
        return doc.exists ? brSafeIfViewing(doc.data()) : null;
    } catch (err) { brReportDbError(err); return null; }
}

async function deleteItemFromDB(storeName, id) {
    assertWritable();
    try {
        await waitForAuth();
        await deleteDocImages(storeName, String(id));
        await myCol(storeName).doc(String(id)).delete();
        _seenDocs.delete(`${storeName}|${String(id)}`);
        invalidateReadCache(storeName);
        if (ACTIVITY_TYPES[storeName]) myCol('activity').doc(`${ACTIVITY_TYPES[storeName]}-${id}`).delete().catch(() => {});
        if (SHARE_TYPES[storeName]) deleteSharesOf(storeName, id);             // sus enlaces dejan de funcionar
        return true;
    } catch { return false; }
}

// ── IMÁGENES EN CLOUD STORAGE ─────────────────────────────────────────────
// Las imágenes (portadas, fotos, banners, imágenes de artículos) ya no se guardan dentro de los
// documentos en base64: al guardar, saveItemToDB las sube a Storage y el campo se queda con su URL.
// Así los documentos pesan unas 10 veces menos y el navegador guarda las imágenes en caché.
// Los campos se llaman igual que antes (coverBase64, photo…) y valen tanto para una URL como para un
// data URL: si Storage falla, la imagen se queda dentro del documento como siempre.
//   users/{uid}/covers/{colección}-{id}-{campo}-{fecha}.jpg   portadas (públicas, ver storage.rules)
//   users/{uid}/images/{colección}-{id}-{campo}-{fecha}.jpg   el resto
// Cada subida tiene nombre nuevo (caché de un año) y la imagen que sustituye se borra.
const IMAGE_FIELDS = {
    albums: ['coverBase64'], movies: ['coverBase64'], series: ['coverBase64'],
    artists: ['photo', 'banner'], directors: ['photo'], collections: ['banner'],
    userProfile: ['avatarData', 'bannerData', 'bgData'], articleImages: ['data'],
};
const COVER_STORES = ['albums', 'movies', 'series'];
const isDataImage  = v => typeof v === 'string' && v.startsWith('data:image');
const isStorageUrl = v => typeof v === 'string' && v.includes('firebasestorage.googleapis.com');

let _storagePromise = null;
function brStorage() {
    if (_storagePromise) return _storagePromise;
    _storagePromise = new Promise((resolve, reject) => {
        if (typeof firebase.storage === 'function') return resolve(firebase.storage());
        const s = document.createElement('script');
        s.src = 'https://www.gstatic.com/firebasejs/9.23.0/firebase-storage-compat.js';   // se carga al subir la primera
        s.onload  = () => typeof firebase.storage === 'function' ? resolve(firebase.storage()) : reject(new Error('Storage no cargó'));
        s.onerror = () => reject(new Error('No se pudo cargar Firebase Storage'));
        document.head.appendChild(s);
    });
    _storagePromise.catch(() => { _storagePromise = null; });
    return _storagePromise;
}

// Huecos de imagen de un documento: los campos de IMAGE_FIELDS y las imágenes de escenas (pelis y series)
function imageSlots(storeName, item) {
    if (!item) return [];
    const slots = (IMAGE_FIELDS[storeName] || []).map(f => ({ key: f, get: () => item[f], set: v => { item[f] = v; } }));
    if (Array.isArray(item.scenes)) item.scenes.forEach((sc, i) => {
        if (sc && typeof sc === 'object') slots.push({ key: `scene${i}`, get: () => sc.image, set: v => { sc.image = v; } });
    });
    // Lienzo del perfil: solo las imágenes subidas desde él. Una escena traída de una ficha es de esa ficha: no se borra
    if (storeName === 'userProfile' && Array.isArray(item.style?.canvas?.items)) item.style.canvas.items.forEach(it => {
        if (it && 'image' in it) slots.push({
            key: `cv${it.id}`,
            get: () => (isDataImage(it.image) || (isStorageUrl(it.image) && it.image.includes('userProfile-')) ? it.image : null),
            set: v => { it.image = v; },
        });
    });
    return slots;
}

async function uploadImage(path, dataUrl) {
    const storage = await brStorage();
    const ref = storage.ref(path);
    const contentType = (dataUrl.match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg';
    await ref.putString(dataUrl, 'data_url', { contentType, cacheControl: 'public, max-age=31536000, immutable' });
    return ref.getDownloadURL();
}

async function deleteStorageImage(url) {
    if (!isStorageUrl(url)) return;
    try { (await brStorage()).refFromURL(url).delete().catch(() => {}); } catch { /* ya no existe */ }
}

// Sube las imágenes nuevas (data:) del documento y pone su URL. Si sustituye a otra que ya estaba
// en Storage, borra la vieja. Solo lee el documento guardado cuando hay alguna imagen nueva.
async function moveImagesToStorage(storeName, docId, item) {
    const slots = imageSlots(storeName, item);
    if (!slots.some(s => isDataImage(s.get()))) return;
    const uid = brAuth.currentUser?.uid;
    if (!uid) return;
    let before = null;
    try { const doc = await myCol(storeName).doc(docId).get(); before = doc.exists ? doc.data() : null; } catch { /* nuevo */ }
    const folder = COVER_STORES.includes(storeName) ? 'covers' : 'images';
    const safeId = String(docId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60);
    const stamp  = Date.now().toString(36);
    for (const s of slots) {
        const v = s.get();
        if (!isDataImage(v)) continue;
        const ext = /^data:image\/png/.test(v) ? 'png' : /^data:image\/webp/.test(v) ? 'webp' : /^data:image\/gif/.test(v) ? 'gif' : /^data:image\/svg/.test(v) ? 'svg' : 'jpg';
        try {
            s.set(await uploadImage(`users/${uid}/${folder}/${storeName}-${safeId}-${s.key}-${stamp}.${ext}`, v));
        } catch (err) {
            console.warn('Storage: la imagen se queda dentro del documento', err);
        }
    }
    const now = new Set(imageSlots(storeName, item).map(s => s.get()));
    imageSlots(storeName, before).map(s => s.get()).filter(u => isStorageUrl(u) && !now.has(u)).forEach(deleteStorageImage);
}

// Al borrar un documento, también sus imágenes de Storage
async function deleteDocImages(storeName, docId) {
    if (!IMAGE_FIELDS[storeName]) return;
    try {
        const doc = await myCol(storeName).doc(docId).get();
        if (doc.exists) imageSlots(storeName, doc.data()).map(s => s.get()).filter(isStorageUrl).forEach(deleteStorageImage);
    } catch { /* nada */ }
}

// ── ÁLBUMES ───────────────────────────────────────────────────────────────
const STORE_ALBUMS = 'albums';
const saveAlbumToDB      = album => saveItemToDB(STORE_ALBUMS, album);
const getAllAlbumsFromDB  = ()    => getAllItemsFromDB(STORE_ALBUMS);
const getAlbumByIdFromDB = id    => getItemByIdFromDB(STORE_ALBUMS, id);
const deleteAlbumFromDB  = id    => deleteItemFromDB(STORE_ALBUMS, id);

// ── PERFIL ────────────────────────────────────────────────────────────────
async function getUserProfileFromDB() {
    try {
        await waitForAuth();
        const doc = await myCol('userProfile').doc('config').get();
        if (doc.exists) return doc.data();
        const user = brAuth.currentUser;
        return { key: 'config', userName: user?.email?.split('@')[0] || 'Usuario', avatarData: null, bannerData: null };
    } catch {
        return { key: 'config', userName: 'Usuario BitRevs', avatarData: null, bannerData: null };
    }
}

// Perfil (nombre, foto, banner, color) de quien estás viendo: el tuyo o el de tu amigo
async function getViewedUserProfile() {
    await viewReady();
    if (!BR_VIEW_UID) return getUserProfileFromDB();
    try {
        const doc = await userCol('userProfile').doc('config').get();
        return doc.exists ? brSafeIfViewing(doc.data()) : { key: 'config', userName: BR_VIEW_PROFILE?.displayName || BR_VIEW_PROFILE?.username || '' };
    } catch { return { key: 'config', userName: BR_VIEW_PROFILE?.displayName || '' }; }
}

async function saveUserProfileToDB(profileData) {
    assertWritable();
    await waitForAuth();
    await moveImagesToStorage('userProfile', 'config', profileData);
    await myCol('userProfile').doc('config').set(stripUndefined(profileData));
    invalidateReadCache('userProfile');
    await syncPublicProfile(profileData);
    return true;
}

// ── PERFIL PÚBLICO Y @USUARIO (fase social) ───────────────────────────────
// Fuera de users/{uid}, porque lo tienen que poder leer otros usuarios (con sesión):
//   usernames/{usuario}: { uid, createdAt }    reserva el nombre: un documento por @usuario, así no se repite
//   profiles/{uid}:      { uid, username, displayName, avatarUrl, bio, privacy, updatedAt }
// privacy: 'friends' (por defecto) | 'private' | 'public'. Las reglas (firestore.rules) comprueban que el
// usuario del perfil es tuyo en usernames y que solo hay estos campos.
const USERNAME_RE = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{3,20}$/;

function normalizeUsername(name) {
    return String(name || '').trim().toLowerCase().replace(/^@+/, '');
}
// Texto del error si el @usuario no vale, o '' si vale
function usernameProblem(name) {
    const n = normalizeUsername(name);
    if (n.length < 3)  return 'Mínimo 3 caracteres.';
    if (n.length > 20) return 'Máximo 20 caracteres.';
    if (/[^a-z0-9._]/.test(n)) return 'Solo minúsculas, números, punto y guion bajo.';
    if (!USERNAME_RE.test(n)) return 'No puede empezar ni acabar en punto, ni tener dos puntos seguidos.';
    return '';
}

async function getMyPublicProfile() {
    try {
        await waitForAuth();
        const doc = await brDB.collection('profiles').doc(brAuth.currentUser.uid).get();
        return doc.exists ? doc.data() : null;
    } catch (err) { console.warn('Perfil público:', err); return null; }
}

// true si el @usuario está libre (o ya es tuyo)
async function isUsernameAvailable(name) {
    await waitForAuth();
    const doc = await brDB.collection('usernames').doc(normalizeUsername(name)).get();
    return !doc.exists || doc.data().uid === brAuth.currentUser.uid;
}

// Campos públicos sacados de tu perfil privado (userProfile/config). La foto solo si ya está en Storage.
function publicFieldsFrom(profile) {
    return {
        displayName: String(profile?.userName || '').slice(0, 60),
        avatarUrl:   isStorageUrl(profile?.avatarData) ? profile.avatarData : null,
        bio:         String(profile?.bio || '').slice(0, 150),
    };
}

// Reserva el @usuario y libera el anterior, todo en una transacción. Lanza un Error con el motivo.
async function claimUsername(name) {
    const n = normalizeUsername(name);
    const problem = usernameProblem(n);
    if (problem) throw new Error(problem);
    await waitForAuth();
    const uid = brAuth.currentUser.uid;
    const nameRef = brDB.collection('usernames').doc(n);
    const profRef = brDB.collection('profiles').doc(uid);
    const priv = await getUserProfileFromDB();
    await brDB.runTransaction(async tx => {
        const nameSnap = await tx.get(nameRef);
        const profSnap = await tx.get(profRef);
        if (nameSnap.exists && nameSnap.data().uid !== uid) throw new Error('Ese @usuario ya lo tiene otra persona.');
        const prev = profSnap.exists ? profSnap.data() : null;
        if (prev?.username === n) return;
        if (!nameSnap.exists) tx.set(nameRef, { uid, createdAt: new Date().toISOString() });
        if (prev?.username) tx.delete(brDB.collection('usernames').doc(prev.username));
        tx.set(profRef, {
            uid, username: n, ...publicFieldsFrom(priv),
            privacy: prev?.privacy || 'friends', updatedAt: new Date().toISOString(),
        });
    });
    return n;
}

async function setProfilePrivacy(privacy) {
    if (!['friends', 'private', 'public'].includes(privacy)) return;
    await waitForAuth();
    const ref = brDB.collection('profiles').doc(brAuth.currentUser.uid);
    const doc = await ref.get();
    if (!doc.exists) throw new Error('Elige antes tu @usuario.');
    await ref.set({ ...doc.data(), privacy, updatedAt: new Date().toISOString() });
}

// Al guardar tu perfil (nombre, foto, bio), se copia a tu perfil público si ya tienes @usuario
async function syncPublicProfile(profile) {
    try {
        const ref = brDB.collection('profiles').doc(brAuth.currentUser.uid);
        const doc = await ref.get();
        if (!doc.exists) return;
        await ref.set({ ...doc.data(), ...publicFieldsFrom(profile), updatedAt: new Date().toISOString() });
    } catch (err) { console.warn('Perfil público: no se pudo actualizar', err); }
}

// ── AMIGOS ────────────────────────────────────────────────────────────────
//   friendRequests/{de}_{para}: { from, to, createdAt }   solicitud pendiente (se borra al aceptar o rechazar)
//   friendships/{uidMenor}_{uidMayor}: { users: [a, b], since }   amistad aceptada
// Las reglas (firestore.rules) solo dejan crear la amistad si la otra persona te había mandado solicitud,
// y dejan leer tu BitRevs a tus amigos si tu privacidad es "Solo amigos" (o a cualquiera con cuenta si es "Público").
const friendPairId = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
const fsCol = name => brDB.collection(name);

async function areFriends(uid) {
    try {
        const doc = await fsCol('friendships').doc(friendPairId(brAuth.currentUser.uid, uid)).get();
        return doc.exists;
    } catch { return false; }
}

// 'friends' | 'sent' | 'received' | 'none'
async function friendStatus(uid) {
    await waitForAuth();
    const me = brAuth.currentUser.uid;
    if (await areFriends(uid)) return 'friends';
    try { if ((await fsCol('friendRequests').doc(`${me}_${uid}`).get()).exists) return 'sent'; } catch { /* nada */ }
    try { if ((await fsCol('friendRequests').doc(`${uid}_${me}`).get()).exists) return 'received'; } catch { /* nada */ }
    return 'none';
}

const FRIEND_REQUESTS_PER_DAY = 20;   // igual que en firestore.rules (quotaBumped)

async function sendFriendRequest(uid) {
    await waitForAuth();
    const me = brAuth.currentUser.uid;
    if (uid === me) throw new Error('No puedes enviarte una solicitud a ti.');
    if (!(await getMyPublicProfile())) throw new Error('Elige antes tu @usuario en Ajustes → Perfil público, para que sepan quién eres.');
    if (await isBlockedByMe(uid)) throw new Error('Has bloqueado a esta persona. Desbloquéala en Amigos para poder añadirla.');
    // Si esa persona ya te la había mandado, se acepta directamente
    if ((await fsCol('friendRequests').doc(`${uid}_${me}`).get()).exists) return acceptFriendRequest(uid);
    // Contador del día (UTC, como en las reglas): va en el mismo lote que la solicitud
    const day = Math.floor(Date.now() / 86400000);
    const quotaRef = fsCol('friendQuota').doc(me);
    const q = await quotaRef.get().then(d => d.exists ? d.data() : null).catch(() => null);
    const count = q && q.day === day ? q.count + 1 : 1;
    if (count > FRIEND_REQUESTS_PER_DAY) {
        throw new Error(`Has mandado ${FRIEND_REQUESTS_PER_DAY} solicitudes hoy, que es el máximo. Mañana puedes seguir.`);
    }
    const batch = brDB.batch();
    batch.set(fsCol('friendRequests').doc(`${me}_${uid}`), { from: me, to: uid, createdAt: new Date().toISOString() });
    batch.set(quotaRef, { day, count });
    await batch.commit();
}

// ── BLOQUEOS ──────────────────────────────────────────────────────────────
// blocks/{yo}_{uid}. Al bloquear se borran la amistad y las solicitudes en los dos sentidos, en un lote.
// La otra persona no recibe aviso ni puede leer el bloqueo: si intenta mandarte solicitud, le falla como
// cualquier otro error. Las reglas le impiden mandarte solicitudes y ver tu BitRevs (canView).
async function blockUser(uid) {
    await waitForAuth();
    const me = brAuth.currentUser.uid;
    if (uid === me) return;
    const pair = fsCol('friendships').doc(friendPairId(me, uid));
    const out = fsCol('friendRequests').doc(`${me}_${uid}`);
    const inc = fsCol('friendRequests').doc(`${uid}_${me}`);
    // Solo se borra lo que existe: borrar un documento que no está lo rechazan las reglas y tumbaría el lote
    const [p, o, i] = await Promise.all([pair, out, inc].map(r => r.get().then(d => d.exists).catch(() => false)));
    const batch = brDB.batch();
    batch.set(fsCol('blocks').doc(`${me}_${uid}`), { by: me, who: uid, at: new Date().toISOString() });
    if (p) batch.delete(pair);
    if (o) batch.delete(out);
    if (i) batch.delete(inc);
    await batch.commit();
}

const BLOCK_CONFIRM_TEXT = 'No podrá mandarte solicitudes ni ver tu BitRevs, y si erais amigos dejaréis de serlo. '
    + 'No se le avisa. Puedes desbloquearla cuando quieras desde Amigos.';

async function unblockUser(uid) {
    await waitForAuth();
    await fsCol('blocks').doc(`${brAuth.currentUser.uid}_${uid}`).delete();
}

async function isBlockedByMe(uid) {
    try { return (await fsCol('blocks').doc(`${brAuth.currentUser.uid}_${uid}`).get()).exists; }
    catch { return false; }
}

// Perfiles que has bloqueado (para la sección "Bloqueados" de Amigos y para no sacarlos en la búsqueda)
async function getBlockedProfiles() {
    await waitForAuth();
    const snap = await fsCol('blocks').where('by', '==', brAuth.currentUser.uid).get();
    const rows = snap.docs.map(d => d.data()).map(b => ({ uid: b.who, at: b.at }));
    const profiles = await getProfilesByUid(rows.map(r => r.uid));
    return rows.map(r => ({ username: '', displayName: '(cuenta borrada)', ...profiles[r.uid], ...r }));
}

async function cancelFriendRequest(uid) {
    await fsCol('friendRequests').doc(`${brAuth.currentUser.uid}_${uid}`).delete();
}

async function rejectFriendRequest(uid) {
    await fsCol('friendRequests').doc(`${uid}_${brAuth.currentUser.uid}`).delete();
}

async function acceptFriendRequest(uid) {
    const me = brAuth.currentUser.uid;
    const batch = brDB.batch();
    batch.set(fsCol('friendships').doc(friendPairId(me, uid)), { users: [me, uid].sort(), since: new Date().toISOString() });
    batch.delete(fsCol('friendRequests').doc(`${uid}_${me}`));
    await batch.commit();
}

async function removeFriend(uid) {
    await fsCol('friendships').doc(friendPairId(brAuth.currentUser.uid, uid)).delete();
}

async function getProfilesByUid(uids) {
    const docs = await Promise.all([...new Set(uids)].map(uid => fsCol('profiles').doc(uid).get().catch(() => null)));
    const out = {};
    docs.forEach(d => { if (d && d.exists) out[d.id] = brSafe(d.data()); });
    return out;
}

// { friends, incoming, sent }: listas de perfiles públicos (con since / createdAt)
async function getFriendsOverview() {
    await waitForAuth();
    const me = brAuth.currentUser.uid;
    const [fr, inc, out] = await Promise.all([
        fsCol('friendships').where('users', 'array-contains', me).get(),
        fsCol('friendRequests').where('to', '==', me).get(),
        fsCol('friendRequests').where('from', '==', me).get(),
    ]);
    const friendRows = fr.docs.map(d => d.data()).map(f => ({ uid: f.users.find(u => u !== me), since: f.since }));
    const incRows = inc.docs.map(d => d.data()).map(r => ({ uid: r.from, createdAt: r.createdAt }));
    const outRows = out.docs.map(d => d.data()).map(r => ({ uid: r.to, createdAt: r.createdAt }));
    const profiles = await getProfilesByUid([...friendRows, ...incRows, ...outRows].map(r => r.uid));
    const withProfile = rows => rows.filter(r => profiles[r.uid]).map(r => ({ ...profiles[r.uid], ...r }));
    return {
        friends:  withProfile(friendRows).sort((a, b) => (a.username || '').localeCompare(b.username || '')),
        incoming: withProfile(incRows).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
        sent:     withProfile(outRows),
    };
}

// Artículos publicados de quien estás viendo (filtrados en la consulta: las reglas no dejan a otros leer borradores)
async function getPublishedArticles() {
    try {
        await waitForAuth();
        await viewReady();
        if (BR_VIEW_BLOCKED) return [];
        const snap = await userCol('articles').where('status', '==', 'published').get();
        return brSafeIfViewing(snap.docs.map(d => d.data()));
    } catch (err) { console.warn('Artículos:', err); return []; }
}

async function countIncomingRequests() {
    await waitForAuth();
    const snap = await fsCol('friendRequests').where('to', '==', brAuth.currentUser.uid).get();
    return snap.size;
}

// Buscar por @usuario (empieza por…). Devuelve hasta 10 perfiles públicos, sin ti.
async function searchProfiles(query) {
    const q = normalizeUsername(query);
    if (q.length < 2) return [];
    await waitForAuth();
    const snap = await fsCol('profiles').where('username', '>=', q).where('username', '<', q + '\uf8ff').limit(10).get();
    return snap.docs.map(d => brSafe(d.data())).filter(p => p.uid !== brAuth.currentUser.uid);
}

// ── ARTISTAS ──────────────────────────────────────────────────────────────
async function getArtistFromDB(name) {
    try {
        await waitForAuth();
        await viewReady();
        if (BR_VIEW_BLOCKED) return null;
        const doc = await userCol('artists').doc(artistDocId(name)).get();
        return doc.exists ? brSafeIfViewing(doc.data()) : null;
    } catch (err) { brReportDbError(err); return null; }
}

async function saveArtistToDB(artistData) {
    assertWritable();
    await waitForAuth();
    await moveImagesToStorage('artists', artistDocId(artistData.name), artistData);
    await myCol('artists').doc(artistDocId(artistData.name)).set(artistData);
    invalidateReadCache('artists');
    return true;
}

// ── TOP BOOST ─────────────────────────────────────────────────────────────
async function computeTopBoost() {
    try {
        const allLists = await getAllItemsFromDB('lists');
        const topLists = allLists.filter(l => l.isTop);
        const albumBoost = {}, trackBoost = {};
        topLists.forEach(list => {
            (list.items || []).forEach(item => {
                if (item.type === 'track') {
                    const key = `${item.albumId}__${(item.trackTitle || '').toLowerCase().trim()}`;
                    trackBoost[key] = (trackBoost[key] || 0) + 1;
                } else {
                    const id = item.id ?? item.albumId;
                    if (id != null) albumBoost[id] = (albumBoost[id] || 0) + 1;
                }
            });
        });
        return { albumBoost, trackBoost };
    } catch { return { albumBoost: {}, trackBoost: {} }; }
}

function getTrackBoostScore(albumId, trackTitle, albumBoost, trackBoost) {
    const key = `${albumId}__${(trackTitle || '').toLowerCase().trim()}`;
    return (albumBoost[albumId] || 0) + (trackBoost[key] || 0);
}

// ── DEDUPLICACIÓN DE CANCIONES ────────────────────────────────────────────
// Elimina canciones duplicadas entre álbumes (ej: álbum normal + deluxe).
// Clave: título + artista principal. Se queda con la primera aparición.
// Los objetos de track deben tener _mainArtist o albumArtist con el artista del álbum.
// Elimina canciones repetidas (misma canción en varios álbumes: deluxe, recopilatorios...).
// Se queda con la primera aparición, pero si cualquier copia tiene estrella, la conserva.
function deduplicateTracks(tracks) {
    const byKey  = new Map();
    const result = [];
    tracks.forEach(t => {
        const artist = (t._mainArtist || t.albumArtist || '').toLowerCase().trim();
        const key    = `${(t.title || '').toLowerCase().trim()}__${artist}`;
        const first  = byKey.get(key);
        if (first) {
            if (t.favorite && !first.favorite) first.favorite = true;
            return;
        }
        byKey.set(key, t);
        result.push(t);
    });
    return result;
}

// Orden común de canciones en todos los rankings (Top 100, Wrapped, artista, género):
//   1. nota
//   2. estrella (solo en "mejores"; se puede desactivar en Ajustes)
//   3. veces que aparece en listas marcadas como Top (boost = await computeTopBoost(); desactivable)
//   4. desempate de Ajustes: nota del álbum, A-Z o fecha en que se añadió el álbum
// opts.tiebreaker / opts.dir permiten que el Top 100 use su propio selector.
function compareTrackRanking(a, b, boost, mode = 'best', opts = {}) {
    const best = mode !== 'worst';
    const ra = parseFloat(a.rating) || 0;
    const rb = parseFloat(b.rating) || 0;
    if (ra !== rb) return best ? rb - ra : ra - rb;

    if (best && setting('ranking.starFirst', true)) {
        const favDiff = (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0);
        if (favDiff !== 0) return favDiff;
    }

    if (boost && setting('ranking.useTopLists', true)) {
        const ba = getTrackBoostScore(a.albumId, a.title, boost.albumBoost, boost.trackBoost);
        const bb = getTrackBoostScore(b.albumId, b.title, boost.albumBoost, boost.trackBoost);
        // Estar en listas Top es positivo: sube en "mejores" y baja en "peores"
        if (ba !== bb) return best ? bb - ba : ba - bb;
    }

    const tiebreaker = opts.tiebreaker || setting('ranking.trackTiebreaker', 'album-rating');
    const dir        = opts.dir        || setting('ranking.trackTiebreakerDir', 'asc');
    if (tiebreaker === 'album-rating') {
        const aa = parseFloat(a.albumRating) || 0, ab = parseFloat(b.albumRating) || 0;
        return best ? ab - aa : aa - ab;
    }
    if (tiebreaker === 'alphabetical') {
        const cmp = (a.title || '').localeCompare(b.title || '');
        return dir === 'asc' ? cmp : -cmp;
    }
    if (tiebreaker === 'added') {
        const cmp = (Number(a.albumId) || 0) - (Number(b.albumId) || 0);
        return dir === 'asc' ? cmp : -cmp;
    }
    return 0;
}

// Desempate de películas y series con la misma nota (Ajustes → Puntuaciones y orden)
function compareMediaTiebreak(a, b, tiebreaker = setting('ranking.mediaTiebreaker', 'alphabetical')) {
    if (tiebreaker === 'year-desc') return (parseInt(b.year) || 0) - (parseInt(a.year) || 0);
    if (tiebreaker === 'year-asc')  return (parseInt(a.year) || 0) - (parseInt(b.year) || 0);
    if (tiebreaker === 'added')     return (a.id || 0) - (b.id || 0);
    if (tiebreaker === 'manual') {
        const ra = a.manualRank != null ? a.manualRank : Infinity;
        const rb = b.manualRank != null ? b.manualRank : Infinity;
        if (ra !== rb) return ra - rb;
    }
    return (a.title || '').localeCompare(b.title || '');
}

// ¿Cuenta este lanzamiento en Top 100 y Wrapped? (Ajustes: incluir singles / EPs)
function releaseCountsInRankings(album) {
    if (album.type === 'Single') return setting('ranking.includeSingles', true);
    if (album.type === 'EP')     return setting('ranking.includeEPs', true);
    return true;
}

// ── NOTA DEL ÁLBUM ────────────────────────────────────────────────────────
// Base = canciones (media, mediana o media sin la peor, según Ajustes).
// Factores personalizados (Ajustes → Factores): cada uno pesa un % sobre la nota final.
//   final = base · (100 − Σ%) / 100 + Σ (valor · %) / 100
// Solo cuentan los factores que tienen valor en ese álbum. Un factor "solo algunos álbumes"
// se activa desde la página del álbum.
function albumRatingDetails(album) {
    const ratings = (album.tracks || [])
        .filter(t => !t.isInterlude && !isNaN(parseFloat(t.rating)))
        .map(t => parseFloat(t.rating));
    const method = setting('albumRating.method', 'mean');

    let base = 0;
    if (ratings.length > 0) {
        const sorted = [...ratings].sort((a, b) => a - b);
        if (method === 'median') {
            const mid = Math.floor(sorted.length / 2);
            base = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        } else if (method === 'trimmed' && sorted.length >= 3) {
            const rest = sorted.slice(1);
            base = rest.reduce((s, r) => s + r, 0) / rest.length;
        } else {
            base = ratings.reduce((s, r) => s + r, 0) / ratings.length;
        }
    }

    const values  = album.factors || {};
    const applied = [];
    (setting('albumRating.factors', []) || []).forEach(f => {
        const v = values[f.id];
        const hasValue = v !== undefined && v !== null && v !== '' && !isNaN(parseFloat(v));
        const weight = Math.max(0, Math.min(100, parseFloat(f.weight) || 0));
        if (hasValue && weight > 0) applied.push({ id: f.id, name: f.name, weight, value: parseFloat(v) });
    });
    // Factor opcional "Volver a escucharlo": cuánto lo pones comparado con tus otros álbumes
    // (0-10, lo calcula el importador del historial de Spotify). Apagado por defecto.
    const replay = albumPlayStats(album)?.replayScore;
    if (setting('albumRating.replay.enabled', false) && typeof replay === 'number') {
        const weight = Math.max(1, Math.min(50, parseFloat(setting('albumRating.replay.weight', 10)) || 10));
        applied.push({ id: 'replay', name: 'Volver a escucharlo', weight, value: replay });
    }

    let final = base;
    if (ratings.length > 0 && applied.length > 0) {
        const totalWeight = Math.min(100, applied.reduce((s, f) => s + f.weight, 0));
        const scale = totalWeight > 0 ? Math.min(1, 100 / applied.reduce((s, f) => s + f.weight, 0)) : 1;
        final = base * (100 - totalWeight) / 100
              + applied.reduce((s, f) => s + f.value * f.weight * scale, 0) / 100;
    }
    return {
        base:     parseFloat(base.toFixed(2)),
        count:    ratings.length,
        factors:  applied,
        final:    ratings.length > 0 ? parseFloat(final.toFixed(1)) : 0,
    };
}

function computeAlbumRating(album) {
    return albumRatingDetails(album).final;
}

// Estrella dorada para canciones favoritas (10/10 marcadas con estrella en el álbum)
function favStarHtml(isFavorite) {
    if (!isFavorite) return '';
    return `<span class="fav-star" title="Canción favorita"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>`;
}

// ── IMÁGENES ──────────────────────────────────────────────────────────────
// Las imágenes se guardan en base64 dentro del propio documento de Firestore, que
// tiene un límite de 1 MB. Se reducen al subirlas para que siempre quepan y para
// que las páginas que cargan todas las portadas (Inicio, Top, Wrapped...) vayan rápido.
const IMAGE_SIZES = { cover: 600, photo: 500, avatar: 400, frame: 1280, banner: 1600 };

// source: File, Blob o data URL. Devuelve un data URL JPEG con el lado mayor <= maxSize.
// Si la imagen ya es pequeña y el resultado ocupa más que el original, devuelve el original.
function resizeImageToDataURL(source, maxSize = IMAGE_SIZES.cover, quality = 0.85) {
    return new Promise((resolve, reject) => {
        const isString = typeof source === 'string';
        const src = isString ? source : URL.createObjectURL(source);
        const img = new Image();
        img.onload = () => {
            if (!isString) URL.revokeObjectURL(src);
            const scale  = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
            const width  = Math.max(1, Math.round(img.naturalWidth  * scale));
            const height = Math.max(1, Math.round(img.naturalHeight * scale));
            const canvas = document.createElement('canvas');
            canvas.width = width; canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';            // JPEG no tiene transparencia
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            const result = canvas.toDataURL('image/jpeg', quality);
            if (isString && scale === 1 && result.length >= source.length) resolve(source);
            else resolve(result);
        };
        img.onerror = () => {
            if (!isString) URL.revokeObjectURL(src);
            reject(new Error('No se pudo leer la imagen'));
        };
        img.src = src;
    });
}

// ── UTILIDADES ────────────────────────────────────────────────────────────
// Escapa texto para meterlo dentro de HTML (contenido o atributos entre comillas).
// Sin esto, un título con < o " rompía la tarjeta, y un título de Spotify con HTML
// se habría interpretado como código.
// ── DATOS DE OTRA PERSONA: LIMPIEZA AL ENTRAR (anti-XSS) ──────────────────
// Todo lo que llega de otro usuario (vista de amigo ?u=, feed, perfiles, Comparar) pasa por brSafe() al leerse.
// Así, aunque una plantilla olvide esc(), nadie puede salir de un atributo ni meter etiquetas con lo que guarda:
//   - en los textos, < > " ' ` \ se cambian por signos parecidos (‹ › “ ” ’ ˋ ∖); se ve casi igual;
//   - los ids (id, albumId, refId, ...Id) solo pueden tener letras, números, _ y -;
//   - fuera URLs javascript:, vbscript: y data: que no sean imágenes;
//   - 'html' (los párrafos de un artículo) no se toca: lo limpia cleanInline() de article.js al pintarlo.
// Lo tuyo no pasa por aquí: solo tú puedes escribirlo (reglas de Firestore).
const BR_ID_KEY = /^(id|uid|[a-z][A-Za-z]*Id)$/;
const BR_SAFE_CHARS = { '<': '‹', '>': '›', "'": '’', '`': 'ˋ', '\\': '∖' };
function brSafeStr(s, key) {
    if (key === 'html') return s;
    if (key && BR_ID_KEY.test(key)) return s.replace(/[^\w-]/g, '');
    const t = s.trim().toLowerCase();
    if (/^(javascript|vbscript):/.test(t) || (t.startsWith('data:') && !/^data:image\/(png|jpe?g|gif|webp|avif);/.test(t))) return '';
    let open = true;
    return s.replace(/[<>"'`\\]/g, c => (c === '"' ? ((open = !open) ? '”' : '“') : BR_SAFE_CHARS[c]));
}
function brSafe(value, key) {
    if (typeof value === 'string') return brSafeStr(value, key);
    if (Array.isArray(value)) return value.map(v => brSafe(v, key));
    if (value && typeof value === 'object') {
        const out = {};
        for (const k of Object.keys(value)) out[k] = brSafe(value[k], k);
        return out;
    }
    return value;
}
const brSafeIfViewing = data => (BR_VIEW_UID ? brSafe(data) : data);

// URL de imagen segura para un src: solo https: o data:image (si no, vacía)
function safeImg(url) {
    const u = String(url || '').trim();
    return /^(https:\/\/|data:image\/(png|jpe?g|gif|webp|avif);)/i.test(u) ? esc(u) : '';
}

function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Como encodeURIComponent, pero también codifica el apóstrofo. Necesario cuando la URL
// va dentro de un onclick="...'url'..." (ej. "D'Angelo" rompía el enlace).
function encodeParam(value) {
    return encodeURIComponent(value ?? '').replace(/'/g, '%27');
}

// Fecha de hoy en hora local (YYYY-MM-DD). toISOString() usa UTC y entre las 00:00
// y las 02:00 en España devolvía el día anterior.
// Fecha (AAAA-MM-DD) en que puntuaste algo: la de puntuación; si no hay, la de verlo (Letterboxd) o la de acabar
// la serie; y si tampoco, la de creación, que va dentro del id (Date.now()) en lo añadido a mano. '' si no se sabe.
function itemRatedDate(it) {
    const d = it?.reviewDate || it?.watchDate || it?.endDate || '';
    if (d) return String(d).slice(0, 10);
    const id = Number(it?.id);
    return id > 1e12 ? localDateStr(new Date(id)) : '';
}

function localDateStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function formatRating(rating) {
    const r = parseFloat(rating);
    if (isNaN(r)) return "";
    if (setting('display.decimals', 'auto') === 'always') return r.toFixed(1);
    return Number.isInteger(r) ? r.toString() : r.toFixed(1);
}

// Paletas de color de las notas (Ajustes → Vista). Orden de cada lista:
// 10 · 9-9.9 · 8 · 7 · 6 · 5 · 4 · 2-3.9 · 0-1.9
const RATING_PALETTES = {
    classic:  { name: 'Clásica',  colors: ['#FF66CC', '#B129FF', '#3366FF', '#66CC33', '#FFD11A', '#FF8533', '#FF3333', '#996600', '#4D4D4D'] },
    traffic:  { name: 'Semáforo', colors: ['#047857', '#059669', '#16A34A', '#65A30D', '#CA8A04', '#EA580C', '#DC2626', '#B91C1C', '#7F1D1D'] },
    cool:     { name: 'Fríos',    colors: ['#7C3AED', '#6D28D9', '#4338CA', '#1D4ED8', '#0369A1', '#0E7490', '#0F766E', '#475569', '#334155'] },
    sunset:   { name: 'Atardecer', colors: ['#BE185D', '#DB2777', '#E11D48', '#EA580C', '#D97706', '#CA8A04', '#A16207', '#78350F', '#44403C'] },
    mono:     { name: 'Monocromo', colors: ['#000000', '#1F1F1F', '#333333', '#474747', '#595959', '#6B6B6B', '#7A7A7A', '#8A8A8A', '#9A9A9A'] },
};

function getColorByRating(rating, paletteId = setting('display.palette', 'classic')) {
    const c = (RATING_PALETTES[paletteId] || RATING_PALETTES.classic).colors;
    const r = parseFloat(rating);
    if (isNaN(r) || r === 0) return c[8];
    if (r === 10) return c[0];
    if (r >= 9)   return c[1];
    if (r >= 8)   return c[2];
    if (r >= 7)   return c[3];
    if (r >= 6)   return c[4];
    if (r >= 5)   return c[5];
    if (r >= 4)   return c[6];
    if (r >= 2)   return c[7];
    return c[8];
}

// ── TEXTO DE LAS NOTAS: blanco u oscuro según el color ─────────────────────
// Las notas se pintan en ~80 sitios con style="background:<color de la paleta>" y texto blanco por CSS. En varios
// colores el blanco no se lee (en la Clásica, el 6 amarillo daba 1,5:1; el mínimo legible es 4,5:1). En vez de tocar
// cada plantilla, aquí se mira cada elemento con un fondo de alguna paleta y, si el texto oscuro contrasta más que
// el blanco, se le pone oscuro. Los colores de las paletas no cambian. Funciona también con lo que se pinta después
// (MutationObserver), por ejemplo al cambiar de paleta en Ajustes.
const RATING_INK_DARK = '#141414';
const _ratingInkDark = (() => {
    const lum = hex => {
        const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const dark = lum(RATING_INK_DARK);
    const out = new Set();                      // "r,g,b" de los colores que van con texto oscuro
    Object.values(RATING_PALETTES).forEach(p => p.colors.forEach(hex => {
        const L = lum(hex);
        if ((L + 0.05) / (dark + 0.05) > 1.05 / (L + 0.05)) {
            out.add([1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(','));
        }
    }));
    return out;
})();

// Texto que toca sobre un color de nota ('#141414' o '#fff'), por si una plantilla lo quiere usar directamente
function ratingInk(hex) {
    const rgb = /^#[0-9a-f]{6}$/i.test(hex || '') ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',') : '';
    return _ratingInkDark.has(rgb) ? RATING_INK_DARK : '#fff';
}

function applyRatingInk(el) {
    if (!el.style) return;
    const bg = el.style.backgroundColor;
    const wantsDark = !!bg && _ratingInkDark.has(bg.replace(/[^\d,]/g, ''));
    if (wantsDark) {
        el.dataset.brInk = '1';
        if (el.style.color !== 'rgb(20, 20, 20)') el.style.color = RATING_INK_DARK;   // = #141414
    } else if (el.dataset.brInk === '1') {      // antes era oscuro y ya no: vuelve al color de su CSS
        delete el.dataset.brInk;
        el.style.removeProperty('color');
    }
}

function applyRatingInkIn(root) {
    if (!root || root.nodeType !== 1) return;
    applyRatingInk(root);
    root.querySelectorAll('[style*="background"]').forEach(applyRatingInk);
}

(function startRatingInk() {
    const go = () => {
        applyRatingInkIn(document.body);
        new MutationObserver(list => {
            for (const m of list) {
                if (m.type === 'attributes') applyRatingInk(m.target);
                else m.addedNodes.forEach(applyRatingInkIn);
            }
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();

// ── TARJETAS: qué se muestra (Ajustes → Tarjetas) ────────────────────────
// kind: 'albums' | 'movies' | 'series'. cardOn('albums', 'bestTrack') → true/false
function cardOn(kind, key) {
    const v = setting(`cards.${kind}.${key}`, undefined);
    if (v !== undefined) return !!v;
    const f = window.brSettings?.CARD_FIELDS?.[kind];
    const def = f ? [...f.base, ...f.extra].find(([k]) => k === key) : null;
    return def ? def[2] : true;
}

// Oculta por CSS lo desactivado: <div class="album-grid" data-hide="rating year">.
// Cada elemento de la tarjeta lleva la clase cf-<clave> (cf-rating, cf-year…).
function applyCardPrefs(grid, kind) {
    const f = window.brSettings?.CARD_FIELDS?.[kind];
    if (!grid || !f) return;
    grid.dataset.cardKind = kind;
    grid.dataset.hide = f.base.map(([k]) => k).filter(k => !cardOn(kind, k)).join(' ');
}

// Mejor y peor canción de un álbum (para los extras de la tarjeta)
function albumTrackExtremes(album) {
    const rated = (album.tracks || []).filter(t => t && t.title && !isNaN(parseFloat(t.rating)));
    if (!rated.length) return { best: null, worst: null };
    const byRating = [...rated].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating)
        || (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));
    return { best: byRating[0], worst: byRating[byRating.length - 1] };
}

// ── BARRAS DE "DISTRIBUCIÓN DE NOTAS": top 3 al pasar, lista completa al hacer clic ──
// items: [{ cover, title, sub, rating, vertical, href }] ya ordenados.
// chartBarAttrs() da los atributos del contenedor de la barra (se puede abrir con clic o Enter);
// chartBarTipHtml() el globo con los 3 primeros. i / n: posición de la barra, para que el
// globo no se salga por los lados de la tarjeta.
const _chartBarLists = [];
function chartBarAttrs(items, title) {
    if (!items || !items.length) return '';
    const key = _chartBarLists.push({ items, title }) - 1;
    return ` data-chart-key="${key}" tabindex="0" role="button" aria-label="${esc(title)}: ver las ${items.length}"`;
}

function chartItemRowHtml(it, k, cls) {
    const cover = it.cover
        ? `<img class="chart-tip-cover${it.vertical ? ' vertical' : ''}" src="${it.cover}" alt="">`
        : `<span class="chart-tip-cover${it.vertical ? ' vertical' : ''}"></span>`;
    const inner = `
        <span class="chart-tip-pos">${k + 1}</span>
        ${cover}
        <span class="chart-tip-text">
            <span class="chart-tip-title">${esc(it.title || '')}</span>
            <span class="chart-tip-sub">${esc(it.sub || '')}</span>
        </span>
        <span class="chart-tip-rating" style="background:${getColorByRating(it.rating)}">${formatRating(it.rating)}</span>`;
    return it.href && cls === 'chart-list-row'
        ? `<a class="chart-tip-row ${cls}" href="${it.href}">${inner}</a>`
        : `<div class="chart-tip-row ${cls}">${inner}</div>`;
}

function chartBarTipHtml(items, i, n) {
    const top = (items || []).slice(0, 3);
    if (!top.length) return '';
    const side = i < 2 ? ' tip-left' : i >= n - 2 ? ' tip-right' : '';
    const more = items.length > 3 ? `Clic para ver las ${items.length}` : 'Clic para abrir la lista';
    return `<div class="chart-bar-tip${side}" role="tooltip">
        ${top.map((it, k) => chartItemRowHtml(it, k, '')).join('')}
        <div class="chart-tip-more">${more}</div>
    </div>`;
}

function openChartBarList(key) {
    const data = _chartBarLists[key];
    if (!data) return;
    document.getElementById('chart-list-modal')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
        <div id="chart-list-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="chart-list-title">
            <div class="modal-content chart-list-modal">
                <div class="chart-list-head">
                    <h2 id="chart-list-title">${esc(data.title)}</h2>
                    <button type="button" class="chart-list-close" aria-label="Cerrar"><span class="icon icon-x" aria-hidden="true"></span></button>
                </div>
                <p class="chart-list-count">${data.items.length} en total</p>
                <div class="chart-list">${data.items.map((it, k) => chartItemRowHtml(it, k, 'chart-list-row')).join('')}</div>
            </div>
        </div>`);
    const modal = document.getElementById('chart-list-modal');
    const close = () => { modal.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('.chart-list-close')) close(); });
    document.addEventListener('keydown', onKey);
    modal.querySelector('.chart-list-close').focus();
}

// Clic o Enter en cualquier barra con lista
document.addEventListener('click', e => {
    const bar = e.target.closest('[data-chart-key]');
    if (bar) openChartBarList(parseInt(bar.dataset.chartKey));
});
document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-chart-key]')) {
        e.preventDefault();
        openChartBarList(parseInt(e.target.dataset.chartKey));
    }
});

// Orden para el top 3 de cada barra: nota, favoritas primero y luego la nota del álbum
function compareTopTracks(a, b) {
    return parseFloat(b.rating) - parseFloat(a.rating)
        || (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0)
        || (b.albumRating || 0) - (a.albumRating || 0);
}

// Reproducciones de Spotify (historial importado): "412 · 23 h", "38 · 52 min"
function formatPlayTime(ms) {
    const min = Math.round((ms || 0) / 60000);
    return min < 60 ? `${min} min` : `${Math.round(min / 60).toLocaleString('es-ES')} h`;
}
function formatPlays(stats) {
    if (!stats || !stats.plays) return '';
    return `${Number(stats.plays).toLocaleString('es-ES')} · ${formatPlayTime(stats.msPlayed)}`;
}

// Escucha del álbum según los días en que has cambiado notas de canciones (ratingHistory).
// El día en que lo añadiste no cuenta: 1st listen = sin cambios en otro día,
// 2nd listen = cambios en un segundo día (uno o varios ese mismo día), 3rd = en un tercero...
function albumListenCount(album) {
    const firstDay = album && typeof album.id === 'number' && album.id > 1e12
        ? localDateStr(new Date(album.id))       // id = Date.now() al crearlo
        : (album && album.reviewDate) || '';
    const days = new Set();
    (album?.ratingHistory || []).forEach(h => {
        if (!h || !h.trackChange || !h.date) return;
        const day = localDateStr(new Date(h.date));
        if (day !== firstDay) days.add(day);
    });
    return 1 + days.size;
}

function ordinalEn(n) {
    const v = n % 100;
    const suffix = (v >= 11 && v <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
    return `${n}${suffix}`;
}

// "1st listen", "2nd listen", "3rd listen"...
function albumListenLabel(album) {
    return `${ordinalEn(albumListenCount(album))} listen`;
}

// Nombres normalizados para comparar con el historial de Spotify
// (mismo criterio que js/spotify/history-import.js)
function normName(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}
function looseTitle(s) {
    return normName(String(s || '').replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '').replace(/\s+[-–]\s+.*$/, '')) || normName(s);
}

// ── ESCUCHAS: stats.fm manda; si no hay, el historial de Spotify ──────────
// Hay dos fuentes de reproducciones:
//   album.spotifyStats (+ track.plays / track.msPlayed): historial ampliado importado
//                       (js/spotify/history-import.js). Trae fechas, por año y antes de puntuar.
//   album.statsfm      (+ track.sfPlays / track.sfMs): sincronización manual con stats.fm
//                       (js/statsfm/statsfm-sync.js). Totales al día, sin fechas.
// Usa SIEMPRE estas funciones para leer reproducciones: si hay datos de stats.fm, mandan
// ellos (reproducciones, minutos, "Volver a escucharlo"); fechas y años siguen del historial.

// { plays, msPlayed, replayScore, firstPlayed, lastPlayed, byYear, playsBeforeReview, source } o null
function albumPlayStats(album) {
    const sp = album && album.spotifyStats, sf = album && album.statsfm;
    if (sf && sf.plays > 0) {
        return {
            ...(sp || {}),
            plays: sf.plays, msPlayed: sf.msPlayed || 0,
            replayScore: typeof sf.replayScore === 'number' ? sf.replayScore : sp?.replayScore,
            updatedAt: sf.updatedAt, source: 'statsfm',
        };
    }
    return sp && sp.plays ? { ...sp, source: 'spotify' } : null;
}

// { plays, msPlayed } de una canción del álbum, o null
function trackPlayStats(album, track) {
    if (!track) return null;
    if (album && album.statsfm && album.statsfm.plays > 0) {
        return track.sfPlays ? { plays: track.sfPlays, msPlayed: track.sfMs || 0 } : null;
    }
    return track.plays ? { plays: track.plays, msPlayed: track.msPlayed || 0 } : null;
}

// "stats.fm" o "tu historial de Spotify", para los textos de ayuda
function playSourceLabel(stats) {
    return stats && stats.source === 'statsfm' ? 'stats.fm' : 'tu historial de Spotify';
}

// Datos de un artista (primera escucha, reproducciones, minutos) o null.
// Reproducciones y minutos: stats.fm si está sincronizado; la primera escucha, del historial.
function spotifyArtistStats(name) {
    const key  = normName(name);
    const hist = (setting('spotifyHistory.artists', []) || []).find(a => a.key === key) || null;
    const sf   = (setting('statsfm.artists', []) || []).find(a => a.key === key) || null;
    if (!sf) return hist;
    return { ...(hist || {}), key, plays: sf.plays, msPlayed: sf.msPlayed, source: 'statsfm' };
}

// Pendientes de reseñar (Inicio): de stats.fm si ya se sincronizó; si no, del historial
function unreviewedAlbums() {
    return setting('statsfm.lastSyncAt', null)
        ? (setting('statsfm.unreviewed', []) || [])
        : (setting('spotifyHistory.unreviewed', []) || []);
}

// "hace 3 días", "hace 5 meses", "hace 1 año y 2 meses"
function timeAgoEs(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
    const then = new Date(y, m - 1, d), now = new Date();
    const days = Math.floor((now - then) / 86400000);
    if (days < 1)  return 'hoy';
    if (days < 14) return `hace ${days} día${days !== 1 ? 's' : ''}`;
    if (days < 60) return `hace ${Math.round(days / 7)} semanas`;
    const months = (now.getFullYear() - y) * 12 + (now.getMonth() - (m - 1)) - (now.getDate() < d ? 1 : 0);
    if (months < 12) return `hace ${months} meses`;
    const years = Math.floor(months / 12), rest = months % 12;
    return `hace ${years} año${years !== 1 ? 's' : ''}${rest ? ` y ${rest} mes${rest !== 1 ? 'es' : ''}` : ''}`;
}

function formatShortDate(iso) {
    if (!iso) return '';
    const [y, m, d] = String(iso).split('-').map(Number);
    if (!y || !m) return '';
    const date = new Date(y, m - 1, d || 1);
    return date.toLocaleDateString('es-ES', d ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'short', year: 'numeric' });
}

// ── ERRORES DE LECTURA: avisar en vez de mostrar "no hay nada" ───────────
// Si Firestore rechaza las lecturas, las páginas verían listas vacías ("No se encontraron
// álbumes"). Este aviso dice el motivo real.
let _dbErrorShown = false;
function brReportDbError(err) {
    if (_dbErrorShown || !document.body) return;
    const code = err && err.code;
    let msg;
    if (code === 'permission-denied') {
        console.warn('Firestore: permiso denegado al leer (¿reglas sin publicar o caducadas?)', err);
        msg = 'No se han podido leer tus datos. No es culpa tuya: prueba en un rato y, si sigue, avisa a Marc.';
    } else if (code === 'resource-exhausted') {
        msg = 'BitRevs ha llegado a su límite de hoy. Tus datos están bien: vuelve a funcionar sobre las 9:00.';
    } else if (code === 'unavailable' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        msg = 'Sin conexión. Comprueba tu internet y recarga.';
    } else {
        return;   // otros errores: solo consola
    }
    _dbErrorShown = true;
    const bar = document.createElement('div');
    bar.className = 'db-error-banner';
    bar.setAttribute('role', 'alert');
    bar.innerHTML = `<span>${esc(msg)}</span><button type="button" aria-label="Cerrar">×</button>`;
    bar.querySelector('button').onclick = () => bar.remove();
    document.body.prepend(bar);
}

// ── AJUSTES: traer los de la nube en segundo plano ───────────────────────
// Si cambiaron desde otro dispositivo, se aplican del todo en la siguiente carga.
document.addEventListener('DOMContentLoaded', () => {
    if (window.brSettings) window.brSettings.syncFromCloud().catch(() => {});
});

// ── VIENDO A OTRA PERSONA: aviso, enlaces y páginas cerradas ──────────────
// Perfil, álbum y artículo lo hacen ellos mismos; aquí, el resto de páginas (Música, Películas, Series,
// ficha de película o serie, Top, Wrapped, artista, listas, colecciones, artículos, género, país y director).
document.addEventListener('DOMContentLoaded', async () => {
    if (!BR_VIEW_PARAM) return;
    const view = await viewReady();
    const page = pageOf(window.location.pathname);
    const main = document.querySelector('main');
    // El perfil se enseña él solo cuando ya tiene su nombre y su foto; álbum y artículo, al siguiente paso
    if (page !== 'profile' || !view || view.blocked) setTimeout(brViewShown, 0);
    if (!main) return;
    if (!VIEW_PAGES.includes(page)) return;
    const selfHandled = ['profile', 'album', 'article'].includes(page);
    if (view?.blocked) {
        if (!selfHandled) main.innerHTML = viewBlockedHtml(view);
        return;
    }
    if (!view) return;   // eres tú
    if (!selfHandled) main.insertAdjacentHTML('afterbegin', viewingBarHtml());
    brFixLinks(main);
    new MutationObserver(() => brFixLinks(main)).observe(main, { childList: true, subtree: true });
});

// ── COMPARAR CON UN AMIGO (compare-friend.html?con=usuario) ──────────────
// Lee a la vez lo tuyo (myCol) y lo suyo (users/{uid}/…), sin pasar al modo "ver a otra persona" (?u=).
// Las reglas deciden: si no puedes ver su BitRevs, devuelve { blocked, profile } como brViewAs.
async function loadFriendForCompare(username) {
    const u = normalizeUsername(username);
    if (!u) return { blocked: 'missing', profile: { username: '' } };
    await waitForAuth();
    const me = brAuth.currentUser.uid;
    const nameDoc = await fsCol('usernames').doc(u).get();
    if (!nameDoc.exists) return { blocked: 'missing', profile: { username: u } };
    const uid = nameDoc.data().uid;
    if (uid === me) return { self: true, profile: { username: u } };
    const profDoc = await fsCol('profiles').doc(uid).get();
    const profile = brSafe({ uid, username: u, ...(profDoc.exists ? profDoc.data() : {}) });
    const theirs = s => brDB.collection('users').doc(uid).collection(s);
    const docsOf = snap => snap.docs.map(d => d.data());
    const theirDocs = snap => brSafe(docsOf(snap));
    try {
        const [albums, movies, series, settings, mAlbums, mMovies, mSeries] = await Promise.all([
            theirs('albums').get().then(theirDocs), theirs('movies').get().then(theirDocs), theirs('series').get().then(theirDocs),
            theirs('userProfile').doc('settings').get().then(d => (d.exists ? brSafe(d.data()) : {})),
            myCol('albums').get().then(docsOf), myCol('movies').get().then(docsOf), myCol('series').get().then(docsOf),
        ]);
        return { profile, them: { albums, movies, series, settings }, me: { albums: mAlbums, movies: mMovies, series: mSeries } };
    } catch (err) {
        if (err?.code !== 'permission-denied') throw err;
        return { profile, blocked: profile.privacy === 'private' ? 'private' : 'friends' };
    }
}

// ── COMPARTIR CON ENLACE ──────────────────────────────────────────────────
// Botón Compartir (álbum, película, serie, artículo publicado) → shares/{id} y el enlace bitrevs.com/s/{id}.
// La Cloud Function `share` sirve ese enlace con la vista previa (portada, nota y reseña, para WhatsApp y
// compañía) y lleva al elemento en tu BitRevs (?u=): solo entra quien puede verlo según tu privacidad.
// Un enlace por elemento; se actualiza cada vez que guardas (nota de ahora) y muere si lo desactivas o lo borras.
//   shares/{id} = { uid, username, ref: 'album-12', type, refId, title, sub, cover, rating, review, createdAt, updatedAt }
const SHARE_TYPES = { albums: 'album', movies: 'movie', series: 'series', articles: 'article' };
const SHARE_STORES = { album: 'albums', movie: 'movies', series: 'series', article: 'articles' };
const _plain = html => new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html').body.textContent || '';
function shortText(t, n = 220) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t;
}

// Texto de la reseña (o la entradilla del artículo), para la vista previa
function reviewTextOf(storeName, item) {
    if (storeName === 'articles') {
        if (item.subtitle) return item.subtitle;
        const p = (item.blocks || []).find(b => (b.type === 'p' || b.type === 'quote') && _plain(b.html).trim());
        return p ? _plain(p.html) : '';
    }
    if (Array.isArray(item.review)) return item.review.filter(b => b?.type === 'text' && typeof b.content === 'string').map(b => b.content).join(' ');
    return typeof item.review === 'string' ? item.review : '';
}

async function shareDataFor(storeName, item) {
    const type = SHARE_TYPES[storeName];
    let cover = null, rating = null, sub = '';
    if (type === 'article') {
        if (item.coverImageId) {
            try { cover = httpsOnly((await myCol('articleImages').doc(String(item.coverImageId)).get()).data()?.data); } catch { /* sin portada */ }
        }
    } else {
        cover = httpsOnly(item.coverBase64);
        const r = parseFloat(item.rating);
        rating = r > 0 ? Math.round(r * 10) / 10 : null;
        sub = item.artist || item.director || item.creator || '';
    }
    return { type, refId: item.id, ref: `${type}-${item.id}`, title: shortText(item.title || 'Sin título', 300), sub: shortText(sub, 200),
             cover, rating, review: shortText(reviewTextOf(storeName, item)) };
}

const randomShareId = () => {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    return [...crypto.getRandomValues(new Uint8Array(10))].map(x => c[x % c.length]).join('');
};
const shareUrlOf = id => `${window.location.origin}/s/${id}`;

async function _sharesOf(storeName, id) {
    await waitForAuth();
    return fsCol('shares').where('uid', '==', brAuth.currentUser.uid).where('ref', '==', `${SHARE_TYPES[storeName]}-${id}`).get();
}

// Tu enlace de este elemento, o null
async function getShareFor(storeName, id) {
    const snap = await _sharesOf(storeName, id);
    return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

// Crea el enlace (o devuelve el que ya había). Error 'NO_USERNAME' si aún no tienes @usuario.
async function createShare(storeName, item) {
    assertWritable();
    await waitForAuth();
    const prof = await getMyPublicProfile();
    if (!prof?.username) throw new Error('NO_USERNAME');
    const existing = await getShareFor(storeName, item.id);
    if (existing) return { ...existing, privacy: prof.privacy };
    const now = new Date().toISOString();
    const doc = { uid: brAuth.currentUser.uid, username: prof.username, ...(await shareDataFor(storeName, item)), createdAt: now, updatedAt: now };
    const id = randomShareId();
    await fsCol('shares').doc(id).set(stripUndefined(doc));
    return { id, ...doc, privacy: prof.privacy };
}

async function deleteShare(id) { await fsCol('shares').doc(id).delete(); }

async function deleteSharesOf(storeName, id) {
    try { const snap = await _sharesOf(storeName, id); await Promise.all(snap.docs.map(d => d.ref.delete())); }
    catch (err) { console.warn('Compartir:', err); }
}

// Al guardar: el enlace lleva tu nota y tu reseña de ahora. Un artículo que vuelve a borrador deja de compartirse.
async function refreshShares(storeName, item) {
    try {
        if (storeName === 'articles' && item.status !== 'published') { await deleteSharesOf(storeName, item.id); return; }
        const snap = await _sharesOf(storeName, item.id);
        if (snap.empty) return;
        const data = { ...(await shareDataFor(storeName, item)), updatedAt: new Date().toISOString() };
        await Promise.all(snap.docs.map(d => d.ref.update(stripUndefined(data))));
    } catch (err) { console.warn('Compartir:', err); }
}

// ── ACTIVIDAD Y FEED ──────────────────────────────────────────────────────
// Cada vez que puntúas algo nuevo, cambias una nota o publicas un artículo, se apunta en
// users/{uid}/activity/{tipo}-{id} (uno por elemento: si vuelves a cambiarlo, sube arriba). Tus amigos lo
// leen para su feed (las reglas usan la misma privacidad que el resto de tu BitRevs).
//   { type: album | movie | series | article, refId, title, sub, cover (solo URLs), rating, at, isNew }
const ACTIVITY_TYPES = { albums: 'album', movies: 'movie', series: 'series', articles: 'article' };
const httpsOnly = v => (typeof v === 'string' && /^https:\/\//.test(v) ? v : null);

function activityDocFor(storeName, item, prev) {
    const type = ACTIVITY_TYPES[storeName];
    if (type === 'article') {
        if (item.status !== 'published') return null;
        if (prev?.status === 'published') return undefined;           // ya estaba publicado: no se repite
        return { type, refId: item.id, title: item.title || 'Sin título', sub: item.subtitle || '', cover: item.coverThumb || null, rating: null, isNew: true };
    }
    const rating = parseFloat(item.rating) || 0;
    const before = parseFloat(prev?.rating) || 0;
    if (rating <= 0 || (prev && Math.abs(rating - before) < 0.001)) return undefined;   // sin nota, o la misma
    return {
        type, refId: item.id, title: item.title || '', rating,
        sub: item.artist || item.director || item.creator || '', cover: httpsOnly(item.coverBase64), isNew: before <= 0,
    };
}

async function recordActivity(storeName, item, prev) {
    try {
        const doc = activityDocFor(storeName, item, prev);
        const ref = myCol('activity').doc(`${ACTIVITY_TYPES[storeName]}-${item.id}`);
        if (doc === null) { await ref.delete(); invalidateReadCache('activity'); return; }   // artículo que vuelve a borrador
        if (!doc) return;
        // Puntuar un álbum canción a canción cambia su nota muchas veces: si lo puntuaste por primera
        // vez hace menos de un día, sigue siendo "puntuó" (no "cambió la nota")
        if (!doc.isNew) {
            const old = await ref.get().then(d => d.exists ? d.data() : null).catch(() => null);
            if (old?.isNew && Date.now() - new Date(old.at).getTime() < 864e5) doc.isNew = true;
        }
        await ref.set({ ...doc, at: new Date().toISOString() });
        invalidateReadCache('activity');
    } catch (err) { console.warn('Actividad:', err); }
}

// La primera vez, apunta tus últimas 30 reviews y tus artículos publicados, para que tus amigos no
// vean un feed vacío. Con la fecha de cada review (o de cuando lo añadiste).
async function ensureActivitySeeded() {
    try {
        await waitForAuth();
        await viewReady();
        if (BR_VIEW_UID) return;
        const key = `br_activity_seeded_${brAuth.currentUser.uid}`;
        try { if (localStorage.getItem(key)) return; } catch { /* nada */ }
        const existing = await myCol('activity').limit(1).get();
        if (existing.empty) {
            const dateOf = itemRatedDate;
            const items = [];
            for (const store of ['albums', 'movies', 'series']) {
                (await myCol(store).get()).docs.map(d => d.data())
                    .filter(it => parseFloat(it.rating) > 0)
                    .forEach(it => items.push({ store, it, at: dateOf(it) }));
            }
            const top = items.filter(x => x.at).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30);
            const arts = (await myCol('articles').where('status', '==', 'published').get()).docs.map(d => d.data());
            const batch = brDB.batch();
            top.forEach(({ store, it, at }) => {
                const doc = activityDocFor(store, it, null);
                if (doc) batch.set(myCol('activity').doc(`${ACTIVITY_TYPES[store]}-${it.id}`), { ...doc, at: new Date(at).toISOString() });
            });
            arts.forEach(a => {
                const doc = activityDocFor('articles', a, null);
                if (doc) batch.set(myCol('activity').doc(`article-${a.id}`), { ...doc, at: a.publishedAt || new Date().toISOString() });
            });
            await batch.commit();
            invalidateReadCache('activity');
        }
        try { localStorage.setItem(key, '1'); } catch { /* nada */ }
    } catch (err) { console.warn('Actividad (primera vez):', err); }
}

// Lo último de tus amigos: hasta `perFriend` cosas de cada uno, juntas y de más nueva a más vieja
async function getFriendsFeed(limit = 40, perFriend = 10) {
    await waitForAuth();
    const me = brAuth.currentUser.uid;
    const fr = await fsCol('friendships').where('users', 'array-contains', me).get();
    const uids = fr.docs.map(d => d.data().users.find(u => u !== me)).filter(Boolean);
    if (!uids.length) return { friends: 0, items: [] };
    const profiles = await getProfilesByUid(uids);
    const lists = await Promise.all(uids.filter(uid => profiles[uid]).map(uid =>
        brDB.collection('users').doc(uid).collection('activity').orderBy('at', 'desc').limit(perFriend).get()
            .then(s => s.docs.map(d => ({ ...brSafe(d.data()), who: profiles[uid] })))
            .catch(() => [])));          // privado, o sin permiso: no sale
    const items = lists.flat().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
    return { friends: uids.length, items };
}

// "hace 5 min", "hace 3 h", "ayer"… (para el feed; timeAgoEs es por días)
function timeAgoShort(iso) {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (!isFinite(s)) return '';
    if (s < 60) return 'ahora';
    if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
    if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
    if (s < 172800) return 'ayer';
    return timeAgoEs(iso);
}

function feedItemHtml(it) {
    const w = it.who || {};
    const href = (it.type === 'album' ? `album.html?id=${it.refId}`
        : it.type === 'movie' ? `media-detail.html?type=movies&id=${it.refId}`
        : it.type === 'series' ? `media-detail.html?type=series&id=${it.refId}`
        : `article.html?id=${it.refId}`) + `&u=${encodeURIComponent(w.username || '')}`;
    const verb = it.type === 'article' ? 'publicó un artículo'
        : `${it.isNew ? 'puntuó' : 'cambió la nota de'} ${it.type === 'album' ? 'un álbum' : it.type === 'movie' ? 'una película' : 'una serie'}`;
    const av = safeImg(w.avatarUrl) ? `<img class="feed-avatar" src="${safeImg(w.avatarUrl)}" alt="">`
        : `<span class="feed-avatar feed-initial">${esc((w.displayName || w.username || '?').charAt(0).toUpperCase())}</span>`;
    const portrait = it.type === 'movie' || it.type === 'series';
    return `
        <a class="feed-item" href="${href}">
            ${av}
            <div class="feed-main">
                <div class="feed-line"><strong>${esc(w.displayName || '@' + w.username)}</strong> ${verb} <span class="feed-time">· ${timeAgoShort(it.at)}</span></div>
                <div class="feed-card">
                    ${it.cover ? `<img class="feed-cover${portrait ? ' portrait' : it.type === 'article' ? ' wide' : ''}" src="${it.cover}" alt="" loading="lazy">` : ''}
                    <div class="feed-card-text">
                        <span class="feed-title">${esc(it.title)}</span>
                        ${it.sub ? `<span class="feed-sub">${esc(it.sub)}</span>` : ''}
                    </div>
                    ${it.rating ? `<span class="feed-badge" style="background:${getColorByRating(it.rating)}">${formatRating(it.rating)}</span>` : ''}
                </div>
            </div>
        </a>`;
}

// ── BOTÓN DE AMIGOS EN LA CABECERA ────────────────────────────────────────
// Letterboxd · Spotify · stats.fm · Amigos · avatar. Con un número si tienes solicitudes pendientes.
document.addEventListener('DOMContentLoaded', () => {
    const headerRight = document.querySelector('.header-right');
    if (!headerRight || document.getElementById('friends-btn')) return;
    const onFriends = /\/friends(\.html)?$/.test(window.location.pathname);
    headerRight.insertAdjacentHTML('beforeend', `
        <a href="friends.html" id="friends-btn" class="friends-btn${onFriends ? ' active' : ''}" title="Amigos" aria-label="Amigos">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="9" cy="8" r="3.4"/><path d="M2.8 19.5c.6-3.4 3.1-5.4 6.2-5.4s5.6 2 6.2 5.4"/>
                <path d="M15.6 4.9a3.2 3.2 0 0 1 0 6.2"/><path d="M17.6 14.4c2 .6 3.3 2.3 3.6 5.1"/>
            </svg>
            <span class="friends-badge" hidden></span>
        </a>`);
    const btn = document.getElementById('friends-btn');
    const avatarEl = headerRight.querySelector('.header-avatar');
    const avatar = avatarEl ? (avatarEl.closest('.avatar-menu') || avatarEl) : null;
    if (avatar && avatar.parentNode === headerRight) headerRight.insertBefore(btn, avatar);
    const refreshBadge = async () => {
        try {
            const n = await countIncomingRequests();
            const badge = btn.querySelector('.friends-badge');
            badge.hidden = !n;
            badge.textContent = n > 9 ? '9+' : String(n);
            btn.title = n ? `Amigos · ${n} solicitud${n !== 1 ? 'es' : ''}` : 'Amigos';
            btn.setAttribute('aria-label', btn.title);
        } catch { /* sin conexión o sin reglas: sin número */ }
    };
    refreshBadge();
    document.addEventListener('br-friends-changed', refreshBadge);
});

// ── AVATAR EN CABECERA ────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    const headerAvatar = document.getElementById('global-header-avatar');
    if (!headerAvatar) return;
    try {
        await waitForAuth();
        const profile = await getUserProfileFromDB();
        if (profile.avatarData) {
            headerAvatar.style.backgroundImage = `url(${profile.avatarData})`;
            headerAvatar.textContent = '';
        } else {
            headerAvatar.textContent = (profile.userName || 'U').charAt(0).toUpperCase();
        }
    } catch (e) { console.error("Error cargando avatar global", e); }
});
