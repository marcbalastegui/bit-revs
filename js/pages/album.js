// album.js - Gestión detallada del álbum, canciones, reviews y créditos

let currentAlbum = null;
let editingTrackIndex = null;
let reviewBlocks  = [];
let reviewTarget  = null;
let creditsTarget = null;
let creditsEditMode = false; // false = vista lectura, true = edición
let trackSortMode = 'default'; // 'default' | 'desc' | 'asc' | 'plays'
// Puntuar en fila: la nota de cada canción es un campo; Enter guarda y baja (ver "PUNTUAR EN FILA")
let quickRate = false;

// ── CUÁNDO LO ESCUCHAS (stats.fm: escuchas por hora y por día) ─────────────
// Se pide una vez al abrir el álbum y se guarda aquí, porque la página se repinta al editar.
const albumWhen = { state: 'idle', html: '' };

async function loadAlbumWhen() {
    if (albumWhen.state !== 'idle' || !currentAlbum || BR_VIEW_UID || !setting('statsfm.user', '') || !window.brStatsfm) return;
    albumWhen.state = 'loading';
    try {
        const sync = await window.brStatsfm.load();
        const ids = (await sync.period.albumIds(null, [currentAlbum]))[currentAlbum.id];
        if (ids) {
            const [d, base] = await Promise.all([sync.period.albumDates(ids, null), sync.period.dates(null)]);
            const phrase = sync.when.albumPhrase(d, base);
            if (phrase) albumWhen.html = `
                <div class="tracklist-section album-when" style="margin-top:32px;">
                    <h2>Cuándo lo escuchas</h2>
                    <p class="when-phrase">${phrase}</p>
                    ${sync.when.chartsHtml(d)}
                    <p class="when-source">${d.count.toLocaleString('es-ES')} escuchas según stats.fm</p>
                </div>`;
        }
    } catch (err) {
        console.warn('stats.fm (cuándo lo escuchas):', err);
    }
    albumWhen.state = 'done';
    const slot = document.getElementById('album-when-slot');
    if (slot) slot.innerHTML = albumWhen.html;
}
// En un navegador nuevo los ajustes llegan después: si aparece el usuario de stats.fm, se carga
document.addEventListener('br-settings-changed', () => { if (currentAlbum) loadAlbumWhen(); });

function getDisplayTracks() {
    const indexed = (currentAlbum.tracks || []).map((track, realIndex) => ({ track, realIndex }));
    if (trackSortMode === 'desc') {
        return [...indexed].sort((a, b) => {
            if (a.track.isInterlude && b.track.isInterlude) return 0;
            if (a.track.isInterlude) return 1;
            if (b.track.isInterlude) return -1;
            const rDiff = parseFloat(b.track.rating || 0) - parseFloat(a.track.rating || 0);
            if (rDiff !== 0) return rDiff;
            return (b.track.favorite ? 1 : 0) - (a.track.favorite ? 1 : 0);
        });
    }
    if (trackSortMode === 'asc') {
        return [...indexed].sort((a, b) => {
            if (a.track.isInterlude && b.track.isInterlude) return 0;
            if (a.track.isInterlude) return 1;
            if (b.track.isInterlude) return -1;
            return parseFloat(a.track.rating || 0) - parseFloat(b.track.rating || 0);
        });
    }
    if (trackSortMode === 'plays') {
        // Más escuchadas primero; sin escuchas (o interludios) al final, por nota
        const plays = t => (t.isInterlude ? 0 : trackPlayStats(currentAlbum, t)?.plays || 0);
        return [...indexed].sort((a, b) =>
            plays(b.track) - plays(a.track)
            || parseFloat(b.track.rating || 0) - parseFloat(a.track.rating || 0));
    }
    return indexed;
}

async function loadAlbumDetails() {
    const params  = new URLSearchParams(window.location.search);
    const albumId = params.get('id');
    // album.html?id=…&u=usuario → el álbum de otra persona, en solo lectura
    const view = await brViewAs();
    if (view?.blocked) {
        document.getElementById('album-detail-container').innerHTML = viewBlockedHtml(view);
        return;
    }
    currentAlbum = albumId ? await getAlbumByIdFromDB(albumId) : null;
    if (!currentAlbum) {
        brRenderNotFound(document.getElementById('album-detail-container'),
            'No se ha encontrado este álbum', 'music.html', 'Volver a Música');
        return;
    }
    if (!currentAlbum.tracks) currentAlbum.tracks = [];
    if (view) document.title = `BitRevs - ${currentAlbum.title} · @${view.profile.username}`;

    renderAlbumContent();
    initReviewModal();
    initCreditsModal();
    // Recién creado desde "Nueva review" con la lista pegada: directo a puntuar
    if (params.get('puntuar') === '1' && !BR_VIEW_UID && currentAlbum.tracks.length) {
        history.replaceState(null, '', `album.html?id=${encodeURIComponent(albumId)}`);
        startQuickRate();
    }
}

