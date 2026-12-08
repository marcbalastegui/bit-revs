// statsfm-sync.js - Sincronizar tus escuchas de stats.fm con los álbumes (a mano)
//
// Se lanza desde el botón de stats.fm de la cabecera (bitrevs-ui.js lo carga al pulsar
// "Sincronizar ahora") o desde Ajustes → Datos. No hay sincronización automática: cada vez
// son ~25 peticiones a stats.fm y una escritura por álbum que cambia.
//
// API pública de stats.fm (sin token, el perfil tiene que ser público):
//   /users/{u}/top/tracks?range=lifetime&limit=500&offset=N   → hasta 10.000 canciones
//   /users/{u}/top/artists?range=lifetime&limit=500           → artistas
//   /users/{u}/top/albums?range=lifetime&limit=500            → álbumes (para "Pendientes")
// Para el Wrapped por año y mes (al final, statsfmSync.period): los mismos tops con
// after/before en vez de range, /streams/stats (totales) y /streams/stats/dates (por año, mes,
// hora y día). Por álbum, /streams/albums/{id}/stats/dates (statsfmSync.when pinta los gráficos).
//
// Qué se guarda (stats.fm MANDA sobre el historial de Spotify; ver albumPlayStats en db.js):
//   album.statsfm = { plays, msPlayed, matchedTracks, replayScore, updatedAt }
//   track.sfPlays / track.sfMs en cada canción reconocida
//   Ajustes: statsfm.{ user, lastSyncAt, artists[], unreviewed[] }
//
// Las reproducciones de un álbum son la SUMA de sus canciones con el total de cada una en
// stats.fm: así cuentan también las escuchas del single o de otra edición de la misma canción
// (stats.fm las junta en el top de canciones, pero no se las suma al álbum).

