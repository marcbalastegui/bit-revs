
// home.js - Lógica de la página principal

// ── SLIDER DE ARTISTAS ─────────────────────────────────────────────────────
let allTopArtists = [];
let artistPage    = 0; // kept for compat but unused

async function renderArtistsPage() {
    const artistGrid = document.getElementById('grid-artists');
    if (!artistGrid) return;
    artistGrid.innerHTML = '';
    for (const artist of allTopArtists) {
        const html = await artistCard(artist);
        const el = document.createElement('div');
        el.innerHTML = html;
        if (el.firstElementChild) artistGrid.appendChild(el.firstElementChild);
    }
    // Hide indicator, keep arrows only if there are enough artists to scroll
    const indicator = document.getElementById('artists-page-indicator');
    if (indicator) indicator.style.display = 'none';
}

// ── PAÍSES / BANDERAS ─────────────────────────────────────────────────────
const HOME_COUNTRY_CODES = {
    'afghanistan':'af','albania':'al','alemania':'de','algeria':'dz','andorra':'ad',
    'angola':'ao','arabia saudita':'sa','argentina':'ar','armenia':'am','australia':'au',
    'austria':'at','azerbaiyán':'az','bangladesh':'bd','bélgica':'be','bolivia':'bo',
    'bosnia':'ba','brasil':'br','bulgaria':'bg','camboya':'kh','camerún':'cm',
    'canadá':'ca','chile':'cl','china':'cn','chipre':'cy','colombia':'co',
    'corea del norte':'kp','corea del sur':'kr','costa rica':'cr','croacia':'hr',
    'cuba':'cu','dinamarca':'dk','ecuador':'ec','egipto':'eg',
    'emiratos árabes unidos':'ae','emiratos árabes':'ae','eslovaquia':'sk',
    'eslovenia':'si','españa':'es','estados unidos':'us','estonia':'ee',
    'etiopía':'et','filipinas':'ph','finlandia':'fi','francia':'fr',
    'georgia':'ge','ghana':'gh','grecia':'gr','guatemala':'gt','hong kong':'hk',
    'hungría':'hu','india':'in','indonesia':'id','irán':'ir','irak':'iq',
    'irlanda':'ie','islandia':'is','israel':'il','italia':'it','jamaica':'jm',
    'japón':'jp','jordania':'jo','kazajistán':'kz','kenia':'ke','letonia':'lv',
    'líbano':'lb','lituania':'lt','luxemburgo':'lu','malasia':'my','malta':'mt',
    'marruecos':'ma','méxico':'mx','moldavia':'md','mongolia':'mn',
    'montenegro':'me','myanmar':'mm','nepal':'np','nicaragua':'ni','nigeria':'ng',
    'noruega':'no','nueva zelanda':'nz','países bajos':'nl','holanda':'nl',
    'pakistan':'pk','palestina':'ps','panamá':'pa','paraguay':'py','perú':'pe',
    'polonia':'pl','portugal':'pt','puerto rico':'pr','reino unido':'gb',
    'república checa':'cz','república dominicana':'do','rumanía':'ro','rusia':'ru',
    'senegal':'sn','serbia':'rs','singapur':'sg','siria':'sy','sudáfrica':'za',
    'suecia':'se','suiza':'ch','tailandia':'th','taiwán':'tw','tanzania':'tz',
    'túnez':'tn','turquía':'tr','ucrania':'ua','uruguay':'uy','uzbekistán':'uz',
    'venezuela':'ve','vietnam':'vn','zimbabue':'zw'
};
function homeCountryCode(name) {
    return name ? (HOME_COUNTRY_CODES[name.toLowerCase().trim()] || null) : null;
}
// Tarjeta de género o país: mosaico con las 4 portadas mejor puntuadas, nombre,
// cuántos hay y la nota media. items: álbumes o películas de ese género / país.
function mosaicCardHtml(name, items, href, flagCode, unit = ['álbum', 'álbumes']) {
    const rated = items.filter(i => parseFloat(i.rating) > 0);
    const avg = rated.length ? rated.reduce((s, i) => s + parseFloat(i.rating), 0) / rated.length : null;
    const covers = [...items].filter(i => i.coverBase64)
        .sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0))
        .slice(0, 4).map(i => i.coverBase64);
    const tiles = covers.length === 1
        ? `<img src="${covers[0]}" alt="" draggable="false">`
        : Array.from({ length: 4 }, (_, k) => covers[k] ? `<img src="${covers[k]}" alt="" draggable="false">` : '<span></span>').join('');
    const flag = flagCode ? `<img src="https://flagcdn.com/w20/${flagCode}.png" alt="">` : '';
    return `<a class="home-mosaic-card" href="${href}">
        <div class="home-mosaic${covers.length === 1 ? ' single' : ''}">${tiles}</div>
        <div class="home-mosaic-name">${flag}<span>${esc(name)}</span></div>
        <div class="home-mosaic-meta">
            <span>${items.length} ${items.length === 1 ? unit[0] : unit[1]}</span>
            ${avg !== null ? `<span class="home-mosaic-avg" style="background:${getColorByRating(avg)}" title="Nota media">${formatRating(avg)}</span>` : ''}
        </div>
    </a>`;
}