// ── PUNTUAR EN FILA ───────────────────────────────────────────────────────
// Cada nota es un campo: Enter (o "Siguiente" en el móvil) guarda y baja, ↑/↓ se mueven, "i" marca
// interludio, Esc termina. Cada canción se guarda al salir de su campo, así que nunca se pierde lo escrito.
// Los guardados van en cola, uno detrás de otro: escribir rápido no los cruza.
let qrSaveChain = Promise.resolve();
// Lo puntuado en esta sesión (índice → cambios). Se vuelve a aplicar antes de cada guardado: al acabar un
// guardado, saveItemToDB cambia las canciones por la versión fusionada, y una nota escrita mientras ese
// guardado iba de camino se perdería.
const qrEdits = new Map();
function startQuickRate() {
    quickRate = true;
    trackSortMode = 'default';   // en orden del disco, que es como se escucha
    renderAlbumContent();
    const first = [...document.querySelectorAll('.qr-input')].find(i => i.value === '' && i.placeholder !== 'int.')
               || document.querySelector('.qr-input');
    first?.focus();
    first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
async function stopQuickRate() {
    quickRate = false;
    await qrSaveChain;
    qrEdits.clear();
    renderAlbumContent();
    document.getElementById('btn-quick-rate')?.focus();
}
function qrCommit(input) {
    const i = parseInt(input.dataset.index);
    const track = currentAlbum.tracks[i];
    if (!track) return true;
    const raw = input.value.replace(',', '.').trim();
    let next;
    if (raw === '') next = { rating: '' };
    else {
        const n = parseFloat(raw);
        if (isNaN(n) || n < 0 || n > 10 || !/^\d+(\.\d+)?$/.test(raw)) {
            input.classList.add('qr-bad');
            input.setAttribute('aria-invalid', 'true');
            return false;
        }
        next = { rating: n.toFixed(1), isInterlude: false };
    }
    input.classList.remove('qr-bad');
    input.removeAttribute('aria-invalid');
    if (next.rating !== '') input.value = formatRating(next.rating);   // "8,5" → "8.5", como en el resto de la web
    if (track.isInterlude && raw === '') return true;   // interludio sin tocar
    if (String(track.rating ?? '') === String(next.rating) && !track.isInterlude === !next.isInterlude) return true;
    Object.assign(track, next);
    qrEdits.set(parseInt(input.dataset.index), { ...next, isInterlude: false });
    qrPaint(input, track);
    qrQueueSave();
    return true;
}
function qrSetInterlude(input) {
    const track = currentAlbum.tracks[parseInt(input.dataset.index)];
    if (!track) return;
    track.isInterlude = true;
    track.rating = '';
    qrEdits.set(parseInt(input.dataset.index), { isInterlude: true, rating: '' });
    input.value = '';
    input.placeholder = 'int.';
    qrPaint(input, track);
    qrQueueSave();
}
// Pinta el campo con el color de su nota y actualiza la nota grande del álbum, sin redibujar la lista
function qrPaint(input, track) {
    const has = !track.isInterlude && String(track.rating) !== '';
    input.style.backgroundColor = has ? getColorByRating(track.rating) : '';
    input.style.color = has ? ratingInk(getColorByRating(track.rating)) : '';
    input.classList.toggle('qr-filled', has);
    const row = input.closest('.track-item');
    row?.querySelector('.track-interlude-tag')?.remove();
    if (track.isInterlude) row?.querySelector('h4')?.insertAdjacentHTML('beforeend', ' <span class="track-interlude-tag">Interludio</span>');
    recalculateAlbumRating(false);
    const big = document.querySelector('.rating-big');
    if (big) {
        big.textContent = formatRating(currentAlbum.rating);
        big.style.backgroundColor = getColorByRating(currentAlbum.rating);
    }
}
function qrQueueSave() {
    qrSaveChain = qrSaveChain.then(() => {
        qrEdits.forEach((v, i) => { if (currentAlbum.tracks[i]) Object.assign(currentAlbum.tracks[i], v); });
        recalculateAlbumRating(false);
        return saveAlbumToDB(currentAlbum);
    }).catch(async err => {
        console.error('Error al guardar la nota:', err);
        await brAlert(`No se ha podido guardar la nota: ${err.message || err}`, 'Error al guardar');
    });
}
function bindQuickRate() {
    const inputs = [...document.querySelectorAll('.qr-input')];
    inputs.forEach((input, k) => {
        if (!input.classList.contains('qr-filled') && input.value !== '') qrPaint(input, currentAlbum.tracks[parseInt(input.dataset.index)]);
        input.addEventListener('focus', () => { input.select(); input.closest('.track-item')?.classList.add('qr-current'); });
        input.addEventListener('blur', () => { input.closest('.track-item')?.classList.remove('qr-current'); qrCommit(input); });
        input.addEventListener('input', () => input.classList.remove('qr-bad'));
        input.addEventListener('keydown', e => {
            const go = d => { const t = inputs[k + d]; if (t) { t.focus(); t.scrollIntoView({ block: 'nearest' }); } };
            if (e.key === 'Enter') {
                e.preventDefault();
                if (!qrCommit(input)) return;
                if (inputs[k + 1]) go(1); else stopQuickRate();   // última: se acabó
            } else if (e.key === 'ArrowDown') { e.preventDefault(); go(1); }
            else if (e.key === 'ArrowUp')     { e.preventDefault(); go(-1); }
            else if (e.key === 'i' || e.key === 'I') { e.preventDefault(); qrSetInterlude(input); go(1); }
            else if (e.key === 'Escape') {
                e.preventDefault(); e.stopPropagation();
                if (qrCommit(input)) stopQuickRate();
            }
        });
    });
}

// ── MEDIA ─────────────────────────────────────────────────────────────────
// La nota sale de las canciones + factores personalizados, según Ajustes (computeAlbumRating en db.js)
function recalculateAlbumRating(recordHistory = false, trackChange = null) {
    const prevRating = parseFloat(currentAlbum.rating) || 0;
    if (!currentAlbum?.tracks?.length) { currentAlbum.rating = 0; return; }
    const newRating = computeAlbumRating(currentAlbum);
    // Solo registrar si hubo un cambio real en una canción ya puntuada (trackChange lo garantiza)
    if (recordHistory && trackChange) {
        if (!currentAlbum.ratingHistory) currentAlbum.ratingHistory = [];
        currentAlbum.ratingHistory.push({
            date: new Date().toISOString(),
            from: prevRating,
            to: newRating,
            trackChange  // { title, fromRating, toRating } o null
        });
    }
    currentAlbum.rating = newRating;
}

// ── REPRODUCCIONES (stats.fm si está sincronizado; si no, el historial de Spotify) ──
function albumSpotifyStatsHtml() {
    const st = albumPlayStats(currentAlbum);
    if (!st || !st.plays) return '';
    const parts = [
        `<strong>${Number(st.plays).toLocaleString('es-ES')}</strong> escuchas`,
        `${formatPlayTime(st.msPlayed)} escuchadas`,
    ];
    if (st.firstPlayed) parts.push(`primera vez ${formatShortDate(st.firstPlayed)}`);
    if (st.lastPlayed)  parts.push(`última ${formatShortDate(st.lastPlayed)}`);
    return `<div class="album-spotify-stats" title="Según ${playSourceLabel(st)}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M7.5 10.3c3-1 6.2-1 9.2.2"/><path d="M8 13.4c2.5-.8 5-.8 7.4.1"/><path d="M8.6 16.3c1.8-.5 3.6-.5 5.3.1"/></svg>
        <span>${parts.join(' · ')}</span>
    </div>${albumRatedAfterHtml(st)}`;
}

// Cuántas veces lo habías escuchado cuando lo puntuaste (reproducciones antes de la fecha
// de puntuación ÷ canciones del álbum). Avisa si lo puntuaste casi sin escucharlo.
function albumRatedAfterHtml(st) {
    if (st.playsBeforeReview === undefined || st.playsBeforeReview === null || !currentAlbum.reviewDate) return '';
    const n = st.playsBeforeReview;
    const songs = Math.max(1, (currentAlbum.tracks || []).filter(t => !t.isInterlude).length);
    const listens = n / songs;
    const repr = `${n.toLocaleString('es-ES')} escucha${n === 1 ? '' : 's'}`;
    let text, warn = false;
    if (n === 0)          { text = 'Lo puntuaste antes de escucharlo en Spotify'; warn = true; }
    else if (listens < 1) { text = `Lo puntuaste sin llegar a una escucha completa (${repr}). ¿Le das otra vuelta?`; warn = true; }
    else {
        const k = Math.round(listens);
        text = `Lo puntuaste tras unas ${k} escucha${k !== 1 ? 's' : ''} completa${k !== 1 ? 's' : ''} (${repr})`;
    }
    return `<div class="album-rated-after${warn ? ' warn' : ''}">${esc(text)}</div>`;
}

// La canción que más escuchas, si tiene una nota por debajo de la media del álbum
function underratedTrackIndex() {
    const tracks = currentAlbum.tracks || [];
    const rated = tracks.filter(t => !t.isInterlude && !isNaN(parseFloat(t.rating)));
    if (rated.length < 3) return -1;
    const avg = rated.reduce((s, t) => s + parseFloat(t.rating), 0) / rated.length;
    let best = -1;
    const plays = t => trackPlayStats(currentAlbum, t)?.plays || 0;
    tracks.forEach((t, i) => {
        if (t.isInterlude || !(plays(t) >= 5) || isNaN(parseFloat(t.rating))) return;
        if (best < 0 || plays(t) > plays(tracks[best])) best = i;
    });
    return best >= 0 && parseFloat(tracks[best].rating) < avg - 0.2 ? best : -1;
}

// Pastilla "▶ 123" junto a la nota: reproducciones de la canción (stats.fm si está sincronizado; si no, el historial)
function trackPlaysHtml(track) {
    const tp = trackPlayStats(currentAlbum, track);
    if (!tp) return '';
    const src = currentAlbum.statsfm?.plays > 0 ? 'stats.fm' : 'Spotify';
    const n = Number(tp.plays).toLocaleString('es-ES');
    const tip = `${n} ${tp.plays === 1 ? 'escucha' : 'escuchas'}${tp.msPlayed ? ` · ${formatPlayTime(tp.msPlayed)}` : ''} según ${src}`;
    return `<span class="track-plays" title="${tip}" aria-label="${tip}"><span class="icon icon-play" aria-hidden="true"></span>${n}</span>`;
}

// ── FACTORES PERSONALIZADOS (Ajustes → Nota del álbum) ───────────────────
// album.factors = { [idFactor]: nota 0-10 | null (activado en este álbum pero sin nota) }
function albumFactorsHtml() {
    const factors = setting('albumRating.factors', []) || [];
    const replayOn = setting('albumRating.replay.enabled', false) && typeof albumPlayStats(currentAlbum)?.replayScore === 'number';
    if ((factors.length === 0 && !replayOn) || !currentAlbum.tracks?.length) return '';
    const values  = currentAlbum.factors || {};
    const details = albumRatingDetails(currentAlbum);

    const active   = factors.filter(f => f.scope !== 'selected' || Object.prototype.hasOwnProperty.call(values, f.id));
    const inactive = factors.filter(f => f.scope === 'selected' && !Object.prototype.hasOwnProperty.call(values, f.id));

    const inputs = active.map(f => {
        const v = values[f.id];
        const removable = f.scope === 'selected'
            ? `<button type="button" class="album-factor-remove br-edit" onclick="removeAlbumFactor('${f.id}')" title="Quitar de este álbum" aria-label="Quitar ${esc(f.name)} de este álbum"><span class="icon icon-x" aria-hidden="true"></span></button>` : '';
        return `
            <label class="album-factor">
                <span class="album-factor-name">${esc(f.name)} <small>${f.weight}%</small></span>
                <input type="number" min="0" max="10" step="0.1" inputmode="decimal" placeholder="—"
                    value="${v === null || v === undefined ? '' : esc(v)}" onchange="setAlbumFactor('${f.id}', this.value)"${BR_VIEW_UID ? ' disabled' : ''}>
                ${removable}
            </label>`;
    }).join('');
    const addButtons = inactive.map(f =>
        `<button type="button" class="album-factor-add br-edit" onclick="enableAlbumFactor('${f.id}')">+ ${esc(f.name)}</button>`).join('');

    const summary = details.factors.length
        ? `Canciones ${formatRating(details.base)} · ` + details.factors.map(f => `${esc(f.name)} ${formatRating(f.value)} (${f.weight}%)`).join(' · ') +
          ` → <strong>${formatRating(details.final)}</strong>`
        : `Solo cuentan las canciones (${formatRating(details.base)}). Puntúa un factor para que cuente.`;

    return `
        <div class="album-factors">
            <div class="album-factors-summary">${summary}</div>
            <div class="album-factors-inputs">${inputs}${addButtons}</div>
        </div>`;
}

async function saveFactorChange() {
    recalculateAlbumRating();
    try {
        await saveAlbumToDB(currentAlbum);
    } catch (err) {
        await brAlert(`No se pudo guardar: ${err.message || err}`, 'Error al guardar');
    }
    renderAlbumContent();
}

window.setAlbumFactor = async function(id, raw) {
    if (!currentAlbum.factors) currentAlbum.factors = {};
    const v = String(raw).replace(',', '.').trim();
    const n = parseFloat(v);
    currentAlbum.factors[id] = v === '' || isNaN(n) ? null : Math.max(0, Math.min(10, n));
    // En factores "todos los álbumes", vaciar el valor es lo mismo que no tenerlo
    const f = (setting('albumRating.factors', []) || []).find(x => x.id === id);
    if (currentAlbum.factors[id] === null && f && f.scope !== 'selected') delete currentAlbum.factors[id];
    await saveFactorChange();
};

window.enableAlbumFactor = async function(id) {
    if (!currentAlbum.factors) currentAlbum.factors = {};
    currentAlbum.factors[id] = null;
    await saveFactorChange();
    document.querySelector(`.album-factor input[onchange*="'${id}'"]`)?.focus();
};

window.removeAlbumFactor = async function(id) {
    if (currentAlbum.factors) delete currentAlbum.factors[id];
    await saveFactorChange();
};

// ── FAVORITOS ─────────────────────────────────────────────────────────────
window.toggleAlbumFavorite = async function() {
    currentAlbum.favorite = !currentAlbum.favorite;
    await saveAlbumToDB(currentAlbum);
    const btn = document.getElementById('btn-album-favorite');
    if (btn) btn.classList.toggle('active', currentAlbum.favorite);
}

// ── BORRAR / EDITAR TRACK ─────────────────────────────────────────────────
window.deleteTrack = async function(index) {
    if (await brConfirm("Se borrará con su nota y su review. No hay vuelta atrás.", "¿Borrar canción?")) {
        currentAlbum.tracks.splice(index, 1);
        recalculateAlbumRating();
        try {
            await saveAlbumToDB(currentAlbum);
            renderAlbumContent();
        } catch (err) {
            console.error('Error al borrar canción:', err);
            await brAlert(`No se pudo guardar: ${err.message || err}`, "Error al guardar");
        }
    }
}

window.editTrack = function(index) {
    editingTrackIndex = index;
    const track = currentAlbum.tracks[index];
    const ratingInput = document.getElementById('track-rating');
    document.getElementById('track-title').value   = track.title || "";
    document.getElementById('track-artist').value  = track.artist || "";
    document.getElementById('track-interlude').checked = !!track.isInterlude;
    // rating: usar String() explícito para no perder el "0"
    ratingInput.value = (track.rating != null && track.rating !== '') ? String(track.rating) : "";
    const isInt = !!track.isInterlude;
    document.getElementById('rating-container').style.display = isInt ? 'none' : 'block';
    if (isInt) ratingInput.removeAttribute('required');
    else       ratingInput.setAttribute('required', 'true');
    const modalTitle = document.querySelector('#modal-track h2');
    if (modalTitle) modalTitle.textContent = "Editar canción";
    document.getElementById('modal-track').classList.remove('hidden');
}

// ── DRAG & DROP ───────────────────────────────────────────────────────────
let dragSrcIndex = null;

function addDragListeners(item, index) {
    item.setAttribute('draggable', 'true');
    item.addEventListener('dragstart', (e) => { dragSrcIndex = index; item.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
    item.addEventListener('dragend',   () => { item.classList.remove('dragging'); document.querySelectorAll('.track-item').forEach(el => el.classList.remove('drag-over')); });
    item.addEventListener('dragover',  (e) => { e.preventDefault(); document.querySelectorAll('.track-item').forEach(el => el.classList.remove('drag-over')); item.classList.add('drag-over'); });
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', async (e) => {
        e.preventDefault(); item.classList.remove('drag-over');
        if (dragSrcIndex === null || dragSrcIndex === index) return;
        const moved = currentAlbum.tracks.splice(dragSrcIndex, 1)[0];
        currentAlbum.tracks.splice(index, 0, moved);
        dragSrcIndex = null;
        try {
            await saveAlbumToDB(currentAlbum);
            renderAlbumContent();
        } catch (err) {
            console.error('Error al reordenar canciones:', err);
            await brAlert(`No se pudo guardar: ${err.message || err}`, "Error al guardar");
        }
    });
}

// ── MENÚ ⋯ DE CANCIÓN ─────────────────────────────────────────────────────
// En pantallas táctiles no hay hover que enseñe los botones de cada fila, y el
// arrastre de HTML5 no funciona con el dedo: todo eso vive aquí, en una hoja
// que sube desde abajo (style.css: .track-menu).
function openTrackMenu(realIndex, opener) {
    closeTrackMenu();
    const track = currentAlbum?.tracks?.[realIndex];
    if (!track) return;
    const own       = !BR_VIEW_UID;
    const hasReview = !!(track.review && track.review.length > 0);
    const canMove   = own && trackSortMode === 'default';
    const last      = currentAlbum.tracks.length - 1;
    const isPerfect = !track.isInterlude && parseFloat(track.rating) >= 9.99;
    const ic = (name) => `<span class="icon icon-${name}" aria-hidden="true"></span>`;

    const items = [];
    if (hasReview || own) items.push(['review', hasReview ? 'Ver review' : 'Escribir review', reviewPenSVG(false)]);
    items.push(['credits', 'Créditos', creditsSVG(false)]);
    if (own) {
        if (isPerfect) items.push(['fav', track.favorite ? 'Quitar de favoritas' : 'Marcar como favorita', ic(track.favorite ? 'star-filled' : 'star')]);
        items.push(['edit', 'Editar', ic('pencil')]);
        if (canMove && realIndex > 0)    items.push(['up',   'Subir',  ic('arrow-up')]);
        if (canMove && realIndex < last) items.push(['down', 'Bajar',  ic('arrow-down')]);
        items.push(['delete', 'Borrar', ic('x')]);
    }

    const backdrop = document.createElement('div');
    backdrop.id = 'track-menu-backdrop';
    backdrop.className = 'track-menu-backdrop';
    backdrop.innerHTML = `
        <div class="track-menu" role="menu" aria-label="Opciones de ${esc(track.title)}">
            <p class="track-menu-title" aria-hidden="true">${esc(track.title)}</p>
            ${items.map(([act, label, icon]) => `<button type="button" role="menuitem" class="track-menu-item${act === 'delete' ? ' danger' : ''}" data-act="${act}">${icon}<span>${label}</span></button>`).join('')}
        </div>`;
    document.body.appendChild(backdrop);
    opener?.setAttribute('aria-expanded', 'true');
    backdrop._opener = opener;

    const buttons = [...backdrop.querySelectorAll('.track-menu-item')];
    buttons[0]?.focus();
    backdrop.addEventListener('click', (e) => {
        const btn = e.target.closest('.track-menu-item');
        if (!btn) { if (e.target === backdrop) closeTrackMenu(); return; }
        const act = btn.dataset.act;
        closeTrackMenu(act !== 'review' && act !== 'credits' && act !== 'edit');
        if (act === 'review')  openReview('track', realIndex);
        if (act === 'credits') openCredits('track', realIndex);
        if (act === 'fav')     toggleTrackFavorite(realIndex);
        if (act === 'edit')    editTrack(realIndex);
        if (act === 'up')      moveTrack(realIndex, -1);
        if (act === 'down')    moveTrack(realIndex, +1);
        if (act === 'delete')  deleteTrack(realIndex);
    });
    backdrop.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); closeTrackMenu(); return; }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Tab') return;
        e.preventDefault();   // el foco no sale de la hoja mientras está abierta
        const i = buttons.indexOf(document.activeElement);
        const step = (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) ? -1 : 1;
        buttons[(i + step + buttons.length) % buttons.length]?.focus();
    });
}

