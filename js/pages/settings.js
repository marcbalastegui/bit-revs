// settings.js (página) - Ajustes de BitRevs
// Los valores se guardan con brSettings (js/core/settings.js): en tu cuenta + caché local.

// ── UTILIDADES DE LA PÁGINA ───────────────────────────────────────────────
let toastTimer = null;
function toast(text = 'Guardado') {
    const el = document.getElementById('settings-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
}

function showMessage(id, text, type = 'success') {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'settings-message ' + type;
}

async function saveSetting(path, value) {
    await brSettings.set(path, value);
    toast();
}

// Fila genérica: { label, desc, control: HTMLElement }
let settingsRowSeq = 0;
function row({ label, desc, control }) {
    const el = document.createElement('div');
    const id = `settings-row-${++settingsRowSeq}`;
    el.className = 'settings-row';
    el.innerHTML = `
        <div class="settings-row-text">
            <div class="settings-row-label" id="${id}">${esc(label)}</div>
            ${desc ? `<div class="settings-row-desc" id="${id}-desc">${esc(desc)}</div>` : ''}
        </div>
        <div class="settings-row-control"></div>`;
    el.querySelector('.settings-row-control').appendChild(control);
    // Que el lector de pantalla diga "Tema, desplegable" y no solo "desplegable".
    // Los botones con texto propio ("Exportar") se quedan con su texto.
    const fields = control.matches('input, select, textarea') ? [control] : [...control.querySelectorAll('input, select, textarea')];
    fields.forEach(field => {
        if (field.hasAttribute('aria-label') || field.hasAttribute('aria-labelledby') || field.labels?.length) return;
        field.setAttribute('aria-labelledby', id);
        if (desc) field.setAttribute('aria-describedby', `${id}-desc`);
    });
    return el;
}

function selectControl(path, options, onChange) {
    const sel = document.createElement('select');
    sel.className = 'settings-select';
    sel.innerHTML = options.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
    sel.value = String(brSettings.get(path));
    sel.addEventListener('change', async () => {
        const raw = sel.value;
        const value = typeof getDefault(path) === 'number' ? Number(raw) : raw;
        await saveSetting(path, value);
        if (onChange) onChange(value);
    });
    return sel;
}

function toggleControl(path, onChange) {
    const label = document.createElement('label');
    label.className = 'switch';
    label.innerHTML = `<input type="checkbox"><span class="switch-slider"></span>`;
    const input = label.querySelector('input');
    input.checked = !!brSettings.get(path);
    input.addEventListener('change', async () => {
        await saveSetting(path, input.checked);
        if (onChange) onChange(input.checked);
    });
    return label;
}

function numberControl(path, min, max) {
    const input = document.createElement('input');
    input.type = 'number'; input.min = min; input.max = max; input.step = 1;
    input.className = 'settings-number';
    input.value = brSettings.get(path);
    input.addEventListener('change', async () => {
        const v = Math.max(min, Math.min(max, parseInt(input.value) || min));
        input.value = v;
        await saveSetting(path, v);
    });
    return input;
}

function segmentedControl(path, options, onChange) {
    const wrap = document.createElement('div');
    wrap.className = 'segmented';
    const render = () => {
        const current = String(brSettings.get(path));
        wrap.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.value === current));
    };
    wrap.innerHTML = options.map(([v, label]) => `<button type="button" data-value="${esc(v)}">${esc(label)}</button>`).join('');
    wrap.querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
        const value = typeof getDefault(path) === 'number' ? Number(b.dataset.value) : b.dataset.value;
        await saveSetting(path, value);
        render();
        if (onChange) onChange(value);
    }));
    render();
    return wrap;
}

function getDefault(path) {
    return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), brSettings.DEFAULTS);
}

// ── PUNTUACIONES Y ORDEN ──────────────────────────────────────────────────
function renderRanking() {
    const box = document.getElementById('rows-ranking');
    box.innerHTML = '';

    const dirSelect = selectControl('ranking.trackTiebreakerDir', [['asc', 'A→Z · antiguo primero'], ['desc', 'Z→A · reciente primero']]);
    const updateDir = v => { dirSelect.disabled = (v || brSettings.get('ranking.trackTiebreaker')) === 'album-rating'; };

    const tiebreak = document.createElement('div');
    tiebreak.className = 'settings-inline';
    tiebreak.append(
        selectControl('ranking.trackTiebreaker', [
            ['album-rating', 'Nota del álbum'],
            ['alphabetical', 'Alfabético'],
            ['added', 'Fecha en que añadiste el álbum'],
        ], updateDir),
        dirSelect);
    updateDir();

    box.append(
        row({ label: 'Desempate de canciones', desc: 'Último criterio cuando dos canciones tienen la misma nota. El Top 100 lo usa al abrirse (allí puedes cambiarlo un momento).', control: tiebreak }),
        row({ label: 'Canciones con estrella primero', desc: 'Entre dos canciones con la misma nota, primero la que tiene estrella.', control: toggleControl('ranking.starFirst') }),
        row({ label: 'Contar listas Top', desc: 'Las canciones y álbumes que están en tus listas marcadas como Top suben en caso de empate.', control: toggleControl('ranking.useTopLists') }),
        row({ label: 'Desempate de películas y series', desc: 'Top 100, Perfil y Wrapped.', control: selectControl('ranking.mediaTiebreaker', [
            ['alphabetical', 'Alfabético'],
            ['year-desc', 'Año (más reciente primero)'],
            ['year-asc', 'Año (más antiguo primero)'],
            ['added', 'Fecha en que la añadiste'],
            ['manual', 'Orden manual (el que arrastras en Películas)'],
        ]) }),
        row({ label: 'Incluir singles', desc: 'En el Top 100 de canciones y en Wrapped.', control: toggleControl('ranking.includeSingles') }),
        row({ label: 'Incluir EPs', desc: 'En el Top 100 de canciones y en Wrapped.', control: toggleControl('ranking.includeEPs') }),
        row({ label: 'Canciones mínimas por artista', desc: 'Para aparecer en los rankings de artistas (Top, Wrapped, Inicio).', control: numberControl('ranking.minArtistTracks', 1, 30) }),
        row({ label: 'Películas mínimas por director', desc: 'Para aparecer en "Directores mejor valorados" de Inicio.', control: numberControl('ranking.minDirectorMovies', 1, 20) }),
    );
}

// ── NOTA DEL ÁLBUM Y FACTORES ─────────────────────────────────────────────
function markRecalcNeeded() {
    document.getElementById('recalc-box')?.classList.add('needed');
}

