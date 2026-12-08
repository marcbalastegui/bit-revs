// wrapped.js - Estadísticas globales de BitRevs

// Datos cargados una vez; al cambiar de periodo o tipo solo se vuelve a pintar.
// El filtro va en la URL (wrapped.html?year=2025&month=03&type=movies) para poder volver o compartirlo.
let wrappedData = null;
const _wq = new URLSearchParams(window.location.search);
let wrappedYear  = /^\d{4}$/.test(_wq.get('year') || '') ? _wq.get('year') : 'all';
let wrappedMonth = /^(0[1-9]|1[0-2])$/.test(_wq.get('month') || '') && wrappedYear !== 'all' ? _wq.get('month') : 'all';
let wrappedType  = ['music', 'movies', 'series'].includes(_wq.get('type')) ? _wq.get('type') : 'all';

// stats.fm (si tienes usuario puesto): las escuchas de cada año y mes se piden en directo al
// abrir el periodo (statsfmSync.period en statsfm-sync.js). Sin stats.fm, el historial de Spotify.
//   years / months[año]: reproducciones por año y por mes, para activar esos botones
//   period: { byAlbum: { id: { plays, ms } } } del periodo periodKey ('2026-all', '2026-09')
const sf = { years: null, months: {}, period: null, periodKey: '' };
let renderToken = 0;     // cada pintado tiene su número: si cambias de periodo, lo que llega tarde se ignora
const hasStatsfm = () => !!setting('statsfm.user', '');

// En un navegador nuevo los ajustes llegan de la nube después del primer pintado:
// si entonces aparece tu usuario de stats.fm, se vuelve a pintar con tus escuchas
document.addEventListener('br-settings-changed', e => {
    if (!wrappedData || !e.detail?.fromCloud || !hasStatsfm()) return;
    if ((wrappedType === 'all' || wrappedType === 'music') && !document.getElementById('sw-slot')) loadWrapped();
});

// Del primer día del periodo (00:00, hora local) al primer día del siguiente, en milisegundos
function periodRange(year = wrappedYear, month = wrappedMonth) {
    if (year === 'all') return null;
    const y = Number(year);
    const start = month === 'all' ? new Date(y, 0, 1) : new Date(y, Number(month) - 1, 1);
    const end   = month === 'all' ? new Date(y + 1, 0, 1) : new Date(y, Number(month), 1);
    return { after: start.getTime(), before: end.getTime() };
}

const MONTH_NAMES      = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const MONTH_NAMES_LONG = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const WRAPPED_TYPES    = [['all', 'Todo'], ['music', 'Música'], ['movies', 'Películas'], ['series', 'Series']];

// Fecha que cuenta para el filtro por año de cada tipo de elemento (YYYY-MM-DD)
const itemDate = {
    album:  a => a.reviewDate || '',
    movie:  m => m.watchDate || m.reviewDate || '',
    series: s => s.endDate || s.reviewDate || s.startDate || '',
};

// "7 álbumes, 1 EP y 2 singles" en vez de contar todo como álbumes
function releaseCountText(list) {
    const singles = list.filter(a => a.type === 'Single').length;
    const eps     = list.filter(a => a.type === 'EP').length;
    const albumsN = list.length - singles - eps;
    const parts = [];
    if (albumsN) parts.push(`${albumsN} álbum${albumsN !== 1 ? 'es' : ''}`);
    if (eps)     parts.push(`${eps} EP${eps !== 1 ? 's' : ''}`);
    if (singles) parts.push(`${singles} single${singles !== 1 ? 's' : ''}`);
    if (parts.length === 0) return '0 álbumes';
    return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' y ' + parts[parts.length - 1];
}

// Nota representativa de un tramo de la gráfica ('8-9' → 8.5, '9-10' → 9.5) para pintarlo
function rangeSample(label) {
    const [min, max] = label.split('-').map(Number);
    return (min + Math.min(max, 10)) / 2;
}

// Fechas de los elementos del tipo elegido (para saber qué años y meses tienen datos)
function datesForType() {
    const d = [];
    if (wrappedType === 'all' || wrappedType === 'music')  wrappedData.albums.forEach(a => d.push(itemDate.album(a)));
    if (wrappedType === 'all' || wrappedType === 'movies') wrappedData.movies.forEach(m => d.push(itemDate.movie(m)));
    if (wrappedType === 'all' || wrappedType === 'series') wrappedData.series.forEach(s => d.push(itemDate.series(s)));
    return d.filter(x => /^\d{4}-\d{2}/.test(x || ''));
}

function setWrappedFilter(patch) {
    if ('type'  in patch) wrappedType  = patch.type;
    if ('year'  in patch) { wrappedYear = patch.year; wrappedMonth = 'all'; }
    if ('month' in patch) wrappedMonth = patch.month;
    const q = new URLSearchParams();
    if (wrappedYear !== 'all')  q.set('year', wrappedYear);
    if (wrappedMonth !== 'all') q.set('month', wrappedMonth);
    if (wrappedType !== 'all')  q.set('type', wrappedType);
    if (BR_VIEW_PARAM) q.set('u', BR_VIEW_PARAM);   // viendo el Wrapped de un amigo: que no se pierda
    const qs = q.toString();
    history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
    loadWrapped();
}

function renderPeriodSelectors() {
    if (!wrappedData) return;
    const typeBar  = document.getElementById('wrapped-types');
    const yearBar  = document.getElementById('wrapped-years');
    const monthBar = document.getElementById('wrapped-months');

    if (typeBar) {
        typeBar.innerHTML = WRAPPED_TYPES.map(([v, label]) =>
            `<button type="button" class="wrapped-type-btn${v === wrappedType ? ' active' : ''}" data-type="${v}" aria-pressed="${v === wrappedType}">${label}</button>`).join('');
        typeBar.querySelectorAll('button').forEach(b => b.addEventListener('click', () => setWrappedFilter({ type: b.dataset.type })));
    }

    const dates = datesForType();
    const withPlays = hasStatsfm() && (wrappedType === 'all' || wrappedType === 'music');   // años y meses con escuchas también cuentan
    const sfYears = withPlays && sf.years ? Object.keys(sf.years).filter(y => sf.years[y] > 0) : [];
    const years = [...new Set([...dates.map(d => d.slice(0, 4)), ...sfYears])].sort().reverse();
    if (yearBar) {
        if (years.length === 0) yearBar.innerHTML = '';
        else {
            if (wrappedYear !== 'all' && !years.includes(wrappedYear)) years.unshift(wrappedYear);
            yearBar.innerHTML = ['all', ...years].map(y =>
                `<button type="button" class="wrapped-year-btn${y === wrappedYear ? ' active' : ''}" data-year="${y}" aria-pressed="${y === wrappedYear}">${y === 'all' ? 'Siempre' : y}</button>`).join('');
            yearBar.querySelectorAll('button').forEach(b => b.addEventListener('click', () => setWrappedFilter({ year: b.dataset.year })));
        }
    }

    if (monthBar) {
        if (wrappedYear === 'all') { monthBar.innerHTML = ''; monthBar.hidden = true; }
        else {
            const withData = new Set(dates.filter(d => d.startsWith(wrappedYear)).map(d => d.slice(5, 7)));
            if (withPlays && sf.months[wrappedYear]) Object.entries(sf.months[wrappedYear])
                .forEach(([m, n]) => { if (n > 0) withData.add(String(m).padStart(2, '0')); });
            const emptyTitle = withPlays ? 'Sin reviews ni escuchas este mes' : 'Sin reviews con fecha este mes';
            monthBar.hidden = false;
            monthBar.innerHTML = [`<button type="button" class="wrapped-year-btn wrapped-month-btn${wrappedMonth === 'all' ? ' active' : ''}" data-month="all">Todo ${wrappedYear}</button>`,
                ...MONTH_NAMES.map((name, i) => {
                    const m = String(i + 1).padStart(2, '0');
                    const has = withData.has(m);
                    return `<button type="button" class="wrapped-year-btn wrapped-month-btn${m === wrappedMonth ? ' active' : ''}" data-month="${m}"${has || m === wrappedMonth ? '' : ' disabled'} title="${has ? '' : emptyTitle}">${name}</button>`;
                })].join('');
            monthBar.querySelectorAll('button:not([disabled])').forEach(b => b.addEventListener('click', () => setWrappedFilter({ month: b.dataset.month })));
        }
    }
}