// ── ORDEN Y VISIBILIDAD DE SECCIONES (Ajustes → Inicio) ───────────────────
function applyHomeLayout() {
    const main = document.querySelector('main');
    if (!main) return;
    (setting('home.sections', []) || []).forEach(({ id, visible }) => {
        const el = document.getElementById('section-' + id);
        if (!el) return;
        main.appendChild(el);                       // el orden del DOM es el orden en pantalla
        if (!visible) el.style.display = 'none';
    });
    refreshHomeDividers();
}

// Una línea separadora entre secciones visibles (también al ocultarse alguna sin datos)
function refreshHomeDividers() {
    const main = document.querySelector('main');
    if (!main) return;
    main.querySelectorAll(':scope > hr.home-divider').forEach(hr => hr.remove());
    const visible = [...main.querySelectorAll(':scope > .home-section')].filter(s => s.style.display !== 'none');
    visible.slice(1).forEach(section => {
        const hr = document.createElement('hr');
        hr.className = 'home-divider';
        main.insertBefore(hr, section);
    });
}

// ── AVISO DE BACKUP (Ajustes → Datos) ─────────────────────────────────────
function showBackupReminder(totalItems) {
    const days = parseInt(setting('backup.reminderDays', 14)) || 0;
    if (!days || totalItems === 0) return;
    const last = setting('backup.lastBackupAt', null);
    const age  = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : Infinity;
    if (age < days) return;
    try { if (sessionStorage.getItem('bitrevs_backup_reminder_closed')) return; } catch {}

    const hero = document.querySelector('.home-hero');
    if (!hero) return;
    hero.insertAdjacentHTML('afterend', `
        <div class="backup-reminder" id="backup-reminder">
            <span>${last ? `Hace ${age} días de tu último backup.` : 'Todavía no has hecho ningún backup de tus reviews.'}</span>
            <a href="settings.html#sec-data" class="backup-reminder-link">Hacer backup</a>
            <button type="button" class="backup-reminder-close" aria-label="Cerrar aviso"><span class="icon icon-x" aria-hidden="true"></span></button>
        </div>`);
    document.querySelector('.backup-reminder-close').addEventListener('click', () => {
        document.getElementById('backup-reminder')?.remove();
        try { sessionStorage.setItem('bitrevs_backup_reminder_closed', '1'); } catch {}
    });
}

// ── CONSEJOS "¿SABÍAS QUE...?" (Ajustes → Inicio) ─────────────────────────
// "BitRevs has no personality, you personalize BitRevs": cada consejo enseña algo que
// puedes cambiar para que tu BitRevs sea tuyo.
const HOME_TIPS = [
    {
        text: 'Puedes elegir con qué colores salen las notas.',
        href: 'settings.html#sec-display', cta: 'Elegir colores',
        visual: () => {
            const current = setting('display.palette', 'classic');
            const others  = Object.keys(RATING_PALETTES).filter(id => id !== current).slice(0, 2);
            const samples = [10, 9.5, 8.5, 7.5, 6.5, 5.5, 4.5, 3, 1];
            return `<div class="tip-palettes">${others.map(id => `
                <div class="tip-palette-row">
                    <span class="tip-palette-name">${esc(RATING_PALETTES[id].name)}</span>
                    <span class="tip-chips">${samples.map(r =>
                        `<span class="tip-chip" style="background:${getColorByRating(r, id)}">${formatRating(r)}</span>`).join('')}</span>
                </div>`).join('')}</div>`;
        },
    },
    {
        text: 'Puedes crear tus propios criterios para la nota de un álbum, como "Concepto" o "Producción", y decidir cuánto cuentan.',
        href: 'settings.html#sec-album', cta: 'Crear un factor',
        visual: () => `<div class="tip-factors">
            <span class="tip-factor">Canciones <b>80%</b></span>
            <span class="tip-factor accent">Concepto <b>20%</b></span></div>`,
    },
    {
        text: 'Puedes elegir qué se ve en cada tarjeta: quitar la nota, el artista o el año, o mostrar tu mejor y tu peor canción.',
        href: 'settings.html#sec-cards', cta: 'Personalizar tarjetas',
        visual: () => `<div class="tip-card-demo">
            <span class="tip-extra"><span class="tip-chip" style="background:${getColorByRating(10)}">10</span>Mejor canción</span>
            <span class="tip-extra"><span class="tip-chip" style="background:${getColorByRating(5.5)}">${formatRating(5.5)}</span>Peor canción</span></div>`,
    },
    {
        text: 'La mini-cuadrícula puede ser solo portadas, sin notas. Tu colección como un muro de discos.',
        href: 'settings.html#sec-cards', cta: 'Ver opciones',
        visual: () => `<div class="tip-mini-wall">${['#e63946', '#6d28d9', '#0f766e', '#ca8a04', '#1d4ed8', '#be185d']
            .map(c => `<span style="background:${c}"></span>`).join('')}</div>`,
    },
    {
        text: 'Hay modo oscuro, y también automático: sigue el de tu dispositivo.',
        href: 'settings.html#sec-display', cta: 'Cambiar tema',
        visual: () => `<div class="tip-themes"><span class="tip-theme light">Aa</span><span class="tip-theme dark">Aa</span></div>`,
    },
    {
        text: 'Puedes ordenar y ocultar las secciones de esta página, y elegir qué página se abre al entrar.',
        href: 'settings.html#sec-home', cta: 'Ordenar Inicio',
    },
    {
        text: 'Las canciones con estrella suben por encima de las demás con la misma nota en el Top 100 y en el Wrapped.',
        href: 'settings.html#sec-ranking', cta: 'Ajustar el orden',
    },
    {
        text: 'Puedes mirar tu Wrapped de un mes concreto, o solo de películas, series o música.',
        href: 'wrapped.html', cta: 'Abrir Wrapped',
    },
    {
        text: 'Puedes traer todas tus películas de Letterboxd con su nota, fecha y review.',
        href: 'settings.html#sec-data', cta: 'Importar',
    },
];

