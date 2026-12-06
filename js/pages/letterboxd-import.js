// letterboxd-import.js - Importar películas desde la exportación de Letterboxd (Ajustes → Datos)
//
// 1. En Letterboxd: Settings → Data → Export your data. Se descarga un .zip; se descomprime.
// 2. Aquí se eligen los CSV: ratings.csv (notas), diary.csv (fechas), reviews.csv (textos)
//    y, opcionalmente, watched.csv (vistas sin nota).
// 3. Con una clave gratuita de TMDB (themoviedb.org) se completa portada, director, género,
//    país y duración. Sin clave se importan solo título, año, nota, fecha y review.
//
// Notas: Letterboxd puntúa de 0,5 a 5 estrellas → en BitRevs se multiplica por 2 (1 a 10).
// Las películas que ya tienes (mismo título y año) no se tocan.

(function () {
    const TMDB_KEY_STORAGE = 'bitrevs_tmdb_key';   // solo en este navegador
    const TMDB_API = 'https://api.themoviedb.org/3';
    const TMDB_IMG = 'https://image.tmdb.org/t/p/w500';

    let parsed     = [];     // películas leídas de los CSV
    let existing   = [];     // películas que ya hay en BitRevs
    let cancelled  = false;
    let running    = false;

    // ── CSV ────────────────────────────────────────────────────────────────
    // Parser con comillas y saltos de línea dentro de los campos (las reviews los tienen).
    function parseCsv(text) {
        text = text.replace(/^﻿/, '');
        const rows = [];
        let row = [], field = '', inQuotes = false;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (inQuotes) {
                if (c === '"') {
                    if (text[i + 1] === '"') { field += '"'; i++; }
                    else inQuotes = false;
                } else field += c;
            } else if (c === '"') inQuotes = true;
            else if (c === ',') { row.push(field); field = ''; }
            else if (c === '\n' || c === '\r') {
                if (c === '\r' && text[i + 1] === '\n') i++;
                row.push(field); rows.push(row); row = []; field = '';
            } else field += c;
        }
        if (field !== '' || row.length) { row.push(field); rows.push(row); }
        const header = (rows.shift() || []).map(h => h.trim());
        return rows
            .filter(r => r.some(v => v.trim() !== ''))
            .map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
    }

    // Qué archivo es, por sus columnas (por si lo renombraste)
    function csvKind(rows, fileName) {
        const cols = rows.length ? Object.keys(rows[0]) : [];
        const name = fileName.toLowerCase();
        if (cols.includes('Review')) return 'reviews';
        if (cols.includes('Watched Date')) return 'diary';
        if (cols.includes('Rating')) return 'ratings';
        if (name.includes('watched') || (cols.includes('Name') && cols.includes('Year'))) return 'watched';
        return null;
    }

    const normTitle = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
    const keyOf = (title, year) => `${normTitle(title)}|${parseInt(year) || ''}`;
    const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    const later  = (a, b) => (!a ? b : !b ? a : (a > b ? a : b));

    // Junta los CSV en una lista de películas (una por título + año)
    function mergeLetterboxd(files) {
        const map = new Map();
        const get = r => {
            const k = keyOf(r.Name, r.Year);
            if (!map.has(k)) map.set(k, { title: r.Name, year: parseInt(r.Year) || '', uri: r['Letterboxd URI'] || '',
                                          rating: null, ratedAt: '', watchDate: '', review: '', reviewAt: '' });
            return map.get(k);
        };
        const order = ['watched', 'diary', 'ratings', 'reviews'];   // ratings después: es la nota actual
        order.forEach(kind => (files[kind] || []).forEach(r => {
            if (!r.Name) return;
            const m = get(r);
            const stars = parseFloat(String(r.Rating || '').replace(',', '.'));
            if (kind === 'ratings' && !isNaN(stars)) { m.rating = stars * 2; m.ratedAt = r.Date || m.ratedAt; }
            if ((kind === 'diary' || kind === 'reviews') && !isNaN(stars) && m.rating === null) m.rating = stars * 2;
            const watched = isDate(r['Watched Date']) ? r['Watched Date'] : '';
            if (watched) m.watchDate = later(m.watchDate, watched);
            if (kind === 'reviews' && r.Review && (!m.reviewAt || (r.Date || '') >= m.reviewAt)) {
                m.review = r.Review; m.reviewAt = r.Date || '';
            }
        }));
        return [...map.values()];
    }

    // ── TMDB ───────────────────────────────────────────────────────────────
    function tmdbKey() {
        try { return localStorage.getItem(TMDB_KEY_STORAGE) || ''; } catch { return ''; }
    }

    // Acepta la "API Key" (v3, 32 caracteres) o el "token de lectura" (v4, largo)
    async function tmdbGet(path, params, key) {
        const url = new URL(TMDB_API + path);
        Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
        const headers = { accept: 'application/json' };
        if (key.length > 40) headers.Authorization = `Bearer ${key}`;
        else url.searchParams.set('api_key', key);
        for (let attempt = 0; attempt < 3; attempt++) {
            const res = await fetch(url, { headers });
            if (res.status === 429) { await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); continue; }
            if (res.status === 401) throw Object.assign(new Error('Clave de TMDB no válida'), { code: 401 });
            if (!res.ok) throw new Error(`TMDB respondió ${res.status}`);
            return res.json();
        }
        throw new Error('TMDB: demasiadas peticiones, prueba en un rato');
    }

    const regionName = (() => {
        try { const dn = new Intl.DisplayNames(['es'], { type: 'region' }); return code => dn.of(code); }
        catch { return code => code; }
    })();

    async function tmdbLookup(movie, key) {
        const search = async withYear => {
            const params = { query: movie.title, language: 'es-ES', include_adult: 'false' };
            if (withYear && movie.year) params.year = movie.year;
            return (await tmdbGet('/search/movie', params, key)).results || [];
        };
        let results = await search(true);
        if (!results.length) results = await search(false);
        if (!results.length) return null;
        // Mejor coincidencia: mismo año (±1) y título parecido
        const want = normTitle(movie.title);
        const score = r => {
            const y = parseInt((r.release_date || '').slice(0, 4));
            const titleHit = [r.title, r.original_title].some(t => normTitle(t) === want) ? 2 : 0;
            const yearHit  = movie.year && y ? (y === movie.year ? 2 : Math.abs(y - movie.year) === 1 ? 1 : -2) : 0;
            return titleHit + yearHit;
        };
        const best = results.map((r, i) => ({ r, s: score(r) - i * 0.01 })).sort((a, b) => b.s - a.s)[0].r;
        const d = await tmdbGet(`/movie/${best.id}`, { language: 'es-ES', append_to_response: 'credits' }, key);
        const directors = (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name);
        const countryCode = (d.production_countries || [])[0]?.iso_3166_1 || (d.origin_country || [])[0] || '';
        return {
            tmdbId:   d.id,
            titleEs:  d.title || best.title || '',
            original: d.original_title || '',
            year:     parseInt((d.release_date || '').slice(0, 4)) || movie.year,
            director: directors.slice(0, 2).join(', '),
            genre:    (d.genres || []).slice(0, 3).map(g => g.name).join(', '),
            country:  countryCode ? regionName(countryCode) : '',
            duration: d.runtime || '',
            actors:   (d.credits?.cast || []).slice(0, 4).map(c => c.name).join(', '),
            poster:   d.poster_path || best.poster_path || '',
        };
    }

    async function posterToDataUrl(path) {
        if (!path) return '';
        try {
            const res = await fetch(TMDB_IMG + path);
            if (!res.ok) return '';
            return await resizeImageToDataURL(await res.blob(), IMAGE_SIZES.cover);
        } catch { return ''; }
    }

    // ── INTERFAZ ───────────────────────────────────────────────────────────
    const $ = id => document.getElementById(id);

    function modalHtml() {
        return `
        <div id="lb-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="lb-title">
            <div class="modal-content lb-modal">
                <h2 id="lb-title">Importar desde Letterboxd</h2>

                <div id="lb-step-files">
                    <ol class="lb-steps">
                        <li>En Letterboxd ve a <strong>Settings → Data → Export your data</strong>. Se descarga un .zip: descomprímelo.</li>
                        <li>Elige aquí los archivos <code>ratings.csv</code>, <code>diary.csv</code> y <code>reviews.csv</code> (puedes seleccionarlos a la vez). <code>watched.csv</code> es opcional.</li>
                    </ol>
                    <label class="lb-file-drop" for="lb-files">
                        <input type="file" id="lb-files" accept=".csv,text/csv" multiple>
                        <span id="lb-files-text">Elegir archivos .csv</span>
                    </label>

                    <div class="lb-tmdb">
                        <label for="lb-tmdb-key">Clave de TMDB <span class="lb-optional">(para portada, director, género, país y duración)</span></label>
                        <input type="password" id="lb-tmdb-key" autocomplete="off" spellcheck="false" placeholder="API Key o token de lectura">
                        <p class="settings-help">Es gratis: crea una cuenta en <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener">themoviedb.org</a>,
                            ve a <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">Ajustes → API</a> y pide una clave (tipo "Developer").
                            Se guarda solo en este navegador. Sin clave, las películas entran sin portada ni datos extra.</p>
                    </div>

                    <div class="lb-options">
                        <label class="lb-check"><input type="checkbox" id="lb-opt-unrated"> Importar también las vistas sin nota <span class="lb-optional">(entran con nota 0)</span></label>
                        <label class="lb-check"><input type="checkbox" id="lb-opt-spanish" checked> Usar el título en español de TMDB <span class="lb-optional">(si no, el de Letterboxd)</span></label>
                        <label class="lb-check"><input type="checkbox" id="lb-opt-actors"> Guardar los actores principales</label>
                    </div>
                    <p class="settings-message" id="lb-files-msg"></p>
                </div>

                <div id="lb-step-preview" class="hidden">
                    <p class="lb-summary" id="lb-summary"></p>
                    <div class="lb-list-tools">
                        <button type="button" class="secondary-btn" data-lb-select="all">Marcar todas</button>
                        <button type="button" class="secondary-btn" data-lb-select="none">Desmarcar todas</button>
                    </div>
                    <div class="lb-list" id="lb-list"></div>
                </div>

                <div id="lb-step-progress" class="hidden">
                    <div class="lb-progress"><div class="lb-progress-bar" id="lb-progress-bar"></div></div>
                    <p class="lb-progress-text" id="lb-progress-text"></p>
                    <div class="lb-errors" id="lb-errors"></div>
                </div>

                <div class="modal-actions">
                    <button type="button" class="secondary-btn" id="lb-cancel">Cancelar</button>
                    <button type="button" class="save-btn" id="lb-next" disabled>Continuar</button>
                </div>
            </div>
        </div>`;
    }

    let step = 'files';
    let csvFiles = {};

    function showStep(name) {
        step = name;
        ['files', 'preview', 'progress'].forEach(s => $(`lb-step-${s}`).classList.toggle('hidden', s !== name));
        const next = $('lb-next');
        next.textContent = name === 'files' ? 'Continuar' : name === 'preview' ? 'Importar' : 'Cerrar';
    }

    function open() {
        if (!$('lb-modal')) {
            document.body.insertAdjacentHTML('beforeend', modalHtml());
            $('lb-files').addEventListener('change', onFiles);
            $('lb-next').addEventListener('click', onNext);
            $('lb-cancel').addEventListener('click', close);
            $('lb-modal').addEventListener('click', e => { if (e.target.id === 'lb-modal' && !running) close(); });
            document.querySelectorAll('[data-lb-select]').forEach(b => b.addEventListener('click', () => {
                const on = b.dataset.lbSelect === 'all';
                $('lb-list').querySelectorAll('input[type=checkbox]:not(:disabled)').forEach(c => { c.checked = on; });
                updateSelectedCount();
            }));
        }
        csvFiles = {}; parsed = []; cancelled = false;
        $('lb-files').value = '';
        $('lb-files-text').textContent = 'Elegir archivos .csv';
        $('lb-files-msg').textContent = '';
        $('lb-tmdb-key').value = tmdbKey();
        $('lb-next').disabled = true;
        $('lb-cancel').textContent = 'Cancelar';
        $('lb-cancel').disabled = false;
        showStep('files');
        $('lb-modal').classList.remove('hidden');
    }

    function close() {
        if (running) { cancelled = true; $('lb-cancel').disabled = true; $('lb-progress-text').textContent += ' · Cancelando…'; return; }
        $('lb-modal')?.classList.add('hidden');
    }

    async function onFiles(e) {
        const files = [...e.target.files];
        csvFiles = {};
        const found = [];
        for (const f of files) {
            const rows = parseCsv(await f.text());
            const kind = csvKind(rows, f.name);
            if (!kind) continue;
            csvFiles[kind] = rows;
            found.push(`${f.name} (${rows.length})`);
        }
        const msg = $('lb-files-msg');
        if (!found.length) {
            msg.textContent = 'No reconozco esos archivos. Elige los .csv de la exportación de Letterboxd.';
            msg.className = 'settings-message error';
            $('lb-next').disabled = true;
            return;
        }
        $('lb-files-text').textContent = found.join(' · ');
        msg.textContent = csvFiles.ratings ? '' : 'Sin ratings.csv las notas salen del diario, que puede no tenerlas todas.';
        msg.className = 'settings-message';
        $('lb-next').disabled = false;
    }

    async function buildPreview() {
        const includeUnrated = $('lb-opt-unrated').checked;
        parsed = mergeLetterboxd(csvFiles);
        existing = await getAllItemsFromDB('movies');
        const have = new Set(existing.map(m => keyOf(m.title, m.year)));

        parsed.forEach(m => {
            m.duplicate = have.has(keyOf(m.title, m.year));
            m.unrated   = m.rating === null;
            m.selected  = !m.duplicate && (!m.unrated || includeUnrated);
        });
        parsed.sort((a, b) => (b.watchDate || b.ratedAt || '').localeCompare(a.watchDate || a.ratedAt || ''));

        const nNew  = parsed.filter(m => !m.duplicate && !m.unrated).length;
        const nDup  = parsed.filter(m => m.duplicate).length;
        const nNoRt = parsed.filter(m => !m.duplicate && m.unrated).length;
        $('lb-summary').innerHTML =
            `<strong>${parsed.length}</strong> películas en tu Letterboxd: <strong>${nNew}</strong> nuevas con nota` +
            (nNoRt ? `, ${nNoRt} sin nota${includeUnrated ? '' : ' (no se importan)'}` : '') +
            (nDup ? `, ${nDup} ya están en BitRevs (no se tocan)` : '') + '.';

        $('lb-list').innerHTML = parsed.map((m, i) => `
            <label class="lb-item${m.duplicate ? ' is-dup' : ''}">
                <input type="checkbox" data-i="${i}"${m.selected ? ' checked' : ''}${m.duplicate ? ' disabled' : ''}>
                <span class="lb-item-title">${esc(m.title)} <span class="lb-item-year">${esc(m.year)}</span></span>
                <span class="lb-item-meta">${m.duplicate ? 'Ya la tienes' : m.watchDate ? formatShortDate(m.watchDate) : ''}</span>
                ${m.rating !== null
                    ? `<span class="lb-item-rating" style="background:${getColorByRating(m.rating)}">${formatRating(m.rating)}</span>`
                    : '<span class="lb-item-rating none">—</span>'}
            </label>`).join('');
        $('lb-list').querySelectorAll('input[data-i]').forEach(c => c.addEventListener('change', () => {
            parsed[parseInt(c.dataset.i)].selected = c.checked;
            updateSelectedCount();
        }));
        updateSelectedCount();
    }

    function updateSelectedCount() {
        $('lb-list').querySelectorAll('input[data-i]').forEach(c => { parsed[parseInt(c.dataset.i)].selected = c.checked; });
        const n = parsed.filter(m => m.selected).length;
        $('lb-next').disabled = n === 0;
        $('lb-next').textContent = n ? `Importar ${n} película${n !== 1 ? 's' : ''}` : 'Importar';
    }

    async function onNext() {
        if (step === 'files') {
            const key = $('lb-tmdb-key').value.trim();
            try { key ? localStorage.setItem(TMDB_KEY_STORAGE, key) : localStorage.removeItem(TMDB_KEY_STORAGE); } catch {}
            if (key) {
                $('lb-next').disabled = true;
                try { await tmdbGet('/configuration', {}, key); }
                catch (err) {
                    $('lb-files-msg').textContent = err.code === 401
                        ? 'TMDB no acepta esa clave. Copia la "API Key" o el "token de lectura de la API" de themoviedb.org/settings/api.'
                        : 'No se pudo conectar con TMDB. Revisa tu conexión o importa sin clave.';
                    $('lb-files-msg').className = 'settings-message error';
                    $('lb-next').disabled = false;
                    return;
                }
            }
            $('lb-next').disabled = true;
            await buildPreview();
            showStep('preview');
            updateSelectedCount();
        } else if (step === 'preview') {
            await runImport();
        } else {
            window.location.href = 'movies.html';
        }
    }

    async function runImport() {
        const key      = tmdbKey();
        const spanish  = $('lb-opt-spanish').checked;
        const actors   = $('lb-opt-actors').checked;
        const todo     = parsed.filter(m => m.selected);
        const have     = new Set(existing.map(m => keyOf(m.title, m.year)));
        const errors   = [];
        let done = 0, saved = 0, skipped = 0;

        running = true; cancelled = false;
        showStep('progress');
        $('lb-next').disabled = true;
        $('lb-cancel').textContent = 'Detener';
        $('lb-errors').innerHTML = '';
        const progress = text => {
            $('lb-progress-bar').style.width = `${Math.round(done / todo.length * 100)}%`;
            $('lb-progress-text').textContent = `${done} de ${todo.length}${text ? ' · ' + text : ''}`;
        };
        progress('');

        const baseId = Date.now();
        for (const [i, m] of todo.entries()) {
            if (cancelled) break;
            progress(m.title);
            try {
                const movie = {
                    id: baseId + i, manualRank: baseId + i,
                    title: m.title, year: m.year || '',
                    rating: (m.rating ?? 0).toFixed(1),
                    director: '', genre: '', duration: '', country: '',
                    source: 'letterboxd',
                };
                if (m.watchDate) movie.watchDate = m.watchDate;
                const reviewDate = m.watchDate || (isDate(m.ratedAt) ? m.ratedAt : '');
                if (reviewDate) movie.reviewDate = reviewDate;
                if (m.review) movie.review = m.review;
                if (m.uri) movie.letterboxdUrl = m.uri;

                if (key) {
                    let info = null;
                    try { info = await tmdbLookup(m, key); }
                    catch (err) { if (err.code === 401) throw err; errors.push(`${m.title}: ${err.message}`); }
                    if (info) {
                        // ¿La tenías con el título en español? (Letterboxd usa el original/inglés)
                        if ([info.titleEs, info.original].some(t => t && have.has(keyOf(t, m.year)))) {
                            skipped++; done++; continue;
                        }
                        if (spanish && info.titleEs) movie.title = info.titleEs;
                        movie.year     = m.year || info.year || '';
                        movie.director = info.director;
                        movie.genre    = info.genre;
                        movie.duration = info.duration;
                        movie.country  = info.country;
                        movie.tmdbId   = info.tmdbId;
                        if (actors && info.actors) movie.actors = info.actors;
                        movie.coverBase64 = await posterToDataUrl(info.poster);
                    } else {
                        errors.push(`${m.title} (${m.year}): no encontrada en TMDB, se importa sin datos extra`);
                    }
                }
                await saveItemToDB('movies', movie);
                have.add(keyOf(movie.title, movie.year));
                saved++;
            } catch (err) {
                if (err.code === 401) { errors.push('TMDB ha rechazado la clave; importación detenida.'); break; }
                errors.push(`${m.title}: ${err.message || err}`);
            }
            done++;
        }

        running = false;
        // Importación terminada (aunque no hubiera nada nuevo): enciende el botón de la cabecera
        if (!cancelled && window.brSettings) {
            try { await brSettings.set('letterboxd.lastImportAt', new Date().toISOString()); }
            catch (err) { console.warn('No se pudo guardar la fecha de importación de Letterboxd', err); }
        }
        $('lb-progress-bar').style.width = '100%';
        $('lb-progress-text').innerHTML =
            `<strong>${saved}</strong> película${saved !== 1 ? 's' : ''} importada${saved !== 1 ? 's' : ''}` +
            (skipped ? ` · ${skipped} ya las tenías con otro título` : '') +
            (cancelled ? ' · detenido' : '') + '.';
        $('lb-errors').innerHTML = errors.length
            ? `<details><summary>${errors.length} aviso${errors.length !== 1 ? 's' : ''}</summary><ul>${errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></details>`
            : '';
        $('lb-cancel').disabled = false;
        $('lb-cancel').textContent = 'Cerrar';
        $('lb-next').disabled = false;
        $('lb-next').textContent = 'Ver mis películas';
    }

    window.openLetterboxdImport = open;
    // Para pruebas
    window._letterboxd = { parseCsv, csvKind, mergeLetterboxd, keyOf };
})();
