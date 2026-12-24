// settings.js - Ajustes de BitRevs (página Ajustes).
//
// Se guardan en tu cuenta (Firestore: users/<uid>/userProfile/settings) para que el móvil
// y el PC usen los mismos, y se cachean en localStorage para poder leerlos al instante.
// Se carga en el <head> de cada página (sin defer) para aplicar el tema antes de pintar.
//
// Uso en las páginas:
//   brSettings.get('ranking.minArtistTracks')        → valor (o el de por defecto)
//   await brSettings.set('display.theme', 'dark')    → guarda en caché + nube
//   await brSettings.syncFromCloud()                 → trae los de la nube (lo hace db.js solo)
// Sin sesión en este navegador: ir directo a acceder, sin pintar antes una página vacía.
// Firebase tarda 1-2 s en confirmar la sesión, así que usamos una marca propia (br_signed_in)
// que ponen auth-guard.js y auth.js al entrar y que se quita al cerrar sesión. Si la marca está
// pero la sesión ha caducado, auth-guard.js redirige igual que antes.
(function redirectIfSignedOut() {
    const page = ((window.location.pathname.split('/').pop() || 'index').toLowerCase()).replace(/\.html$/, '') || 'index';
    if (['auth', 'about', 'migrate', 'index'].includes(page)) return;   // páginas sin auth-guard
    let signedIn = null;
    try { signedIn = localStorage.getItem('br_signed_in'); } catch { return; }   // sin localStorage: como antes
    if (!signedIn) window.location.replace('auth.html?next=' + encodeURIComponent(window.location.pathname + window.location.search));   // al entrar, vuelve aquí (enlaces compartidos)
})();

// Viendo el BitRevs de un amigo (?u=): hasta saber de quién es, la página no se enseña (sale "Cargando…").
// Si no, se vería 1 segundo tu Música con tus botones y luego se recolocaría todo. db.js lo quita
// (brViewShown) en cuanto la página ya es la suya; por si algo falla, a los 8 s se quita solo.
// El perfil espera siempre, también el tuyo: si no, se vería un instante el diseño clásico antes del lienzo.
(function hideUntilViewReady() {
    const page = ((window.location.pathname.split('/').pop() || 'index').toLowerCase()).replace(/\.html$/, '') || 'index';
    const pages = ['profile', 'album', 'article', 'music', 'movies', 'series', 'media-detail', 'top', 'wrapped',
        'artist', 'lists', 'collections', 'articles', 'genre', 'country', 'director', 'movie-genre'];   // = VIEW_PAGES (db.js)
    const viewingOther = new URLSearchParams(window.location.search).get('u') && pages.includes(page);
    if (page !== 'profile' && !viewingOther) return;
    document.documentElement.classList.add('br-view-pending');
    setTimeout(() => document.documentElement.classList.remove('br-view-pending'), 8000);
})();