// Pide a stats.fm qué años (y, con un año elegido, qué meses) tienen escuchas y repinta los botones
async function loadStatsfmSelectors() {
    if (!hasStatsfm() || !(wrappedType === 'all' || wrappedType === 'music') || !window.brStatsfm) return;
    try {
        const period = (await window.brStatsfm.load()).period;
        let changed = false;
        if (!sf.years) { sf.years = (await period.dates(null))?.years || {}; changed = true; }
        const y = wrappedYear;
        if (y !== 'all' && !sf.months[y]) { sf.months[y] = (await period.dates(periodRange(y, 'all')))?.months || {}; changed = true; }
        if (changed) renderPeriodSelectors();
    } catch (err) {
        console.warn('stats.fm (años y meses):', err);
    }
}

// "marzo de 2025", "2025" o "siempre"
function periodText() {
    if (wrappedYear === 'all') return null;
    return wrappedMonth === 'all' ? wrappedYear : `${MONTH_NAMES_LONG[parseInt(wrappedMonth) - 1]} de ${wrappedYear}`;
}

async function loadWrapped() {
    const grid   = document.getElementById('wrapped-grid');
    if (!wrappedData) {
        const [allAlbums, allMovies, allSeries] = await Promise.all([
            getAllAlbumsFromDB(), getAllItemsFromDB('movies'), getAllItemsFromDB('series')
        ]);
        wrappedData = { albums: allAlbums || [], movies: allMovies || [], series: allSeries || [] };
    }
    const token = ++renderToken;
    renderPeriodSelectors();
    loadStatsfmSelectors();

    // Filtro por periodo (año o mes) y por tipo de contenido
    const prefix   = wrappedYear === 'all' ? '' : wrappedYear + (wrappedMonth === 'all' ? '' : '-' + wrappedMonth);
    const inPeriod = d => !prefix || (d || '').startsWith(prefix);
    const showMusic  = wrappedType === 'all' || wrappedType === 'music';
    const showMovies = wrappedType === 'all' || wrappedType === 'movies';
    const showSeries = wrappedType === 'all' || wrappedType === 'series';
    const useStatsfm = showMusic && hasStatsfm();
    const albums = showMusic  ? wrappedData.albums.filter(a => inPeriod(itemDate.album(a)))  : [];
    const movies = showMovies ? wrappedData.movies.filter(m => inPeriod(itemDate.movie(m)))  : [];
    const series = showSeries ? wrappedData.series.filter(s => inPeriod(itemDate.series(s))) : [];

    const period   = periodText();
    const typeName = { all: '', music: ' en música', movies: ' en películas', series: ' en series' }[wrappedType];
    const subtitle = document.getElementById('wrapped-subtitle');
    if (subtitle) subtitle.textContent = period
        ? `Lo que ${BR_VIEW_UID ? 'puntuó' : 'puntuaste'}${typeName} en ${period} (según la fecha de cada review)`
        : (wrappedType === 'all' ? `Un vistazo a todo lo que ${BR_VIEW_UID ? 'ha' : 'has'} puntuado en BitRevs` : `Todo lo que ${BR_VIEW_UID ? 'ha' : 'has'} puntuado${typeName}`);

    const allTracks = [];
    albums.forEach(album => {
        if (!album.tracks) return;
        if (!releaseCountsInRankings(album)) return;   // Ajustes: incluir singles / EPs
        album.tracks.forEach(track => {
            if (!track.isInterlude && parseFloat(track.rating) > 0) {
                allTracks.push({
                    ...track,
                    albumTitle:  album.title,
                    albumCover:  album.coverBase64,
                    albumId:     album.id,
                    albumRating: parseFloat(album.rating) || 0,
                    albumArtist: album.artist
                });
            }
        });
    });

    const uniqueTracks = deduplicateTracks(allTracks);

    const scoredAlbums = albums.filter(a => a.tracks && a.tracks.length > 0 && parseFloat(a.rating) > 0 && releaseCountsInRankings(a));

    const ratedMoviesAll = movies.filter(m => parseFloat(m.rating) > 0);
    const ratedSeriesAll = series.filter(s => parseFloat(s.rating) > 0);
    if (scoredAlbums.length === 0 && uniqueTracks.length === 0 && ratedMoviesAll.length === 0 && ratedSeriesAll.length === 0) {
        grid.innerHTML = `
            <div class="stat-card col-12 wrapped-empty${useStatsfm && period ? ' wrapped-empty-slim' : ''}">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="var(--border-color)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="width:48px;height:48px;margin-bottom:16px;"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                <p>${period
                    ? `No hay valoraciones${typeName} con fecha en ${period}.`
                    : 'Todavía no tienes suficientes valoraciones.<br>Añade álbumes y puntúa canciones para ver tu Wrapped.'}</p>
            </div>${useStatsfm ? statsfmSlotHtml() : ''}`;
        if (useStatsfm) fillStatsfm(token, scoredAlbums);   // sin reviews en el periodo, pero quizá sí escuchas
        return;
    }

    // ── ESTADÍSTICAS ──────────────────────────────────────────────────────

    const globalAvg = uniqueTracks.length > 0
        ? uniqueTracks.reduce((sum, t) => sum + parseFloat(t.rating), 0) / uniqueTracks.length : 0;
    const totalTracks = uniqueTracks.length;

    const genreCount = {};
    albums.forEach(a => { if (!a.genres) return; a.genres.forEach(g => { genreCount[g] = (genreCount[g] || 0) + 1; }); });
    const topGenre = Object.entries(genreCount).sort((a, b) => b[1] - a[1])[0];

    const topAlbum = [...scoredAlbums].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating))[0];

    const boost = await computeTopBoost();

    const sortedBest = [...uniqueTracks].sort((a, b) =>
        compareTrackRanking(a, b, boost, 'best') || b.albumRating - a.albumRating);
    const sortedWorst = [...uniqueTracks].sort((a, b) =>
        compareTrackRanking(a, b, boost, 'worst') || a.albumRating - b.albumRating);

    const topTrack   = sortedBest[0];
    const worstTrack = sortedWorst[0];
    const bestRating  = topTrack   ? parseFloat(topTrack.rating)   : -1;
    const worstRating = worstTrack ? parseFloat(worstTrack.rating) : -1;
    const bestTies    = sortedBest.filter(t  => parseFloat(t.rating) === bestRating);
    const worstTies   = sortedWorst.filter(t => parseFloat(t.rating) === worstRating);

    const artistStats = {};
    uniqueTracks.forEach(t => {
        const artist = t.albumArtist || 'Desconocido';
        if (!artistStats[artist]) artistStats[artist] = { total: 0, count: 0 };
        artistStats[artist].total += parseFloat(t.rating);
        artistStats[artist].count++;
    });
    const artistEntries = Object.entries(artistStats)
        .filter(([, s]) => s.count >= setting('ranking.minArtistTracks', 3))
        .map(([name, s]) => ({ name, avg: s.total / s.count, count: s.count }))
        .sort((a, b) => b.avg - a.avg);
    const bestArtist  = artistEntries[0];
    const worstArtist = artistEntries[artistEntries.length - 1];

    const artistAlbumCount = {};
    albums.forEach(a => { if (!a.artist) return; artistAlbumCount[a.artist] = (artistAlbumCount[a.artist] || 0) + 1; });
    const topListenedArtist = Object.entries(artistAlbumCount).sort((a, b) => b[1] - a[1])[0];

    // Distribución de notas
    const ranges = [
        { label: '0-2', min: 0, max: 2 }, { label: '2-4', min: 2, max: 4 },
        { label: '4-5', min: 4, max: 5 }, { label: '5-6', min: 5, max: 6 },
        { label: '6-7', min: 6, max: 7 }, { label: '7-8', min: 7, max: 8 },
        { label: '8-9', min: 8, max: 9 }, { label: '9-10', min: 9, max: 10.1 },
    ];
    const distribution = ranges.map(r => {
        const inRange = uniqueTracks.filter(t => { const v = parseFloat(t.rating); return v >= r.min && v < r.max; });
        return {
            label: r.label,
            count: inRange.length,
            items: [...inRange].sort(compareTopTracks)
                .map(t => ({ cover: t.albumCover, title: t.title, sub: t.albumArtist, rating: t.rating, href: `album.html?id=${t.albumId}` })),
        };
    });
    const maxCount = Math.max(...distribution.map(d => d.count), 1);

    // ── GRÁFICA DE ÁLBUMES POR MES ─────────────────────────────────────────
    // Solo álbumes que tienen reviewDate
    const albumsWithDate = albums.filter(a => a.reviewDate);
    const monthMap = {};

    albumsWithDate.forEach(a => {
        // Parsear la fecha como local (YYYY-MM-DD) para evitar problemas de timezone
        const parts = a.reviewDate.split('-');
        const year  = parseInt(parts[0]);
        const month = parseInt(parts[1]) - 1; // 0-indexed
        const key   = `${year}-${String(month + 1).padStart(2, '0')}`;
        if (!monthMap[key]) monthMap[key] = { label: `${MONTH_NAMES[month]} ${year}`, count: 0 };
        monthMap[key].count++;
    });

    const monthEntries = Object.entries(monthMap).sort(([a], [b]) => a.localeCompare(b));
    const maxMonthCount = Math.max(...monthEntries.map(([, v]) => v.count), 1);

    // ── HTML ──────────────────────────────────────────────────────────────
    let html = '';
    const hasMusic = uniqueTracks.length > 0 || scoredAlbums.length > 0;

    // Resumen del periodo con todo junto (solo en "Todo")
    if (wrappedType === 'all') html += wrappedSummaryHtml(scoredAlbums, ratedMoviesAll, ratedSeriesAll, prefix);
    if (wrappedType === 'all' && hasMusic && (ratedMoviesAll.length || ratedSeriesAll.length)) {
        html += `
            <div class="stat-card col-12 wrapped-section-title">
                <h2>Música</h2>
            </div>`;
    }

    html += `
        <div class="stat-card col-4">
            <div class="stat-label">Media global</div>
            <div class="stat-value-big">${formatRating(globalAvg)}</div>
            <div class="stat-value-sub">sobre 10 puntos</div>
        </div>`;

    html += `
        <div class="stat-card col-4">
            <div class="stat-label">Canciones puntuadas</div>
            <div class="stat-value-big">${totalTracks}</div>
            <div class="stat-value-sub">en ${releaseCountText(scoredAlbums)}</div>
        </div>`;

    html += topGenre ? `
        <div class="stat-card col-4" style="cursor:pointer;" onclick="window.location.href='genre.html?g=${encodeParam(topGenre[0])}'">
            <div class="stat-label">Género más escuchado</div>
            <span class="genre-pill">${esc(topGenre[0])}</span>
            <div class="stat-value-sub" style="margin-top:10px;">${releaseCountText(albums.filter(a => (a.genres || []).includes(topGenre[0])))}</div>
        </div>` : '';

    if (topListenedArtist) {
        const topListenedData  = await getArtistFromDB(topListenedArtist[0]);
        const topListenedPhoto = topListenedData?.photo;
        const topListenedAvatar = topListenedPhoto
            ? `<img src="${topListenedPhoto}" style="width:70px;height:70px;border-radius:50%;object-fit:cover;flex-shrink:0;">`
            : `<div class="artist-initials">${topListenedArtist[0].charAt(0).toUpperCase()}</div>`;
        html += `
            <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='artist.html?name=${encodeParam(topListenedArtist[0])}'">
                <div class="stat-label">Artista más escuchado</div>
                <div class="artist-card">
                    ${topListenedAvatar}
                    <div>
                        <div class="artist-name">${esc(topListenedArtist[0])}</div>
                        <div class="artist-count">${releaseCountText(albums.filter(a => a.artist === topListenedArtist[0]))} en tu colección</div>
                    </div>
                </div>
            </div>`;
    }

    if (topAlbum) {
        const badgeColor = getColorByRating(topAlbum.rating);
        html += `
            <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='album.html?id=${topAlbum.id}'">
                <div class="stat-label">Álbum mejor puntuado</div>
                <div class="highlight-card">
                    <img class="highlight-cover square" src="${topAlbum.coverBase64}" alt="${esc(topAlbum.title)}">
                    <div class="highlight-info">
                        <div class="highlight-title">${esc(topAlbum.title)}</div>
                        <div class="highlight-meta">${esc(topAlbum.artist)} · ${topAlbum.year}</div>
                        <span class="highlight-badge" style="background:${badgeColor}">${formatRating(topAlbum.rating)}</span>
                    </div>
                </div>
            </div>`;
    }

    if (topTrack) {
        html += `
            <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='album.html?id=${topTrack.albumId}'">
                <div class="stat-label">Canción mejor puntuada</div>
                ${trackHighlightHtml(topTrack, bestTies)}
            </div>`;
    }

    if (worstTrack) {
        html += `
            <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='album.html?id=${worstTrack.albumId}'">
                <div class="stat-label">Canción peor puntuada</div>
                ${trackHighlightHtml(worstTrack, worstTies)}
            </div>`;
    }

    if (bestArtist) {
        const bestArtistData  = await getArtistFromDB(bestArtist.name);
        const bestArtistPhoto = bestArtistData?.photo;
        const bestArtistAvatar = bestArtistPhoto
            ? `<img src="${bestArtistPhoto}" style="width:70px;height:70px;border-radius:50%;object-fit:cover;flex-shrink:0;">`
            : `<div class="artist-initials" style="background:${getColorByRating(bestArtist.avg)}">${bestArtist.name.charAt(0).toUpperCase()}</div>`;
        html += `
            <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='artist.html?name=${encodeParam(bestArtist.name)}'">
                <div class="stat-label">Artista mejor puntuado</div>
                <div class="artist-card">
                    ${bestArtistAvatar}
                    <div>
                        <div class="artist-name">${esc(bestArtist.name)}</div>
                        <div class="artist-count">Media <strong>${formatRating(bestArtist.avg)}</strong> · ${bestArtist.count} canciones</div>
                    </div>
                </div>
            </div>`;
    }

    if (worstArtist && worstArtist.name !== bestArtist?.name) {
        const worstArtistData  = await getArtistFromDB(worstArtist.name);
        const worstArtistPhoto = worstArtistData?.photo;
        const worstArtistAvatar = worstArtistPhoto
            ? `<img src="${worstArtistPhoto}" style="width:70px;height:70px;border-radius:50%;object-fit:cover;flex-shrink:0;">`
            : `<div class="artist-initials" style="background:${getColorByRating(worstArtist.avg)}">${worstArtist.name.charAt(0).toUpperCase()}</div>`;
        html += `
            <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='artist.html?name=${encodeParam(worstArtist.name)}'">
                <div class="stat-label">Artista peor puntuado</div>
                <div class="artist-card">
                    ${worstArtistAvatar}
                    <div>
                        <div class="artist-name">${esc(worstArtist.name)}</div>
                        <div class="artist-count">Media <strong>${formatRating(worstArtist.avg)}</strong> · ${worstArtist.count} canciones</div>
                    </div>
                </div>
            </div>`;
    }

    // Distribución de notas
    const barsHtml = distribution.map((d, i) => {
        const heightPct = Math.round((d.count / maxCount) * 100);
        const barColor = getColorByRating(rangeSample(d.label));   // misma paleta que las notas
        return `
            <div class="chart-bar-wrap"${chartBarAttrs(d.items, `Canciones con nota ${d.label.replace('-', ' a ')}`)}>
                ${chartBarTipHtml(d.items, i, distribution.length)}
                <div class="chart-bar" style="height:${heightPct}%; background:${barColor};">
                    ${d.count > 0 ? `<span class="chart-bar-count">${d.count}</span>` : ''}
                </div>
                <span class="chart-label">${d.label}</span>
            </div>`;
    }).join('');

    html += `
        <div class="stat-card col-6">
            <div class="stat-label">Distribución de notas</div>
            <div class="chart-container">${barsHtml}</div>
        </div>`;

    // Gráfica LINEAL de álbumes por mes (con un mes elegido no tiene sentido)
    if (monthEntries.length > 1 && wrappedMonth === 'all') {
        const W = 500, H = 120, PAD = 24;
        const n = monthEntries.length;
        const counts = monthEntries.map(([, v]) => v.count);
        const maxC   = Math.max(...counts, 1);

        // Coordenadas de cada punto
        const pts = counts.map((c, i) => {
            const x = PAD + (i / Math.max(n - 1, 1)) * (W - PAD * 2);
            const y = PAD + (1 - c / maxC) * (H - PAD * 2);
            return [x, y];
        });

        // Polilínea
        const polyline = pts.map(([x, y]) => `${x},${y}`).join(' ');

        // Área rellena (polígono cerrado)
        const areaPoints = [
            `${pts[0][0]},${H - PAD}`,
            ...pts.map(([x, y]) => `${x},${y}`),
            `${pts[pts.length - 1][0]},${H - PAD}`
        ].join(' ');

        // Puntos y etiquetas
        const dotsHtml = pts.map(([x, y], i) => `
            <circle cx="${x}" cy="${y}" r="3.5" fill="var(--accent-red)" stroke="white" stroke-width="1.5"/>
            <text x="${x}" y="${y - 8}" text-anchor="middle" font-size="9" fill="var(--text-muted)" font-family="Inter,sans-serif">${counts[i]}</text>
            <text x="${x}" y="${H - 4}" text-anchor="middle" font-size="8" fill="var(--text-muted)" font-family="Inter,sans-serif">${monthEntries[i][1].label}</text>
        `).join('');

        html += `
            <div class="stat-card col-6">
                <div class="stat-label">Álbumes puntuados por mes</div>
                <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;margin-top:12px;">
                    <!-- Área rellena -->
                    <polygon points="${areaPoints}" fill="rgba(230,57,70,0.08)"/>
                    <!-- Línea -->
                    <polyline points="${polyline}" fill="none" stroke="var(--accent-red)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
                    <!-- Puntos y etiquetas -->
                    ${dotsHtml}
                </svg>
            </div>`;
    }

    // ── ESCUCHAS: lo que puntúas vs lo que escuchas ────────────────────────
    // No depende de la fecha de la review sino de cuándo lo escuchaste. Con stats.fm, cualquier
    // año o mes (se pinta un hueco y se rellena al llegar los datos). Sin stats.fm, el historial
    // de Spotify: totales en "Siempre" y reproducciones de cada año (por meses no tiene datos).
    const spotifyHtml = !showMusic ? ''
        : useStatsfm ? statsfmSlotHtml()
        : (wrappedMonth === 'all' ? spotifyWrappedHtml(scoredAlbums) : '');

    // Sin música en este periodo: no enseñar tarjetas de música vacías (el resumen sí)
    if (!hasMusic) html = wrappedType === 'all' ? wrappedSummaryHtml(scoredAlbums, ratedMoviesAll, ratedSeriesAll, prefix) : '';
    html += spotifyHtml;

    // ── SECCIÓN PELÍCULAS ─────────────────────────────────────────────────
    const ratedMovies = (movies || []).filter(m => parseFloat(m.rating) > 0);
    if (ratedMovies.length > 0) {
        const totalMovies = ratedMovies.length;
        const movieAvg    = ratedMovies.reduce((s, m) => s + parseFloat(m.rating), 0) / totalMovies;
        const sortedMovies = [...ratedMovies].sort((a, b) =>
            parseFloat(b.rating) - parseFloat(a.rating) || compareMediaTiebreak(a, b));   // desempate de Ajustes
        const bestMovie  = sortedMovies[0];
        const worstMovie = sortedMovies[sortedMovies.length - 1];

        // Director favorito
        const dirCount = {}, dirTotal = {};
        ratedMovies.forEach(m => {
            if (!m.director) return;
            dirCount[m.director] = (dirCount[m.director] || 0) + 1;
            dirTotal[m.director] = (dirTotal[m.director] || 0) + parseFloat(m.rating);
        });
        const topDirector = Object.entries(dirCount)
            .sort((a, b) => b[1] - a[1] || (dirTotal[b[0]] / b[1]) - (dirTotal[a[0]] / a[1]))[0];

        // Género cinematográfico más visto
        const movieGenreCount = {};
        ratedMovies.forEach(m => {
            if (!m.genre) return;
            m.genre.split(',').map(g => g.trim()).filter(Boolean)
                .forEach(g => { movieGenreCount[g] = (movieGenreCount[g] || 0) + 1; });
        });
        const topMovieGenre = Object.entries(movieGenreCount).sort((a, b) => b[1] - a[1])[0];

        // País más visto
        const countryCount = {};
        ratedMovies.forEach(m => {
            if (m.country?.trim()) countryCount[m.country.trim()] = (countryCount[m.country.trim()] || 0) + 1;
        });
        const topCountry = Object.entries(countryCount).sort((a, b) => b[1] - a[1])[0];

        // Distribución de notas
        const movieDist = ranges.map(r => {
            const inRange = ratedMovies.filter(m => { const v = parseFloat(m.rating); return v >= r.min && v < r.max; });
            return {
                label: r.label,
                count: inRange.length,
                items: [...inRange].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating) || compareMediaTiebreak(a, b))
                    .map(m => ({ cover: m.coverBase64, title: m.title, sub: m.director || m.year || '', rating: m.rating, vertical: true,
                                 href: `media-detail.html?type=movies&id=${m.id}` })),
            };
        });
        const movieMaxCount = Math.max(...movieDist.map(d => d.count), 1);

        // ── Cabecera de sección ──
        if (wrappedType === 'all') html += `
            <div class="stat-card col-12 wrapped-section-title">
                <h2>Películas</h2>
            </div>`;

        // Total + media
        html += `
            <div class="stat-card col-4">
                <div class="stat-label">Películas vistas</div>
                <div class="stat-value-big">${totalMovies}</div>
                <div class="stat-value-sub">media: ${formatRating(movieAvg)}</div>
            </div>`;

        // Top 3 películas
        const top3Movies = sortedMovies.slice(0, 3);
        const rankColors = ['#B533FF', '#3366FF', '#66CC33'];
        html += `
            <div class="stat-card col-8">
                <div class="stat-label">Top películas</div>
                <div class="movie-top3-grid">
                    ${top3Movies.map((m, i) => {
                        const dirLink = m.director
                            ? `<a href="director.html?name=${encodeURIComponent(m.director)}" onclick="event.stopPropagation()" style="color:inherit;font-weight:800;text-decoration:none;" onmouseover="this.style.textDecoration='underline'" onmouseout="this.style.textDecoration='none'">${esc(m.director)}</a>`
                            : '';
                        const metaLine = `${dirLink}${m.director && m.year ? ' · ' : ''}${m.year || ''}`;
                        return `
                    <div class="movie-top3-item" onclick="window.location.href='media-detail.html?type=movies&id=${m.id}'">
                        <div class="movie-top3-rank" style="color:${rankColors[i]};">${i + 1}</div>
                        <img class="movie-top3-cover" src="${m.coverBase64 || ''}" alt="${esc(m.title)}">
                        <div class="movie-top3-info">
                            <div class="movie-top3-title">${esc(m.title)}</div>
                            <div class="movie-top3-meta">${metaLine}</div>
                            <span class="highlight-badge" style="background:${getColorByRating(m.rating)}">${formatRating(m.rating)}</span>
                        </div>
                    </div>`;
                    }).join('')}
                </div>
            </div>`;

        // Director favorito
        if (topDirector) {
            const dirAvg = dirTotal[topDirector[0]] / topDirector[1];
            const dirUrl = `director.html?name=${encodeParam(topDirector[0])}`;
            html += `
                <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='${dirUrl}'">
                    <div class="stat-label">Director favorito</div>
                    <div class="artist-card">
                        <div class="artist-initials" style="background:${getColorByRating(dirAvg)}">${topDirector[0].charAt(0).toUpperCase()}</div>
                        <div>
                            <div class="artist-name">${esc(topDirector[0])}</div>
                            <div class="artist-count">${topDirector[1]} película${topDirector[1] !== 1 ? 's' : ''} · media ${formatRating(dirAvg)}</div>
                        </div>
                    </div>
                </div>`;
        }

        // Género cinematográfico favorito
        if (topMovieGenre) {
            html += `
                <div class="stat-card col-6" style="cursor:pointer;" onclick="window.location.href='movie-genre.html?g=${encodeParam(topMovieGenre[0])}'">
                    <div class="stat-label">Género favorito</div>
                    <span class="genre-pill">${esc(topMovieGenre[0])}</span>
                    <div class="stat-value-sub" style="margin-top:10px;">${topMovieGenre[1]} película${topMovieGenre[1] !== 1 ? 's' : ''}</div>
                </div>`;
        }

        // País más visto
        if (topCountry) {
            html += `
                <div class="stat-card col-4" style="cursor:pointer;" onclick="window.location.href='country.html?country=${encodeParam(topCountry[0])}'">
                    <div class="stat-label">País más visto</div>
                    <div class="stat-value-big" style="font-size:1.8rem;letter-spacing:-1px;">${esc(topCountry[0])}</div>
                    <div class="stat-value-sub">${topCountry[1]} película${topCountry[1] !== 1 ? 's' : ''}</div>
                </div>`;
        }

        // Distribución de notas (películas)
        const movieBarsHtml = movieDist.map((d, i) => {
            const h = Math.round((d.count / movieMaxCount) * 100);
            const c = getColorByRating(rangeSample(d.label));
            return `
                <div class="chart-bar-wrap"${chartBarAttrs(d.items, `Películas con nota ${d.label.replace('-', ' a ')}`)}>
                    ${chartBarTipHtml(d.items, i, movieDist.length)}
                    <div class="chart-bar" style="height:${h}%;background:${c};">
                        ${d.count > 0 ? `<span class="chart-bar-count">${d.count}</span>` : ''}
                    </div>
                    <span class="chart-label">${d.label}</span>
                </div>`;
        }).join('');

        html += `
            <div class="stat-card ${topCountry ? 'col-8' : 'col-12'}">
                <div class="stat-label">Distribución de notas</div>
                <div class="chart-container">${movieBarsHtml}</div>
            </div>`;
    }

    // ── SECCIÓN SERIES ────────────────────────────────────────────────────
    if (ratedSeriesAll.length > 0) {
        const seriesAvg    = ratedSeriesAll.reduce((s, x) => s + parseFloat(x.rating), 0) / ratedSeriesAll.length;
        const sortedSeries = [...ratedSeriesAll].sort((a, b) =>
            parseFloat(b.rating) - parseFloat(a.rating) || compareMediaTiebreak(a, b));
        const top3Series   = sortedSeries.slice(0, 3);
        const rankColorsS  = ['#B533FF', '#3366FF', '#66CC33'];

        const creatorCount = {}, creatorTotal = {};
        ratedSeriesAll.forEach(s => {
            const c = (s.creator || '').trim();
            if (!c) return;
            creatorCount[c] = (creatorCount[c] || 0) + 1;
            creatorTotal[c] = (creatorTotal[c] || 0) + parseFloat(s.rating);
        });
        const topCreator = Object.entries(creatorCount)
            .sort((a, b) => b[1] - a[1] || (creatorTotal[b[0]] / b[1]) - (creatorTotal[a[0]] / a[1]))[0];

        const seriesGenreCount = {};
        ratedSeriesAll.forEach(s => {
            (s.genre || '').split(',').map(g => g.trim()).filter(Boolean)
                .forEach(g => { seriesGenreCount[g] = (seriesGenreCount[g] || 0) + 1; });
        });
        const topSeriesGenre = Object.entries(seriesGenreCount).sort((a, b) => b[1] - a[1])[0];

        if (wrappedType === 'all') html += `
            <div class="stat-card col-12 wrapped-section-title">
                <h2>Series</h2>
            </div>`;
        html += `
            <div class="stat-card col-4">
                <div class="stat-label">Series vistas</div>
                <div class="stat-value-big">${ratedSeriesAll.length}</div>
                <div class="stat-value-sub">media: ${formatRating(seriesAvg)}</div>
            </div>
            <div class="stat-card col-8">
                <div class="stat-label">Top series</div>
                <div class="movie-top3-grid">
                    ${top3Series.map((s, i) => `
                    <div class="movie-top3-item" onclick="window.location.href='media-detail.html?type=series&id=${s.id}'">
                        <div class="movie-top3-rank" style="color:${rankColorsS[i]};">${i + 1}</div>
                        <img class="movie-top3-cover" src="${s.coverBase64 || ''}" alt="${esc(s.title)}">
                        <div class="movie-top3-info">
                            <div class="movie-top3-title">${esc(s.title)}</div>
                            <div class="movie-top3-meta">${esc(s.creator || '')}${s.creator && s.year ? ' · ' : ''}${s.year || ''}</div>
                            <span class="highlight-badge" style="background:${getColorByRating(s.rating)}">${formatRating(s.rating)}</span>
                        </div>
                    </div>`).join('')}
                </div>
            </div>`;

        if (topCreator) {
            const creatorAvg = creatorTotal[topCreator[0]] / topCreator[1];
            html += `
                <div class="stat-card col-6">
                    <div class="stat-label">Creador favorito</div>
                    <div class="artist-card">
                        <div class="artist-initials" style="background:${getColorByRating(creatorAvg)}">${esc(topCreator[0].charAt(0).toUpperCase())}</div>
                        <div>
                            <div class="artist-name">${esc(topCreator[0])}</div>
                            <div class="artist-count">${topCreator[1]} serie${topCreator[1] !== 1 ? 's' : ''} · media ${formatRating(creatorAvg)}</div>
                        </div>
                    </div>
                </div>`;
        }
        if (topSeriesGenre) {
            html += `
                <div class="stat-card ${topCreator ? 'col-6' : 'col-12'}">
                    <div class="stat-label">Género favorito</div>
                    <span class="genre-pill">${esc(topSeriesGenre[0])}</span>
                    <div class="stat-value-sub" style="margin-top:10px;">${topSeriesGenre[1]} serie${topSeriesGenre[1] !== 1 ? 's' : ''}</div>
                </div>`;
        }
    }

    grid.innerHTML = html;
    if (useStatsfm) fillStatsfm(token, scoredAlbums);

    // Eventos botones "Más"
    document.querySelectorAll('.wrapped-more-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const list = btn.nextElementSibling;
            if (list) {
                const isOpen = list.style.display === 'block';
                list.style.display = isOpen ? 'none' : 'block';
                btn.textContent = isOpen ? `+${btn.dataset.count} más` : 'Ocultar';
            }
        });
    });
}