function renderAlbumRating() {
    const box = document.getElementById('rows-album');
    box.innerHTML = '';
    box.append(row({
        label: 'Cómo se calcula',
        desc: 'Con las canciones puntuadas (sin interludios). "Sin la peor" solo se aplica con 3 o más canciones.',
        control: selectControl('albumRating.method', [
            ['mean', 'Media'],
            ['median', 'Mediana'],
            ['trimmed', 'Media sin la peor canción'],
        ], markRecalcNeeded),
    }));
    // Factor automático con el historial de Spotify (no se puntúa a mano)
    const replayWeight = numberControl('albumRating.replay.weight', 1, 50);
    replayWeight.addEventListener('change', markRecalcNeeded);
    replayWeight.setAttribute('aria-label', 'Peso de "Volver a escucharlo" en la nota, en %');
    const inline = document.createElement('div');
    inline.className = 'settings-inline';
    inline.append(toggleControl('albumRating.replay.enabled', markRecalcNeeded), replayWeight, Object.assign(document.createElement('span'), { textContent: '%', className: 'settings-help' }));
    box.append(row({
        label: 'Volver a escucharlo',
        desc: 'Suma a la nota cuánto vuelves a poner cada álbum comparado con los demás (0 a 10), según tu historial de Spotify. '
            + 'Solo cuenta en los álbumes con historial importado. Apagado por defecto: mezcla gusto y costumbre.',
        control: inline,
    }));
    renderFactors();
}

