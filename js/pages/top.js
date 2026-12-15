// top.js - Lógica del Top 100

let currentContent    = 'songs';        // 'songs' | 'movies' | 'series' | 'artists' | 'listened'
let currentMode       = 'best';         // 'best' | 'worst'
// Valores iniciales desde Ajustes (aquí se pueden cambiar un momento sin guardarlos)
let currentTiebreaker = setting('ranking.trackTiebreaker', 'album-rating'); // 'album-rating' | 'alphabetical' | 'added'
let mediaTiebreaker   = setting('ranking.mediaTiebreaker', 'alphabetical'); // películas / series
let tiebreakerDir     = setting('ranking.trackTiebreakerDir', 'asc');
let fullRanking       = [];
let fullMediaRanking  = [];
let fullArtistsRanking = [];
let snapshotMap       = null;

// ── SNAPSHOT DIARIO ────────────────────────────────────────────────────────
// SNAP_A = snapshot del día actual (se guarda una vez al día)
// SNAP_B = snapshot del día anterior (usado para calcular movimiento)
const SNAP_A      = 'bitrevs_snap_a';
const SNAP_A_DATE = 'bitrevs_snap_a_date';
const SNAP_B      = 'bitrevs_snap_b';

function getTodayStr() {
    return localDateStr();
}

// Inicializa snapshots y devuelve el mapa del día anterior (para comparar)
function initSnapshots() {
    const today     = getTodayStr();
    const savedDate = localStorage.getItem(SNAP_A_DATE) || '';

    if (savedDate !== today) {
        // Nuevo día: rotar A → B, limpiar A
        const currentA = localStorage.getItem(SNAP_A);
        if (currentA) localStorage.setItem(SNAP_B, currentA);
        localStorage.removeItem(SNAP_A);
        localStorage.setItem(SNAP_A_DATE, today);
    }

    // Devolver mapa de SNAP_B (ayer) para comparar movimientos
    try {
        const raw = localStorage.getItem(SNAP_B);
        if (!raw) return null;
        const data = JSON.parse(raw);
        const map  = {};
        data.forEach(e => { map[e.uid] = e.rank; });
        return map;
    } catch { return null; }
}

// Guardar snapshot del día actual (solo una vez)
function saveSnapshotIfEmpty(rankedTracks) {
    try {
        if (localStorage.getItem(SNAP_A)) return;
        const snapshot = rankedTracks.map((t, i) => ({ uid: t._uid, rank: i + 1 }));
        localStorage.setItem(SNAP_A, JSON.stringify(snapshot));
    } catch {}
}

function buildUid(albumId, trackTitle) {
    return `${albumId}__${trackTitle.toLowerCase().trim()}`;
}

// ── BUILD RANKING ─────────────────────────────────────────────────────────
async function buildRanking(mode, tiebreaker, dir) {
    const albums = await getAllAlbumsFromDB();
    const boost = await computeTopBoost();
    const allTracks = [];

    albums.forEach((album, albumIndex) => {
        if (!album.tracks) return;
        if (!releaseCountsInRankings(album)) return;   // Ajustes: incluir singles / EPs
        const albumRating = parseFloat(album.rating) || 0;

        album.tracks.forEach(track => {
            if (track.isInterlude) return;
            const r = parseFloat(track.rating);
            if (isNaN(r) || r <= 0) return;

            let artistDisplay = album.artist || '';
            if (track.artist && track.artist.trim() !== '') {
                const guests = track.artist.split(',')
                    .map(a => a.trim())
                    .filter(a => a !== '' && a.toLowerCase() !== (album.artist || '').toLowerCase());
                if (guests.length > 0) {
                    artistDisplay = `${album.artist} ft. ${guests.join(', ')}`;
                }
            }

            allTracks.push({
                _uid:        buildUid(album.id, track.title),
                _addedIndex: albumIndex,
                _mainArtist: album.artist,
                title:       track.title,
                artist:      artistDisplay,
                albumTitle:  album.title,
                albumYear:   album.year,
                albumRating: albumRating,
                cover:       album.coverBase64,
                albumId:     album.id,
                favorite:    track.favorite || false,
                rating:      r
            });
        });
    });

    const uniqueTracks = deduplicateTracks(allTracks);
    uniqueTracks.sort((a, b) => {
        // Nota → estrella → listas Top (común a todos los rankings, ver db.js)
        // Nota → estrella → listas Top → desempate elegido en este selector (ver db.js)
        return compareTrackRanking(a, b, boost, mode, { tiebreaker, dir });
    });

    return uniqueTracks.slice(0, 100);
}