// ── RESUMEN DEL PERIODO (todo junto) ──────────────────────────────────────
function wrappedSummaryHtml(albums, movies, series, prefix) {
    const total = albums.length + movies.length + series.length;
    if (!total) return '';
    const parts = [
        albums.length ? releaseCountText(albums) : null,
        movies.length ? `${movies.length} película${movies.length !== 1 ? 's' : ''}` : null,
        series.length ? `${series.length} serie${series.length !== 1 ? 's' : ''}` : null,
    ].filter(Boolean);
    const all = [...albums, ...movies, ...series].map(x => parseFloat(x.rating)).filter(v => v > 0);
    const avg = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0;

    // Mes con más reviews (si el periodo es un año o "siempre")
    let busiest = '';
    if (prefix.length !== 7) {
        const byMonth = {};
        albums.forEach(a => { const d = itemDate.album(a);  if (/^\d{4}-\d{2}/.test(d)) byMonth[d.slice(0, 7)] = (byMonth[d.slice(0, 7)] || 0) + 1; });
        movies.forEach(m => { const d = itemDate.movie(m);  if (/^\d{4}-\d{2}/.test(d)) byMonth[d.slice(0, 7)] = (byMonth[d.slice(0, 7)] || 0) + 1; });
        series.forEach(s => { const d = itemDate.series(s); if (/^\d{4}-\d{2}/.test(d)) byMonth[d.slice(0, 7)] = (byMonth[d.slice(0, 7)] || 0) + 1; });
        const top = Object.entries(byMonth).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
        if (top) {
            const [y, m] = top[0].split('-');
            busiest = `
                <div class="stat-card col-4 wrapped-clickable" onclick="setWrappedFilter({ year: '${y}', month: '${m}' })">
                    <div class="stat-label">Mes más activo</div>
                    <div class="stat-value-big" style="font-size:1.8rem;letter-spacing:-1px;">${MONTH_NAMES_LONG[parseInt(m) - 1]} ${y}</div>
                    <div class="stat-value-sub">${top[1]} review${top[1] !== 1 ? 's' : ''}</div>
                </div>`;
        }
    }
    return `
        <div class="stat-card ${busiest ? 'col-8' : 'col-12'}">
            <div class="stat-label">Resumen</div>
            <div class="stat-value-big">${total}</div>
            <div class="stat-value-sub">${parts.length > 1 ? parts.slice(0, -1).join(', ') + ' y ' + parts[parts.length - 1] : parts[0]} · media ${formatRating(avg)}</div>
        </div>
        ${busiest}`;
}