function newFactorId() {
    return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function renderFactors() {
    const list    = document.getElementById('factor-list');
    const factors = brSettings.get('albumRating.factors') || [];
    const total   = factors.reduce((s, f) => s + (parseFloat(f.weight) || 0), 0);

    const totalEl = document.getElementById('factor-total');
    if (totalEl) {
        totalEl.textContent = factors.length === 0
            ? 'Sin factores: la nota es solo la de las canciones.'
            : `Factores: ${total}% · Canciones: ${Math.max(0, 100 - total)}%` + (total > 90 ? ' (las canciones casi no cuentan)' : '');
        totalEl.classList.toggle('warn', total > 90);
    }

    if (factors.length === 0) {
        list.innerHTML = `<p class="settings-help factor-empty">Todavía no tienes factores. Ejemplo: "Concepto" al 15% en todos los álbumes, o "Producción" al 10% solo en los que tú elijas.</p>`;
        return;
    }

    list.innerHTML = factors.map((f, i) => `
        <div class="factor-row" data-index="${i}">
            <input type="text" class="factor-name" value="${esc(f.name)}" placeholder="Nombre (ej. Concepto)" maxlength="30">
            <label class="factor-weight"><input type="number" min="1" max="90" step="1" value="${esc(f.weight)}"> %</label>
            <select class="factor-scope settings-select">
                <option value="all"${f.scope !== 'selected' ? ' selected' : ''}>Todos los álbumes</option>
                <option value="selected"${f.scope === 'selected' ? ' selected' : ''}>Solo algunos álbumes</option>
            </select>
            <button type="button" class="factor-delete" title="Borrar factor" aria-label="Borrar factor"><span class="icon icon-x" aria-hidden="true"></span></button>
        </div>`).join('');

    const update = async (i, patch) => {
        const next = (brSettings.get('albumRating.factors') || []).map((f, j) => j === i ? { ...f, ...patch } : f);
        await saveSetting('albumRating.factors', next);
        markRecalcNeeded();
        renderFactors();
    };

    list.querySelectorAll('.factor-row').forEach(rowEl => {
        const i = parseInt(rowEl.dataset.index);
        rowEl.querySelector('.factor-name').addEventListener('change', e => update(i, { name: e.target.value.trim() || 'Factor' }));
        rowEl.querySelector('.factor-weight input').addEventListener('change', e => {
            update(i, { weight: Math.max(1, Math.min(90, parseInt(e.target.value) || 1)) });
        });
        rowEl.querySelector('.factor-scope').addEventListener('change', e => update(i, { scope: e.target.value }));
        rowEl.querySelector('.factor-delete').addEventListener('click', async () => {
            const f = (brSettings.get('albumRating.factors') || [])[i];
            const ok = await brConfirm(`"${f.name}" dejará de contar en la nota de todos los álbumes. Después, recalcula las notas.`, 'Borrar factor');
            if (!ok) return;
            const next = (brSettings.get('albumRating.factors') || []).filter((_, j) => j !== i);
            await saveSetting('albumRating.factors', next);
            markRecalcNeeded();
            renderFactors();
        });
    });
}

async function addFactor() {
    const factors = brSettings.get('albumRating.factors') || [];
    const next = [...factors, { id: newFactorId(), name: 'Concepto', weight: 15, scope: 'all' }];
    await saveSetting('albumRating.factors', next);
    renderFactors();
    const inputs = document.querySelectorAll('.factor-name');
    const last = inputs[inputs.length - 1];
    if (last) { last.focus(); last.select(); }
}

async function recalcAllAlbums() {
    const btn = document.getElementById('btn-recalc');
    btn.disabled = true;
    try {
        const albums = await getAllAlbumsFromDB();
        let changed = 0;
        for (let i = 0; i < albums.length; i++) {
            const album = albums[i];
            const next = computeAlbumRating(album);
            if (parseFloat(album.rating || 0) !== next) {
                album.rating = next;
                await saveAlbumToDB(album);
                changed++;
            }
            if (i % 10 === 0) showMessage('album-message', `Recalculando… ${i + 1}/${albums.length}`);
        }
        showMessage('album-message', `Listo: ${changed} de ${albums.length} álbumes cambiaron de nota.`);
        document.getElementById('recalc-box')?.classList.remove('needed');
    } catch (err) {
        console.error(err);
        showMessage('album-message', 'Error al recalcular: ' + (err.message || err), 'error');
    } finally {
        btn.disabled = false;
    }
}

// ── ORDEN POR DEFECTO ─────────────────────────────────────────────────────
function renderDefaults() {
    const box = document.getElementById('rows-defaults');
    box.innerHTML = '';
    const VIEW = [['normal', 'Normal'], ['mini', 'Mini']];
    const inline = (...els) => { const d = document.createElement('div'); d.className = 'settings-inline'; d.append(...els); return d; };

    box.append(
        row({ label: 'Música', desc: 'Orden, pestaña y vista al entrar.', control: inline(
            selectControl('defaults.musicSort', [
                ['default', 'Más recientes primero'], ['rating-desc', 'Nota (mayor a menor)'], ['rating-asc', 'Nota (menor a mayor)'],
                ['year-desc', 'Año (más reciente)'], ['year-asc', 'Año (más antiguo)'], ['title-asc', 'Título (A-Z)'], ['artist-asc', 'Artista (A-Z)'],
                ['minutes-desc', 'Minutos escuchados'], ['plays-desc', 'Escuchas'],
            ]),
            selectControl('defaults.musicType', [['album', 'Álbumes'], ['Single', 'Singles'], ['EP', 'EPs'], ['', 'Todo']]),
            segmentedControl('defaults.musicView', VIEW),
        ) }),
        row({ label: 'Películas', control: inline(
            selectControl('defaults.moviesSort', [
                ['default', 'Más recientes primero'], ['rating-desc', 'Nota (mayor a menor)'], ['rating-asc', 'Nota (menor a mayor)'],
                ['year-desc', 'Año (más reciente)'], ['year-asc', 'Año (más antiguo)'], ['title-asc', 'Título (A-Z)'], ['title-desc', 'Título (Z-A)'],
            ]),
            segmentedControl('defaults.moviesView', VIEW),
        ) }),
        row({ label: 'Series', control: inline(
            selectControl('defaults.seriesSort', [
                ['default', 'Más recientes primero'], ['rating-desc', 'Nota (mayor a menor)'], ['rating-asc', 'Nota (menor a mayor)'],
                ['year-desc', 'Año (más reciente)'], ['year-asc', 'Año (más antiguo)'], ['title-asc', 'Título (A-Z)'],
            ]),
            segmentedControl('defaults.seriesView', VIEW),
        ) }),
    );
}

// ── VISTA ─────────────────────────────────────────────────────────────────
function renderDisplay() {
    const box = document.getElementById('rows-display');
    box.innerHTML = '';
    box.append(
        row({ label: 'Tema', desc: 'Automático sigue el modo claro/oscuro de tu dispositivo.', control: segmentedControl('display.theme', [['light', 'Claro'], ['dark', 'Oscuro'], ['auto', 'Automático']]) }),
        row({ label: 'Formato de las notas', desc: 'Cómo se escriben las notas enteras.', control: segmentedControl('display.decimals', [['auto', '8 · 8.5'], ['always', '8.0 · 8.5']], renderPalettes) }),
        row({ label: 'Elementos en las filas deslizables', desc: 'Cuántos se pueden ver al deslizar las filas de Inicio y Perfil.', control: segmentedControl('display.rowsMax', [['25', '25'], ['50', '50']]) }),
    );
    renderPalettes();
}

function renderPalettes() {
    const grid    = document.getElementById('palette-grid');
    const current = brSettings.get('display.palette');
    const samples = [10, 9.5, 8.5, 7.5, 6.5, 5.5, 4.5, 3, 1];
    grid.innerHTML = Object.entries(RATING_PALETTES).map(([id, p]) => `
        <button type="button" class="palette-card${id === current ? ' active' : ''}" data-palette="${id}">
            <span class="palette-name">${esc(p.name)}</span>
            <span class="palette-chips">${samples.map(r =>
                `<span class="palette-chip" style="background:${getColorByRating(r, id)}">${formatRating(r)}</span>`).join('')}</span>
        </button>`).join('');
    grid.querySelectorAll('.palette-card').forEach(btn => btn.addEventListener('click', async () => {
        await saveSetting('display.palette', btn.dataset.palette);
        renderPalettes();
        if (document.getElementById('card-preview-normal')) renderCardPreview();
    }));
}

// ── TARJETAS ──────────────────────────────────────────────────────────────
let cardKind = 'albums';

// Ejemplos para la vista previa (no son datos tuyos)
const CARD_SAMPLES = {
    albums: { title: 'Tu álbum', artist: 'Artista', year: 2024, type: 'Deluxe', genres: ['Rap', 'Soul'],
              rating: 8.4, tracks: 12, best: ['Canción favorita', 10], worst: ['Interludio', 6], reviewDate: '2026-03-14', listen: '2nd listen', plays: '412 · 23 h',
              cover: 'linear-gradient(135deg, #e63946 0%, #6d28d9 100%)' },
    movies: { title: 'Tu película', year: 2019, director: 'Directora', meta: 'Drama · 128 min', country: 'Japón',
              rating: 9, watchDate: '2026-01-20', actors: 'Actor Uno, Actriz Dos',
              cover: 'linear-gradient(160deg, #0f766e 0%, #1d4ed8 100%)' },
    series: { title: 'Tu serie', year: 2021, creator: 'Creador', meta: 'Thriller · 50 min/ep · 3 temp.',
              rating: 7.5, favSeason: '2', start: '2025-10-02', end: '2025-11-15',
              cover: 'linear-gradient(160deg, #ca8a04 0%, #be185d 100%)' },
};

function cardPreviewHtml(kind) {
    const s   = CARD_SAMPLES[kind];
    const on  = key => cardOn(kind, key);
    const dot = r => `<span class="card-extra-dot" style="background:${getColorByRating(r)}">${formatRating(r)}</span>`;
    const extra = (label, value, lead = '') =>
        `<div class="card-extra">${lead}<span class="card-extra-label">${esc(label)}</span><span class="card-extra-value">${esc(value)}</span></div>`;
    const badge = `background-color:${getColorByRating(s.rating)}`;
    const vertical = kind === 'albums' ? '' : ' vertical';
    let info = '', extras = [];

    if (kind === 'albums') {
        info = `<p><span class="cf-artist">${esc(s.artist)}</span><span class="cf-sep"> • </span><span class="cf-year">${s.year}</span></p>
                <div class="album-tag cf-type">${esc(s.type)}</div>
                <div class="card-genres cf-genres">${s.genres.map(g => `<span class="card-genre-tag">${esc(g)}</span>`).join('')}</div>`;
        if (on('bestTrack'))  extras.push(extra('Mejor', s.best[0], dot(s.best[1])));
        if (on('worstTrack')) extras.push(extra('Peor', s.worst[0], dot(s.worst[1])));
        if (on('trackCount')) extras.push(extra('Canciones', s.tracks));
        if (on('reviewDate')) extras.push(extra('Puntuado', formatShortDate(s.reviewDate)));
        if (on('listen'))     extras.push(extra('Escucha', s.listen));
        if (on('plays'))      extras.push(extra('Escuchas', s.plays));
    } else if (kind === 'movies') {
        info = `<p class="cf-year">${s.year}</p>
                <p class="cf-director card-preview-sub">Dir. <strong>${esc(s.director)}</strong></p>
                <p class="cf-meta card-preview-sub">${esc(s.meta)}</p>
                <span class="cf-country card-preview-country">${esc(s.country)}</span>`;
        if (on('watchDate')) extras.push(extra('Vista', formatShortDate(s.watchDate)));
        if (on('actors'))    extras.push(extra('Con', s.actors));
    } else {
        info = `<p class="cf-year">${s.year}</p>
                <p class="cf-creator card-preview-sub">Cr. ${esc(s.creator)}</p>
                <p class="cf-meta card-preview-sub">${esc(s.meta)}</p>`;
        if (on('favSeason')) extras.push(extra('Temporada favorita', s.favSeason));
        if (on('dates'))     extras.push(extra('Vista', `${formatShortDate(s.start)} – ${formatShortDate(s.end)}`));
    }
    const details = kind === 'albums' ? '' : `<span class="cf-details card-preview-details">+ Más detalles</span>`;
    const fav     = kind === 'albums' ? `<span class="card-fav-btn cf-fav active" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg></span>` : '';

    return `
        <div class="album-card card-preview">
            ${fav}
            <div class="cover-container${vertical}" style="background:${s.cover}"></div>
            <span class="card-mini-badge" style="${badge}">${formatRating(s.rating)}</span>
            <div class="album-info">
                <div class="title-row">
                    <h3>${esc(s.title)}</h3>
                    <span class="rating-badge cf-rating" style="${badge}">${formatRating(s.rating)}</span>
                </div>
                ${info}
                ${extras.length ? `<div class="card-extras">${extras.join('')}</div>` : ''}
                ${details}
            </div>
        </div>`;
}

function renderCardPreview() {
    ['card-preview-normal', 'card-preview-mini'].forEach(id => {
        const grid = document.getElementById(id);
        grid.innerHTML = cardPreviewHtml(cardKind);
        applyCardPrefs(grid, cardKind);
    });
}

function renderCards() {
    const fields = brSettings.CARD_FIELDS;
    const tabs = document.getElementById('card-kind-tabs');
    tabs.innerHTML = Object.entries(fields).map(([k, f]) =>
        `<button type="button" role="tab" data-kind="${k}" class="${k === cardKind ? 'active' : ''}" aria-selected="${k === cardKind}">${esc(f.label)}</button>`).join('');
    tabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { cardKind = b.dataset.kind; renderCards(); }));

    const box = document.getElementById('card-options');
    const group = (title, list) => `
        <div class="card-option-group">
            <div class="card-option-title">${esc(title)}</div>
            ${list.map(([key, label]) => `
                <label class="card-option">
                    <input type="checkbox" data-key="${key}"${cardOn(cardKind, key) ? ' checked' : ''}>
                    <span>${esc(label)}</span>
                </label>`).join('')}
        </div>`;
    box.innerHTML = group('Básico', fields[cardKind].base) + group('Extras', fields[cardKind].extra);
    box.querySelectorAll('input[data-key]').forEach(input => input.addEventListener('change', async () => {
        await saveSetting(`cards.${cardKind}.${input.dataset.key}`, input.checked);
        renderCardPreview();
    }));
    renderCardPreview();
}

