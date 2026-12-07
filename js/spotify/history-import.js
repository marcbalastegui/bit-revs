// history-import.js - Importar el historial ampliado de Spotify (menú de Spotify → Importar datos)
//
// 1. En Spotify: Cuenta → Privacidad → Descargar tus datos → "Historial de streaming ampliado".
//    Llega por correo (puede tardar hasta 30 días). Se descomprime el .zip.
// 2. Aquí se eligen los Streaming_History_Audio_*.json (todos a la vez; también de varias
//    descargas: las reproducciones repetidas se cuentan una sola vez).
// 3. Se cruzan con tus álbumes de BitRevs (artista + título) y se guarda en cada uno:
//      album.spotifyStats = { plays, msPlayed, skips, firstPlayed, lastPlayed, byYear, updatedAt,
//                             playsBeforeReview, replayScore }
//        playsBeforeReview: reproducciones antes del día en que lo puntuaste (reviewDate)
//        replayScore: 0-10 según cuántas veces lo vuelves a poner comparado con tus otros
//                     álbumes (reproducciones por canción, en percentil). Lo usa el factor
//                     opcional "Volver a escucharlo" de Ajustes → Nota del álbum.
//      Ajustes (spotifyHistory): los álbumes más escuchados que aún no tienes (Pendientes
//      de reseñar en Inicio) y, de tus artistas, cuándo los escuchaste por primera vez.
//      Normalizar un nombre de artista para buscarlo: window._spotifyHistory.norm
//      track.plays / track.msPlayed en las canciones que se reconocen
//
// Una reproducción cuenta a partir de 30 segundos (el mismo criterio que usa Spotify).
// Los minutos suman todo lo escuchado, también lo que saltaste antes.
// Cada importación sustituye los datos anteriores: el historial ampliado es siempre completo.