// ── HELPER: canción destacada con botón "Más" ─────────────────────────────
function trackHighlightHtml(track, allTied) {
    const badgeColor = getColorByRating(parseFloat(track.rating));
    const extraTies  = allTied.slice(1);

    const tiesHtml = extraTies.length > 0 ? `
        <button class="wrapped-more-btn" data-count="${extraTies.length}"
            style="margin-top:8px; background:none; border:1px solid var(--border-color); border-radius:8px; padding:3px 10px; font-size:0.72rem; font-weight:700; color:var(--text-muted); cursor:pointer; font-family:'Inter',sans-serif;">
            +${extraTies.length} más
        </button>
        <div style="display:none; margin-top:8px;">
            ${extraTies.map(t => `
                <div style="display:flex; align-items:center; gap:10px; padding:6px 0; border-bottom:1px solid var(--border-color);">
                    <img src="${t.albumCover}" style="width:32px;height:32px;border-radius:4px;object-fit:cover;flex-shrink:0;">
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:0.85rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.title)}</div>
                        <div style="font-size:0.72rem;color:var(--text-muted);">${esc(t.albumTitle)}</div>
                    </div>
                    ${favStarHtml(t.favorite)}
                    <span style="padding:2px 8px;border-radius:6px;background:${getColorByRating(parseFloat(t.rating))};color:white;font-size:0.75rem;font-weight:900;">${formatRating(parseFloat(t.rating))}</span>
                </div>`).join('')}
        </div>` : '';

    return `
        <div class="highlight-card">
            <img class="highlight-cover" src="${track.albumCover}" alt="${esc(track.albumTitle)}">
            <div class="highlight-info">
                <div class="highlight-title">${esc(track.title)}</div>
                <div class="highlight-meta">${esc(track.albumTitle)}</div>
                <div style="display:flex; align-items:center; gap:8px; margin-top:8px;">
                    <span class="highlight-badge" style="background:${badgeColor}; margin-top:0;">${formatRating(parseFloat(track.rating))}</span>
                    ${favStarHtml(track.favorite)}
                </div>
            </div>
        </div>
        ${tiesHtml}`;
}