function showHomeTip() {
    if (!setting('home.tips', true)) return;
    try { if (sessionStorage.getItem('bitrevs_tip_closed')) return; } catch {}
    const hero = document.querySelector('.home-hero');
    if (!hero) return;

    // Cada visita, el siguiente consejo
    let index = 0;
    try { index = (parseInt(localStorage.getItem('bitrevs_tip_index')) + 1) || 0; } catch {}
    const show = i => {
        index = ((i % HOME_TIPS.length) + HOME_TIPS.length) % HOME_TIPS.length;
        try { localStorage.setItem('bitrevs_tip_index', String(index)); } catch {}
        const tip = HOME_TIPS[index];
        box.querySelector('.home-tip-text').textContent = tip.text;
        box.querySelector('.home-tip-visual').innerHTML = tip.visual ? tip.visual() : '';
        const link = box.querySelector('.home-tip-link');
        link.href = tip.href;
        link.textContent = tip.cta + ' ';
        link.insertAdjacentHTML('beforeend', '<span class="icon icon-chevron-right" aria-hidden="true"></span>');
        link.classList.add('has-chevron');
        box.querySelector('.home-tip-count').textContent = `${index + 1}/${HOME_TIPS.length}`;
    };

    const anchor = document.getElementById('backup-reminder') || hero;
    anchor.insertAdjacentHTML('afterend', `
        <aside class="home-tip" id="home-tip" aria-label="Consejo">
            <div class="home-tip-body">
                <div class="home-tip-eyebrow">¿Sabías que...? <span class="home-tip-count"></span></div>
                <p class="home-tip-text"></p>
                <div class="home-tip-visual"></div>
                <a class="home-tip-link" href="#"></a>
            </div>
            <div class="home-tip-actions">
                <button type="button" class="home-tip-btn" data-step="-1" aria-label="Consejo anterior"><span class="icon icon-chevron-left" aria-hidden="true"></span></button>
                <button type="button" class="home-tip-btn" data-step="1" aria-label="Siguiente consejo"><span class="icon icon-chevron-right" aria-hidden="true"></span></button>
                <button type="button" class="home-tip-btn" data-close aria-label="Cerrar consejos"><span class="icon icon-x" aria-hidden="true"></span></button>
            </div>
        </aside>`);
    const box = document.getElementById('home-tip');
    box.querySelectorAll('[data-step]').forEach(b =>
        b.addEventListener('click', () => show(index + parseInt(b.dataset.step))));
    box.querySelector('[data-close]').addEventListener('click', () => {
        box.remove();
        try { sessionStorage.setItem('bitrevs_tip_closed', '1'); } catch {}
    });
    show(index);
}