// ── INICIO ────────────────────────────────────────────────────────────────
function renderHome() {
    const box = document.getElementById('rows-home');
    box.innerHTML = '';
    box.append(
        row({
            label: 'Página al entrar',
            desc: 'La que se abre al ir a la web o al iniciar sesión.',
            control: selectControl('defaults.startPage', brSettings.START_PAGES),
        }),
        row({
            label: 'Consejos "¿Sabías que...?"',
            desc: 'Una tarjeta en Inicio con ideas para personalizar tu BitRevs.',
            control: toggleControl('home.tips'),
        }),
    );
    renderHomeSections();
}

function renderHomeSections() {
    const list     = document.getElementById('home-sections');
    const sections = brSettings.get('home.sections');
    const names    = Object.fromEntries(brSettings.HOME_SECTIONS);

    list.innerHTML = sections.map((s, i) => `
        <div class="home-section-item${s.visible ? '' : ' hidden-section'}" data-index="${i}">
            <label class="home-section-check">
                <input type="checkbox"${s.visible ? ' checked' : ''}>
                <span>${esc(names[s.id] || s.id)}</span>
            </label>
            <div class="home-section-move">
                <button type="button" data-move="-1" title="Subir" aria-label="Subir"${i === 0 ? ' disabled' : ''}><span class="icon icon-arrow-up" aria-hidden="true"></span></button>
                <button type="button" data-move="1" title="Bajar" aria-label="Bajar"${i === sections.length - 1 ? ' disabled' : ''}><span class="icon icon-arrow-down" aria-hidden="true"></span></button>
            </div>
        </div>`).join('');

    list.querySelectorAll('.home-section-item').forEach(item => {
        const i = parseInt(item.dataset.index);
        item.querySelector('input').addEventListener('change', async e => {
            const next = brSettings.get('home.sections').map((s, j) => j === i ? { ...s, visible: e.target.checked } : s);
            await saveSetting('home.sections', next);
            renderHomeSections();
        });
        item.querySelectorAll('[data-move]').forEach(btn => btn.addEventListener('click', async () => {
            const to = i + parseInt(btn.dataset.move);
            const next = [...brSettings.get('home.sections')];
            [next[i], next[to]] = [next[to], next[i]];
            await saveSetting('home.sections', next);
            renderHomeSections();
        }));
    });
}

// ── DATOS: BACKUP ─────────────────────────────────────────────────────────
function renderLastBackup() {
    const el   = document.getElementById('last-backup-text');
    const last = brSettings.get('backup.lastBackupAt');
    if (!el) return;
    if (!last) { el.textContent = 'Exporta todos tus datos en un archivo .json. Todavía no has hecho ningún backup desde Ajustes.'; return; }
    const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
    el.textContent = `Último backup: ${new Date(last).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}` +
        (days === 0 ? ' (hoy).' : ` (hace ${days} día${days !== 1 ? 's' : ''}).`);
}

function renderDataRows() {
    const box = document.getElementById('rows-data');
    box.innerHTML = '';
    box.append(row({
        label: 'Recordatorio de backup',
        desc: 'Aviso en Inicio cuando haga más de estos días desde el último backup.',
        control: selectControl('backup.reminderDays', [['0', 'Sin aviso'], ['7', 'Cada 7 días'], ['14', 'Cada 14 días'], ['30', 'Cada 30 días']]),
    }));
}

// ── DATOS: LETTERBOXD ─────────────────────────────────────────────────────
function renderSpotifyHistory() {
    const el   = document.getElementById('spotify-history-last');
    const last = brSettings.get('spotifyHistory.lastImportAt');
    if (!el) return;
    if (!last) { el.textContent = 'Todavía no has importado tu historial.'; return; }
    const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
    el.textContent = `Última importación: ${new Date(last).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}` +
        (days === 0 ? ' (hoy).' : ` (hace ${days} día${days !== 1 ? 's' : ''}).`);
}

function renderStatsfm() {
    const el = document.getElementById('statsfm-last');
    if (!el) return;
    const user = brSettings.get('statsfm.user');
    const last = window.brStatsfm ? window.brStatsfm.lastSyncText() : '';
    el.textContent = user ? `Usuario: ${user} · ${last}.` : 'Todavía no has puesto tu usuario de stats.fm.';
}

async function statsfmAction(action) {
    try {
        const sync = await window.brStatsfm.load();
        if (action === 'sync') await sync.run();
        else await sync.changeUser();
    } catch (err) {
        brAlert(err.message || String(err), 'stats.fm');
    }
    renderStatsfm();
}

function renderLetterboxd() {
    const el   = document.getElementById('letterboxd-last-import');
    const last = brSettings.get('letterboxd.lastImportAt');
    if (el) {
        if (!last) el.textContent = 'Todavía no has importado nada desde Letterboxd.';
        else {
            const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
            el.textContent = `Última importación: ${new Date(last).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}` +
                (days === 0 ? ' (hoy).' : ` (hace ${days} día${days !== 1 ? 's' : ''}).`);
        }
    }
    const box = document.getElementById('rows-letterboxd');
    if (!box) return;
    box.innerHTML = '';
    box.append(row({
        label: 'Botón de Letterboxd',
        desc: 'El botón de la cabecera se apaga cuando la última importación tiene más de estos días.',
        control: selectControl('letterboxd.staleDays', [['7', '7 días'], ['14', '14 días'], ['30', '30 días'], ['60', '60 días'], ['90', '90 días'], ['0', 'No se apaga nunca']]),
    }));
}