function closeTrackMenu(restoreFocus = true) {
    const backdrop = document.getElementById('track-menu-backdrop');
    if (!backdrop) return;
    const opener = backdrop._opener;
    backdrop.remove();
    opener?.setAttribute('aria-expanded', 'false');
    if (restoreFocus && opener?.isConnected) opener.focus();
}

// Subir / Bajar desde el menú ⋯ (lo mismo que arrastrar, pero con el dedo)
async function moveTrack(realIndex, dir) {
    const tracks = currentAlbum.tracks;
    const to = realIndex + dir;
    if (to < 0 || to >= tracks.length) return;
    [tracks[realIndex], tracks[to]] = [tracks[to], tracks[realIndex]];
    try {
        await saveAlbumToDB(currentAlbum);
        renderAlbumContent();
        document.querySelector(`.track-item[data-index="${to}"] .track-more-btn`)?.focus();
    } catch (err) {
        [tracks[realIndex], tracks[to]] = [tracks[to], tracks[realIndex]];
        console.error('Error al reordenar canciones:', err);
        await brAlert(`No se ha podido guardar el nuevo orden: ${err.message || err}`, "Error al guardar");
    }
}

// ── SVG HELPERS ───────────────────────────────────────────────────────────
function heartSVG() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
}

function starSVG(active) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${active ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
}