async function loadHome() {
    applyHomeLayout();
    const albums = await getAllAlbumsFromDB();
    const movies = await getAllItemsFromDB('movies');
    const series = await getAllItemsFromDB('series');

    const allReviews = [...albums, ...movies, ...series];

    renderHeroWall([...albums, ...movies, ...series]);

    // ── HERO STATS ────────────────────────────────────────────────────────
    const heroStats = document.getElementById('hero-stats');
    if (heroStats) {
        const totalAlbums = albums.length;
        const totalMovies = movies.length;
        const totalSeries = series.length;

        // Canciones puntuadas
        let totalTracks = 0;
        albums.forEach(a => { if (a.tracks) a.tracks.forEach(t => { if (!t.isInterlude && parseFloat(t.rating) > 0) totalTracks++; }); });

        // Una sola línea bajo el saludo: "29 álbumes · 1 película · 34 canciones" (lo que esté a 0 no sale)
        const count = (n, one, many) => n > 0 ? `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}` : '';
        heroStats.textContent = [
            count(totalAlbums, 'álbum', 'álbumes'),
            count(totalMovies, 'película', 'películas'),
            count(totalSeries, 'serie', 'series'),
            count(totalTracks, 'canción', 'canciones'),
        ].filter(Boolean).join(' · ');
    }

    // ── ÚLTIMAS AÑADIDAS ──────────────────────────────────────────────────
    const recent = [...allReviews].sort((a, b) => b.id - a.id);
    const movieIds = new Set(movies.map(m => m.id));
    const albumIds = new Set(albums.map(a => a.id));
    renderScrollGrid('grid-recent', recent, (item) => {
        const href = albumIds.has(item.id) ? `album.html?id=${item.id}`
                   : movieIds.has(item.id) ? `media-detail.html?type=movies&id=${item.id}`
                   : `media-detail.html?type=series&id=${item.id}`;
        return albumCard(item, href);
    });

    // ── MEJORES REVIEWS ───────────────────────────────────────────────────
    const best = [...albums]
        .filter(a => parseFloat(a.rating) > 0)
        .sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating));
    renderScrollGrid('grid-best', best, (item) => albumCard(item, `album.html?id=${item.id}`));

    // ── REVISITA REVIEWS ANTIGUAS ─────────────────────────────────────────
    // Los álbumes más antiguos que aún no has "revisado" recientemente
    // Ordenados por id ascendente (los más viejos primero), excluir los últimos 10
    // Con el historial de Spotify: los que mejor puntúas y hace más que no pones.
    // Los que no tienen datos de escucha van después, como antes (los más antiguos primero).
    const withListen = albums.filter(a => parseFloat(a.rating) >= 7.5 && a.spotifyStats?.lastPlayed)
        .sort((a, b) => a.spotifyStats.lastPlayed.localeCompare(b.spotifyStats.lastPlayed));
    const withIds = new Set(withListen.map(a => a.id));
    const revisit = [
        ...withListen,
        ...[...albums].filter(a => parseFloat(a.rating) > 0 && !withIds.has(a.id)).sort((a, b) => a.id - b.id),
    ];
    if (withListen.length) {
        const sub = document.querySelector('#section-revisit .home-section-subtitle');
        if (sub) sub.textContent = 'Álbumes que te encantan y hace tiempo que no pones';
    }
    renderScrollGrid('grid-revisit', revisit, (item) => albumCard(item, `album.html?id=${item.id}`,
        item.spotifyStats?.lastPlayed ? `No lo pones desde ${timeAgoEs(item.spotifyStats.lastPlayed)}` : ''));

    // ── PENDIENTES DE RESEÑAR (historial de Spotify) ─────────────────────
    renderUnreviewed(albums);
    renderHomeArticles();
    renderHomeFeed();

    // ── ARTISTAS MEJOR VALORADOS (SLIDER) ────────────────────────────────
    const artistStats = {};
    albums.forEach(album => {
        if (!album.tracks) return;
        album.tracks.forEach(track => {
            if (!track.isInterlude && parseFloat(track.rating) > 0) {
                const artist = album.artist || 'Desconocido';
                if (!artistStats[artist]) artistStats[artist] = { total: 0, count: 0, albumCount: 0 };
                artistStats[artist].total += parseFloat(track.rating);
                artistStats[artist].count++;
            }
        });
        if (album.artist) {
            if (!artistStats[album.artist]) artistStats[album.artist] = { total: 0, count: 0, albumCount: 0 };
            artistStats[album.artist].albumCount++;
        }
    });

    allTopArtists = Object.entries(artistStats)
        .filter(([, s]) => s.count >= setting('ranking.minArtistTracks', 3))
        .map(([name, s]) => ({ name, avg: s.total / s.count, count: s.count, albumCount: s.albumCount }))
        .sort((a, b) => b.avg - a.avg)
        .slice(0, setting('display.rowsMax', 50));

    artistPage = 0;
    await renderArtistsPage();

    // ── DIRECTORES MEJOR VALORADOS ────────────────────────────────────────
    const directorStats = {};
    movies.forEach(movie => {
        if (!movie.director || !movie.director.trim()) return;
        const r = parseFloat(movie.rating);
        if (isNaN(r) || r <= 0) return;
        const name = movie.director.trim();
        if (!directorStats[name]) directorStats[name] = { total: 0, count: 0 };
        directorStats[name].total += r;
        directorStats[name].count++;
    });

    const topDirectors = Object.entries(directorStats)
        .filter(([, s]) => s.count >= setting('ranking.minDirectorMovies', 2))
        .map(([name, s]) => ({ name, avg: s.total / s.count, count: s.count }))
        .sort((a, b) => b.avg - a.avg)
        .slice(0, setting('display.rowsMax', 50));

    const directorGrid = document.getElementById('grid-directors');
    if (directorGrid) {
        if (topDirectors.length === 0) {
            document.getElementById('section-directors').style.display = 'none';
        } else {
            directorGrid.innerHTML = '';
            topDirectors.forEach(director => {
                const el = document.createElement('div');
                el.innerHTML = directorCard(director);
                if (el.firstElementChild) directorGrid.appendChild(el.firstElementChild);
            });
        }
    }

    // ── LÍNEA DE TIEMPO ──────────────────────────────────────────────────────
    // Fecha con itemRatedDate(): antes solo salía lo que tenía reviewDate, y las películas y series añadidas a mano
    // (sin ese campo) no aparecían nunca. Sin fecha de puntuación, solo si tiene nota (lo pendiente no cuenta).
    const withDate = (list, type) => list
        .map(x => ({ ...x, _type: type, _date: itemRatedDate(x) }))
        .filter(x => x._date && (x.reviewDate || parseFloat(x.rating) > 0));
    const allWithDate = [
        ...withDate(albums, 'album'), ...withDate(movies, 'movie'), ...withDate(series, 'series'),
    ].sort((a, b) => b._date.localeCompare(a._date));

    renderTimeline(allWithDate, 'all');

    // Filter buttons
    document.querySelectorAll('.timeline-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.timeline-filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const type = btn.dataset.type;
            const filtered = type === 'all' ? allWithDate : allWithDate.filter(i => i._type === type);
            renderTimeline(filtered, type);
        });
    });

    // ── GÉNEROS MUSICALES ─────────────────────────────────────────────────
    const musicGenreCount = {};
    albums.forEach(a => {
        (a.genres || []).forEach(g => { (musicGenreCount[g] = musicGenreCount[g] || []).push(a); });
    });
    const topMusicGenres = Object.entries(musicGenreCount).sort((a, b) => b[1].length - a[1].length);
    const gridMusicGenres = document.getElementById('grid-music-genres');
    if (gridMusicGenres) {
        if (topMusicGenres.length === 0) {
            document.getElementById('section-music-genres').style.display = 'none';
        } else {
            gridMusicGenres.innerHTML = topMusicGenres
                .map(([name, list]) => mosaicCardHtml(name, list, `genre.html?g=${encodeParam(name)}`))
                .join('');
        }
    }

    // ── GÉNEROS CINEMATOGRÁFICOS ──────────────────────────────────────────
    const movieGenreCount = {};
    movies.forEach(m => {
        if (!m.genre) return;
        m.genre.split(',').map(g => g.trim()).filter(Boolean)
            .forEach(g => { (movieGenreCount[g] = movieGenreCount[g] || []).push(m); });
    });
    const topMovieGenres = Object.entries(movieGenreCount).sort((a, b) => b[1].length - a[1].length);
    const gridMovieGenres = document.getElementById('grid-movie-genres');
    if (gridMovieGenres) {
        if (topMovieGenres.length === 0) {
            document.getElementById('section-movie-genres').style.display = 'none';
        } else {
            gridMovieGenres.innerHTML = topMovieGenres
                .map(([name, list]) => mosaicCardHtml(name, list, `movie-genre.html?g=${encodeParam(name)}`, null, ['película', 'películas']))
                .join('');
        }
    }

    // ── PAÍSES ────────────────────────────────────────────────────────────
    const countryCount = {};
    movies.forEach(m => {
        const c = m.country?.trim();
        if (c) (countryCount[c] = countryCount[c] || []).push(m);
    });
    const topCountries = Object.entries(countryCount).sort((a, b) => b[1].length - a[1].length);
    const gridCountries = document.getElementById('grid-countries');
    if (gridCountries) {
        if (topCountries.length === 0) {
            document.getElementById('section-countries').style.display = 'none';
        } else {
            gridCountries.innerHTML = topCountries
                .map(([name, list]) => mosaicCardHtml(name, list, `country.html?country=${encodeParam(name)}`, homeCountryCode(name), ['película', 'películas']))
                .join('');
        }
    }

    refreshHomeDividers();
    showBackupReminder(allReviews.length);
    await renderOnboarding(allReviews.length);
    if (allReviews.length >= 5) showHomeTip();   // los consejos tienen sentido cuando ya hay algo puntuado
}

