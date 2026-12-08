// compare-artists.js - Comparativa entre dos artistas

let allAlbums = [];
let artistA   = null;
let artistB   = null;

async function initCompareArtists() {
    allAlbums = await getAllAlbumsFromDB();

    const params = new URLSearchParams(window.location.search);
    const preA   = params.get('a');
    const preB   = params.get('b');

    initSearchSide('a', preA);
    initSearchSide('b', preB);

    if (preA) selectArtist('a', preA);
    if (preB) selectArtist('b', preB);
}

// ── BÚSQUEDA ──────────────────────────────────────────────────────────────
function getArtistNames() {
    const names = new Set();
    allAlbums.forEach(a => {
        if (a.artist) names.add(a.artist);
        if (a.featuredArtists) a.featuredArtists.forEach(f => names.add(f));
    });
    return [...names].sort();
}

function initSearchSide(side, preValue) {
    const input    = document.getElementById(`artist-search-${side}`);
    const dropdown = document.getElementById(`artist-dropdown-${side}`);

    input.addEventListener('input',  () => renderArtistDropdown(side, input.value.toLowerCase().trim()));
    input.addEventListener('focus',  () => renderArtistDropdown(side, input.value.toLowerCase().trim()));
    document.addEventListener('click', (e) => {
        if (!document.getElementById(`artist-selector-${side}`).contains(e.target)) dropdown.classList.remove('open');
    });

    if (preValue) { input.value = preValue; }
}

function renderArtistDropdown(side, query) {
    const dropdown  = document.getElementById(`artist-dropdown-${side}`);
    const otherName = side === 'a' ? artistB : artistA;
    const names     = getArtistNames().filter(n => {
        if (otherName && n.toLowerCase() === otherName.toLowerCase()) return false;
        return !query || n.toLowerCase().includes(query);
    });

    if (names.length === 0) {
        dropdown.innerHTML = `<div class="dropdown-empty">No hay resultados</div>`;
        dropdown.classList.add('open');
        return;
    }

    dropdown.innerHTML = names.slice(0, 20).map(name => {
        const artistAlbums = allAlbums.filter(a => a.artist && a.artist.toLowerCase() === name.toLowerCase());
        const cover = artistAlbums.length > 0 ? (artistAlbums[0].coverBase64 || '') : '';
        const count = artistAlbums.length;
        return `
            <div class="dropdown-item" data-name="${esc(name)}">
                <img src="${cover}" alt="${esc(name)}" onerror="this.style.display='none'" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0;">
                <div class="dropdown-item-info">
                    <div class="dropdown-item-title">${esc(name)}</div>
                    <div class="dropdown-item-meta">${count} álbum${count !== 1 ? 'es' : ''}</div>
                </div>
            </div>`;
    }).join('');

    dropdown.querySelectorAll('.dropdown-item').forEach(item => {
        item.addEventListener('click', () => {
            selectArtist(side, item.dataset.name);
            dropdown.classList.remove('open');
        });
    });
    dropdown.classList.add('open');
}

function selectArtist(side, name) {
    const input = document.getElementById(`artist-search-${side}`);
    input.value = name;
    if (side === 'a') artistA = name;
    else              artistB = name;
    document.getElementById(`artist-dropdown-${side}`).classList.remove('open');
    tryRenderComparison();
}

// ── RENDER ────────────────────────────────────────────────────────────────
function tryRenderComparison() {
    if (!artistA || !artistB) return;
    if (artistA.toLowerCase() === artistB.toLowerCase()) {
        document.getElementById('compare-artists-results').innerHTML = `<div class="compare-empty"><p>Selecciona dos artistas distintos.</p></div>`;
        return;
    }
    renderArtistComparison(artistA, artistB);
}