async function toggleTrackFavorite(realIndex) {
    const track = currentAlbum.tracks[realIndex];
    if (!track || parseFloat(track.rating) < 9.99) return;
    track.favorite = !track.favorite;
    await saveAlbumToDB(currentAlbum);
    renderAlbumContent();
}

function reviewPenSVG(active) {
    const color = active ? 'var(--accent-red)' : 'currentColor';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
}

function creditsSVG(active) {
    const color = active ? 'var(--accent-red)' : 'currentColor';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M6 20v-2a6 6 0 0 1 12 0v2"/></svg>`;
}

function buildTrackArtistDisplay(track) {
    const artistLink = (name) => BR_VIEW_UID ? `<span style="color:var(--text-muted);font-weight:500;">${esc(name)}</span>` :
        `<a href="artist.html?name=${encodeURIComponent(name)}" style="color:var(--text-muted);text-decoration:none;font-weight:500;transition:color 0.2s;" onmouseover="this.style.color='var(--accent-red)'" onmouseout="this.style.color='var(--text-muted)'">${esc(name)}</a>`;

    if (!track.artist || track.artist.trim() === '') return artistLink(currentAlbum.artist);

    const guests = track.artist.split(',').map(a => a.trim())
        .filter(a => a !== '' && a.toLowerCase() !== currentAlbum.artist.toLowerCase());

    if (guests.length === 0) return artistLink(currentAlbum.artist);

    return `${artistLink(currentAlbum.artist)} ft. ${guests.map(artistLink).join(', ')}`;
}