// ── PRIMEROS PASOS (cuentas nuevas) ───────────────────────────────────────
// Tres pasos que se marcan solos mirando tus datos (nada que tachar a mano). La tarjeta desaparece al
// completarlos o con "Ocultar", que se guarda en Ajustes (en la nube, no solo en este navegador).
async function renderOnboarding(reviewCount) {
    if (setting('home.onboardingHidden', false)) return;
    let pub = null, hasFriend = false;
    try { pub = await getMyPublicProfile(); } catch { /* sin perfil público todavía */ }
    try {
        await waitForAuth();
        const snap = await fsCol('friendships').where('users', 'array-contains', brAuth.currentUser.uid).limit(1).get();
        hasFriend = !snap.empty;
    } catch { /* sin conexión: se queda sin marcar */ }

    const profileUrl = pub?.username ? `${location.origin}/profile.html?u=${encodeURIComponent(pub.username)}` : '';
    const steps = [
        {
            done: !!pub?.username,
            title: 'Ponte nombre y @usuario',
            text: 'Así te encuentran tus amigos y tu perfil tiene dirección propia.',
            actions: [{ label: 'Elegir @usuario', href: 'settings.html#sec-public' }],
        },
        {
            done: reviewCount > 0,
            title: 'Puntúa tu primer disco',
            text: 'Pega la lista de canciones y ponles nota una detrás de otra. Menos de un minuto.',
            actions: [{ label: 'Añadir un disco', href: 'music.html?nuevo=1' },
                      { label: 'Importar de Spotify o Letterboxd', href: 'settings.html#sec-data' }],
        },
        {
            done: hasFriend,
            title: 'Busca a tus amigos',
            text: 'Por su @usuario. Verás sus notas y podréis compararos disco a disco.',
            actions: [{ label: 'Buscar amigos', href: 'friends.html' },
                      ...(profileUrl ? [{ label: 'Copiar mi enlace', copy: profileUrl }] : [])],
        },
    ];
    const done = steps.filter(st => st.done).length;
    if (done === steps.length) return;
    const firstOpen = steps.findIndex(st => !st.done);

    const hero = document.querySelector('.home-hero');
    if (!hero) return;
    document.getElementById('home-onboarding')?.remove();
    hero.insertAdjacentHTML('afterend', `
        <section class="home-onboarding" id="home-onboarding" aria-labelledby="ob-title">
            <div class="ob-head">
                <h2 id="ob-title">Empieza tu BitRevs</h2>
                <span class="ob-count">${done} de ${steps.length}</span>
            </div>
            <div class="ob-bar" role="progressbar" aria-label="Primeros pasos" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}">
                <i style="width:${Math.round(done / steps.length * 100)}%"></i>
            </div>
            <ol class="ob-steps">
                ${steps.map((st, i) => `
                <li class="ob-step${st.done ? ' done' : ''}">
                    <span class="ob-check" aria-hidden="true">${st.done ? '✓' : i + 1}</span>
                    <div class="ob-body">
                        <p class="ob-title">${st.title}${st.done ? '<span class="sr-only"> (hecho)</span>' : ''}</p>
                        ${st.done ? '' : `<p class="ob-text">${st.text}</p>
                        <div class="ob-actions">${st.actions.map((a, k) => a.copy
                            ? `<button type="button" class="ob-btn" data-copy="${esc(a.copy)}">${a.label}</button>`
                            : `<a class="ob-btn${i === firstOpen && k === 0 ? ' primary' : ''}" href="${a.href}">${a.label}</a>`).join('')}</div>`}
                    </div>
                </li>`).join('')}
            </ol>
            <button type="button" class="ob-hide" id="ob-hide">Ocultar</button>
        </section>`);
    const box = document.getElementById('home-onboarding');
    box.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Enlace copiado'; }
        catch { b.textContent = b.dataset.copy; }
    }));
    document.getElementById('ob-hide').addEventListener('click', async () => {
        box.remove();
        try { await brSettings.set('home.onboardingHidden', true); } catch { /* se volverá a ver */ }
    });
}