async function exportData() {
    try {
        showMessage('data-message', 'Preparando backup…');
        const [albums, movies, series, profile, artists, directors, collections, lists, articles, articleImages] = await Promise.all([
            getAllAlbumsFromDB(), getAllItemsFromDB('movies'), getAllItemsFromDB('series'), getUserProfileFromDB(),
            getAllItemsFromDB('artists'), getAllItemsFromDB('directors'), getAllItemsFromDB('collections'), getAllItemsFromDB('lists'),
            getAllItemsFromDB('articles'), getAllItemsFromDB('articleImages'),
        ]);
        // Versión 5: con los artículos y sus imágenes. Ojo: las imágenes subidas a Storage van como enlace, no
        // como archivo; si la cuenta se borra, esos enlaces dejan de funcionar.
        const backup = {
            _version:    5,
            _exportedAt: new Date().toISOString(),
            albums, movies, series, profile, artists, directors, collections, lists, articles, articleImages,
            settings: brSettings.all(),
        };
        downloadFile(`bitrevs_backup_${localDateStr()}.json`, JSON.stringify(backup, null, 2), 'application/json');
        await brSettings.set('backup.lastBackupAt', new Date().toISOString());
        renderLastBackup();
        showMessage('data-message', 'Backup descargado.');
    } catch (err) {
        console.error(err);
        showMessage('data-message', 'Error al exportar los datos.', 'error');
    }
}

async function importData(file) {
    const input = document.getElementById('input-import');
    if (!file) return;
    const confirmed = await brConfirm(
        'Lo que tenga el mismo id que algo del backup se sustituirá por la versión del backup. No hay vuelta atrás.',
        'Importar backup');
    if (!confirmed) { input.value = ''; return; }

    try {
        const backup = JSON.parse(await file.text());
        if (!backup.albums || !backup.movies || !backup.series) throw new Error('Archivo no válido.');
        showMessage('data-message', 'Importando…');
        // quiet: restaurar no publica nada en el feed de tus amigos
        const quiet = { quiet: true };
        for (const album of backup.albums) await saveItemToDB('albums', album, quiet);
        for (const movie of backup.movies) await saveItemToDB('movies', movie, quiet);
        for (const serie of backup.series) await saveItemToDB('series', serie, quiet);
        if (backup.profile) await saveUserProfileToDB(backup.profile);
        for (const a of backup.artists       || []) await saveItemToDB('artists', a, quiet);
        for (const d of backup.directors     || []) await saveItemToDB('directors', d, quiet);
        for (const c of backup.collections   || []) await saveItemToDB('collections', c, quiet);
        for (const l of backup.lists         || []) await saveItemToDB('lists', l, quiet);
        for (const i of backup.articleImages || []) await saveItemToDB('articleImages', i, quiet);   // antes que los artículos
        for (const a of backup.articles      || []) await saveItemToDB('articles', a, quiet);
        if (backup.settings) {
            const patch = {};
            ['ranking', 'albumRating', 'display', 'defaults', 'home'].forEach(k => { if (backup.settings[k]) patch[k] = backup.settings[k]; });
            await brSettings.setMany(patch);
        }
        showMessage('data-message', 'Backup importado. Recargando…');
        setTimeout(() => window.location.reload(), 1500);
    } catch (err) {
        showMessage('data-message', 'Error: ' + err.message, 'error');
    }
    input.value = '';
}