// ── RENDER PRINCIPAL ──────────────────────────────────────────────────────
function renderAlbumContent() {
    const container  = document.getElementById('album-detail-container');
    const badgeColor = getColorByRating(currentAlbum.rating);
    const typeText   = currentAlbum.type || 'Álbum';
    const isFav      = currentAlbum.favorite || false;
    const albumHasReview  = currentAlbum.review  && currentAlbum.review.length > 0;
    const albumHasCredits = currentAlbum.credits && (currentAlbum.credits.produced || currentAlbum.credits.written);

    const isSorted = trackSortMode !== 'default';
    // "Más escuchadas" solo si hay escuchas (historial de Spotify o stats.fm)
    const hasTrackPlays = (currentAlbum.tracks || []).some(t => !t.isInterlude && trackPlayStats(currentAlbum, t)?.plays > 0);
    const underrated = underratedTrackIndex();
    let tracksHtml = '';
    getDisplayTracks().forEach(({ track, realIndex }) => {
        const trackColor     = track.isInterlude ? '#4D4D4D' : getColorByRating(track.rating);
        const displayRating  = track.isInterlude ? 'INTERLUDE' : formatRating(track.rating);
        const badgeClass     = track.isInterlude ? 'rating-badge album-tag' : 'rating-badge';
        const trackHasReview = track.review && track.review.length > 0;
        const artistDisplay  = buildTrackArtistDisplay(track);
        const dragHandle     = BR_VIEW_UID ? '' : isSorted
            ? `<span class="drag-handle" style="opacity:0.2;cursor:default;" title="Desactiva el orden por nota para reordenar"><span class="icon icon-grip" aria-hidden="true"></span></span>`
            : `<span class="drag-handle" title="Arrastra para reordenar"><span class="icon icon-grip" aria-hidden="true"></span></span>`;
        const isPerfect   = !track.isInterlude && parseFloat(track.rating) >= 9.99;
        const favBtnHtml  = isPerfect && BR_VIEW_UID ? (track.favorite ? favStarHtml(true) : '')
            : isPerfect
            ? `<button class="track-fav-btn${track.favorite ? ' active' : ''}" onclick="toggleTrackFavorite(${realIndex})" title="${track.favorite ? 'Quitar de favoritos' : 'Marcar como favorito'}">${starSVG(!!track.favorite)}</button>`
            : '';

        tracksHtml += `
            <div class="track-item" data-index="${realIndex}">
                ${dragHandle}
                <div class="track-info">
                    <h4>${esc(track.title)}${track.isInterlude ? ' <span class="track-interlude-tag">Interludio</span>' : ''}</h4>
                    <p>${artistDisplay}</p>
                    ${realIndex === underrated && !BR_VIEW_UID ? `<button type="button" class="track-underrated" onclick="editTrack(${realIndex})" title="Es la que más escuchas del álbum, pero está por debajo de la media">Tu más escuchada · ¿le subes la nota?</button>` : ''}
                </div>
                <div class="track-actions">
                    <button class="track-review-btn${trackHasReview ? ' has-review' : ' br-edit'}" onclick="openReview('track', ${realIndex})" title="${trackHasReview ? 'Ver review' : 'Escribir review'}">${reviewPenSVG(trackHasReview)}</button>
                    <button class="track-credits-btn track-review-btn" onclick="openCredits('track', ${realIndex})" title="Créditos">${creditsSVG(false)}</button>
                    <button class="track-btn edit br-edit"   onclick="editTrack(${realIndex})"   title="Editar" aria-label="Editar"><span class="icon icon-pencil" aria-hidden="true"></span></button>
                    <button class="track-btn delete br-edit" onclick="deleteTrack(${realIndex})" title="Borrar" aria-label="Borrar"><span class="icon icon-x" aria-hidden="true"></span></button>
                </div>
                ${trackPlaysHtml(track)}
                <span class="track-fav-slot">${favBtnHtml}</span>
                ${quickRate
                    ? `<input type="text" class="qr-input" data-index="${realIndex}" inputmode="decimal" enterkeyhint="next" autocomplete="off"
                              aria-label="Nota de ${esc(track.title)}" placeholder="${track.isInterlude ? 'int.' : '—'}"
                              value="${track.isInterlude ? '' : (parseFloat(track.rating) >= 0 && String(track.rating) !== '' ? formatRating(track.rating) : '')}">`
                    : track.isInterlude
                    ? '<span class="track-rating-spacer" aria-hidden="true"></span>'   // sin nota: el hueco mantiene la columna alineada
                    : `<span class="${badgeClass}" style="background-color: ${trackColor}; font-size: 1rem">${displayRating}</span>`}
                <button type="button" class="track-more-btn" onclick="openTrackMenu(${realIndex}, this)" aria-haspopup="menu" aria-label="Opciones de ${esc(track.title)}"><span class="icon icon-dots" aria-hidden="true"></span></button>
            </div>
        `;
    });

    let displayAlbumRating = "-";
    if (currentAlbum.tracks.length > 0) displayAlbumRating = formatRating(currentAlbum.rating);

    container.innerHTML = `${viewingBarHtml()}
        <div class="album-header-banner">
            <img src="${currentAlbum.coverBase64}" alt="${esc(currentAlbum.title)}" class="detail-cover" onclick="openCoverZoom()" style="cursor:zoom-in;" title="Ver portada">
            <div class="detail-info">
                <span class="detail-type">${typeText}${parseInt(currentAlbum.year) > 0 ? ` • ${currentAlbum.year}` : ''}</span>
                <h1 class="detail-title">${esc(currentAlbum.title)}</h1>
                <h2 class="detail-artist">
                    ${`<a href="artist.html?name=${encodeURIComponent(currentAlbum.artist)}"
                       style="color:inherit; text-decoration:none; transition:color 0.2s;"
                       onmouseover="this.style.color='var(--accent-red)'"
                       onmouseout="this.style.color='inherit'">${esc(currentAlbum.artist)}</a>`}
                </h2>
                <div style="display:flex; align-items:center; gap:12px; margin-top:auto; flex-wrap:wrap;">
                    <div class="rating-big" style="background-color: ${badgeColor};">${displayAlbumRating}</div>
                    ${BR_VIEW_UID ? '' : `<button id="btn-album-favorite" class="album-fav-btn${isFav ? ' active' : ''}" onclick="toggleAlbumFavorite()" aria-pressed="${isFav}" title="${isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}" aria-label="Favorito">${heartSVG()}</button>`}
                    <button class="album-review-btn${albumHasReview ? ' has-review' : ' br-edit'}" onclick="openReview('album')">
                        ${reviewPenSVG(albumHasReview)} ${albumHasReview ? 'Ver review' : 'Escribir review'}
                    </button>
                    <button class="album-review-btn${albumHasCredits ? ' has-review' : ' br-edit'}" onclick="openCredits('album')">
                        ${creditsSVG(albumHasCredits)} ${albumHasCredits ? 'Créditos' : 'Créditos'}
                    </button>
                    <button class="album-review-btn br-edit" onclick="brShareItem('albums', currentAlbum)" title="Compartir con un enlace">
                        <span class="icon icon-share" aria-hidden="true"></span> Compartir
                    </button>
                </div>
                ${albumSpotifyStatsHtml()}
                ${albumFactorsHtml()}
            </div>
        </div>
        <div class="tracklist-section">
            <div class="tracklist-header">
                <h2>Canciones</h2>
                <div class="tracklist-header-actions">
                    <select id="btn-sort-tracks" class="track-sort-select${isSorted ? ' active' : ''}" aria-label="Ordenar canciones">
                        <option value="default"${trackSortMode === 'default' ? ' selected' : ''}>Orden del disco</option>
                        <option value="desc"${trackSortMode === 'desc' ? ' selected' : ''}>Nota: alta a baja</option>
                        <option value="asc"${trackSortMode === 'asc' ? ' selected' : ''}>Nota: baja a alta</option>
                        ${hasTrackPlays || trackSortMode === 'plays' ? `<option value="plays"${trackSortMode === 'plays' ? ' selected' : ''}>Más escuchadas</option>` : ''}
                    </select>
                    ${currentAlbum.tracks.length ? `<button type="button" class="btn br-edit qr-toggle${quickRate ? ' active' : ''}" id="btn-quick-rate">${quickRate ? 'Terminar' : 'Puntuar en fila'}</button>` : ''}
                    <button class="btn br-edit" style="background-color:var(--text-main); color:var(--bg-primary);" id="btn-add-track">+ Añadir canción</button>
                </div>
            </div>
            ${quickRate ? `<p class="qr-hint qr-hint-keys"><span>Escribe la nota y pulsa <kbd>Enter</kbd>: se guarda y baja a la siguiente.</span> <span><kbd>↑</kbd><kbd>↓</kbd> moverse</span> <span><kbd>i</kbd> interludio</span> <span><kbd>Esc</kbd> terminar</span></p><p class="qr-hint qr-hint-touch">Escribe la nota y pulsa «Siguiente» en el teclado: se guarda y pasa a la próxima. Deja en blanco las que no quieras puntuar.</p>` : ''}
            <div id="tracks-list"${quickRate ? ' class="qr-active"' : ''}>${tracksHtml}</div>
        </div>
        <div id="album-when-slot">${albumWhen.html}</div>
        ${buildRatingHistoryHtml()}
    `;
    loadAlbumWhen();

    if (!isSorted && !BR_VIEW_UID) {
        document.querySelectorAll('.track-item').forEach((el, index) => addDragListeners(el, index));
    }
    document.getElementById('btn-quick-rate')?.addEventListener('click', () => quickRate ? stopQuickRate() : startQuickRate());
    if (quickRate) bindQuickRate();
    document.getElementById('btn-add-track').addEventListener('click', () => {
        editingTrackIndex = null;
        const modalTitle = document.querySelector('#modal-track h2');
        if (modalTitle) modalTitle.textContent = "Añadir canción";
        document.getElementById('track-form').reset();
        document.getElementById('rating-container').style.display = 'block';
        document.getElementById('modal-track').classList.remove('hidden');
    });
    document.getElementById('btn-sort-tracks').addEventListener('change', (e) => {
        trackSortMode = e.target.value;
        renderAlbumContent();
        document.getElementById('btn-sort-tracks')?.focus();
    });
}