function getArtistStats(name) {
    const ownAlbums  = allAlbums.filter(a => a.artist && a.artist.toLowerCase() === name.toLowerCase());
    const ratedAlbums = ownAlbums.filter(a => parseFloat(a.rating) > 0);
    const avgAlbum    = ratedAlbums.length > 0
        ? ratedAlbums.reduce((s, a) => s + parseFloat(a.rating), 0) / ratedAlbums.length
        : 0;

    const bestAlbum = [...ratedAlbums].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating))[0] || null;

    const allTracks = [];
    ownAlbums.forEach(album => {
        (album.tracks || []).forEach(t => {
            if (!t.isInterlude && parseFloat(t.rating) > 0) {
                allTracks.push({ ...t, albumTitle: album.title, albumCover: album.coverBase64 });
            }
        });
    });

    const avgTrack = allTracks.length > 0
        ? allTracks.reduce((s, t) => s + parseFloat(t.rating), 0) / allTracks.length
        : 0;
    const bestTrack = [...allTracks].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating))[0] || null;
    const perfects  = allTracks.filter(t => parseFloat(t.rating) === 10).length;
    const perfectPct = allTracks.length ? Math.round(perfects / allTracks.length * 100) : 0;   // justo aunque uno tenga más discos
    const genres    = new Set();
    ownAlbums.forEach(a => { if (a.genres) a.genres.forEach(g => genres.add(g)); });

    // Artista en colaboraciones (featured en otros álbumes)
    let featCount = 0;
    allAlbums.forEach(album => {
        if (album.artist && album.artist.toLowerCase() === name.toLowerCase()) return;
        (album.tracks || []).forEach(t => {
            if (t.artist) {
                const guests = t.artist.split(',').map(x => x.trim());
                if (guests.some(g => g.toLowerCase() === name.toLowerCase())) featCount++;
            }
        });
    });

    const worstAlbum = [...ratedAlbums].sort((a, b) => parseFloat(a.rating) - parseFloat(b.rating))[0] || null;

    return { ownAlbums, ratedAlbums, avgAlbum, bestAlbum, worstAlbum, allTracks, avgTrack, bestTrack, perfects, perfectPct, genres, featCount };
}

async function renderArtistComparison(nameA, nameB) {
    const sA = getArtistStats(nameA);
    const sB = getArtistStats(nameB);
    const results = document.getElementById('compare-artists-results');

    // Cargar fotos de perfil de los artistas
    const artistDataA = await getArtistFromDB(nameA);
    const artistDataB = await getArtistFromDB(nameB);
    sA._photo = artistDataA?.photo || '';
    sB._photo = artistDataB?.photo || '';

    let html = '';

    // Cabecera con nombre
    html += `<div class="compare-grid">
        ${artistHeaderHtml(nameA, sA)}
        ${artistHeaderHtml(nameB, sB)}
    </div>`;

    // Álbumes
    html += sectionTitle('Álbumes');
    html += `<div class="compare-row">
        ${statCell('Álbumes en total', sA.ownAlbums.length, sA.ownAlbums.length > sB.ownAlbums.length, 'more')}
        ${statCell('Álbumes en total', sB.ownAlbums.length, sB.ownAlbums.length > sA.ownAlbums.length, 'more')}
    </div>`;
    html += `<div class="compare-row" style="margin-top:12px;">
        ${statCell('Nota media álbumes', formatRating(sA.avgAlbum), parseFloat(sA.avgAlbum) > parseFloat(sB.avgAlbum))}
        ${statCell('Nota media álbumes', formatRating(sB.avgAlbum), parseFloat(sB.avgAlbum) > parseFloat(sA.avgAlbum))}
    </div>`;
    html += `<div class="compare-row" style="margin-top:12px;">
        ${bestAlbumCell(sA.bestAlbum, sB.bestAlbum)}
        ${bestAlbumCell(sB.bestAlbum, sA.bestAlbum)}
    </div>`;
    html += `<div class="compare-row" style="margin-top:12px;">
        ${worstAlbumCell(sA.worstAlbum, sB.worstAlbum)}
        ${worstAlbumCell(sB.worstAlbum, sA.worstAlbum)}
    </div>`;

    // Canciones
    html += sectionTitle('Canciones');
    html += `<div class="compare-row">
        ${statCell('Canciones puntuadas', sA.allTracks.length, sA.allTracks.length > sB.allTracks.length, 'more')}
        ${statCell('Canciones puntuadas', sB.allTracks.length, sB.allTracks.length > sA.allTracks.length, 'more')}
    </div>`;
    html += `<div class="compare-row" style="margin-top:12px;">
        ${statCell('Nota media canciones', formatRating(sA.avgTrack), parseFloat(sA.avgTrack) > parseFloat(sB.avgTrack))}
        ${statCell('Nota media canciones', formatRating(sB.avgTrack), parseFloat(sB.avgTrack) > parseFloat(sA.avgTrack))}
    </div>`;
    html += `<div class="compare-row" style="margin-top:12px;">
        ${statCell('Canciones perfectas (10)', `${sA.perfectPct}%`, sA.perfectPct > sB.perfectPct, 'best', `${sA.perfects} de ${sA.allTracks.length} canciones`)}
        ${statCell('Canciones perfectas (10)', `${sB.perfectPct}%`, sB.perfectPct > sA.perfectPct, 'best', `${sB.perfects} de ${sB.allTracks.length} canciones`)}
    </div>`;
    html += `<div class="compare-row" style="margin-top:12px;">
        ${bestTrackCell(sA.bestTrack, sB.bestTrack)}
        ${bestTrackCell(sB.bestTrack, sA.bestTrack)}
    </div>`;

    // Colaboraciones
    html += sectionTitle('Colaboraciones');
    html += `<div class="compare-row">
        ${statCell('Aparece como feat. en', sA.featCount, sA.featCount > sB.featCount, 'more')}
        ${statCell('Aparece como feat. en', sB.featCount, sB.featCount > sA.featCount, 'more')}
    </div>`;

    // Géneros
    const sharedGenres = [...sA.genres].filter(g => sB.genres.has(g));
    if (sA.genres.size > 0 || sB.genres.size > 0) {
        html += sectionTitle(`Géneros${sharedGenres.length > 0 ? ` · ${sharedGenres.length} en común` : ''}`);
        html += `<div class="compare-row">
            ${genreCellHtml([...sA.genres], sharedGenres)}
            ${genreCellHtml([...sB.genres], sharedGenres)}
        </div>`;
    }

    results.innerHTML = html;
}