// ── HELPERS DE RENDER ─────────────────────────────────────────────────────

// Fila deslizable: carga más tarjetas al llegar al final (hasta 25 o 50, según Ajustes)
function renderScrollGrid(containerId, items, cardFn) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (items.length === 0) {
        container.innerHTML = `<p class="home-empty">Nada aquí todavía.</p>`;
        return;
    }
    brRenderScrollRow(container, items, cardFn);
}

function albumCard(item, href, extra = '') {
    const badgeColor = getColorByRating(item.rating);
    // Álbumes sin canciones → '—'; películas/series (sin tracks) → mostrar nota directamente
    const displayRating = Array.isArray(item.tracks) && item.tracks.length === 0
        ? '—' : formatRating(item.rating);
    const onclick = href ? `onclick="window.location.href='${href}'"` : '';

    return `
        <div class="home-card" ${onclick}>
            <img class="home-card-cover" src="${item.coverBase64}" alt="${esc(item.title)}">
            <div class="home-card-info">
                <div class="home-card-title">${esc(item.title)}</div>
                <div class="home-card-meta">${esc(item.artist || '')} ${item.year ? '· ' + item.year : ''}</div>
                <span class="home-card-badge" style="background:${badgeColor}">${displayRating}</span>
                ${extra ? `<div class="home-card-extra">${esc(extra)}</div>` : ''}
            </div>
        </div>`;
}

// Álbumes muy escuchados en Spotify que aún no tienes (los guarda el importador).
// Al añadir uno, Música abre "Nueva reseña" con el título y el artista ya puestos.
// ── NOVEDADES DE TUS AMIGOS ───────────────────────────────────────────────
// Las 6 últimas cosas que han puntuado o publicado. Sin amigos (o sin actividad), no sale.
async function renderHomeFeed() {
    ensureActivitySeeded();                          // la primera vez, apunta lo tuyo para tus amigos
    const section = document.getElementById('section-friends-feed');
    const box = document.getElementById('home-feed');
    if (!section || !box) return;
    const pref = (setting('home.sections', []) || []).find(x => x.id === 'friends-feed');
    if (pref && pref.visible === false) return;
    let items = [];
    try { items = (await getFriendsFeed(6, 6)).items; } catch (err) { console.warn('Novedades:', err); }
    if (!items.length) { section.style.display = 'none'; refreshHomeDividers(); return; }
    box.innerHTML = items.map(feedItemHtml).join('');
    section.style.display = '';
    refreshHomeDividers();
}