// ── CREDITS MODAL ─────────────────────────────────────────────────────────

function renderCreditsModal(target, editMode) {
    const modal   = document.getElementById('modal-credits');
    const titleEl = document.getElementById('credits-modal-title');
    const body    = document.getElementById('credits-modal-body');

    let credits = {};
    if (target.type === 'album') {
        titleEl.textContent = currentAlbum.title;
        credits = currentAlbum.credits || {};
    } else {
        const track = currentAlbum.tracks[target.index];
        titleEl.textContent = track.title;
        credits = track.credits || {};
    }

    const hasCredits = credits.produced || credits.written;

    if (!editMode && hasCredits) {
        // VISTA DE SOLO LECTURA
        body.innerHTML = `
            <div class="credits-view">
                <button class="credits-edit-trigger br-edit" id="btn-credits-edit" title="Editar créditos" aria-label="Editar créditos"><span class="icon icon-pencil" aria-hidden="true"></span></button>
                <div class="credits-view-row">
                    ${credits.produced ? `
                        <div class="credits-view-item">
                            <span class="credits-view-label">Producido por</span>
                            <span class="credits-view-value">${esc(credits.produced)}</span>
                        </div>` : ''}
                    ${credits.written ? `
                        <div class="credits-view-item">
                            <span class="credits-view-label">Escrito por</span>
                            <span class="credits-view-value">${esc(credits.written)}</span>
                        </div>` : ''}
                </div>
            </div>
            <div class="modal-actions">
                <button type="button" id="btn-cancel-credits">Cerrar</button>
            </div>
        `;
        document.getElementById('btn-credits-edit').addEventListener('click', () => {
            renderCreditsModal(target, true);
        });
        document.getElementById('btn-cancel-credits').addEventListener('click', () => {
            modal.classList.add('hidden');
        });
    } else {
        // MODO EDICIÓN
        body.innerHTML = `
            <form id="credits-form">
                <label for="credits-produced">Producido por:</label>
                <input type="text" id="credits-produced" placeholder="Ej: Metro Boomin, Pharrell" value="${esc(credits.produced || '')}">
                <label for="credits-written">Escrito por:</label>
                <input type="text" id="credits-written" placeholder="Ej: Drake, 40" value="${esc(credits.written || '')}">
                <div class="modal-actions">
                    <button type="button" id="btn-cancel-credits">${hasCredits ? 'Cancelar' : 'Cancelar'}</button>
                    <button type="submit" class="save-btn">Guardar créditos</button>
                </div>
            </form>
        `;
        document.getElementById('btn-cancel-credits').addEventListener('click', () => {
            if (hasCredits) {
                renderCreditsModal(target, false); // volver a vista lectura
            } else {
                modal.classList.add('hidden');
            }
        });
        document.getElementById('credits-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const newCredits = {
                produced: document.getElementById('credits-produced').value.trim(),
                written:  document.getElementById('credits-written').value.trim()
            };
            if (target.type === 'album') {
                currentAlbum.credits = newCredits;
            } else {
                currentAlbum.tracks[target.index].credits = newCredits;
            }
            await saveAlbumToDB(currentAlbum);
            modal.classList.add('hidden');
            renderAlbumContent();
        });
    }

    modal.classList.remove('hidden');
}

window.openCredits = function(type, index) {
    creditsTarget  = type === 'album' ? { type: 'album' } : { type: 'track', index };
    creditsEditMode = false;
    const target   = creditsTarget;
    const credits  = type === 'album' ? (currentAlbum.credits || {}) : (currentAlbum.tracks[index]?.credits || {});
    const hasCredits = credits.produced || credits.written;
    renderCreditsModal(target, !hasCredits); // si no hay créditos, abrir en modo edición directamente
}