// ── HELPERS ───────────────────────────────────────────────────────────────
function artistHeaderHtml(name, stats) {
    const photo = stats._photo || '';
    const initials = name.charAt(0).toUpperCase();
    const avatarHtml = photo
        ? `<img class="compare-cover" src="${photo}" alt="${esc(name)}" onerror="this.style.visibility='hidden'" loading="lazy" style="border-radius:50%; object-fit:cover;">`
        : `<div class="compare-cover" style="border-radius:50%; background:${getColorByRating(stats.avgAlbum)}; display:flex; align-items:center; justify-content:center; color:white; font-size:2.5rem; font-weight:900;">${initials}</div>`;
    return `
        <div class="compare-album-header">
            ${avatarHtml}
            <div class="compare-album-info">
                <div class="compare-album-title">${esc(name)}</div>
                <div class="compare-album-meta">${stats.ownAlbums.length} álbum${stats.ownAlbums.length !== 1 ? 'es' : ''} · ${stats.allTracks.length} canciones</div>
                ${stats.avgAlbum > 0 ? `<span class="compare-rating-badge" style="background:${getColorByRating(stats.avgAlbum)}">${formatRating(stats.avgAlbum)}</span>` : ''}
            </div>
        </div>`;
}

function sectionTitle(text) {
    return `<div class="compare-section-title">${esc(text)}</div>`;
}

// kind 'best': métricas de calidad (nota media, mejor álbum...) → "Mejor", en rojo.
// kind 'more': cantidades (álbumes, canciones, feats...) → "Más", en gris: tener más no es ser mejor.
// sub: línea pequeña bajo el valor ("12 de 40 canciones")
function statCell(label, value, isWinner, kind = 'best', sub = '') {
    const more = kind === 'more';
    return `
        <div class="compare-cell${isWinner ? (more ? ' more' : ' winner') : ''}">
            <span class="compare-winner-badge" style="visibility:${isWinner ? 'visible' : 'hidden'};"><span class="icon icon-caret-up" aria-hidden="true"></span> ${more ? 'Más' : 'Mejor'}</span>
            <div class="compare-stat-label">${label}</div>
            <div class="compare-stat-value accent">${value ?? '–'}</div>
            ${sub ? `<div class="compare-stat-sub">${sub}</div>` : ''}
        </div>`;
}