// ── TUS ARTÍCULOS ─────────────────────────────────────────────────────────
// El último publicado en grande y los dos anteriores al lado. Sin artículos publicados, no sale.
async function renderHomeArticles() {
    const section = document.getElementById('section-articles');
    const box = document.getElementById('home-articles');
    if (!section || !box) return;
    const pref = (setting('home.sections', []) || []).find(x => x.id === 'articles');
    if (pref && pref.visible === false) return;
    const list = (await getAllItemsFromDB('articles'))
        .filter(a => a.status === 'published')
        .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')))
        .slice(0, 3);
    if (!list.length) { section.style.display = 'none'; refreshHomeDividers(); return; }
    const text = html => new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html').body.textContent || '';
    const excerpt = a => {
        if (a.subtitle) return a.subtitle;
        const p = (a.blocks || []).find(b => (b.type === 'p' || b.type === 'quote') && text(b.html).trim());
        const t = p ? text(p.html).trim() : '';
        return t.length > 160 ? t.slice(0, 157).replace(/\s+\S*$/, '') + '…' : t;
    };
    const date = iso => iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    box.classList.toggle('single', list.length === 1);
    box.innerHTML = list.map((a, i) => `
        <a class="home-article${i === 0 ? ' main' : ''}" href="article.html?id=${a.id}">
            <div class="home-article-cover">
                ${a.coverThumb ? `<img src="${a.coverThumb}" alt="" loading="lazy">` : `<span>${esc((a.title || '?').charAt(0).toUpperCase())}</span>`}
            </div>
            <div class="home-article-body">
                <div class="home-article-date">${date(a.publishedAt)}</div>
                <div class="home-article-title">${esc(a.title || 'Sin título')}</div>
                ${i === 0 && excerpt(a) ? `<p class="home-article-excerpt">${esc(excerpt(a))}</p>` : ''}
            </div>
        </a>`).join('');
    section.style.display = '';
    refreshHomeDividers();
}