// ── MOVIMIENTO ────────────────────────────────────────────────────────────
function calcMovement(uid, currentRank) {
    if (!snapshotMap) return null;
    if (!(uid in snapshotMap)) return 'new';
    const prev = snapshotMap[uid];
    if (currentRank < prev) return 'up';
    if (currentRank > prev) return 'down';
    return null;
}

// ── RENDER ────────────────────────────────────────────────────────────────
function renderRanking(tracks, filterQuery) {
    const list     = document.getElementById('top-list');
    const subtitle = document.getElementById('top-subtitle');
    list.innerHTML = '';

    const isFiltered = filterQuery && filterQuery.trim() !== '';
    let filtered = tracks;

    if (isFiltered) {
        const q = filterQuery.toLowerCase().trim();
        filtered = tracks.filter(t =>
            (t.title      || '').toLowerCase().includes(q) ||
            (t.artist     || '').toLowerCase().includes(q) ||
            (t.albumTitle || '').toLowerCase().includes(q)
        );
    }

    if (filtered.length === 0) {
        subtitle.textContent = 'No hay canciones que coincidan con tu búsqueda.';
        list.innerHTML = `
            <div class="top-empty">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="var(--border-color)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="width:48px;height:48px;margin-bottom:12px;"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                <p>Prueba con otra canción, artista o álbum.</p>
            </div>`;
        return;
    }

    const modeLabel = currentMode === 'best' ? 'mejores' : 'peores';
    subtitle.textContent = isFiltered
        ? `${filtered.length} canción${filtered.length !== 1 ? 'es' : ''} filtradas · posición global entre paréntesis`
        : `Top ${tracks.length} canciones ${modeLabel} puntuadas`;

    filtered.forEach((track, filteredIndex) => {
        const globalRank   = tracks.indexOf(track) + 1;
        const filteredRank = filteredIndex + 1;

        // Las flechas usan el snapshotMap cargado al inicio — no cambia con el orden
        const movement = calcMovement(track._uid, globalRank);

        let arrowHtml = '<span class="top-arrow"></span>';
        if (movement === 'up')   arrowHtml = '<span class="top-arrow up"><span class="icon icon-caret-up" aria-hidden="true"></span></span>';
        if (movement === 'down') arrowHtml = '<span class="top-arrow down"><span class="icon icon-caret-down" aria-hidden="true"></span></span>';
        if (movement === 'new')  arrowHtml = '<span class="top-arrow new">NEW</span>';

        const badgeColor    = typeof getColorByRating === 'function' ? getColorByRating(track.rating) : '#666';
        const displayRating = typeof formatRating === 'function' ? formatRating(track.rating) : track.rating;

        const rankHtml = isFiltered
            ? `<div class="top-rank-dual">
                    <span class="top-rank-global">${filteredRank}</span>
                    <span class="top-rank-filtered">#${globalRank} global</span>
               </div>`
            : `<span class="top-rank">${globalRank}</span>`;

        const row = document.createElement('div');
        row.className = 'top-row';
        row.title = `Ir a ${track.albumTitle}`;
        row.addEventListener('click', () => {
            brGo(`album.html?id=${track.albumId}`);
        });
        row.dataset.href = brHref(`album.html?id=${track.albumId}`);

        row.innerHTML = `
            ${rankHtml}
            ${arrowHtml}
            <img class="top-cover" src="${track.cover}" alt="${esc(track.albumTitle)}">
            <div class="top-info">
                <div class="top-track-title">${esc(track.title)}</div>
                <div class="top-track-meta">${esc(track.artist)} · ${esc(track.albumTitle)} (${track.albumYear})</div>
            </div>
            ${favStarHtml(track.favorite)}
            <span class="top-badge" style="background-color:${badgeColor};">${displayRating}</span>
        `;
        list.appendChild(row);
    });
}

// ── ACTUALIZAR DIRECCIÓN DEL BOTÓN ────────────────────────────────────────
function updateDirButton() {
    const btn = document.getElementById('btn-tiebreaker-dir');
    const tiebreaker = currentTiebreaker;

    // El botón solo tiene sentido para alphabetical y added
    if (tiebreaker === 'album-rating') {
        btn.style.visibility = 'hidden';
    } else {
        btn.style.visibility = 'visible';
        btn.innerHTML = tiebreakerDir === 'asc' ? '<span class="icon icon-arrow-down" aria-hidden="true"></span>' : '<span class="icon icon-arrow-up" aria-hidden="true"></span>';
        btn.title = tiebreakerDir === 'asc' ? 'Orden ascendente (A→Z / primero→último)' : 'Orden descendente (Z→A / último→primero)';
    }
}