(function () {
    const CACHE_KEY = 'bitrevs_settings';
    const OWNER_KEY = 'bitrevs_settings_uid';   // de quién es la caché (ver syncFromCloud)

    // Preferencias que antes se guardaban sueltas en este navegador: se usan como valor
    // inicial la primera vez, para no perder lo que ya tenías elegido.
    const legacy = key => { try { return localStorage.getItem(key); } catch { return null; } };

    const HOME_SECTIONS = [
        ['recent',       'Últimas añadidas'],
        ['friends-feed', 'Novedades de tus amigos'],
        ['best',         'Tus mejores reviews'],
        ['articles',     'Tus artículos'],
        ['timeline',     'Línea de tiempo'],
        ['revisit',      'Revisita reviews antiguas'],
        ['unreviewed',   'Pendientes de puntuar'],
        ['artists',      'Artistas mejor valorados'],
        ['directors',    'Directores mejor valorados'],
        ['music-genres', 'Géneros musicales'],
        ['movie-genres', 'Géneros cinematográficos'],
        ['countries',    'Países'],
    ];

    // Qué se ve en cada tarjeta de Música, Películas y Series (Ajustes → Tarjetas).
    // [clave, etiqueta, por defecto]. Los "extra" vienen apagados.
    const CARD_FIELDS = {
        albums: {
            label: 'Álbumes',
            base: [
                ['rating',     'Nota',                          true],
                ['miniRating', 'Nota en la mini-cuadrícula',    true],
                ['artist',     'Artista',                       true],
                ['year',       'Año',                           true],
                ['type',       'Etiqueta (Deluxe, EP, Single)', true],
                ['genres',     'Géneros',                       true],
                ['fav',        'Botón de favorito',             true],
            ],
            extra: [
                ['bestTrack',  'Mejor canción',                 false],
                ['worstTrack', 'Peor canción',                  false],
                ['trackCount', 'Número de canciones',           false],
                ['reviewDate', 'Fecha de puntuación',           false],
                ['listen',     'Escucha (1st, 2nd, 3rd listen)', false],
                ['plays',      'Escuchas en Spotify',           false],
            ],
        },
        movies: {
            label: 'Películas',
            base: [
                ['rating',     'Nota',                          true],
                ['miniRating', 'Nota en la mini-cuadrícula',    true],
                ['year',       'Año',                           true],
                ['director',   'Director',                      true],
                ['meta',       'Género y duración',             true],
                ['country',    'País',                          true],
                ['details',    'Botón de detalles',             true],
            ],
            extra: [
                ['watchDate',  'Fecha en que la viste',         false],
                ['actors',     'Actores',                       false],
            ],
        },
        series: {
            label: 'Series',
            base: [
                ['rating',     'Nota',                          true],
                ['miniRating', 'Nota en la mini-cuadrícula',    true],
                ['year',       'Año',                           true],
                ['creator',    'Creador',                       true],
                ['meta',       'Género, duración y temporadas', true],
                ['details',    'Botón de detalles',             true],
            ],
            extra: [
                ['favSeason',  'Temporada favorita',            false],
                ['dates',      'Fechas en que la viste',        false],
            ],
        },
    };
    const cardDefaults = kind => Object.fromEntries(
        [...CARD_FIELDS[kind].base, ...CARD_FIELDS[kind].extra].map(([k, , d]) => [k, d]));

    const DEFAULTS = {
        ranking: {
            trackTiebreaker:    'album-rating',   // album-rating | alphabetical | added
            trackTiebreakerDir: 'asc',            // para alphabetical / added
            starFirst:          true,             // canciones con estrella primero entre notas iguales
            useTopLists:        true,             // las listas marcadas como Top suben canciones/álbumes
            mediaTiebreaker:    legacy('bitrevs_media_tiebreaker') || 'alphabetical', // películas y series
            includeSingles:     true,             // singles en Top 100 y Wrapped
            includeEPs:         true,             // EPs en Top 100 y Wrapped
            minArtistTracks:    3,
            minDirectorMovies:  2,
        },
        albumRating: {
            method:  'mean',                      // mean | median | trimmed (sin la peor canción)
            factors: [],                          // [{ id, name, weight (0-100), scope: 'all' | 'selected' }]
            replay:  { enabled: false, weight: 10 }, // factor "Volver a escucharlo" (historial de Spotify)
        },
        display: {
            theme:    'light',                    // light | dark | auto
            palette:  'classic',                  // ver RATING_PALETTES en db.js
            decimals: 'auto',                     // auto (8) | always (8.0)
            rowsMax:  50,                         // elementos máximos en las filas deslizables
        },
        defaults: {
            startPage:  'home.html',
            musicSort:  'default',
            musicType:  'album',                  // album | Single | EP | '' (todos)
            moviesSort: legacy('bitrevs_movies_default_sort') || 'default',
            seriesSort: legacy('bitrevs_series_default_sort') || 'default',
            musicView:  legacy('bitrevs_music_view')  || 'normal',
            moviesView: legacy('bitrevs_movies_view') || 'normal',
            seriesView: legacy('bitrevs_series_view') || 'normal',
        },
        cards: {
            albums: cardDefaults('albums'),
            movies: cardDefaults('movies'),
            series: cardDefaults('series'),
        },
        home: {
            sections: HOME_SECTIONS.map(([id]) => ({ id, visible: true })),
            tips:     true,                       // tarjeta "¿Sabías que...?"
            onboardingHidden: false,              // tarjeta "Empieza tu BitRevs" ocultada a mano (home.js)
        },
        backup: {
            lastBackupAt: null,                   // ISO de la última exportación
            reminderDays: 14,                     // 0 = sin aviso
        },
        spotifyHistory: {
            lastImportAt: null,                   // ISO de la última importación del historial ampliado
            unreviewed:   [],                     // álbumes muy escuchados que aún no tienes (Inicio)
            artists:      [],                     // [{ key: artista normalizado, first, plays, msPlayed }]
        },
        statsfm: {
            user:       '',                       // usuario de stats.fm (perfil público)
            lastSyncAt: null,                     // ISO de la última sincronización terminada
            artists:    [],                       // [{ key: artista normalizado, plays, msPlayed }] (solo los tuyos)
            unreviewed: [],                       // álbumes muy escuchados que aún no tienes (Inicio)
        },
        letterboxd: {
            lastImportAt: null,                   // ISO de la última importación terminada
            staleDays:    30,                     // días hasta que el botón se apaga (0 = no caduca)
        },
    };

    const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
    function merge(base, over) {
        if (!isObj(over)) return structuredClone(base);
        const out = {};
        for (const k of Object.keys(base)) {
            if (isObj(base[k])) out[k] = merge(base[k], over[k]);
            else out[k] = over[k] !== undefined ? over[k] : base[k];
        }
        return out;
    }

    // Inicio: conservar el orden guardado y añadir secciones nuevas al final
    function normalizeHome(s) {
        const known = HOME_SECTIONS.map(([id]) => id);
        const saved = (s.home.sections || []).filter(x => x && known.includes(x.id));
        // Una sección nueva entra detrás de la que tiene antes en la lista (no al final del todo)
        known.forEach((id, i) => {
            if (saved.some(x => x.id === id)) return;
            const after = saved.findIndex(x => x.id === known[i - 1]);
            saved.splice(after + 1, 0, { id, visible: true });
        });
        s.home.sections = saved;
        return s;
    }

    function readCache() {
        try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
    }
    function writeCache(s) {
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(s)); } catch {}
    }

    let current = normalizeHome(merge(DEFAULTS, readCache()));

    // ── Tema (claro / oscuro / automático) ──────────────────────────────
    const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    function applyTheme() {
        const pref = current.display.theme;
        const dark = pref === 'dark' || (pref === 'auto' && darkQuery && darkQuery.matches);
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    }
    applyTheme();
    if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);

    function getPath(obj, path) {
        return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
    }
    function setPath(obj, path, value) {
        const keys = path.split('.');
        let o = obj;
        keys.slice(0, -1).forEach(k => { if (!isObj(o[k])) o[k] = {}; o = o[k]; });
        o[keys[keys.length - 1]] = value;
    }

    async function saveToCloud() {
        if (typeof saveItemToDB !== 'function') return;
        try { await saveItemToDB('userProfile', { key: 'settings', ...current }); }
        catch (err) { console.error('No se pudieron guardar los ajustes en la nube:', err); }
    }

    window.brSettings = {
        DEFAULTS,
        HOME_SECTIONS,
        CARD_FIELDS,

        get(path) {
            const v = getPath(current, path);
            return v !== undefined ? v : getPath(DEFAULTS, path);
        },

        all() { return structuredClone(current); },

        // Página que se abre al entrar (index.html y después de iniciar sesión)
        START_PAGES: [
            ['home.html', 'Inicio'], ['music.html', 'Música'], ['movies.html', 'Películas'],
            ['series.html', 'Series'], ['top.html', 'Top'], ['wrapped.html', 'Wrapped'],
            ['lists.html', 'Listas'], ['collections.html', 'Colecciones'],
        ],
        startPage() {
            const p = this.get('defaults.startPage');
            return this.START_PAGES.some(([href]) => href === p) ? p : 'home.html';
        },

        async set(path, value) {
            setPath(current, path, value);
            writeCache(current);
            if (path.startsWith('display.theme')) applyTheme();
            document.dispatchEvent(new CustomEvent('br-settings-changed', { detail: { path } }));
            await saveToCloud();
        },

        // Cambia varios a la vez: { 'ranking.starFirst': false, ... }
        async setMany(patch) {
            Object.entries(patch).forEach(([p, v]) => setPath(current, p, v));
            writeCache(current);
            applyTheme();
            document.dispatchEvent(new CustomEvent('br-settings-changed', { detail: { paths: Object.keys(patch) } }));
            await saveToCloud();
        },

        async reset() {
            current = normalizeHome(merge(DEFAULTS, null));
            writeCache(current);
            applyTheme();
            await saveToCloud();
        },

        // Trae los ajustes de la nube. Devuelve true si algo cambió respecto a la caché.
        async syncFromCloud() {
            if (typeof waitForAuth !== 'function' || typeof myCol !== 'function') return false;
            let cloud;
            try {
                await waitForAuth();
                const doc = await myCol('userProfile').doc('settings').get();
                cloud = doc.exists ? doc.data() : null;
            } catch (err) {
                // Sin conexión o sin sesión: seguir con la caché y NO sobrescribir la nube
                console.warn('Ajustes: no se pudieron leer de la nube', err);
                return false;
            }
            const uid = typeof brAuth !== 'undefined' ? brAuth.currentUser?.uid : null;
            let owner = null;
            try { owner = localStorage.getItem(OWNER_KEY); } catch { /* nada */ }
            const markOwner = () => { try { if (uid) localStorage.setItem(OWNER_KEY, uid); } catch { /* nada */ } };
            if (!cloud) {               // primera vez: subir lo que haya en este navegador...
                // ...salvo que esa caché sea de otra cuenta (o de nadie conocido): entonces se empieza de cero.
                // Antes, una cuenta nueva en un navegador ya usado subía a su nube los ajustes de la anterior
                // (incluidos su usuario de stats.fm y sus artistas más escuchados).
                if (owner !== uid) {
                    current = normalizeHome(merge(DEFAULTS, null));
                    writeCache(current);
                    applyTheme();
                }
                await saveToCloud();
                markOwner();
                return false;
            }
            delete cloud.key;
            const next = normalizeHome(merge(DEFAULTS, cloud));
            const changed = JSON.stringify(next) !== JSON.stringify(current);
            current = next;
            writeCache(current);
            markOwner();
            applyTheme();
            if (changed) document.dispatchEvent(new CustomEvent('br-settings-changed', { detail: { fromCloud: true } }));
            return changed;
        },
    };
})();