function renderUnreviewed(albums) {
    const section = document.getElementById('section-unreviewed');
    const grid = document.getElementById('grid-unreviewed');
    if (!section || !grid) return;
    const have = new Set(albums.map(a => `${normName(a.artist)}|${looseTitle(a.title)}`));
    const list = unreviewedAlbums()
        .filter(u => !have.has(`${normName(u.artist)}|${looseTitle(u.album)}`));
    if (!list.length) { section.style.display = 'none'; refreshHomeDividers(); return; }
    // Si en Ajustes → Inicio está oculta, no enseñarla
    const pref = (setting('home.sections', []) || []).find(x => x.id === 'unreviewed');
    if (pref && pref.visible === false) return;
    section.style.display = '';
    const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
    grid.innerHTML = list.map(u => {
        const q = new URLSearchParams({ add: '1', title: u.album, artist: u.artist }).toString();
        const h = hue(u.album + u.artist);
        return `
        <a class="home-card home-card-pending" href="music.html?${q}">
            <div class="home-card-cover home-pending-cover" style="background:linear-gradient(135deg, hsl(${h} 55% 38%), hsl(${(h + 50) % 360} 60% 22%))">
                ${/^https:\/\//.test(u.image || '')
                    ? `<img src="${esc(u.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
                    : `<span>${esc(u.album.charAt(0).toUpperCase())}</span>`}
            </div>
            <div class="home-card-info">
                <div class="home-card-title">${esc(u.album)}</div>
                <div class="home-card-meta">${esc(u.artist)}</div>
                <div class="home-card-extra">${Number(u.plays).toLocaleString('es-ES')} escuchas · ${formatPlayTime(u.msPlayed)}</div>
                <span class="home-pending-add">+ Puntuar</span>
            </div>
        </a>`;
    }).join('');
    refreshHomeDividers();
}


function directorCard(director) {
    const badgeColor = getColorByRating(director.avg);
    return `
        <div class="home-artist-card" onclick="window.location.href='director.html?name=${encodeParam(director.name)}'">
            <div class="home-artist-avatar" style="background:${badgeColor}">${director.name.charAt(0).toUpperCase()}</div>
            <div class="home-artist-name">${esc(director.name)}</div>
            <div class="home-artist-meta">${formatRating(director.avg)} · ${director.count} película${director.count !== 1 ? 's' : ''}</div>
        </div>`;
}

async function artistCard(artist) {
    const badgeColor = getColorByRating(artist.avg);
    const artistData = await getArtistFromDB(artist.name);
    const hasPhoto   = artistData && artistData.photo;
    const avatarHtml = hasPhoto
        ? `<img src="${artistData.photo}" style="width:60px;height:60px;border-radius:50%;object-fit:cover;margin:0 auto 10px;">`
        : `<div class="home-artist-avatar" style="background:${badgeColor}">${artist.name.charAt(0).toUpperCase()}</div>`;
    return `
        <div class="home-artist-card" onclick="window.location.href='artist.html?name=${encodeParam(artist.name)}'">
            ${avatarHtml}
            <div class="home-artist-name">${esc(artist.name)}</div>
            <div class="home-artist-meta">${formatRating(artist.avg)} · ${artist.count} canciones</div>
        </div>`;
}

loadHome();


// ── TIMELINE ──────────────────────────────────────────────────────────────
// Una sola fila deslizable, de lo más reciente a lo más antiguo, con un separador
// vertical en cada mes (y el año cuando cambia). Ocupa siempre la misma altura.
function renderTimeline(items, filter) {
    const container = document.getElementById('timeline-container');
    if (!container) return;

    if (items.length === 0) {
        container.innerHTML = `<p class="home-empty">
            ${filter === 'all'
                ? 'Añade fechas de puntuación a tus reviews para ver la línea de tiempo.'
                : 'Nada de esto tiene fecha de puntuación todavía.'}
        </p>`;
        return;
    }

    const MONTHS      = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
    const MONTHS_LONG = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

    // Reviews de cada mes, para el tooltip del separador
    const perMonth = {};
    items.forEach(item => {
        const ym = item._date.slice(0, 7);
        perMonth[ym] = (perMonth[ym] || 0) + 1;
    });

    let lastMonth = '', lastYear = '';
    const html = items.map(item => {
        const ym    = item._date.slice(0, 7);
        const year  = ym.slice(0, 4);
        const month = parseInt(ym.slice(5, 7)) - 1;
        let sep = '';
        if (ym !== lastMonth) {
            const n = perMonth[ym];
            const showYear = year !== lastYear;
            sep = `<div class="timeline-sep${showYear ? ' with-year' : ''}" title="${MONTHS_LONG[month]} ${year} · ${n} review${n !== 1 ? 's' : ''}">
                       <span>${MONTHS[month]}${showYear ? ` ${year}` : ''}</span>
                   </div>`;
            lastMonth = ym;
            lastYear  = year;
        }
        const isVertical = item._type !== 'album';
        const badgeColor = getColorByRating(item.rating);
        const href = item._type === 'album'
            ? `album.html?id=${item.id}`
            : `media-detail.html?type=${item._type === 'movie' ? 'movies' : 'series'}&id=${item.id}`;
        return `${sep}
            <div class="timeline-card${isVertical ? ' vertical' : ''}" onclick="window.location.href='${href}'">
                <img src="${item.coverBase64}" alt="${esc(item.title)}" loading="lazy">
                <div class="timeline-card-info">
                    <div class="timeline-card-title">${esc(item.title)}</div>
                    <span class="timeline-card-badge" style="background:${badgeColor}">${formatRating(item.rating)}</span>
                </div>
            </div>`;
    }).join('');

    container.innerHTML = `<div class="timeline-strip" id="timeline-strip">${html}</div>`;
}

// ── HERO: muro de portadas ────────────────────────────────────────────────
// Portadas de álbumes, películas y series mezcladas, en filas que se desplazan
// hacia la derecha sin fin. Solo decoración: baja opacidad y sin enlaces.
function renderHeroWall(items) {
    let wall = document.getElementById('hero-wall');
    if (!wall) {
        const hero = document.querySelector('.home-hero');
        if (!hero) return;
        hero.insertAdjacentHTML('afterbegin', '<div class="home-hero-wall" id="hero-wall" aria-hidden="true"></div>');
        wall = document.getElementById('hero-wall');
    }
    const covers = items.map(i => i.coverBase64).filter(Boolean);
    if (covers.length < 6) { wall.remove(); return; }

    // Barajar (Fisher-Yates) para que cada visita se vea distinta
    for (let i = covers.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [covers[i], covers[j]] = [covers[j], covers[i]];
    }
    const ROWS = 3, PER_ROW = 12;
    const pick = covers.slice(0, ROWS * PER_ROW);
    while (pick.length < ROWS * PER_ROW) pick.push(...covers.slice(0, ROWS * PER_ROW - pick.length));

    wall.innerHTML = Array.from({ length: ROWS }, (_, r) => {
        const row = pick.slice(r * PER_ROW, (r + 1) * PER_ROW);
        const tiles = row.map(src => `<img src="${src}" alt="" draggable="false">`).join('');
        // Dos copias seguidas: al llegar a la mitad, la animación vuelve al inicio sin salto
        return `<div class="hero-wall-row" style="--wall-speed:${70 + r * 18}s"><div class="hero-wall-track">${tiles}${tiles}</div></div>`;
    }).join('');
}

// Saludo de Inicio: "Hola, Marc" con tu nombre de Ajustes; si no hay, tu @usuario; si tampoco, "Hola".
// Antes ponía siempre "Bienvenido de nuevo", también a quien entraba por primera vez.
(async function greet() {
    const el = document.getElementById('home-greeting');
    if (!el) return;
    try {
        const conf = await getUserProfileFromDB();
        let who = (conf?.userName || '').trim();
        if (!who) {
            const pub = await getMyPublicProfile();
            who = pub?.username ? '@' + pub.username : '';
        }
        if (!who) return;   // se queda en "Hola"
        el.textContent = 'Hola, ';
        const name = document.createElement('span');
        name.textContent = who;
        el.appendChild(name);
    } catch { /* se queda en "Hola" */ }
})();