// ── RANKING DE PELÍCULAS / SERIES ────────────────────────────────────────
async function buildMediaRanking(storeType, mode, tiebreaker = 'alphabetical') {
    const items = await getAllItemsFromDB(storeType);
    const rated = items.filter(i => parseFloat(i.rating) > 0);
    rated.sort((a, b) => {
        const diff = mode === 'best'
            ? parseFloat(b.rating) - parseFloat(a.rating)
            : parseFloat(a.rating) - parseFloat(b.rating);
        if (diff !== 0) return diff;
        return compareMediaTiebreak(a, b, tiebreaker);
    });
    return rated.slice(0, 100);
}

// ── RANKING DE ARTISTAS ───────────────────────────────────────────────────
async function buildArtistsRanking(mode) {
    const albums = await getAllAlbumsFromDB();
    const artistStats = {};

    albums.forEach(album => {
        if (!album.tracks || !album.artist) return;
        album.tracks.forEach(track => {
            if (track.isInterlude) return;
            const r = parseFloat(track.rating);
            if (isNaN(r) || r <= 0) return;
            if (!artistStats[album.artist]) artistStats[album.artist] = { total: 0, count: 0, albumCount: 0 };
            artistStats[album.artist].total += r;
            artistStats[album.artist].count++;
        });
        if (!artistStats[album.artist]) artistStats[album.artist] = { total: 0, count: 0, albumCount: 0 };
        artistStats[album.artist].albumCount++;
    });

    return Object.entries(artistStats)
        .filter(([, s]) => s.count >= setting('ranking.minArtistTracks', 3))
        .map(([name, s]) => ({ name, avg: s.total / s.count, count: s.count, albumCount: s.albumCount }))
        .sort((a, b) => mode === 'best' ? b.avg - a.avg : a.avg - b.avg)
        .slice(0, 100);
}

function renderArtistsRanking(artists) {
    const list     = document.getElementById('top-list');
    const subtitle = document.getElementById('top-subtitle');
    list.innerHTML = '';

    if (artists.length === 0) {
        subtitle.textContent = 'No hay artistas con suficientes canciones puntuadas.';
        list.innerHTML = `<div class="top-empty"><p>Puntúa al menos ${setting('ranking.minArtistTracks', 3)} canciones de un artista para que aparezca (se cambia en Ajustes).</p></div>`;
        return;
    }

    const modeLabel = currentMode === 'best' ? 'mejores' : 'peores';
    subtitle.textContent = `Top ${artists.length} artistas ${modeLabel} valorados`;

    artists.forEach((artist, idx) => {
        const rank        = idx + 1;
        const badgeColor  = getColorByRating(artist.avg);
        const displayRating = formatRating(artist.avg);

        const row = document.createElement('div');
        row.className = 'top-row';
        row.addEventListener('click', () => {
            brGo(`artist.html?name=${encodeURIComponent(artist.name)}`);
        });
        row.dataset.href = brHref(`artist.html?name=${encodeURIComponent(artist.name)}`);
        row.innerHTML = `
            <span class="top-rank">${rank}</span>
            <span class="top-arrow"></span>
            <div class="top-info">
                <div class="top-track-title">${esc(artist.name)}</div>
                <div class="top-track-meta">${artist.albumCount} álbum${artist.albumCount !== 1 ? 'es' : ''} · ${artist.count} canciones puntuadas</div>
            </div>
            <span class="top-badge" style="background-color:${badgeColor};">${displayRating}</span>
        `;
        list.appendChild(row);
    });
}