function bestAlbumCell(album, other) {
    const isWinner = album && other ? parseFloat(album.rating) > parseFloat(other.rating) : !!album;
    if (!album) return `<div class="compare-cell"><span class="compare-winner-badge" style="visibility:hidden;"><span class="icon icon-caret-up" aria-hidden="true"></span> Mejor</span><div class="compare-stat-label">Mejor álbum</div><div style="color:var(--text-muted);">Sin álbumes</div></div>`;
    const color = getColorByRating(album.rating);
    return `
        <div class="compare-cell${isWinner ? ' winner' : ''}">
            <span class="compare-winner-badge" style="visibility:${isWinner ? 'visible' : 'hidden'};"><span class="icon icon-caret-up" aria-hidden="true"></span> Mejor</span>
            <div class="compare-stat-label">Mejor álbum</div>
            <div class="compare-track-item" style="gap:10px;">
                <img src="${album.coverBase64 || ''}" alt="${esc(album.title)}" onerror="this.style.display='none'" loading="lazy"
                    style="width:40px;height:40px;border-radius:6px;object-fit:cover;flex-shrink:0;">
                <div class="compare-track-info">
                    <div class="compare-track-title">${esc(album.title)}</div>
                    <div style="font-size:0.78rem;color:var(--text-muted);">${album.year || ''}</div>
                </div>
                <span class="compare-track-badge" style="background:${color}">${formatRating(album.rating)}</span>
            </div>
        </div>`;
}

function worstAlbumCell(album, other) {
    // "Ganador" = el que tiene el peor álbum menos malo (nota más alta)
    const isWinner = album && other ? parseFloat(album.rating) > parseFloat(other.rating) : !!album;
    if (!album) return `<div class="compare-cell"><span class="compare-winner-badge" style="visibility:hidden;"><span class="icon icon-caret-up" aria-hidden="true"></span> Mejor</span><div class="compare-stat-label">Peor álbum</div><div style="color:var(--text-muted);">Sin álbumes</div></div>`;
    const color = getColorByRating(album.rating);
    return `
        <div class="compare-cell${isWinner ? ' winner' : ''}">
            <span class="compare-winner-badge" style="visibility:${isWinner ? 'visible' : 'hidden'};"><span class="icon icon-caret-up" aria-hidden="true"></span> Mejor</span>
            <div class="compare-stat-label">Peor álbum</div>
            <div class="compare-track-item" style="gap:10px;">
                <img src="${album.coverBase64 || ''}" alt="${esc(album.title)}" onerror="this.style.display='none'" loading="lazy"
                    style="width:40px;height:40px;border-radius:6px;object-fit:cover;flex-shrink:0;">
                <div class="compare-track-info">
                    <div class="compare-track-title">${esc(album.title)}</div>
                    <div style="font-size:0.78rem;color:var(--text-muted);">${album.year || ''}</div>
                </div>
                <span class="compare-track-badge" style="background:${color}">${formatRating(album.rating)}</span>
            </div>
        </div>`;
}

function bestTrackCell(track, other) {
    const isWinner = track && other ? parseFloat(track.rating) > parseFloat(other.rating) : !!track;
    if (!track) return `<div class="compare-cell"><span class="compare-winner-badge" style="visibility:hidden;"><span class="icon icon-caret-up" aria-hidden="true"></span> Mejor</span><div class="compare-stat-label">Mejor canción</div><div style="color:var(--text-muted);">Sin canciones</div></div>`;
    const color = getColorByRating(track.rating);
    return `
        <div class="compare-cell${isWinner ? ' winner' : ''}">
            <span class="compare-winner-badge" style="visibility:${isWinner ? 'visible' : 'hidden'};"><span class="icon icon-caret-up" aria-hidden="true"></span> Mejor</span>
            <div class="compare-stat-label">Mejor canción</div>
            <div class="compare-track-item">
                <div class="compare-track-info">
                    <div class="compare-track-title">${esc(track.title)}</div>
                    <div style="font-size:0.78rem;color:var(--text-muted);">${esc(track.albumTitle || '')}</div>
                </div>
                <span class="compare-track-badge" style="background:${color}">${formatRating(parseFloat(track.rating))}</span>
            </div>
        </div>`;
}

function genreCellHtml(genres, shared) {
    if (genres.length === 0) return `<div class="compare-cell"><div class="compare-stat-label">Géneros</div><div style="color:var(--text-muted);">Sin géneros</div></div>`;
    return `
        <div class="compare-cell">
            <div class="compare-stat-label">Géneros</div>
            <div class="compare-genres">
                ${genres.map(g => `<span class="compare-genre-tag${shared.includes(g) ? ' shared' : ''}">${esc(g)}</span>`).join('')}
            </div>
        </div>`;
}

initCompareArtists();