function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── DATOS: OPTIMIZAR IMÁGENES YA GUARDADAS ───────────────────────────────
// Reduce las imágenes guardadas antes de que existiera resizeImageToDataURL().
// Solo reescribe los documentos en los que alguna imagen ha quedado más pequeña.
async function optimizeStoredImages() {
    const ok = await brConfirm(
        'Se reducirán las portadas, fotos y banners que ya tienes guardados. Mejor haz un backup antes. Puede tardar un poco.',
        'Optimizar imágenes');
    if (!ok) return;

    const btn = document.getElementById('btn-optimize-images');
    if (btn) btn.disabled = true;

    const plan = [
        ['albums',      [['coverBase64', IMAGE_SIZES.cover]]],
        ['movies',      [['coverBase64', IMAGE_SIZES.cover]]],
        ['series',      [['coverBase64', IMAGE_SIZES.cover]]],
        ['artists',     [['photo', IMAGE_SIZES.photo], ['banner', IMAGE_SIZES.banner, 0.82]]],
        ['directors',   [['photo', IMAGE_SIZES.photo]]],
        ['collections', [['banner', IMAGE_SIZES.banner, 0.82]]],
        ['userProfile', [['avatarData', IMAGE_SIZES.avatar], ['bannerData', IMAGE_SIZES.banner, 0.82], ['bgData', IMAGE_SIZES.banner, 0.82]]],
    ];

    let before = 0, after = 0, updated = 0, failed = 0;
    try {
        for (const [store, fields] of plan) {
            const items = await getAllItemsFromDB(store);
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                let changed = false;
                const shrink = async (value, size, quality) => {
                    if (typeof value !== 'string' || !value.startsWith('data:image')) return value;
                    try {
                        const smaller = await resizeImageToDataURL(value, size, quality);
                        before += value.length; after += smaller.length;
                        if (smaller.length < value.length) { changed = true; return smaller; }
                    } catch { failed++; }
                    return value;
                };
                for (const [field, size, quality] of fields) item[field] = await shrink(item[field], size, quality);
                if (Array.isArray(item.scenes)) {
                    for (const scene of item.scenes) {
                        if (scene && scene.image) scene.image = await shrink(scene.image, IMAGE_SIZES.frame);
                    }
                }
                if (changed) { await saveItemToDB(store, item); updated++; }
                showMessage('data-message', `Optimizando ${store}… ${i + 1}/${items.length}`);
            }
        }
        const mb = n => (n * 0.75 / 1024 / 1024).toFixed(1);
        showMessage('data-message',
            `Listo: ${updated} elemento${updated !== 1 ? 's' : ''} actualizado${updated !== 1 ? 's' : ''}. ` +
            `Imágenes: ${mb(before)} MB → ${mb(after)} MB.` + (failed ? ` ${failed} no se pudieron leer.` : ''));
    } catch (err) {
        console.error('optimizeStoredImages:', err);
        showMessage('data-message', 'Error al optimizar: ' + (err.message || err), 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
}

// ── DATOS: PASAR IMÁGENES A STORAGE ──────────────────────────────────────
// Vuelve a guardar los documentos que aún tienen alguna imagen en base64: saveItemToDB (db.js) la
// sube a Storage y deja la URL. Se puede parar y repetir; solo toca lo que falta.
const STORAGE_STORES = ['albums', 'movies', 'series', 'artists', 'directors', 'collections', 'articleImages'];

async function countInlineImages() {
    const pending = [];
    for (const store of STORAGE_STORES) {
        const items = await getAllItemsFromDB(store);
        items.forEach(it => { if (imageSlots(store, it).some(s => isDataImage(s.get()))) pending.push([store, it]); });
    }
    const profile = await getUserProfileFromDB();
    if (imageSlots('userProfile', profile).some(s => isDataImage(s.get()))) pending.push(['userProfile', profile]);
    return pending;
}

async function renderStorageMove() {
    const desc = document.getElementById('storage-move-desc');
    const btn  = document.getElementById('btn-storage-move');
    if (!desc || !btn) return;
    try {
        const n = (await countInlineImages()).length;
        if (!n) { btn.disabled = true; btn.textContent = 'Hecho'; desc.textContent = 'Todas tus imágenes están ya en Storage. Las nuevas se suben solas.'; }
        else desc.textContent = `Quedan ${n} elemento${n !== 1 ? 's' : ''} con imágenes guardadas dentro de tus datos. Al pasarlas a Firebase Storage las páginas cargan mucho más rápido.`;
    } catch { /* se queda el texto de siempre */ }
}

async function moveImagesToStorageAll() {
    const btn = document.getElementById('btn-storage-move');
    const ok = await brConfirm('Se subirán a Firebase Storage las imágenes que aún están dentro de tus datos. Puedes seguir usando BitRevs mientras tanto, pero no cierres esta página hasta que acabe.', 'Pasar imágenes a Storage');
    if (!ok) return;
    btn.disabled = true;
    let done = 0, failed = 0;
    try {
        const pending = await countInlineImages();
        for (const [store, item] of pending) {
            try {
                if (store === 'userProfile') await saveUserProfileToDB(item);
                else if (store === 'artists') await saveArtistToDB(item);
                else await saveItemToDB(store, item);
                if (imageSlots(store, item).some(s => isDataImage(s.get()))) failed++;
            } catch (err) { console.warn('Storage:', store, err); failed++; }
            done++;
            showMessage('data-message', `Pasando imágenes a Storage… ${done} de ${pending.length}`);
        }
        showMessage('data-message', failed
            ? `Listo, pero ${failed} no se pudieron subir (se quedan como estaban). Prueba otra vez en un rato.`
            : `Listo: ${done} elemento${done !== 1 ? 's' : ''} con sus imágenes en Storage.`, failed ? 'error' : undefined);
    } catch (err) {
        showMessage('data-message', 'Error al pasar las imágenes: ' + (err.message || err), 'error');
    } finally {
        btn.disabled = false;
        renderStorageMove();
    }
}

// ── PERFIL PÚBLICO: @USUARIO Y PRIVACIDAD ────────────────────────────────
let myPublic = null;
let usernameCheck = 0;

async function initPublicProfile() {
    const input  = document.getElementById('input-username');
    const btn    = document.getElementById('btn-username');
    const status = document.getElementById('username-status');
    const select = document.getElementById('select-privacy');
    if (!input) return;
    myPublic = await getMyPublicProfile();
    input.value = myPublic?.username || '';
    select.value = myPublic?.privacy || 'friends';
    select.disabled = !myPublic;
    if (!myPublic) status.textContent = 'Aún no tienes @usuario.';
    else status.textContent = '';

    const setStatus = (text, kind = '') => { status.textContent = text; status.className = `username-status ${kind}`; };
    input.addEventListener('input', () => {
        const n = normalizeUsername(input.value);
        if (input.value !== n) input.value = n;
        btn.disabled = true;
        if (!n || n === myPublic?.username) { setStatus(n ? 'Es tu @usuario actual.' : ''); return; }
        const problem = usernameProblem(n);
        if (problem) { setStatus(problem, 'bad'); return; }
        setStatus('Comprobando…');
        const ticket = ++usernameCheck;
        clearTimeout(input._t);
        input._t = setTimeout(async () => {
            try {
                const free = await isUsernameAvailable(n);
                if (ticket !== usernameCheck) return;
                setStatus(free ? `@${n} está libre.` : `@${n} ya lo tiene otra persona.`, free ? 'ok' : 'bad');
                btn.disabled = !free;
            } catch { if (ticket === usernameCheck) setStatus('No se pudo comprobar. Revisa la conexión.', 'bad'); }
        }, 350);
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !btn.disabled) btn.click(); });
    btn.addEventListener('click', async () => {
        btn.disabled = true;
        setStatus('Guardando…');
        try {
            const n = await claimUsername(input.value);
            myPublic = await getMyPublicProfile();
            select.disabled = false;
            select.value = myPublic?.privacy || 'friends';
            setStatus(`Listo: ahora eres @${n}.`, 'ok');
            toast();
        } catch (err) {
            setStatus(err.message || 'No se pudo guardar.', 'bad');
            btn.disabled = false;
        }
    });
    select.addEventListener('change', async () => {
        try { await setProfilePrivacy(select.value); myPublic = { ...(myPublic || {}), privacy: select.value }; toast(); }
        catch (err) { setStatus(err.message || 'No se pudo guardar.', 'bad'); select.value = myPublic?.privacy || 'friends'; }
        renderPrivacyDesc();
    });
    renderPrivacyDesc();
}

// Qué ve cada quién con la privacidad elegida (lo que de verdad dejan las reglas de Firestore)
const PRIVACY_TEXT = {
    friends: 'Tus amigos ven todo tu BitRevs en solo lectura: reviews, listas, colecciones, artículos publicados, Top y Wrapped, y pueden compararse contigo. El resto solo ve tu @usuario, tu nombre y tu foto, para poder añadirte.',
    public:  'Cualquiera con cuenta en BitRevs ve todo tu BitRevs en solo lectura y puede compararse contigo, aunque no seáis amigos.',
    private: 'Nadie más ve tu BitRevs, ni tus amigos. Solo se ven tu @usuario, tu nombre y tu foto, para poder añadirte.',
};
function renderPrivacyDesc() {
    const el = document.getElementById('privacy-desc');
    if (!el) return;
    if (!myPublic) { el.textContent = 'Primero elige tu @usuario. Hasta entonces nadie puede ver tu BitRevs.'; return; }
    el.textContent = `${PRIVACY_TEXT[document.getElementById('select-privacy').value] || PRIVACY_TEXT.friends} ` +
        'Ojo: la vista previa de un enlace que compartes (portada, nota y review) la ve cualquiera que tenga el enlace.';
}

// ── BORRAR CUENTA ─────────────────────────────────────────────────────────
// Lo hace la Cloud Function deleteAccount (functions/index.js), que lo borra todo con permisos de administrador.
// Pide haber entrado hace poco: si no, cierra sesión y vuelve aquí (settings.html?borrar=1) después de acceder.
const RECENT_LOGIN_MS = 10 * 60 * 1000;