loadWrapped();

// ── ESCUCHAS EN WRAPPED (stats.fm o historial de Spotify) ─────────────────
// Reproducciones { plays, ms } de un álbum en el periodo elegido.
// "Siempre": la última sincronización de stats.fm (o el historial). Año o mes: stats.fm en
// directo si ya llegó ese periodo; si no, las de ese año del historial de Spotify.
function periodPlayStats(album) {
    if (wrappedYear === 'all') {
        const s = albumPlayStats(album);
        return { plays: s?.plays || 0, ms: s?.msPlayed || 0 };
    }
    if (sf.period && sf.periodKey === `${wrappedYear}-${wrappedMonth}`) {
        const s = sf.period.byAlbum[album.id];
        return { plays: s?.plays || 0, ms: s?.ms || 0 };
    }
    return { plays: wrappedMonth === 'all' ? (album.spotifyStats?.byYear?.[wrappedYear] || 0) : 0, ms: 0 };
}
function periodPlays(album) { return periodPlayStats(album).plays; }

// Hueco que se rellena cuando llegan los datos de stats.fm (display: contents, sus tarjetas van a la rejilla)
function statsfmSlotHtml() {
    return `
        <div id="sw-slot" class="sw-slot">
            <div class="stat-card col-12 sw-loading">
                <div class="stat-label">${BR_VIEW_UID ? 'Sus' : 'Tus'} escuchas${periodText() ? ' en ' + periodText() : ''}</div>
                <p class="sw-help" id="sw-progress">Cargando tus escuchas de stats.fm…</p>
            </div>
        </div>`;
}