(function () {
    const API = 'https://api.stats.fm/api/v1';
    const PAGE = 500;              // máximo que acepta stats.fm por petición
    const MAX_TRACKS = 10000;      // tope de stats.fm para el top de canciones
    let running = false;

    // ── Normalizar nombres (mismo criterio que el historial de Spotify) ─────
    const norm  = s => (typeof normName === 'function' ? normName(s) : String(s || '').toLowerCase().trim());
    const loose = s => (typeof looseTitle === 'function' ? looseTitle(s) : norm(s));
    // "Song - feat. X" / "Song (feat. X)" / "Song - 2011 Remaster" → "song"
    const trackKey = s => loose(String(s || '').replace(/\s*[-–]\s*(feat\.?|ft\.?|featuring|with)\s+.+$/i, ''));
    const artistsOf = s => {
        const parts = String(s || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\bwith\b)\s*/i).map(norm).filter(Boolean);
        return new Set([norm(s), ...parts].filter(Boolean));
    };
    const overlaps = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };

    // ── Peticiones ───────────────────────────────────────────────────────────
    async function getJson(path) {
        for (let attempt = 0; attempt < 4; attempt++) {
            let res;
            try { res = await fetch(API + path, { headers: { accept: 'application/json' } }); }
            catch { throw new Error('No se pudo conectar con stats.fm. Revisa tu conexión.'); }
            if (res.status === 429 || res.status >= 500) {
                await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
                continue;
            }
            if (res.status === 404) throw Object.assign(new Error('No existe ese usuario de stats.fm.'), { code: 404 });
            if (res.status === 401 || res.status === 403) {
                throw Object.assign(new Error('Ese perfil de stats.fm es privado. Hazlo público en stats.fm para sincronizar.'), { code: res.status });
            }
            if (!res.ok) throw new Error(`stats.fm respondió ${res.status}.`);
            return res.json();
        }
        throw new Error('stats.fm está ocupado. Prueba otra vez en un rato.');
    }

    // query: 'range=lifetime' o 'after=…&before=…' (milisegundos; con Plus vale cualquier periodo)
    async function getAll(user, kind, maxItems, onPage, query = 'range=lifetime') {
        const out = [];
        for (let offset = 0; offset < maxItems; offset += PAGE) {
            const data = await getJson(`/users/${encodeURIComponent(user)}/top/${kind}?${query}&limit=${PAGE}&offset=${offset}`);
            const items = Array.isArray(data && data.items) ? data.items : [];
            out.push(...items);
            if (onPage) onPage(out.length);
            if (items.length < PAGE) break;
        }
        return out;
    }

    // ── Cruzar con tus álbumes ───────────────────────────────────────────────
    // Devuelve un índice: clave de canción → [{ streams, playedMs, artists:Set, albums:[títulos] }]
    function indexTracks(items) {
        const byKey = new Map();
        items.forEach(it => {
            const t = it && it.track;
            if (!t || !t.name) return;
            const k = trackKey(t.name);
            if (!k) return;
            const entry = {
                streams:  Number(it.streams) || 0,
                playedMs: Number(it.playedMs) || 0,
                artists:  new Set((t.artists || []).map(a => norm(a && a.name)).filter(Boolean)),
                albums:   (t.albums || []).map(a => loose(a && a.name)).filter(Boolean),
            };
            if (!byKey.has(k)) byKey.set(k, []);
            byKey.get(k).push(entry);
        });
        return byKey;
    }

    // Reproducciones de cada álbum = suma de sus canciones encontradas en el índice.
    // Devuelve [{ al, plays, ms, matched, perTrack }] (mismo orden que albums)
    function matchAlbums(albums, byKey) {
        // Títulos de tus álbumes por artista, para no sumar a un álbum la canción homónima de otro
        // ("Intro" de dos discos del mismo artista)
        const titlesByArtist = new Map();
        albums.forEach(al => artistsOf(al.artist).forEach(a => {
            if (!titlesByArtist.has(a)) titlesByArtist.set(a, new Set());
            titlesByArtist.get(a).add(loose(al.title));
        }));

        return albums.map(al => {
            const albumArtists = artistsOf(al.artist);
            (al.featuredArtists || []).forEach(f => artistsOf(f).forEach(x => albumArtists.add(x)));
            const myTitle = loose(al.title);
            const otherTitles = new Set();
            albumArtists.forEach(a => (titlesByArtist.get(a) || []).forEach(t => { if (t !== myTitle) otherTitles.add(t); }));

            let plays = 0, ms = 0, matched = 0;
            const perTrack = (al.tracks || []).map(t => {
                const cands = byKey.get(trackKey(t.title)) || [];
                const trackArtists = new Set(albumArtists);
                if (t.artist) artistsOf(t.artist).forEach(x => trackArtists.add(x));
                const hits = cands.filter(c => {
                    if (!overlaps(c.artists, trackArtists)) return false;
                    // Si la canción es de OTRO de tus álbumes (y no de este), no cuenta aquí
                    if (c.albums.length && !c.albums.includes(myTitle) && c.albums.some(x => otherTitles.has(x))) return false;
                    return true;
                });
                if (!hits.length) return null;
                const tp = hits.reduce((n, c) => n + c.streams, 0);
                const tm = hits.reduce((n, c) => n + c.playedMs, 0);
                plays += tp; ms += tm; matched++;
                return { plays: tp, ms: tm };
            });
            return { al, plays, ms, matched, perTrack };
        });
    }

    // Calcula album.statsfm y los sfPlays de cada canción. Devuelve { changed, stats }
    function applyToAlbums(albums, byKey, nowIso) {
        const results = matchAlbums(albums, byKey);

        // "Volver a escucharlo": reproducciones por canción, en percentil (0-10)
        const withPlays = results.filter(r => r.plays > 0);
        const songs = r => Math.max(1, (r.al.tracks || []).filter(t => !t.isInterlude).length);
        const ranked = [...withPlays].sort((a, b) => a.plays / songs(a) - b.plays / songs(b));
        ranked.forEach((r, i) => { r.replay = ranked.length > 1 ? Math.round(i / (ranked.length - 1) * 100) / 10 : 5; });

        const changed = [];
        results.forEach(r => {
            const al = r.al;
            const before = JSON.stringify([al.statsfm && [al.statsfm.plays, al.statsfm.msPlayed, al.statsfm.matchedTracks, al.statsfm.replayScore],
                (al.tracks || []).map(t => [t.sfPlays, t.sfMs])]);
            if (r.plays > 0) {
                al.statsfm = { plays: r.plays, msPlayed: r.ms, matchedTracks: r.matched, replayScore: r.replay, updatedAt: nowIso };
                (al.tracks || []).forEach((t, i) => {
                    const p = r.perTrack[i];
                    if (p) { t.sfPlays = p.plays; t.sfMs = p.ms; }
                    else { delete t.sfPlays; delete t.sfMs; }
                });
            } else {
                delete al.statsfm;
                (al.tracks || []).forEach(t => { delete t.sfPlays; delete t.sfMs; });
            }
            const after = JSON.stringify([al.statsfm && [al.statsfm.plays, al.statsfm.msPlayed, al.statsfm.matchedTracks, al.statsfm.replayScore],
                (al.tracks || []).map(t => [t.sfPlays, t.sfMs])]);
            if (before !== after) changed.push(al);
        });
        return {
            changed,
            matchedAlbums: withPlays.length,
            missing: results.filter(r => r.plays === 0 && (r.al.tracks || []).length).map(r => r.al),
            matchedTracks: results.reduce((n, r) => n + r.matched, 0),
        };
    }

    function artistsSummary(items, albums) {
        const mine = new Set();
        albums.forEach(al => {
            artistsOf(al.artist).forEach(a => mine.add(a));
            (al.featuredArtists || []).forEach(f => mine.add(norm(f)));
        });
        const out = new Map();
        items.forEach(it => {
            const a = it && it.artist;
            const key = norm(a && a.name);
            if (!key || !mine.has(key)) return;
            const cur = out.get(key) || { key, plays: 0, msPlayed: 0 };
            cur.plays += Number(it.streams) || 0;
            cur.msPlayed += Number(it.playedMs) || 0;
            out.set(key, cur);
        });
        return [...out.values()];
    }

    function unreviewedSummary(items, albums) {
        const mine = albums.map(al => ({ title: loose(al.title), artists: artistsOf(al.artist) }));
        return items
            .filter(it => it && it.album && (Number(it.streams) || 0) >= 10)
            .filter(it => {
                const title = loose(it.album.name);
                const artists = new Set((it.album.artists || []).map(a => norm(a && a.name)).filter(Boolean));
                return !mine.some(m => m.title === title && overlaps(m.artists, artists));
            })
            .slice(0, 30)
            .map(it => ({
                artist:   (it.album.artists && it.album.artists[0] && it.album.artists[0].name) || '',
                album:    it.album.name,
                plays:    Number(it.streams) || 0,
                msPlayed: Number(it.playedMs) || 0,
                image:    /^https:\/\//.test(it.album.image || '') ? it.album.image : '',
            }));
    }

    // ── Aviso de progreso (esquina inferior) ─────────────────────────────────
    function toast() {
        let el = document.getElementById('statsfm-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'statsfm-toast';
            el.className = 'statsfm-toast';
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
            el.innerHTML = `
                <div class="statsfm-toast-head">
                    <span class="statsfm-toast-title"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3.6" y="11.5" width="4.4" height="8.5" rx="2.2"/><rect x="9.8" y="4" width="4.4" height="16" rx="2.2"/><rect x="16" y="8.5" width="4.4" height="11.5" rx="2.2"/></svg>stats.fm</span>
                    <button type="button" class="statsfm-toast-close" aria-label="Cerrar"><span class="icon icon-x" aria-hidden="true"></span></button>
                </div>
                <div class="statsfm-toast-text"></div>
                <div class="statsfm-toast-bar"><div></div></div>
                <div class="statsfm-toast-extra"></div>`;
            el.querySelector('.statsfm-toast-close').addEventListener('click', () => { if (!running) el.remove(); });
            document.body.appendChild(el);
        }
        return {
            set(text, pct) {
                el.querySelector('.statsfm-toast-text').textContent = text;
                const bar = el.querySelector('.statsfm-toast-bar');
                bar.hidden = pct === null || pct === undefined;
                if (!bar.hidden) bar.firstElementChild.style.width = `${Math.max(2, Math.min(100, pct))}%`;
                el.classList.toggle('busy', running);
            },
            extra(html) { el.querySelector('.statsfm-toast-extra').innerHTML = html || ''; },
            error() { el.classList.add('error'); },
        };
    }

    // ── Pedir el usuario (primera vez o "Cambiar usuario") ──────────────────
    function askUser(current) {
        return new Promise(resolve => {
            document.getElementById('statsfm-user-modal')?.remove();
            document.body.insertAdjacentHTML('beforeend', `
                <div id="statsfm-user-modal" class="modal" role="dialog" aria-modal="true" aria-labelledby="statsfm-user-title">
                    <div class="modal-content statsfm-user-modal">
                        <h2 id="statsfm-user-title">Tu usuario de stats.fm</h2>
                        <p class="statsfm-user-help">El que sale en tu perfil: stats.fm/<strong>usuario</strong>. Tu perfil tiene que ser público.</p>
                        <input type="text" id="statsfm-user-input" autocomplete="off" spellcheck="false" placeholder="usuario">
                        <div class="modal-actions">
                            <button type="button" class="secondary-btn" data-sf="cancel">Cancelar</button>
                            <button type="button" class="save-btn" data-sf="ok">Guardar</button>
                        </div>
                    </div>
                </div>`);
            const modal = document.getElementById('statsfm-user-modal');
            const input = modal.querySelector('input');
            input.value = current || '';
            const done = value => { modal.remove(); resolve(value); };
            // Acepta también el enlace entero (https://stats.fm/usuario)
            const clean = v => String(v || '').trim().replace(/^https?:\/\/(www\.)?stats\.fm\/(user\/)?/i, '').replace(/[/?#].*$/, '').replace(/^@/, '');
            modal.querySelector('[data-sf="ok"]').addEventListener('click', () => done(clean(input.value) || null));
            modal.querySelector('[data-sf="cancel"]').addEventListener('click', () => done(null));
            modal.addEventListener('click', e => { if (e.target === modal) done(null); });
            input.addEventListener('keydown', e => {
                if (e.key === 'Enter') done(clean(input.value) || null);
                if (e.key === 'Escape') done(null);
            });
            setTimeout(() => input.focus(), 30);
        });
    }

    async function changeUser() {
        const s = window.brSettings;
        const user = await askUser(s ? s.get('statsfm.user') : '');
        if (!user || !s) return null;
        await s.set('statsfm.user', user);
        return user;
    }

    // ── Sincronizar ──────────────────────────────────────────────────────────
    async function run() {
        if (running) return;
        const s = window.brSettings;
        let user = s ? s.get('statsfm.user') : '';
        if (!user) user = await changeUser();
        if (!user) return;

        running = true;
        const t = toast();
        const started = Date.now();
        try {
            t.set(`Descargando tus canciones de stats.fm (${user})…`, 2);
            const tracks = await getAll(user, 'tracks', MAX_TRACKS,
                n => t.set(`Descargando canciones: ${n.toLocaleString('es-ES')}…`, Math.min(60, n / MAX_TRACKS * 60)));
            if (!tracks.length) throw new Error('stats.fm no devuelve canciones para ese usuario. ¿Tiene historial y es público?');

            t.set('Descargando artistas y álbumes…', 62);
            const [artistItems, albumItems] = await Promise.all([
                getAll(user, 'artists', 1000),
                getAll(user, 'albums', PAGE),
            ]);

            t.set('Cruzando con tus álbumes…', 66);
            const albums = await getAllAlbumsFromDB();
            const nowIso = new Date().toISOString();
            const res = applyToAlbums(albums, indexTracks(tracks), nowIso);

            let done = 0;
            for (const al of res.changed) {
                await saveAlbumToDB(al);
                done++;
                t.set(`Guardando álbumes: ${done} de ${res.changed.length}…`, 66 + done / Math.max(1, res.changed.length) * 32);
            }

            if (s) await s.setMany({
                'statsfm.user':       user,
                'statsfm.lastSyncAt': nowIso,
                'statsfm.artists':    artistsSummary(artistItems, albums),
                'statsfm.unreviewed': unreviewedSummary(albumItems, albums),
            });

            running = false;
            const secs = Math.round((Date.now() - started) / 1000);
            t.set(`Sincronizado: ${res.matchedAlbums} álbum${res.matchedAlbums !== 1 ? 'es' : ''} y ` +
                  `${res.matchedTracks.toLocaleString('es-ES')} canciones con datos de stats.fm ` +
                  `(${res.changed.length} actualizado${res.changed.length !== 1 ? 's' : ''}, ${secs} s).`, null);
            const missingHtml = res.missing.length
                ? `<details><summary>${res.missing.length} álbum${res.missing.length !== 1 ? 'es' : ''} sin coincidencias</summary><ul>${
                    res.missing.map(a => `<li>${esc(a.title)} · ${esc(a.artist || '')}</li>`).join('')}</ul></details>`
                : '';
            t.extra(`${missingHtml}<button type="button" class="secondary-btn statsfm-reload">Recargar la página</button>`);
            document.querySelector('#statsfm-toast .statsfm-reload')?.addEventListener('click', () => window.location.reload());
            document.dispatchEvent(new CustomEvent('br-statsfm-synced', { detail: { at: nowIso } }));
        } catch (err) {
            running = false;
            console.error('stats.fm:', err);
            t.error();
            t.set(err.message || String(err), null);
            if (err.code === 404) {
                t.extra(`<button type="button" class="secondary-btn statsfm-change">Cambiar usuario</button>`);
                document.querySelector('#statsfm-toast .statsfm-change')?.addEventListener('click', async () => {
                    document.getElementById('statsfm-toast')?.remove();
                    if (await changeUser()) run();
                });
            }
        }
    }

    // ── Periodos (Wrapped por año y por mes) ────────────────────────────────
    // Se piden en directo al abrir cada periodo, sin guardar nada en la base de datos.
    // Con stats.fm Plus, los tops y las estadísticas aceptan after/before (ms) además de range.
    // Caché: en memoria y en sessionStorage (30 min), para no repetir peticiones en la visita.
    const CACHE_MS = 30 * 60 * 1000;
    const memo = new Map();
    const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'; } catch { return 'Europe/Madrid'; } };

    function cached(key, fn) {
        if (memo.has(key)) return memo.get(key);
        try {
            const raw = sessionStorage.getItem('sf:' + key);
            if (raw) {
                const { at, value } = JSON.parse(raw);
                if (Date.now() - at < CACHE_MS) { const p = Promise.resolve(value); memo.set(key, p); return p; }
            }
        } catch { /* sin sessionStorage */ }
        const p = fn().then(value => {
            try { sessionStorage.setItem('sf:' + key, JSON.stringify({ at: Date.now(), value })); } catch { /* lleno o bloqueado */ }
            return value;
        });
        p.catch(() => memo.delete(key));     // si falla, el siguiente intento vuelve a pedirlo
        memo.set(key, p);
        return p;
    }

    // setting() (db.js): viendo el BitRevs de un amigo, su usuario de stats.fm; si no, el tuyo
    const userNow = () => (typeof setting === 'function' ? setting('statsfm.user', '') : (window.brSettings && window.brSettings.get('statsfm.user'))) || '';
    const q = r => r ? `after=${Math.floor(r.after)}&before=${Math.floor(r.before)}` : 'range=lifetime';

    // Totales del periodo: { count, durationMs, tracks, artists, albums }. r = { after, before } o null (siempre)
    function totals(r) {
        const user = userNow();
        if (!user) return Promise.resolve(null);
        return cached(`${user}|totals|${q(r)}`, async () => {
            const data = await getJson(`/users/${encodeURIComponent(user)}/streams/stats?${q(r)}`);
            const it = (data && data.items) || {};
            const c = it.cardinality || {};
            return { count: Number(it.count) || 0, durationMs: Number(it.durationMs) || 0,
                     tracks: Number(c.tracks) || 0, artists: Number(c.artists) || 0, albums: Number(c.albums) || 0 };
        });
    }

    // Escuchas repartidas en el tiempo (hora local):
    //   years { '2025': n }, months { '1': n … '12': n },
    //   hours [24] (0 = de 0 a 1 h), weekDays [7] (0 = lunes … 6 = domingo; stats.fm usa 1 = lunes, 7 = domingo)
    const countsOf = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, Number(v && v.count) || 0]));
    const arrayOf  = (o, n, first) => Array.from({ length: n }, (_, i) => Number(o && o[i + first] && o[i + first].count) || 0);
    function parseDates(it) {
        return { years: countsOf(it.years), months: countsOf(it.months),
                 hours: arrayOf(it.hours, 24, 0), weekDays: arrayOf(it.weekDays, 7, 1) };
    }
    function dates(r) {
        const user = userNow();
        if (!user) return Promise.resolve(null);
        return cached(`${user}|dates2|${q(r)}`, async () => {
            const data = await getJson(`/users/${encodeURIComponent(user)}/streams/stats/dates?${q(r)}&timeZone=${encodeURIComponent(timeZone())}`);
            return parseDates((data && data.items) || {});
        });
    }

    // Lo mismo para un álbum. ids: sus ids de stats.fm (edición normal, deluxe…), se suman
    function albumDates(ids, r) {
        const user = userNow();
        if (!user || !ids || !ids.length) return Promise.resolve(null);
        const one = id => cached(`${user}|adates|${id}|${q(r)}`, async () => {
            const data = await getJson(`/users/${encodeURIComponent(user)}/streams/albums/${encodeURIComponent(id)}/stats/dates?${q(r)}&timeZone=${encodeURIComponent(timeZone())}`);
            return parseDates((data && data.items) || {});
        });
        return Promise.all(ids.map(one)).then(list => {
            const sum = (k, n) => Array.from({ length: n }, (_, i) => list.reduce((s, d) => s + (d[k][i] || 0), 0));
            const hours = sum('hours', 24);
            return { hours, weekDays: sum('weekDays', 7), count: hours.reduce((a, b) => a + b, 0) };
        });
    }

    // Ids de stats.fm de tus álbumes según tu top de álbumes del periodo (siempre: los 1000 primeros).
    // Devuelve { idDeTuÁlbum: [idsDeStatsfm] }. Un álbum casi sin escuchas puede no salir.
    function albumIds(r, albums) {
        const user = userNow();
        if (!user) return Promise.resolve({});
        return cached(`${user}|topalbums|${q(r)}`, async () => {
            const items = await getAll(user, 'albums', r ? PAGE : 1000, null, q(r));
            return items.filter(it => it && it.album && it.album.id).map(it => ({
                id: it.album.id, k: loose(it.album.name),
                a: (it.album.artists || []).map(x => norm(x && x.name)).filter(Boolean),
            }));
        }).then(list => {
            const byTitle = new Map();
            list.forEach(x => { if (!byTitle.has(x.k)) byTitle.set(x.k, []); byTitle.get(x.k).push(x); });
            const out = {};
            albums.forEach(al => {
                const arts = artistsOf(al.artist);
                (al.featuredArtists || []).forEach(f => artistsOf(f).forEach(x => arts.add(x)));
                const ids = (byTitle.get(loose(al.title)) || []).filter(x => overlaps(new Set(x.a), arts)).map(x => x.id);
                if (ids.length) out[al.id] = [...new Set(ids)];
            });
            return out;
        });
    }

    // ── Cuándo escuchas: gráficos y frases (Wrapped y página del álbum) ─────
    const SLOTS = [
        { key: 'madrugada', name: 'madrugada', range: 'de 0 a 6 h',   from: 0,  to: 6 },
        { key: 'manana',    name: 'mañana',    range: 'de 6 a 12 h',  from: 6,  to: 12 },
        { key: 'tarde',     name: 'tarde',     range: 'de 12 a 21 h', from: 12, to: 21 },
        { key: 'noche',     name: 'noche',     range: 'de 21 a 24 h', from: 21, to: 24 },
    ];
    const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    const DAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    const total = arr => arr.reduce((a, b) => a + b, 0);
    const pct = x => Math.round(x * 100);
    const argmax = arr => arr.reduce((best, v, i) => v > arr[best] ? i : best, 0);

    // Parte de las escuchas en cada franja (y el finde): { madrugada: 0.04, …, finde: 0.2 }
    function shares(d) {
        const h = total(d.hours) || 1, w = total(d.weekDays) || 1;
        const out = {};
        SLOTS.forEach(s => { out[s.key] = total(d.hours.slice(s.from, s.to)) / h; });
        out.finde = (d.weekDays[5] + d.weekDays[6]) / w;
        return out;
    }

    function barsHtml(values, labels, title, cls) {
        const max = Math.max(1, ...values), peak = argmax(values);
        return `<div class="when-bars ${cls}" role="img" aria-label="${esc(title)}">${values.map((v, i) => `
            <div class="when-col" title="${esc(labels.tip(i))}: ${v.toLocaleString('es-ES')} escucha${v !== 1 ? 's' : ''}">
                <div class="when-bar${i === peak && v > 0 ? ' peak' : ''}" style="height:${Math.max(v ? 4 : 0, Math.round(v / max * 100))}%"></div>
                <span class="when-label">${labels.show(i)}</span>
            </div>`).join('')}</div>`;
    }

    // Dos gráficos: por hora (0-23) y por día de la semana
    function chartsHtml(d) {
        return `
            <div class="when-charts">
                <div class="when-chart when-chart-hours">
                    <div class="when-chart-title">Por hora</div>
                    ${barsHtml(d.hours, { tip: i => `De ${i} a ${i + 1} h`, show: i => i % 6 === 0 ? `${i} h` : '' }, 'Escuchas por hora del día', 'hours')}
                </div>
                <div class="when-chart when-chart-days">
                    <div class="when-chart-title">Por día</div>
                    ${barsHtml(d.weekDays, { tip: i => DAYS[i][0].toUpperCase() + DAYS[i].slice(1), show: i => DAY_LETTERS[i] }, 'Escuchas por día de la semana', 'days')}
                </div>
            </div>`;
    }

    // Reparto por franjas: "Madrugada 4 % · Mañana 31 % …"
    function slotsHtml(d) {
        const s = shares(d);
        return `<div class="when-slots">${SLOTS.map(x => `
            <div class="when-slot"><span class="when-slot-name">${x.name[0].toUpperCase() + x.name.slice(1)}</span><strong>${pct(s[x.key])}&nbsp;%</strong><span class="when-slot-range">${x.range}</span></div>`).join('')}</div>`;
    }

    // Tu reparto general: "Tu hora punta son las 10 h y tu día, el martes."
    function generalPhrase(d) {
        if (!total(d.hours)) return '';
        const h = argmax(d.hours), day = argmax(d.weekDays);
        return `Tu hora punta son las <strong>${h} h</strong> y tu día con más música, el <strong>${DAYS[day]}</strong>.`;
    }

    // Frase de un álbum comparado con el resto de tu música (base), o '' si hay pocas escuchas
    function albumPhrase(d, base) {
        if (!d || d.count < 10) return '';
        const a = shares(d), g = base && total(base.hours) ? shares(base) : null;
        let text;
        // La franja que más se sale de lo normal: más puntos por encima de tu reparto general
        // (con solo la proporción, la madrugada ganaría siempre porque en general casi no suena)
        const best = SLOTS.map(s => ({ s, share: a[s.key], lift: g && g[s.key] ? a[s.key] / g[s.key] : 0, extra: g ? a[s.key] - g[s.key] : 0 }))
            .filter(x => x.share >= 0.15 && x.lift >= 1.4).sort((x, y) => y.extra - x.extra)[0];
        if (best) {
            text = `Es tu álbum de <strong>${best.s.name}</strong>: el ${pct(best.share)}&nbsp;% de sus escuchas son ${best.s.range}` +
                   ` (en tu música en general, el ${pct(g[best.s.key])}&nbsp;%).`;
        } else {
            text = `Lo escuchas a cualquier hora, como el resto de tu música. Su hora punta: las <strong>${argmax(d.hours)} h</strong>.`;
        }
        if (g && g.finde && a.finde / g.finde >= 1.4 && a.finde >= 0.3) text += ` Y suena sobre todo el <strong>finde</strong> (${pct(a.finde)}&nbsp;%).`;
        else if (total(d.weekDays) >= 10) text += ` Su día: el <strong>${DAYS[argmax(d.weekDays)]}</strong>.`;
        return text;
    }

    // Tu álbum de cada momento. list: [{ album, d }] (d de albumDates), base: tu reparto general.
    // Para cada franja (y el finde), el álbum que más se sale de lo normal en ella; sin repetir álbum.
    function moments(list, base) {
        if (!base) return [];
        const g = shares(base);
        const slots = [...SLOTS.map(s => ({ key: s.key, title: `De ${s.name}`, range: s.range })),
                       { key: 'finde', title: 'El finde', range: 'sábado y domingo' }];
        const cands = [];
        list.filter(x => x.d && x.d.count >= 10).forEach(x => {
            const a = shares(x.d);
            slots.forEach(s => {
                const n = s.key === 'finde' ? x.d.weekDays[5] + x.d.weekDays[6]
                        : total(x.d.hours.slice(SLOTS.find(t => t.key === s.key).from, SLOTS.find(t => t.key === s.key).to));
                if (n < 3 || a[s.key] < 0.1 || !g[s.key]) return;
                cands.push({ slot: s, album: x.album, share: a[s.key], base: g[s.key], lift: a[s.key] / g[s.key], extra: a[s.key] - g[s.key] });
            });
        });
        cands.sort((p, q2) => q2.extra - p.extra);      // más puntos por encima de lo normal primero
        const usedA = new Set(), usedS = new Set(), out = [];
        cands.forEach(c => {
            if (c.lift < 1.15 || usedA.has(c.album.id) || usedS.has(c.slot.key)) return;
            usedA.add(c.album.id); usedS.add(c.slot.key); out.push(c);
        });
        return slots.map(s => out.find(c => c.slot.key === s.key)).filter(Boolean);
    }

    // Reproducciones de tus álbumes en el periodo, contadas igual que en la sincronización
    // (suma de sus canciones). Devuelve { byAlbum: { id: { plays, ms } }, tracks }
    function albumPlays(r, albums, onProgress) {
        const user = userNow();
        if (!user || !r) return Promise.resolve(null);
        return cached(`${user}|albums|${q(r)}|${albums.length}`, async () => {
            const items = await getAll(user, 'tracks', MAX_TRACKS, onProgress, q(r));
            const byAlbum = {};
            matchAlbums(albums, indexTracks(items)).forEach(m => {
                if (m.plays > 0) byAlbum[m.al.id] = { plays: m.plays, ms: m.ms };
            });
            return { byAlbum, tracks: items.length };
        });
    }

    window.statsfmSync = {
        run, changeUser, isRunning: () => running,
        period: { totals, dates, albumPlays, albumDates, albumIds },
        when: { chartsHtml, slotsHtml, generalPhrase, albumPhrase, moments, shares },
    };
    // Para pruebas
    window._statsfm = { trackKey, artistsOf, indexTracks, matchAlbums, applyToAlbums, artistsSummary, unreviewedSummary };
})();