function openDeleteAccount() {
    const user = brAuth.currentUser;
    if (!user) return;
    const expected = myPublic?.username ? `@${myPublic.username}` : 'BORRAR';
    const recent = Date.now() - new Date(user.metadata.lastSignInTime || 0).getTime() < RECENT_LOGIN_MS;
    document.querySelector('.br-share-overlay')?.remove();
    const ov = document.createElement('div');
    ov.className = 'br-share-overlay';
    ov.innerHTML = `<div class="br-share br-delete" role="dialog" aria-modal="true" aria-labelledby="br-delete-title">
        <button type="button" class="br-share-close" aria-label="Cerrar"><span class="icon icon-x" aria-hidden="true"></span></button>
        <h2 id="br-delete-title">Borrar tu cuenta</h2>
        <div class="br-delete-body"></div>
    </div>`;
    document.body.appendChild(ov);
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('.br-share-close').onclick = close;
    const body = ov.querySelector('.br-delete-body');

    if (!recent) {
        body.innerHTML = `
            <p class="br-share-hint">Por seguridad, para borrar la cuenta tienes que haber entrado hace menos de 10 minutos. Vuelve a entrar y volverás aquí.</p>
            <button type="button" class="save-btn" id="btn-delete-relogin">Volver a entrar</button>`;
        body.querySelector('#btn-delete-relogin').onclick = async () => {
            try { localStorage.removeItem('br_signed_in'); } catch { /* nada */ }
            await brAuth.signOut();
            window.location.href = 'auth.html?next=' + encodeURIComponent('/settings.html?borrar=1');
        };
        return;
    }

    body.innerHTML = `
        <p class="br-share-hint">Se borrará <strong>para siempre</strong> todo tu BitRevs: reviews, notas, listas, colecciones, artículos, imágenes, amistades, solicitudes y enlaces compartidos. Tus amigos dejarán de verte y tu @usuario quedará libre.</p>
        <p class="br-share-hint">Si quieres guardar una copia, descárgala antes: <button type="button" class="br-link-btn" id="btn-delete-backup">Exportar mis datos (.json)</button></p>
        <label class="br-delete-label" for="input-delete-confirm">Escribe <strong>${esc(expected)}</strong> para confirmar</label>
        <input type="text" id="input-delete-confirm" class="br-delete-input" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="${esc(expected)}">
        <p class="br-delete-error" id="delete-error" role="alert"></p>
        <div class="br-share-actions">
            <button type="button" class="secondary-btn" id="btn-delete-cancel">Cancelar</button>
            <button type="button" class="danger-btn" id="btn-delete-confirm">Borrar mi cuenta</button>
        </div>`;
    const input = body.querySelector('#input-delete-confirm');
    const errEl = body.querySelector('#delete-error');
    const go = body.querySelector('#btn-delete-confirm');
    input.focus();
    input.addEventListener('input', () => { errEl.textContent = ''; });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    body.querySelector('#btn-delete-cancel').onclick = close;
    body.querySelector('#btn-delete-backup').onclick = () => exportData();
    go.onclick = async () => {
        if (input.value.trim().toLowerCase() !== expected.toLowerCase()) {
            errEl.textContent = `Escribe ${expected} exactamente para confirmar.`;
            input.focus();
            return;
        }
        go.disabled = true; input.disabled = true;
        go.textContent = 'Borrando…';
        errEl.textContent = '';
        try {
            await firebase.app().functions('us-central1').httpsCallable('deleteAccount')({ confirm: input.value.trim() });
            brClearLocalData();
            await brAuth.signOut().catch(() => {});
            body.innerHTML = '<p class="br-share-hint">Tu cuenta se ha borrado. Gracias por haber usado BitRevs.</p>';
            setTimeout(() => { window.location.href = 'about.html'; }, 2500);
        } catch (err) {
            console.error('Borrar cuenta:', err);
            go.disabled = false; input.disabled = false;
            go.textContent = 'Borrar mi cuenta';
            errEl.textContent = err?.message === 'requires-recent-login'
                ? 'Hace rato que entraste. Cierra sesión, vuelve a entrar y repite.'
                : err?.code === 'functions/invalid-argument' ? err.message
                : 'No se ha podido terminar. Inténtalo otra vez en un momento: si se quedó algo a medias, se borrará lo que falte.';
        }
    };
}