async function fillStatsfm(token, reviewedInPeriod) {
    const slot = () => token === renderToken ? document.getElementById('sw-slot') : null;
    const r = periodRange();
    try {
        const sync = await window.brStatsfm.load();
        const period = sync.period;
        const progress = n => {
            const p = slot()?.querySelector('#sw-progress');
            if (p) p.textContent = `Cargando tus escuchas de stats.fm: ${n.toLocaleString('es-ES')} canciones…`;
        };
        const [totals, plays, when] = await Promise.all([
            period.totals(r),
            r ? period.albumPlays(r, wrappedData.albums, progress) : null,
            period.dates(r).catch(() => null),     // horas y días: si falla, el resto se pinta igual
        ]);
        if (!slot()) return;                       // ya estás viendo otro periodo
        if (plays) { sf.period = plays; sf.periodKey = `${wrappedYear}-${wrappedMonth}`; }
        slot().innerHTML = listensCardHtml(totals) + whenCardHtml(sync.when, when) +
            (when && totals?.count ? `<div id="sw-moments" class="sw-slot">${momentsLoadingHtml()}</div>` : '') +
            spotifyWrappedHtml(reviewedInPeriod);
        if (when && totals?.count) fillMoments(token, r, when, sync);
    } catch (err) {
        console.error('stats.fm (Wrapped):', err);
        if (!slot()) return;
        const fallback = wrappedMonth === 'all' ? spotifyWrappedHtml(reviewedInPeriod) : '';
        slot().innerHTML = `
            <div class="stat-card col-12">
                <div class="stat-label">${BR_VIEW_UID ? 'Sus' : 'Tus'} escuchas</div>
                <p class="sw-empty">No se pudieron cargar los datos de stats.fm: ${esc(err.message || String(err))}${fallback && wrappedYear !== 'all' ? ' Debajo tienes los de tu historial de Spotify.' : ''}</p>
            </div>${fallback}`;
    }
}