(function () {
    const MIN_PLAY_MS = 30000;

    // ── Normalizar nombres para cruzarlos ──────────────────────────────────
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
    // Sin "(Deluxe)", "[Remastered]", "- 2011 Remaster", "(feat. X)"...
    const loose = s => norm(String(s || '')
        .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '')
        .replace(/\s+[-–]\s+.*$/, '')) || norm(s);
    const trackKey = s => loose(String(s || '').replace(/\s*[-–]\s*(feat\.?|ft\.?|featuring|with)\s+.+$/i, ''));
    const artistsOf = s => {
        const full = norm(s);
        const parts = String(s || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b)\s*/i).map(norm).filter(Boolean);
        return new Set([full, ...parts]);
    };

    // ── Juntar el historial: un resumen por álbum (y por canción) ─────────
    // rows: filas de los Streaming_History_Audio_*.json. seen: claves ya contadas (para varias descargas)
    function aggregate(rows, acc, seen) {
        for (const r of rows) {
            const track = r.master_metadata_track_name;
            const album = r.master_metadata_album_album_name;
            const artist = r.master_metadata_album_artist_name;
            if (!track || !album || !artist) continue;                 // podcasts, audiolibros, vídeos
            const id = `${r.ts}|${r.spotify_track_uri}|${r.ms_played}`;
            if (seen.has(id)) continue;
            seen.add(id);

            const key = `${norm(artist)}|${loose(album)}`;
            let a = acc.albums.get(key);
            if (!a) {
                a = { artist, album, plays: 0, msPlayed: 0, skips: 0, first: r.ts, last: r.ts, byYear: {}, tracks: new Map(), times: [] };
                acc.albums.set(key, a);
            }
            const ms = r.ms_played || 0;
            const counted = ms >= MIN_PLAY_MS;
            a.msPlayed += ms;
            if (counted) {
                a.plays++;
                a.times.push(r.ts);
                const y = r.ts.slice(0, 4);
                a.byYear[y] = (a.byYear[y] || 0) + 1;
            }
            if (r.skipped) a.skips++;
            if (r.ts < a.first) a.first = r.ts;
            if (r.ts > a.last)  a.last  = r.ts;

            const tk = trackKey(track);
            const t = a.tracks.get(tk) || { title: track, plays: 0, msPlayed: 0 };
            t.msPlayed += ms;
            if (counted) t.plays++;
            a.tracks.set(tk, t);

            // Por artista (del álbum): primera escucha y totales, para su página
            const ak = norm(artist);
            const ar = acc.artists.get(ak) || { name: artist, first: r.ts, plays: 0, msPlayed: 0 };
            if (r.ts < ar.first) ar.first = r.ts;
            ar.msPlayed += ms;
            if (counted) ar.plays++;
            acc.artists.set(ak, ar);

            acc.total++;
            if (counted) acc.plays++;
            acc.msPlayed += ms;
            if (!acc.first || r.ts < acc.first) acc.first = r.ts;
            if (!acc.last  || r.ts > acc.last)  acc.last  = r.ts;
        }
        return acc;
    }
    const newAcc = () => ({ albums: new Map(), artists: new Map(), total: 0, plays: 0, msPlayed: 0, first: '', last: '' });

    // ── Cruzar con los álbumes de BitRevs ──────────────────────────────────
    // Devuelve [{ album (BitRevs), stats: [resúmenes de Spotify que encajan] }]
    function matchAlbums(acc, myAlbums) {
        const byTitle = new Map();
        myAlbums.forEach(al => {
            const k = loose(al.title);
            if (!byTitle.has(k)) byTitle.set(k, []);
            byTitle.get(k).push({ al, artists: artistsOf(al.artist) });
        });
        const matches = new Map();      // id de BitRevs → { album, stats[] }
        acc.albums.forEach(s => {
            const candidates = byTitle.get(loose(s.album)) || [];
            const artist = norm(s.artist);
            const hit = candidates.find(c => c.artists.has(artist));
            if (!hit) return;
            if (!matches.has(hit.al.id)) matches.set(hit.al.id, { album: hit.al, stats: [] });
            matches.get(hit.al.id).stats.push(s);   // p. ej. edición normal + deluxe
        });
        return [...matches.values()];
    }

    // Suma los resúmenes que encajan con un álbum y los aplica a él y a sus canciones
    function applyStats(album, statsList, nowIso, replayScore) {
        const sum = { plays: 0, msPlayed: 0, skips: 0, first: '', last: '', byYear: {}, tracks: new Map() };
        // Reproducciones antes de puntuarlo (hasta el final del día de reviewDate, hora local)
        let before = null;
        if (/^\d{4}-\d{2}-\d{2}$/.test(album.reviewDate || '')) {
            const [y, m, d] = album.reviewDate.split('-').map(Number);
            const limit = new Date(y, m - 1, d + 1).toISOString();
            before = statsList.reduce((n, s) => n + s.times.filter(t => t < limit).length, 0);
        }
        statsList.forEach(s => {
            sum.plays += s.plays; sum.msPlayed += s.msPlayed; sum.skips += s.skips;
            if (!sum.first || s.first < sum.first) sum.first = s.first;
            if (!sum.last  || s.last  > sum.last)  sum.last  = s.last;
            Object.entries(s.byYear).forEach(([y, n]) => { sum.byYear[y] = (sum.byYear[y] || 0) + n; });
            s.tracks.forEach((t, k) => {
                const cur = sum.tracks.get(k) || { plays: 0, msPlayed: 0 };
                cur.plays += t.plays; cur.msPlayed += t.msPlayed;
                sum.tracks.set(k, cur);
            });
        });
        const toDay = iso => (typeof localDateStr === 'function' ? localDateStr(new Date(iso)) : iso.slice(0, 10));
        album.spotifyStats = {
            plays: sum.plays, msPlayed: sum.msPlayed, skips: sum.skips,
            firstPlayed: toDay(sum.first), lastPlayed: toDay(sum.last),
            byYear: sum.byYear, updatedAt: nowIso,
            playsBeforeReview: before ?? undefined,
            replayScore: replayScore ?? undefined,
        };
        let matchedTracks = 0;
        (album.tracks || []).forEach(t => {
            const hit = sum.tracks.get(trackKey(t.title));
            if (hit) { t.plays = hit.plays; t.msPlayed = hit.msPlayed; matchedTracks++; }
            else { delete t.plays; delete t.msPlayed; }
        });
        return { plays: sum.plays, msPlayed: sum.msPlayed, matchedTracks };
    }

    // ── Leer el .zip de Spotify sin descomprimirlo a mano ─────────────────
    // Lector mínimo de ZIP: busca el directorio central y descomprime (deflate) con
    // DecompressionStream, que ya traen los navegadores. Devuelve [{ name, text() }].
    async function zipEntries(file) {
        const buf  = new Uint8Array(await file.arrayBuffer());
        const view = new DataView(buf.buffer);
        let eocd = -1;
        for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
            if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw new Error('No es un .zip válido');
        const count = view.getUint16(eocd + 10, true);
        let p = view.getUint32(eocd + 16, true);
        const utf8 = new TextDecoder();
        const entries = [];
        for (let n = 0; n < count && view.getUint32(p, true) === 0x02014b50; n++) {
            const method = view.getUint16(p + 10, true);
            const size   = view.getUint32(p + 20, true);
            const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true);
            const local  = view.getUint32(p + 42, true);
            const name   = utf8.decode(buf.subarray(p + 46, p + 46 + nameLen));
            p += 46 + nameLen + extraLen + commentLen;
            const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
            const data  = buf.subarray(start, start + size);
            entries.push({
                name,
                text: async () => {
                    if (method === 0) return utf8.decode(data);
                    if (method !== 8) throw new Error(`Compresión no soportada en ${name}`);
                    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
                    return new Response(stream).text();
                },
            });
        }
        return entries;
    }

    // ── Formato ────────────────────────────────────────────────────────────
    const fmtInt = n => Number(n || 0).toLocaleString('es-ES');
    const fmtTime = ms => {
        const min = Math.round((ms || 0) / 60000);
        return min < 60 ? `${min} min` : `${fmtInt(Math.round(min / 60))} h`;
    };
    const fmtMonth = iso => iso ? new Date(iso).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }) : '';
    const escHtml = s => (typeof esc === 'function' ? esc(s) : String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`));

    // ── INTERFAZ ───────────────────────────────────────────────────────────
    const $ = id => document.getElementById(id);
    let acc = newAcc(), matches = [], myAlbums = [], running = false, cancelled = false, step = 'files';
    let unreviewed = [], artistStats = [];

    function modalHtml() {
        return `
        <div id="sh-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="sh-title">
            <div class="modal-content lb-modal">
                <h2 id="sh-title">Importar historial de Spotify</h2>

                <div id="sh-step-files">
                    <ol class="lb-steps">
                        <li>En Spotify ve a <strong>Cuenta → Privacidad → Descargar tus datos</strong> y pide el <strong>Historial de streaming ampliado</strong>. Llega por correo como un .zip.</li>
                        <li>Elige aquí el <code>.zip</code> tal cual, o los <code>Streaming_History_Audio_*.json</code> si ya lo descomprimiste. Si tienes varias descargas, puedes elegirlas todas: lo repetido cuenta una sola vez.</li>
                    </ol>
                    <label class="lb-file-drop" for="sh-files">
                        <input type="file" id="sh-files" accept=".zip,.json,application/zip,application/json" multiple>
                        <span id="sh-files-text">Elegir el .zip o los .json</span>
                    </label>
                    <p class="settings-help">Una reproducción cuenta a partir de 30 segundos, como en Spotify. Los archivos se leen en tu navegador: solo se guardan los totales de tus álbumes.</p>
                    <p class="settings-message" id="sh-files-msg"></p>
                </div>

                <div id="sh-step-preview" class="hidden">
                    <p class="lb-summary" id="sh-summary"></p>
                    <div class="lb-list-tools">
                        <button type="button" class="secondary-btn" data-sh-select="all">Marcar todos</button>
                        <button type="button" class="secondary-btn" data-sh-select="none">Desmarcar todos</button>
                    </div>
                    <div class="lb-list" id="sh-list"></div>
                    <div class="lb-errors" id="sh-extra"></div>
                </div>

                <div id="sh-step-progress" class="hidden">
                    <div class="lb-progress"><div class="lb-progress-bar sh-progress-bar" id="sh-progress-bar"></div></div>
                    <p class="lb-progress-text" id="sh-progress-text"></p>
                    <div class="lb-errors" id="sh-errors"></div>
                </div>

                <div class="modal-actions">
                    <button type="button" class="secondary-btn" id="sh-cancel">Cancelar</button>
                    <button type="button" class="save-btn" id="sh-next" disabled>Continuar</button>
                </div>
            </div>
        </div>`;
    }

    function showStep(name) {
        step = name;
        ['files', 'preview', 'progress'].forEach(s => $(`sh-step-${s}`).classList.toggle('hidden', s !== name));
        $('sh-next').textContent = name === 'files' ? 'Continuar' : name === 'preview' ? 'Importar' : 'Cerrar';
    }

    function open() {
        if (!$('sh-modal')) {
            document.body.insertAdjacentHTML('beforeend', modalHtml());
            $('sh-files').addEventListener('change', onFiles);
            $('sh-next').addEventListener('click', onNext);
            $('sh-cancel').addEventListener('click', close);
            $('sh-modal').addEventListener('click', e => { if (e.target.id === 'sh-modal' && !running) close(); });
            document.querySelectorAll('[data-sh-select]').forEach(b => b.addEventListener('click', () => {
                const on = b.dataset.shSelect === 'all';
                $('sh-list').querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = on; });
                updateSelectedCount();
            }));
        }
        acc = newAcc(); matches = []; cancelled = false;
        $('sh-files').value = '';
        $('sh-files-text').textContent = 'Elegir el .zip o los .json';
        $('sh-files-msg').textContent = '';
        $('sh-files-msg').className = 'settings-message';
        $('sh-next').disabled = true;
        $('sh-cancel').textContent = 'Cancelar';
        $('sh-cancel').disabled = false;
        showStep('files');
        $('sh-modal').classList.remove('hidden');
    }

    function close() {
        if (running) { cancelled = true; $('sh-cancel').disabled = true; $('sh-progress-text').textContent += ' · Cancelando…'; return; }
        $('sh-modal')?.classList.add('hidden');
    }

    async function onFiles(e) {
        const files = [...e.target.files];
        const msg = $('sh-files-msg');
        acc = newAcc();
        const seen = new Set();
        let used = 0, skipped = 0;
        const errors = [];
        $('sh-next').disabled = true;
        msg.textContent = '';
        msg.className = 'settings-message';

        // Lista de "archivos" a leer: los .json sueltos y los de dentro de cada .zip
        const sources = [];
        for (const f of files) {
            if (/\.zip$/i.test(f.name)) {
                try {
                    (await zipEntries(f))
                        .filter(en => /Streaming_History_Audio_[^/]*\.json$/i.test(en.name))
                        .forEach(en => sources.push({ name: en.name.split('/').pop(), text: en.text }));
                } catch (err) { errors.push(`${f.name}: ${err.message || err}`); }
            } else {
                sources.push({ name: f.name, text: () => f.text() });
            }
        }

        for (const [i, src] of sources.entries()) {
            $('sh-files-text').textContent = `Leyendo ${i + 1} de ${sources.length}…`;
            let rows;
            try { rows = JSON.parse(await src.text()); } catch { skipped++; continue; }
            // Solo el formato ampliado (tiene master_metadata_*). El básico no trae el álbum.
            if (!Array.isArray(rows) || !rows.length || !('master_metadata_album_album_name' in rows[0])) { skipped++; continue; }
            aggregate(rows, acc, seen);
            used++;
        }
        if (!used) {
            $('sh-files-text').textContent = 'Elegir el .zip o los .json';
            msg.textContent = (errors.length ? errors.join(' · ') + '. ' : '') +
                'No encuentro el historial ampliado. Elige el .zip "Spotify Extended Streaming History" o sus Streaming_History_Audio_*.json ' +
                '(la descarga normal, con StreamingHistory_music_*.json, no trae el álbum).';
            msg.className = 'settings-message error';
            return;
        }
        $('sh-files-text').textContent = `${used} archivo${used !== 1 ? 's' : ''} del historial · ${fmtInt(acc.plays)} reproducciones`;
        const notes = [];
        if (skipped) notes.push(`${skipped} archivo${skipped !== 1 ? 's' : ''} no eran del historial ampliado y se han ignorado`);
        if (errors.length) notes.push(errors.join(' · '));
        msg.textContent = notes.length ? notes.join('. ') + '.' : '';
        $('sh-next').disabled = false;
    }

    async function buildPreview() {
        myAlbums = await getAllAlbumsFromDB();
        matches = matchAlbums(acc, myAlbums);
        matches.forEach(m => {
            m.plays = m.stats.reduce((n, s) => n + s.plays, 0);
            m.msPlayed = m.stats.reduce((n, s) => n + s.msPlayed, 0);
            m.selected = true;
        });
        matches.sort((a, b) => b.plays - a.plays);

        // "Volver a escucharlo": reproducciones por canción, en percentil (0-10)
        const perTrack = m => m.plays / Math.max(1, (m.album.tracks || []).filter(t => !t.isInterlude).length
            || m.stats.reduce((n, s) => n + s.tracks.size, 0));
        const ranked = [...matches].sort((a, b) => perTrack(a) - perTrack(b));
        ranked.forEach((m, i) => { m.replayScore = ranked.length > 1 ? Math.round(i / (ranked.length - 1) * 100) / 10 : 5; });

        $('sh-summary').innerHTML =
            `<strong>${fmtInt(acc.plays)}</strong> reproducciones (${fmtTime(acc.msPlayed)}) de ` +
            `<strong>${fmtInt(acc.albums.size)}</strong> álbumes, de ${fmtMonth(acc.first)} a ${fmtMonth(acc.last)}. ` +
            `Encontrados en BitRevs: <strong>${matches.length}</strong> de tus ${myAlbums.length} álbumes.`;

        $('sh-list').innerHTML = matches.map((m, i) => `
            <label class="lb-item">
                <input type="checkbox" data-i="${i}" checked>
                <span class="lb-item-title">${escHtml(m.album.title)} <span class="lb-item-year">${escHtml(m.album.artist)}</span></span>
                <span class="lb-item-meta">${fmtTime(m.msPlayed)}</span>
                <span class="lb-item-rating sh-plays">${fmtInt(m.plays)}</span>
            </label>`).join('') || '<p class="settings-help">Ninguno de tus álbumes aparece en el historial.</p>';
        $('sh-list').querySelectorAll('input[data-i]').forEach(c => c.addEventListener('change', updateSelectedCount));

        // Lo que no encaja: tus álbumes sin datos y los más escuchados que no tienes
        const matchedIds = new Set(matches.map(m => m.album.id));
        const missing = myAlbums.filter(a => !matchedIds.has(a.id));
        const matchedKeys = new Set(matches.flatMap(m => m.stats));
        const topNotInBitRevs = [...acc.albums.values()].filter(s => !matchedKeys.has(s))
            .sort((a, b) => b.plays - a.plays).slice(0, 15);
        // Para Inicio → Pendientes de reseñar (se guarda al importar)
        unreviewed = [...acc.albums.values()].filter(s => !matchedKeys.has(s) && s.plays >= 10)
            .sort((a, b) => b.plays - a.plays).slice(0, 30)
            .map(s => ({ artist: s.artist, album: s.album, plays: s.plays, msPlayed: s.msPlayed, lastPlayed: s.last.slice(0, 10) }));
        // Para la página de cada artista: solo los que tienes en BitRevs
        const myArtists = new Set(myAlbums.flatMap(a => [...artistsOf(a.artist)]));
        // (lista y no objeto: los ajustes solo conservan las claves que conocen de antemano)
        artistStats = [];
        acc.artists.forEach((v, k) => {
            if (myArtists.has(k)) artistStats.push({ key: k, first: v.first.slice(0, 10), plays: v.plays, msPlayed: v.msPlayed });
        });
        $('sh-extra').innerHTML =
            (missing.length ? `<details><summary>${missing.length} de tus álbumes no aparecen en el historial</summary>
                <ul>${missing.map(a => `<li>${escHtml(a.title)} · ${escHtml(a.artist)}</li>`).join('')}</ul>
                <p>Si alguno sí lo escuchaste, puede que el título o el artista estén escritos distinto que en Spotify.</p></details>` : '') +
            (topNotInBitRevs.length ? `<details><summary>Tus álbumes más escuchados que aún no tienes en BitRevs</summary>
                <ul>${topNotInBitRevs.map(s => `<li>${escHtml(s.album)} · ${escHtml(s.artist)} · ${fmtInt(s.plays)} repr.</li>`).join('')}</ul></details>` : '');
        updateSelectedCount();
    }

    function updateSelectedCount() {
        $('sh-list').querySelectorAll('input[data-i]').forEach(c => { matches[parseInt(c.dataset.i)].selected = c.checked; });
        const n = matches.filter(m => m.selected).length;
        $('sh-next').disabled = n === 0;
        $('sh-next').textContent = n ? `Guardar en ${n} álbum${n !== 1 ? 'es' : ''}` : 'Importar';
    }

    async function onNext() {
        if (step === 'files') {
            $('sh-next').disabled = true;
            $('sh-next').textContent = 'Cruzando…';
            try { await buildPreview(); }
            catch (err) {
                $('sh-files-msg').textContent = `No se pudieron leer tus álbumes: ${err.message || err}`;
                $('sh-files-msg').className = 'settings-message error';
                $('sh-next').disabled = false;
                $('sh-next').textContent = 'Continuar';
                return;
            }
            showStep('preview');
            updateSelectedCount();
        } else if (step === 'preview') {
            await runImport();
        } else {
            close();
            window.location.reload();
        }
    }

    async function runImport() {
        const todo = matches.filter(m => m.selected);
        const now = new Date().toISOString();
        const errors = [];
        let done = 0, tracks = 0;
        running = true;
        showStep('progress');
        $('sh-next').disabled = true;
        $('sh-cancel').textContent = 'Detener';

        for (const m of todo) {
            if (cancelled) break;
            $('sh-progress-text').textContent = `${done + 1} de ${todo.length}: ${m.album.title}`;
            $('sh-progress-bar').style.width = `${Math.round(done / todo.length * 100)}%`;
            try {
                const r = applyStats(m.album, m.stats, now, m.replayScore);
                tracks += r.matchedTracks;
                await saveAlbumToDB(m.album);
            } catch (err) {
                errors.push(`${m.album.title}: ${err.message || err}`);
            }
            done++;
        }

        running = false;
        if (!cancelled && window.brSettings) {
            try {
                await brSettings.setMany({
                    'spotifyHistory.lastImportAt': now,
                    'spotifyHistory.unreviewed':   unreviewed,
                    'spotifyHistory.artists':      artistStats,
                });
            } catch {}
        }
        $('sh-progress-bar').style.width = '100%';
        $('sh-progress-text').innerHTML =
            `Datos guardados en <strong>${done - errors.length}</strong> álbum${done - errors.length !== 1 ? 'es' : ''} ` +
            `y ${fmtInt(tracks)} canciones` + (cancelled ? ' · detenido' : '') + '.';
        $('sh-errors').innerHTML = errors.length
            ? `<details><summary>${errors.length} aviso${errors.length !== 1 ? 's' : ''}</summary><ul>${errors.map(e => `<li>${escHtml(e)}</li>`).join('')}</ul></details>`
            : '';
        $('sh-cancel').disabled = false;
        $('sh-cancel').textContent = 'Cerrar';
        $('sh-next').disabled = false;
        $('sh-next').textContent = 'Listo';
    }

    window.openSpotifyImport = open;
    // Para pruebas
    window._spotifyHistory = { norm, loose, trackKey, artistsOf, aggregate, newAcc, matchAlbums, applyStats, zipEntries };
})();