// ── DATOS: EXPORTAR A CSV ─────────────────────────────────────────────────
// Separador ";" y coma decimal (Excel en español). BOM para que respete las tildes.
function csvCell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function csvRating(v) {
    const n = parseFloat(v);
    return isNaN(n) ? '' : n;
}
function toCsv(header, rows) {
    return '﻿' + [header, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n');
}

async function exportCsv(kind) {
    try {
        let header, rows;
        if (kind === 'albums' || kind === 'tracks') {
            const albums = await getAllAlbumsFromDB();
            if (kind === 'albums') {
                const factors = brSettings.get('albumRating.factors') || [];
                header = ['Título', 'Artista', 'Colaboradores', 'Año', 'Tipo', 'Géneros', 'Nota', 'Canciones puntuadas',
                          ...factors.map(f => f.name), 'Fecha review', 'Favorito'];
                rows = albums.map(a => [
                    a.title, a.artist, (a.featuredArtists || []).join(', '), parseInt(a.year) || '', a.type || 'Álbum',
                    (a.genres || []).join(', '), csvRating(a.rating),
                    (a.tracks || []).filter(t => !t.isInterlude && !isNaN(parseFloat(t.rating))).length,
                    ...factors.map(f => csvRating((a.factors || {})[f.id])),
                    a.reviewDate || '', a.favorite ? 'Sí' : '',
                ]);
            } else {
                header = ['Álbum', 'Artista del álbum', 'Nº', 'Canción', 'Artistas de la canción', 'Nota', 'Estrella', 'Interludio'];
                rows = [];
                albums.forEach(a => (a.tracks || []).forEach((t, i) => rows.push([
                    a.title, a.artist, i + 1, t.title, t.artist || '', t.isInterlude ? '' : csvRating(t.rating),
                    t.favorite ? 'Sí' : '', t.isInterlude ? 'Sí' : '',
                ])));
            }
        } else if (kind === 'movies') {
            const movies = await getAllItemsFromDB('movies');
            header = ['Título', 'Director', 'Año', 'Nota', 'Género', 'País', 'Duración', 'Fecha vista'];
            rows = movies.map(m => [m.title, m.director || '', parseInt(m.year) || '', csvRating(m.rating), m.genre || '',
                                    m.country || '', m.duration || '', m.watchDate || '']);
        } else {
            const series = await getAllItemsFromDB('series');
            header = ['Título', 'Creador', 'Año', 'Nota', 'Género', 'Duración', 'Empezada', 'Terminada'];
            rows = series.map(s => [s.title, s.creator || '', parseInt(s.year) || '', csvRating(s.rating), s.genre || '',
                                    s.duration || '', s.startDate || '', s.endDate || '']);
        }
        const names = { albums: 'albumes', tracks: 'canciones', movies: 'peliculas', series: 'series' };
        downloadFile(`bitrevs_${names[kind]}_${localDateStr()}.csv`, toCsv(header, rows), 'text/csv;charset=utf-8');
        showMessage('data-message', `CSV de ${names[kind]} descargado (${rows.length} filas).`);
    } catch (err) {
        console.error(err);
        showMessage('data-message', 'Error al exportar el CSV.', 'error');
    }
}

// ── DATOS: LIMPIAR / RESTABLECER ──────────────────────────────────────────
async function clearLocalData() {
    const ok = await brConfirm('Se borrarán las preferencias y cachés de este navegador. Tus reviews y los ajustes de tu cuenta no se tocan.', 'Limpiar datos del navegador');
    if (!ok) return;
    try {
        Object.keys(localStorage)
            .filter(k => k.startsWith('bitrevs_') && k !== 'bitrevs_settings')
            .forEach(k => localStorage.removeItem(k));
        sessionStorage.clear();
    } catch {}
    showMessage('data-message', 'Datos del navegador borrados.');
}

async function resetSettings() {
    const ok = await brConfirm('Todos los ajustes volverán a como venían y se borrarán los factores personalizados.', 'Restablecer ajustes');
    if (!ok) return;
    await brSettings.reset();
    renderAll();
    markRecalcNeeded();
    showMessage('data-message', 'Ajustes restablecidos. Recalcula las notas si usabas factores.');
}

// ── CUENTA ────────────────────────────────────────────────────────────────
function renderAccount() {
    waitForAuth().then(user => {
        const el = document.getElementById('account-email');
        if (el) el.textContent = user?.email ? `Has iniciado sesión como ${user.email}` : 'Sesión iniciada';
    }).catch(() => {});

    const connected = typeof isSpotifyConnected === 'function' && isSpotifyConnected();
    document.getElementById('spotify-status').textContent = connected
        ? 'Conectado. Las sugerencias aparecen al añadir un álbum en Música.'
        : 'No conectado. Al conectarlo, verás tus álbumes guardados y recientes al añadir un álbum.';
    const btn = document.getElementById('btn-spotify');
    btn.textContent = connected ? 'Desconectar' : 'Conectar';
    btn.className = connected ? 'secondary-btn' : 'save-btn';
}

async function toggleSpotify() {
    const connected = typeof isSpotifyConnected === 'function' && isSpotifyConnected();
    if (connected) {
        if (!await brConfirm('Se cerrará la conexión con Spotify en este navegador.', 'Desconectar Spotify')) return;
        spotifyLogout();
        renderAccount();
        toast('Spotify desconectado');
    } else {
        // El Redirect URI de Spotify es music.html: el login tiene que empezar allí
        window.location.href = 'music.html?spotify=connect';
    }
}

async function logout() {
    if (!await brConfirm('¿Quieres cerrar la sesión en este dispositivo?', 'Cerrar sesión')) return;
    brClearLocalData();   // ajustes, tokens de Spotify, clave de TMDB...: que no se queden en este navegador
    await brAuth.signOut();
    window.location.href = 'auth.html';
}

// ── INICIO DE LA PÁGINA ───────────────────────────────────────────────────
function renderAll() {
    renderRanking();
    renderAlbumRating();
    renderDefaults();
    renderDisplay();
    renderCards();
    renderHome();
    renderDataRows();
    renderLastBackup();
    renderLetterboxd();
    renderSpotifyHistory();
    renderStatsfm();
    renderAccount();
}

// Resaltar en el menú lateral la sección visible
function initSectionNav() {
    const links = [...document.querySelectorAll('.settings-nav a')];
    const sections = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    const onScroll = () => {
        let current = sections[0];
        sections.forEach(sec => { if (sec.getBoundingClientRect().top < 140) current = sec; });
        links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + current.id));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
}

document.getElementById('btn-add-factor').addEventListener('click', addFactor);
document.getElementById('btn-recalc').addEventListener('click', recalcAllAlbums);
document.getElementById('btn-export').addEventListener('click', exportData);
document.getElementById('btn-import').addEventListener('click', () => document.getElementById('input-import').click());
document.getElementById('input-import').addEventListener('change', e => importData(e.target.files[0]));
document.getElementById('btn-optimize-images').addEventListener('click', optimizeStoredImages);
document.getElementById('btn-storage-move').addEventListener('click', moveImagesToStorageAll);
initPublicProfile();
document.querySelectorAll('[data-csv]').forEach(b => b.addEventListener('click', () => exportCsv(b.dataset.csv)));
document.getElementById('btn-clear-local').addEventListener('click', clearLocalData);
document.getElementById('btn-reset-settings').addEventListener('click', resetSettings);
document.getElementById('btn-logout').addEventListener('click', logout);
document.getElementById('btn-delete-account').addEventListener('click', openDeleteAccount);
document.getElementById('btn-letterboxd').addEventListener('click', () => window.openLetterboxdImport());
document.getElementById('btn-spotify-history').addEventListener('click', () => window.openSpotifyImport());
document.getElementById('btn-statsfm-sync').addEventListener('click', () => statsfmAction('sync'));
document.getElementById('btn-statsfm-user').addEventListener('click', () => statsfmAction('user'));
document.addEventListener('br-statsfm-synced', renderStatsfm);
document.getElementById('btn-spotify').addEventListener('click', toggleSpotify);

renderAll();
initSectionNav();

// Al terminar una importación de Letterboxd, actualizar "Última importación"
document.addEventListener('br-settings-changed', e => {
    if (e.detail && e.detail.path === 'letterboxd.lastImportAt') renderLetterboxd();
    if (e.detail && (e.detail.path === 'spotifyHistory.lastImportAt' || e.detail.paths?.includes('spotifyHistory.lastImportAt'))) renderSpotifyHistory();
});

// Si los ajustes de la nube eran distintos a los de este navegador, repintar con ellos
document.addEventListener('br-settings-changed', e => { if (e.detail && e.detail.fromCloud) renderAll(); });

// Si vienes del botón naranja de la cabecera (settings.html?letterboxd=import), abrir el importador
if (new URLSearchParams(window.location.search).get('letterboxd') === 'import') {
    history.replaceState(null, '', window.location.pathname + '#letterboxd');
    const lbRow = document.getElementById('letterboxd');
    if (lbRow) lbRow.scrollIntoView({ block: 'center' });
    if (typeof window.openLetterboxdImport === 'function') window.openLetterboxdImport();
}

// Desde el menú de Spotify de la cabecera (settings.html?spotify=import), abrir el importador del historial
if (new URLSearchParams(window.location.search).get('spotify') === 'import') {
    history.replaceState(null, '', window.location.pathname + '#spotify-history');
    const shRow = document.getElementById('spotify-history');
    if (shRow) shRow.scrollIntoView({ block: 'center' });
    if (typeof window.openSpotifyImport === 'function') window.openSpotifyImport();
}

// Vuelves de entrar otra vez para borrar la cuenta (settings.html?borrar=1): abrir la ventana directamente
if (new URLSearchParams(window.location.search).get('borrar') === '1') {
    history.replaceState(null, '', window.location.pathname + '#delete-account');
    document.getElementById('delete-account')?.scrollIntoView({ block: 'center' });
    waitForAuth().then(async () => { if (!myPublic) myPublic = await getMyPublicProfile(); openDeleteAccount(); }).catch(() => {});
}