function initCreditsModal() {
    // El modal se gestiona dinámicamente desde renderCreditsModal
}

// ── REVIEW MODAL ──────────────────────────────────────────────────────────
window.openReview = function(type, index) {
    if (type === 'album') {
        reviewTarget = { type: 'album' };
        reviewBlocks = currentAlbum.review ? JSON.parse(JSON.stringify(currentAlbum.review)) : [];
        document.getElementById('review-modal-title').textContent = `Review: ${currentAlbum.title}`;
    } else {
        reviewTarget = { type: 'track', index };
        const track  = currentAlbum.tracks[index];
        reviewBlocks = track.review ? JSON.parse(JSON.stringify(track.review)) : [];
        document.getElementById('review-modal-title').textContent = `Review: ${track.title}`;
    }
    if (reviewBlocks.length === 0) reviewBlocks = [{ type: 'text', content: '' }];
    renderReviewEditor();
    document.getElementById('modal-review').classList.remove('hidden');
}

function renderReviewEditor() {
    const editor = document.getElementById('review-editor');
    editor.innerHTML = '';
    reviewBlocks.forEach((block, i) => {
        const wrapper = document.createElement('div');
        wrapper.className = 'review-block-wrapper';
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'review-block-delete';
        deleteBtn.innerHTML = '<span class="icon icon-x" aria-hidden="true"></span>';
        deleteBtn.addEventListener('click', () => {
            if (reviewBlocks.length === 1) { reviewBlocks[0].content = ''; renderReviewEditor(); return; }
            reviewBlocks.splice(i, 1);
            renderReviewEditor();
        });
        const textarea = document.createElement('textarea');
        textarea.className = `review-block review-block-${block.type}`;
        textarea.placeholder = block.type === 'lyrics' ? 'Pega aquí los lyrics…' : 'Escribe tu análisis…';
        textarea.value = block.content;
        textarea.readOnly = !!BR_VIEW_UID;          // review de otra persona: solo leer
        textarea.addEventListener('input', () => {
            reviewBlocks[i].content = textarea.value;
            textarea.style.height = 'auto';
            textarea.style.height = textarea.scrollHeight + 'px';
        });
        setTimeout(() => { textarea.style.height = 'auto'; textarea.style.height = textarea.scrollHeight + 'px'; }, 0);
        wrapper.appendChild(deleteBtn);
        wrapper.appendChild(textarea);
        editor.appendChild(wrapper);
        const insertBar = document.createElement('div');
        insertBar.className = 'review-insert-bar';
        insertBar.innerHTML = `
            <button class="review-insert-btn" data-type="text" data-after="${i}">+ Texto</button>
            <button class="review-insert-btn lyrics" data-type="lyrics" data-after="${i}"><span class="icon icon-music" aria-hidden="true"></span> Lyrics</button>
        `;
        insertBar.querySelectorAll('.review-insert-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                reviewBlocks.splice(parseInt(btn.dataset.after) + 1, 0, { type: btn.dataset.type, content: '' });
                renderReviewEditor();
                setTimeout(() => { const tas = document.querySelectorAll('.review-block'); if (tas[parseInt(btn.dataset.after) + 1]) tas[parseInt(btn.dataset.after) + 1].focus(); }, 50);
            });
        });
        editor.appendChild(insertBar);
    });
}

function initReviewModal() {
    document.getElementById('btn-close-review').addEventListener('click', () => {
        document.getElementById('modal-review').classList.add('hidden');
    });
    document.getElementById('btn-save-review').addEventListener('click', async () => {
        const cleaned = reviewBlocks.filter((b, i) => b.content.trim() !== '' || i === 0).map(b => ({ ...b, content: b.content.trim() }));
        if (reviewTarget.type === 'album') {
            currentAlbum.review = cleaned;
        } else {
            currentAlbum.tracks[reviewTarget.index].review = cleaned;
        }
        await saveAlbumToDB(currentAlbum);
        document.getElementById('modal-review').classList.add('hidden');
        renderAlbumContent();
    });
}

// ── EVENTOS MODAL CANCIÓN ─────────────────────────────────────────────────
document.getElementById('track-interlude').addEventListener('change', (e) => {
    document.getElementById('rating-container').style.display = e.target.checked ? 'none' : 'block';
    if (e.target.checked) document.getElementById('track-rating').removeAttribute('required');
    else document.getElementById('track-rating').setAttribute('required', 'true');
});

document.getElementById('btn-cancel-track').addEventListener('click', () => {
    document.getElementById('modal-track').classList.add('hidden');
});

document.getElementById('track-form').addEventListener('submit', async function(e) {
    e.preventDefault();
    const title       = document.getElementById('track-title').value.trim();
    const artist      = document.getElementById('track-artist').value.trim();
    const isInterlude = document.getElementById('track-interlude').checked;
    let rating = "";
    if (!isInterlude) {
        rating = document.getElementById('track-rating').value.replace(',', '.').trim();
        if (rating === "" || isNaN(parseFloat(rating)) || parseFloat(rating) < 0 || parseFloat(rating) > 10) {
            await brAlert("Introduce una nota válida entre 0 y 10.", "Nota inválida");
            return;
        }
        rating = parseFloat(rating).toFixed(1);
    }
    if (!title) {
        await brAlert("El título no puede estar vacío.", "Título requerido");
        return;
    }
    const newTrack = { title, artist, isInterlude, rating };
    const isEditing = editingTrackIndex !== null;
    let trackChange = null;
    if (isEditing) {
        const oldTrack = currentAlbum.tracks[editingTrackIndex];
        // Un track está sin puntuación si su rating es '', null, undefined o NaN
        const hadRating = oldTrack.rating !== '' && oldTrack.rating != null && !isNaN(parseFloat(oldTrack.rating)) && parseFloat(oldTrack.rating) > 0;
        // Solo registrar cambio si ya tenía una nota real previa Y es distinta
        if (hadRating && parseFloat(oldTrack.rating) !== parseFloat(newTrack.rating)) {
            trackChange = { title: oldTrack.title, fromRating: parseFloat(oldTrack.rating), toRating: parseFloat(newTrack.rating) };
        }
        // Conserva todo lo demás de la canción (review, favorita, créditos, reproducciones de stats.fm y del
        // historial de Spotify...): antes se perdía y desaparecía la pastilla de reproducciones al ponerle nota
        currentAlbum.tracks[editingTrackIndex] = { ...oldTrack, ...newTrack };
    } else {
        currentAlbum.tracks.push(newTrack);
    }
    recalculateAlbumRating(isEditing, trackChange);
    try {
        await saveAlbumToDB(currentAlbum);
        document.getElementById('modal-track').classList.add('hidden');
        renderAlbumContent();
    } catch (err) {
        console.error('Error al guardar canción:', err);
        await brAlert(`No se pudo guardar: ${err.message || err}`, "Error al guardar");
    }
});