// ── CUÁNDO ESCUCHAS (stats.fm: escuchas por hora y por día de la semana) ──
function whenCardHtml(when, d) {
    if (!d || !d.hours.some(Boolean)) return '';
    const p = periodText();
    return `
        <div class="stat-card col-12 sw-when" data-spotify-wrapped>
            <div class="stat-label">Cuándo escuchas${p ? ' en ' + p : ''}</div>
            <p class="when-phrase">${when.generalPhrase(d)}</p>
            ${when.chartsHtml(d)}
            ${when.slotsHtml(d)}
        </div>`;
}

function momentsLoadingHtml() {
    return `
        <div class="stat-card col-12 sw-loading">
            <div class="stat-label">${BR_VIEW_UID ? 'Su' : 'Tu'} álbum de cada momento</div>
            <p class="sw-help" id="sw-moments-progress">Buscando a qué hora suena cada uno de tus álbumes…</p>
        </div>`;
}

// De tus 15 álbumes puntuados más escuchados del periodo: cuál es el de madrugada, mañana,
// tarde, noche y finde (el que más se sale de tu reparto normal en esa franja).
// Una petición por álbum (con caché), de 4 en 4.
async function fillMoments(token, r, base, sync) {
    const box = () => token === renderToken ? document.getElementById('sw-moments') : null;
    try {
        const top = wrappedData.albums
            .filter(a => parseFloat(a.rating) > 0 && releaseCountsInRankings(a) && periodPlays(a) >= 10)
            .sort((a, b) => periodPlays(b) - periodPlays(a)).slice(0, 15);
        if (top.length < 3) { if (box()) box().innerHTML = ''; return; }
        const ids = await sync.period.albumIds(r, top);
        const withIds = top.filter(a => ids[a.id]);
        const list = [];
        for (let i = 0; i < withIds.length; i += 4) {
            const part = withIds.slice(i, i + 4);
            const ds = await Promise.all(part.map(a => sync.period.albumDates(ids[a.id], r).catch(() => null)));
            part.forEach((a, k) => list.push({ album: a, d: ds[k] }));
            const p = box()?.querySelector('#sw-moments-progress');
            if (!box()) return;
            if (p) p.textContent = `Buscando a qué hora suena cada uno de tus álbumes (${list.length} de ${withIds.length})…`;
        }
        const picks = sync.when.moments(list, base);
        if (!box()) return;
        box().innerHTML = picks.length < 2 ? '' : `
            <div class="stat-card col-12 sw-moments" data-spotify-wrapped>
                <div class="stat-label">${BR_VIEW_UID ? 'Su' : 'Tu'} álbum de cada momento${periodText() ? ' en ' + periodText() : ''}</div>
                <p class="sw-help">De tus álbumes más escuchados, el que más suena en cada franja comparado con tu música en general.</p>
                <div class="sw-moments-grid">${picks.map(c => `
                    <a class="sw-moment" href="album.html?id=${c.album.id}">
                        <span class="sw-moment-when">${c.slot.title}</span>
                        <img src="${c.album.coverBase64 || ''}" alt="" class="sw-moment-cover">
                        <span class="sw-moment-title">${esc(c.album.title)}</span>
                        <span class="sw-moment-artist">${esc(c.album.artist)}</span>
                        <span class="sw-moment-share"><strong>${Math.round(c.share * 100)}&nbsp;%</strong> de sus escuchas, ${c.slot.range}</span>
                        <span class="sw-moment-base">En tu música, el ${Math.round(c.base * 100)}&nbsp;%</span>
                    </a>`).join('')}
                </div>
            </div>`;
    } catch (err) {
        console.warn('stats.fm (álbum de cada momento):', err);
        if (box()) box().innerHTML = '';
    }
}

// Reproducciones, tiempo, artistas, álbumes y canciones distintas del periodo (stats.fm)
function listensCardHtml(t) {
    if (!t || !t.count) return '';
    const when  = periodText();
    const hours = t.durationMs / 3600000;
    const time  = hours >= 1
        ? { n: Math.round(hours).toLocaleString('es-ES'), unit: Math.round(hours) === 1 ? 'hora' : 'horas' }
        : { n: Math.round(t.durationMs / 60000).toLocaleString('es-ES'), unit: 'minutos' };
    const cell = (n, label) => `<div class="sw-listens-cell"><div class="stat-value-big">${n}</div><div class="stat-value-sub">${label}</div></div>`;
    return `
        <div class="stat-card col-12 sw-listens" data-spotify-wrapped>
            <div class="stat-label">${BR_VIEW_UID ? 'Sus' : 'Tus'} escuchas${when ? ' en ' + when : ''}</div>
            <div class="sw-listens-row">
                ${cell(t.count.toLocaleString('es-ES'), 'reproducciones')}
                ${cell(time.n, time.unit + ' de música')}
                ${cell(t.artists.toLocaleString('es-ES'), 'artistas')}
                ${cell(t.albums.toLocaleString('es-ES'), 'álbumes')}
                ${cell(t.tracks.toLocaleString('es-ES'), 'canciones')}
            </div>
            <p class="sw-help sw-source">Datos de stats.fm</p>
        </div>`;
}