function renderMediaRanking(items, filterQuery, storeType) {
    const list     = document.getElementById('top-list');
    const subtitle = document.getElementById('top-subtitle');
    list.innerHTML = '';

    const q = (filterQuery || '').toLowerCase().trim();
    const filtered = q ? items.filter(i =>
        (i.title    && i.title.toLowerCase().includes(q))    ||
        (i.director && i.director.toLowerCase().includes(q)) ||
        (i.creator  && i.creator.toLowerCase().includes(q))
    ) : items;

    const contentLabel = storeType === 'movies' ? 'películas' : 'series';
    const modeLabel    = currentMode === 'best' ? 'mejores' : 'peores';

    if (filtered.length === 0) {
        subtitle.textContent = `No hay ${contentLabel} que coincidan con tu búsqueda.`;
        list.innerHTML = `<div class="top-empty"><p>Prueba con otro título.</p></div>`;
        return;
    }

    subtitle.textContent = q
        ? `${filtered.length} ${contentLabel} filtradas`
        : `Top ${filtered.length} ${contentLabel} ${modeLabel} puntuadas`;

    filtered.forEach((item, idx) => {
        const rank         = idx + 1;
        const badgeColor   = getColorByRating(item.rating);
        const displayRating = formatRating(item.rating);
        const credit       = storeType === 'movies'
            ? (item.director ? `${item.director} · ` : '')
            : (item.creator  ? `${item.creator} · `  : '');
        const detailUrl    = `media-detail.html?type=${storeType}&id=${item.id}`;

        const row = document.createElement('div');
        row.className = 'top-row';
        row.addEventListener('click', () => { brGo(detailUrl); });
        row.dataset.href = brHref(detailUrl);
        row.innerHTML = `
            <span class="top-rank">${rank}</span>
            <span class="top-arrow"></span>
            <img class="top-cover" src="${item.coverBase64 || ''}" alt="${esc(item.title)}" style="border-radius:6px;">
            <div class="top-info">
                <div class="top-track-title">${esc(item.title)}</div>
                <div class="top-track-meta">${credit}${item.year || ''}</div>
            </div>
            <span class="top-badge" style="background-color:${badgeColor};">${displayRating}</span>
        `;
        list.appendChild(row);
    });
}

// ── REORDENAR SIN GUARDAR SNAPSHOT ───────────────────────────────────────
// ── MÁS ESCUCHADO (historial de Spotify importado) ─────────────────────
async function renderListenedRanking() {
    const list     = document.getElementById('top-list');
    const subtitle = document.getElementById('top-subtitle');
    const ms = a => albumPlayStats(a)?.msPlayed || 0;
    const albums = (await getAllAlbumsFromDB()).filter(a => ms(a) > 0)
        .sort((a, b) => ms(b) - ms(a)).slice(0, 100);
    if (!albums.length) {
        subtitle.textContent = 'Importa tu historial de Spotify para ver tus álbumes más escuchados.';
        list.innerHTML = `<div class="top-empty"><p>Botón de Spotify de la cabecera → Importar historial.</p></div>`;
        return;
    }
    subtitle.textContent = `Top ${albums.length} álbumes por minutos escuchados en Spotify`;
    list.innerHTML = albums.map((a, i) => `
        <div class="top-row" onclick="window.location.href='album.html?id=${a.id}'" title="Ir a ${esc(a.title)}">
            <span class="top-rank">${i + 1}</span>
            <span class="top-arrow"></span>
            <img class="top-cover" src="${a.coverBase64 || ''}" alt="${esc(a.title)}">
            <div class="top-info">
                <div class="top-track-title">${esc(a.title)}</div>
                <div class="top-track-meta">${esc(a.artist)} · ${formatPlayTime(ms(a))} · ${Number(albumPlayStats(a).plays).toLocaleString('es-ES')} escuchas</div>
            </div>
            <span class="top-badge" style="background-color:${getColorByRating(a.rating)};">${parseFloat(a.rating) > 0 ? formatRating(a.rating) : '—'}</span>
        </div>`).join('');
}

async function reorder() {
    if (currentContent === 'listened') {
        await renderListenedRanking();
        return;
    }
    if (currentContent === 'artists') {
        fullArtistsRanking = await buildArtistsRanking(currentMode);
        renderArtistsRanking(fullArtistsRanking);
        return;
    }
    if (currentContent !== 'songs') {
        const mediaFilter = document.getElementById('top-media-filter');
        fullMediaRanking = await buildMediaRanking(currentContent, currentMode, mediaTiebreaker);
        renderMediaRanking(fullMediaRanking, mediaFilter?.value || '', currentContent);
        return;
    }
    const filterInput = document.getElementById('top-filter');
    fullRanking = await buildRanking(currentMode, currentTiebreaker, tiebreakerDir);
    renderRanking(fullRanking, filterInput?.value || '');
}