// ── HISTORIAL DE NOTAS ────────────────────────────────────────────────────
function buildRatingHistoryHtml() {
    const history = currentAlbum.ratingHistory;
    if (!history || history.length === 0) return '';

    const rows = [...history].reverse().map((entry, idx) => {
        const date      = new Date(entry.date);
        const dateStr   = date.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
        const fromColor = getColorByRating(entry.from);
        const toColor   = getColorByRating(entry.to);
        const diff      = parseFloat((parseFloat(entry.to) - parseFloat(entry.from)).toFixed(1));
        const diffSign  = diff > 0 ? '+' : '';
        const diffColor = diff > 0 ? '#66CC33' : (diff < 0 ? '#FF3333' : 'var(--text-muted)');
        const diffHtml  = diff === 0
            ? `<span style="font-size:0.78rem; color:var(--text-muted); font-style:italic;">sin cambio en nota del álbum</span>`
            : `<span style="font-size:0.8rem; font-weight:700; color:${diffColor};">${diffSign}${formatRating(diff)}</span>`;

        let detailsBtn = '';
        if (entry.trackChange) {
            const tc = entry.trackChange;
            const tcFrom = getColorByRating(tc.fromRating);
            const tcTo   = getColorByRating(tc.toRating);
            detailsBtn = `
                <div style="position:relative; margin-left:auto;">
                    <button class="history-dots-btn" data-idx="${idx}"
                        style="background:none; border:1px solid var(--border-color); border-radius:8px; padding:3px 9px; cursor:pointer; font-size:0.85rem; font-weight:900; color:var(--text-muted); font-family:'Inter',sans-serif; line-height:1; transition:all 0.15s;"
                        onmouseover="this.style.background='var(--bg-secondary)'" onmouseout="this.style.background='none'" aria-label="Ver canción modificada"><span class="icon icon-dots" aria-hidden="true"></span></button>
                    <div class="history-popover hidden" id="popover-${idx}"
                        style="position:absolute; right:0; top:calc(100% + 6px); background:var(--bg-card); border:1px solid var(--border-color); border-radius:12px; padding:14px 16px; box-shadow:0 8px 24px rgba(0,0,0,0.1); z-index:100; min-width:220px; white-space:nowrap;">
                        <div style="font-size:0.7rem; font-weight:800; text-transform:uppercase; letter-spacing:1px; color:var(--text-muted); margin-bottom:10px;">Canción modificada</div>
                        <div style="font-size:0.88rem; font-weight:700; margin-bottom:10px; white-space:normal; word-break:break-word;">${esc(tc.title)}</div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span class="rating-badge" style="background:${tcFrom}; font-size:0.8rem; padding:2px 8px;">${formatRating(tc.fromRating)}</span>
                            <span style="color:var(--text-muted); font-size:0.9rem;">→</span>
                            <span class="rating-badge" style="background:${tcTo}; font-size:0.8rem; padding:2px 8px;">${formatRating(tc.toRating)}</span>
                            <span style="font-size:0.8rem; font-weight:700; color:${tc.toRating > tc.fromRating ? '#66CC33' : '#FF3333'};">${tc.toRating > tc.fromRating ? '+' : ''}${formatRating(tc.toRating - tc.fromRating)}</span>
                        </div>
                    </div>
                </div>`;
        }

        return `
            <div style="display:flex; align-items:center; gap:12px; padding:10px 0; border-bottom:1px solid var(--border-color);">
                <span style="color:var(--text-muted); font-size:0.8rem; min-width:100px;">${dateStr}</span>
                <span class="rating-badge" style="background:${fromColor}; font-size:0.8rem; padding:2px 8px;">${formatRating(entry.from)}</span>
                <span style="color:var(--text-muted);">→</span>
                <span class="rating-badge" style="background:${toColor}; font-size:0.8rem; padding:2px 8px;">${formatRating(entry.to)}</span>
                ${diffHtml}
                ${detailsBtn}
            </div>`;
    }).join('');

    return `
        <div class="tracklist-section" style="margin-top:32px;">
            <h2 style="margin-bottom:20px;">Historial de notas</h2>
            <div id="history-rows">${rows}</div>
        </div>`;
}

// Delegación de clicks para los popovers del historial
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.history-dots-btn');
    if (btn) {
        e.stopPropagation();
        const idx     = btn.dataset.idx;
        const popover = document.getElementById(`popover-${idx}`);
        // Cierra todos los demás
        document.querySelectorAll('.history-popover').forEach(p => {
            if (p !== popover) p.classList.add('hidden');
        });
        popover?.classList.toggle('hidden');
        return;
    }
    // Click fuera → cierra todos
    document.querySelectorAll('.history-popover').forEach(p => p.classList.add('hidden'));
});

// ── ZOOM DE PORTADA ───────────────────────────────────────────────────────
function openCoverZoom() {
    if (!currentAlbum?.coverBase64) return;

    // Crear overlay si no existe
    let overlay = document.getElementById('cover-zoom-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'cover-zoom-overlay';
        overlay.style.cssText = `
            position:fixed; inset:0; z-index:9999;
            display:flex; align-items:center; justify-content:center;
            cursor:zoom-out; opacity:0; transition:opacity 0.25s;
            background:rgba(0,0,0,0.35);
            backdrop-filter:blur(18px);
            -webkit-backdrop-filter:blur(18px);
        `;

        // Elemento vacío para mantener estructura (ya no se usa como fondo)
        const bg = document.createElement('div');
        bg.id = 'cover-zoom-bg';
        bg.style.cssText = `display:none;`;

        const img = document.createElement('img');
        img.id = 'cover-zoom-img';
        img.style.cssText = `
            position:relative; z-index:1;
            width:min(80vmin, 680px); height:min(80vmin, 680px);
            object-fit:cover;
            border-radius:16px;
            box-shadow:0 32px 80px rgba(0,0,0,0.7);
            transform:scale(0.88); transition:transform 0.3s cubic-bezier(0.34,1.56,0.64,1), opacity 0.25s;
            opacity:0;
        `;

        overlay.appendChild(bg);
        overlay.appendChild(img);
        document.body.appendChild(overlay);

        overlay.addEventListener('click', closeCoverZoom);
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCoverZoom(); });
    }

    const bg  = document.getElementById('cover-zoom-bg');
    const img = document.getElementById('cover-zoom-img');
    bg.style.backgroundImage  = `url(${currentAlbum.coverBase64})`;
    img.src = currentAlbum.coverBase64;
    img.alt = currentAlbum.title;

    overlay.style.display = 'flex';
    requestAnimationFrame(() => {
        overlay.style.opacity = '1';
        img.style.opacity     = '1';
        img.style.transform   = 'scale(1)';
    });

    document.body.style.overflow = 'hidden';
}

function closeCoverZoom() {
    const overlay = document.getElementById('cover-zoom-overlay');
    const img     = document.getElementById('cover-zoom-img');
    if (!overlay) return;
    overlay.style.opacity = '0';
    if (img) { img.style.opacity = '0'; img.style.transform = 'scale(0.88)'; }
    setTimeout(() => { overlay.style.display = 'none'; }, 250);
    document.body.style.overflow = '';
}

loadAlbumDetails();