// reviewedInPeriod: álbumes puntuados en el periodo (para "mejor puntuado")
function spotifyWrappedHtml(reviewedInPeriod) {
    const listened = wrappedData.albums
        .filter(a => parseFloat(a.rating) > 0 && periodPlays(a) > 0 && releaseCountsInRankings(a));
    if (listened.length < 3) return '';
    const yearText = periodText() ? ` en ${periodText()}` : '';
    const playsText = a => {
        const { plays, ms } = periodPlayStats(a);
        return `${plays.toLocaleString('es-ES')} repr.${ms ? ` · ${formatPlayTime(ms)}` : ''}`;
    };
    const asItem = a => ({ cover: a.coverBase64, title: a.title, sub: `${a.artist} · ${playsText(a)}`,
                           rating: a.rating, href: `album.html?id=${a.id}` });
    let html = '';

    // 4 · Más escuchado vs mejor puntuado
    const mostPlayed = [...listened].sort((a, b) => periodPlays(b) - periodPlays(a))[0];
    const bestPool = (reviewedInPeriod.length ? reviewedInPeriod : listened);
    const bestRated = [...bestPool].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating) || periodPlays(b) - periodPlays(a))[0];
    if (mostPlayed && bestRated) {
        const same = mostPlayed.id === bestRated.id;
        const side = (a, label, value) => `
            <a class="sw-duel-side" href="album.html?id=${a.id}">
                <span class="sw-duel-label">${label}</span>
                <img src="${a.coverBase64 || ''}" alt="" class="sw-duel-cover">
                <span class="sw-duel-title">${esc(a.title)}</span>
                <span class="sw-duel-artist">${esc(a.artist)}</span>
                <span class="sw-duel-value">${value}</span>
            </a>`;
        html += `
            <div class="stat-card col-12" data-spotify-wrapped>
                <div class="stat-label">Lo que más pones vs lo que mejor puntúas${yearText}</div>
                ${same
                    ? `<div class="sw-duel same">${side(mostPlayed, 'Las dos cosas', `<span class="sw-badge" style="background:${getColorByRating(mostPlayed.rating)}">${formatRating(mostPlayed.rating)}</span> ${playsText(mostPlayed)}`)}
                       <p class="sw-duel-note">Coinciden: tu álbum mejor puntuado es también el que más escuchas.</p></div>`
                    : `<div class="sw-duel">
                        ${side(mostPlayed, 'Más escuchado', `${playsText(mostPlayed)} · <span class="sw-badge" style="background:${getColorByRating(mostPlayed.rating)}">${formatRating(mostPlayed.rating)}</span>`)}
                        <span class="sw-duel-vs">vs</span>
                        ${side(bestRated, 'Mejor puntuado', `<span class="sw-badge" style="background:${getColorByRating(bestRated.rating)}">${formatRating(bestRated.rating)}</span> · ${periodPlays(bestRated) ? playsText(bestRated) : 'sin reproducciones'}`)}
                       </div>`}
            </div>`;
    }

    // 1 · Lo que dices vs lo que escuchas: nota (vertical) frente a reproducciones (horizontal)
    const W = 900, H = 300, PL = 40, PR = 20, PT = 16, PB = 34;
    const maxPlays = Math.max(...listened.map(periodPlays));
    const ratings  = listened.map(a => parseFloat(a.rating));
    const minR = Math.max(0, Math.min(5, Math.floor(Math.min(...ratings))));
    const x = n => PL + Math.sqrt(n / maxPlays) * (W - PL - PR);           // raíz: separa los poco escuchados
    const y = r => PT + (1 - (r - minR) / (10 - minR)) * (H - PT - PB);
    const R = listened.length > 80 ? 9 : 12;
    const grid = [];
    for (let r = minR; r <= 10; r++) grid.push(`<line x1="${PL}" x2="${W - PR}" y1="${y(r)}" y2="${y(r)}" class="sw-grid"/><text x="${PL - 8}" y="${y(r) + 4}" class="sw-axis" text-anchor="end">${r}</text>`);
    const ticks = [0.25, 0.5, 1].map(f => Math.round(maxPlays * f * f)).filter((v, i, a) => v > 0 && a.indexOf(v) === i);
    ticks.forEach(t => grid.push(`<text x="${x(t)}" y="${H - 12}" class="sw-axis" text-anchor="middle">${t.toLocaleString('es-ES')}</text>`));
    const dots = [...listened].sort((a, b) => periodPlays(a) - periodPlays(b)).map(a => {
        const cx = x(periodPlays(a)), cy = y(parseFloat(a.rating));
        return `<a href="album.html?id=${a.id}" class="sw-dot">
            <title>${esc(a.title)} · ${esc(a.artist)} — nota ${formatRating(a.rating)}, ${playsText(a)}</title>
            <circle cx="${cx}" cy="${cy}" r="${R + 2}" fill="${getColorByRating(a.rating)}"/>
            ${a.coverBase64 ? `<image href="${a.coverBase64}" x="${cx - R}" y="${cy - R}" width="${R * 2}" height="${R * 2}" clip-path="url(#sw-round)" preserveAspectRatio="xMidYMid slice"/>` : ''}
        </a>`;
    }).join('');

    // Placeres culpables: se escuchan mucho más de lo que dice su nota.
    // Obras maestras olvidadas: notas altas que casi no pones.
    const pct = (arr, v) => arr.filter(n => n < v).length / Math.max(1, arr.length - 1);
    const playsArr = listened.map(periodPlays);
    const median = [...ratings].sort((a, b) => a - b)[Math.floor(ratings.length / 2)];
    const guilty = listened.filter(a => parseFloat(a.rating) < median)
        .map(a => ({ a, s: pct(playsArr, periodPlays(a)) - pct(ratings, parseFloat(a.rating)) }))
        .filter(o => o.s > 0.2).sort((p, q) => q.s - p.s).slice(0, 5).map(o => o.a);
    const topCut = Math.max(8.5, [...ratings].sort((a, b) => b - a)[Math.floor(ratings.length * 0.2)] || 0);
    const forgottenPool = wrappedData.albums.filter(a => parseFloat(a.rating) >= topCut && releaseCountsInRankings(a) && albumPlayStats(a));
    const medianPlays = [...playsArr].sort((a, b) => a - b)[Math.floor(playsArr.length / 2)];
    const forgotten = forgottenPool.filter(a => periodPlays(a) < medianPlays)      // menos que la mitad de tus álbumes
        .sort((a, b) => periodPlays(a) - periodPlays(b) || parseFloat(b.rating) - parseFloat(a.rating)).slice(0, 5);
    const list = (items, empty) => items.length
        ? `<div class="chart-list">${items.map((a, k) => chartItemRowHtml(asItem(a), k, 'chart-list-row')).join('')}</div>`
        : `<p class="sw-empty">${empty}</p>`;

    html += `
        <div class="stat-card col-12" data-spotify-wrapped>
            <div class="stat-label">Lo que dices vs lo que escuchas${yearText}</div>
            <p class="sw-help">Cada portada es un álbum: arriba los que mejor puntúas, a la derecha los que más pones.</p>
            <svg viewBox="0 0 ${W} ${H}" class="sw-scatter" role="img" aria-label="Nota frente a reproducciones de tus álbumes">
                <defs><clipPath id="sw-round" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"/></clipPath></defs>
                ${grid.join('')}
                <text x="${W - PR}" y="${H - 1}" class="sw-axis" text-anchor="end">reproducciones →</text>
                ${dots}
            </svg>
            <div class="sw-lists">
                <div>
                    <div class="sw-list-title">Placeres culpables</div>
                    <p class="sw-help">Los escuchas mucho más de lo que dice su nota.</p>
                    ${list(guilty, 'Ninguno: lo que más pones es también lo que mejor puntúas.')}
                </div>
                <div>
                    <div class="sw-list-title">Obras maestras olvidadas</div>
                    <p class="sw-help">Tus notas más altas que menos pones${yearText}.</p>
                    ${list(forgotten, 'Ninguna: tus favoritos suenan a menudo.')}
                </div>
            </div>
        </div>`;
    return html;
}