// ── INIT ──────────────────────────────────────────────────────────────────
async function initTop() {
    const trackSel = document.getElementById('top-tiebreaker');
    if (trackSel) trackSel.value = currentTiebreaker;
    // Snapshot diario: rotar si es un nuevo día, devolver mapa de ayer
    snapshotMap = initSnapshots();

    // Construir ranking inicial de canciones
    fullRanking = await buildRanking(currentMode, currentTiebreaker, tiebreakerDir);

    // Guardar snapshot del día actual (solo una vez)
    saveSnapshotIfEmpty(fullRanking);

    updateDirButton();
    renderRanking(fullRanking, '');

    const filterInput = document.getElementById('top-filter');

    filterInput?.addEventListener('input', () => {
        renderRanking(fullRanking, filterInput.value);
    });

    // Modo mejor/peor
    document.getElementById('btn-mode-best')?.addEventListener('click', async () => {
        if (currentMode === 'best') return;
        currentMode = 'best';
        document.getElementById('btn-mode-best').classList.add('active');
        document.getElementById('btn-mode-worst').classList.remove('active');
        await reorder();
    });

    document.getElementById('btn-mode-worst')?.addEventListener('click', async () => {
        if (currentMode === 'worst') return;
        currentMode = 'worst';
        document.getElementById('btn-mode-worst').classList.add('active');
        document.getElementById('btn-mode-best').classList.remove('active');
        await reorder();
    });

    // Criterio de desempate (canciones)
    document.getElementById('top-tiebreaker')?.addEventListener('change', async (e) => {
        currentTiebreaker = e.target.value;
        updateDirButton();
        await reorder();
    });

    document.getElementById('btn-tiebreaker-dir')?.addEventListener('click', async () => {
        tiebreakerDir = tiebreakerDir === 'asc' ? 'desc' : 'asc';
        updateDirButton();
        await reorder();
    });

    // Criterio de desempate (películas/series): viene de Ajustes y se guarda allí al cambiarlo
    const mediaSel = document.getElementById('top-media-tiebreaker');
    if (mediaSel) mediaSel.value = mediaTiebreaker;

    mediaSel?.addEventListener('change', async (e) => {
        mediaTiebreaker = e.target.value;
        if (window.brSettings) brSettings.set('ranking.mediaTiebreaker', mediaTiebreaker);
        await reorder();
    });

    // ── TABS DE CONTENIDO ────────────────────────────────────────────────
    function switchContent(content) {
        currentContent = content;
        const songsControls = document.getElementById('songs-controls');
        const mediaControls = document.getElementById('media-controls');
        const mediaFilter   = document.getElementById('top-media-filter');
        const titleEl       = document.getElementById('top-title');

        ['songs', 'movies', 'series', 'artists', 'listened'].forEach(c => {
            document.getElementById(`btn-content-${c}`)?.classList.toggle('active', c === content);
        });
        // "Más escuchado" no tiene mejores/peores: se ordena por minutos
        const modeToggle = document.getElementById('top-mode-toggle');
        if (modeToggle) modeToggle.style.display = content === 'listened' ? 'none' : '';

        if (content === 'songs') {
            songsControls.style.display = '';
            mediaControls.style.display = 'none';
            if (titleEl) titleEl.textContent = 'Top Canciones';
            if (mediaFilter) mediaFilter.value = '';
        } else if (content === 'artists' || content === 'listened') {
            songsControls.style.display = 'none';
            mediaControls.style.display = 'none';
            if (titleEl) titleEl.textContent = content === 'artists' ? 'Top Artistas' : 'Más escuchado';
        } else {
            songsControls.style.display = 'none';
            mediaControls.style.display = '';
            if (titleEl) titleEl.textContent = content === 'movies' ? 'Top Películas' : 'Top Series';
        }
        reorder();
    }

    document.getElementById('btn-content-songs')?.addEventListener('click',   () => switchContent('songs'));
    document.getElementById('btn-content-movies')?.addEventListener('click',  () => switchContent('movies'));
    document.getElementById('btn-content-series')?.addEventListener('click',  () => switchContent('series'));
    document.getElementById('btn-content-artists')?.addEventListener('click', () => switchContent('artists'));
    document.getElementById('btn-content-listened')?.addEventListener('click', () => switchContent('listened'));

    // Buscador de películas/series
    document.getElementById('top-media-filter')?.addEventListener('input', (e) => {
        renderMediaRanking(fullMediaRanking, e.target.value, currentContent);
    });
}

initTop();