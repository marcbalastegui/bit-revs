// compare-friend.js - Comparar tu BitRevs con el de un amigo (compare-friend.html?con=usuario)
//
// Paso 6 de la fase social. Se cruzan los álbumes, películas y series que habéis puntuado los dos:
//   álbumes: por id de Spotify y, si no, por título + artista normalizados
//   películas y series: por título + año normalizados
// Afinidad = 100 - 20 × (diferencia media de nota), entre 0 y 100: 0,5 puntos de media → 90 %.
// Cada nota se pinta con la paleta de su dueño, y al final se comparan los criterios (paleta, cálculo
// de la nota del álbum, factores...), que también explican parte de las diferencias.
//
// Usa ?con= y no ?u= a propósito: ?u= pone toda la web en modo "ver a otra persona" (db.js, BR_VIEW_UID).

const CF_TYPES = [
    { key: 'albums', label: 'Música',    one: 'álbum',    many: 'álbumes',   icon: 'music' },
    { key: 'movies', label: 'Películas', one: 'película', many: 'películas', icon: 'film' },
    { key: 'series', label: 'Series',    one: 'serie',    many: 'series',    icon: 'tv' },
];
const LOVE = 9;              // "le encanta": nota 9 o más
const CLASH_MIN = 1.5;       // diferencia mínima para "donde más chocáis"
const MIN_SHARED = 3;        // por debajo, la afinidad no dice nada

let cf = null;               // { profile, me, them, mySettings, results }
let cfTab = 'albums';

const ratedOnly = list => (list || []).filter(x => parseFloat(x.rating) > 0);
const num = x => parseFloat(x.rating);
const fmt1 = n => n.toFixed(1).replace('.', ',');
const theirName = () => cf.profile.displayName || '@' + cf.profile.username;

function matchKey(type, x) {
    if (type === 'albums') return `n:${looseTitle(x.title)}|${normName(x.artist)}`;
    return `n:${normName(x.title)}|${x.year || ''}`;
}

// Cruza dos listas: [{ mine, theirs }] y lo que solo tiene cada uno
function crossItems(type, mine, theirs) {
    const bySpotify = new Map(), byName = new Map();
    theirs.forEach(t => {
        if (type === 'albums' && t.spotifyId) bySpotify.set(t.spotifyId, t);
        byName.set(matchKey(type, t), t);
    });
    const used = new Set(), shared = [], onlyMine = [];
    mine.forEach(m => {
        let t = (type === 'albums' && m.spotifyId && bySpotify.get(m.spotifyId)) || byName.get(matchKey(type, m));
        if (t && !used.has(t)) { used.add(t); shared.push({ mine: m, theirs: t, diff: Math.abs(num(m) - num(t)) }); }
        else onlyMine.push(m);
    });
    return { shared, onlyMine, onlyTheirs: theirs.filter(t => !used.has(t)) };
}

// Canciones de los álbumes en común (por título de canción)
function crossTracks(sharedAlbums) {
    const out = [];
    sharedAlbums.forEach(({ mine, theirs }) => {
        const map = new Map((theirs.tracks || []).filter(t => parseFloat(t.rating) > 0).map(t => [looseTitle(t.title), t]));
        (mine.tracks || []).forEach(t => {
            const o = parseFloat(t.rating) > 0 && map.get(looseTitle(t.title));
            if (o) out.push({ title: t.title, album: mine, theirsAlbum: theirs, mine: parseFloat(t.rating), theirs: parseFloat(o.rating),
                              diff: Math.abs(parseFloat(t.rating) - parseFloat(o.rating)) });
        });
    });
    return out;
}

const affinityOf = shared => shared.length
    ? Math.max(0, Math.min(100, Math.round(100 - 20 * shared.reduce((a, s) => a + s.diff, 0) / shared.length))) : null;
const mean = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

function computeAll() {
    const results = {};
    CF_TYPES.forEach(({ key }) => {
        const mine = ratedOnly(cf.me[key]), theirs = ratedOnly(cf.them[key]);
        const x = crossItems(key, mine, theirs);
        results[key] = {
            ...x, mineCount: mine.length, theirsCount: theirs.length,
            affinity: affinityOf(x.shared),
            meanMine: mean(x.shared.map(s => num(s.mine))), meanTheirs: mean(x.shared.map(s => num(s.theirs))),
            tracks: key === 'albums' ? crossTracks(x.shared) : [],
        };
    });
    const all = CF_TYPES.flatMap(({ key }) => results[key].shared);
    results.total = { shared: all.length, affinity: affinityOf(all) };
    return results;
}

// ── PINTAR ────────────────────────────────────────────────────────────────
const myPalette    = () => setting('display.palette', 'classic');
const theirPalette = () => cf.them.settings?.display?.palette || 'classic';
const chip = (r, palette) => `<span class="cf-chip" style="background:${getColorByRating(r, palette)}">${formatRating(r)}</span>`;

function hrefOf(type, x, theirs) {
    const base = type === 'albums' ? `album.html?id=${x.id}` : `media-detail.html?type=${type}&id=${x.id}`;
    return theirs ? `${base}&u=${encodeURIComponent(cf.profile.username)}` : base;
}
const coverOf = x => x.coverBase64 ? `<img src="${esc(x.coverBase64)}" alt="" loading="lazy">` : `<span class="cf-cover-empty">${esc((x.title || '?').charAt(0))}</span>`;
const subOf = x => esc(x.artist || x.director || x.creator || (x.year ? String(x.year) : ''));

function avatarHtml(p, cls) {
    const name = p.displayName || p.username || p.userName || '?';
    const img = p.avatarUrl || p.avatarData;
    return img ? `<img class="${cls}" src="${esc(img)}" alt="">` : `<span class="${cls} cf-initial">${esc(name.charAt(0).toUpperCase())}</span>`;
}

function sharedRowHtml(type, s) {
    return `
        <div class="cf-row">
            <a class="cf-cover" href="${hrefOf(type, s.mine)}">${coverOf(s.mine)}</a>
            <a class="cf-row-text" href="${hrefOf(type, s.mine)}"><span class="cf-row-title">${esc(s.mine.title)}</span><span class="cf-row-sub">${subOf(s.mine)}</span></a>
            <a href="${hrefOf(type, s.mine)}" title="Tu nota">${chip(num(s.mine), myPalette())}</a>
            <a href="${hrefOf(type, s.theirs, true)}" title="Su nota">${chip(num(s.theirs), theirPalette())}</a>
        </div>`;
}

function soloRowHtml(type, x, theirs) {
    return `
        <a class="cf-mini" href="${hrefOf(type, x, theirs)}">
            <span class="cf-cover">${coverOf(x)}</span>
            <span class="cf-row-text"><span class="cf-row-title">${esc(x.title)}</span><span class="cf-row-sub">${subOf(x)}</span></span>
            ${chip(num(x), theirs ? theirPalette() : myPalette())}
        </a>`;
}

function trackRowHtml(t) {
    return `
        <div class="cf-row cf-track">
            <a class="cf-cover" href="${hrefOf('albums', t.album)}">${coverOf(t.album)}</a>
            <a class="cf-row-text" href="${hrefOf('albums', t.album)}"><span class="cf-row-title">${esc(t.title)}</span><span class="cf-row-sub">${esc(t.album.title)}</span></a>
            ${chip(t.mine, myPalette())}
            <a href="${hrefOf('albums', t.theirsAlbum, true)}" title="Su nota">${chip(t.theirs, theirPalette())}</a>
        </div>`;
}

function block(title, sub, inner, cls = '') {
    return inner ? `<section class="cf-block ${cls}"><h3>${title}</h3>${sub ? `<p class="cf-block-sub">${sub}</p>` : ''}${inner}</section>` : '';
}

function renderHero() {
    const t = cf.results.total;
    const me = { ...(cf.myProfile || {}), username: cf.myProfile?.username || 'tú' };
    const aff = t.shared >= MIN_SHARED ? `${t.affinity}<small>%</small>` : '—';
    const affText = t.shared >= MIN_SHARED
        ? `de afinidad, con <strong>${t.shared}</strong> ${t.shared === 1 ? 'cosa puntuada' : 'cosas puntuadas'} por los dos`
        : t.shared ? `Solo ${t.shared === 1 ? 'tenéis una cosa' : `tenéis ${t.shared} cosas`} en común: aún es pronto para la afinidad`
        : 'Todavía no habéis puntuado nada en común';
    document.getElementById('cf-hero').innerHTML = `
        <div class="cf-people">
            <a class="cf-person" href="profile.html">${avatarHtml(me, 'cf-avatar')}<span>Tú</span></a>
            <div class="cf-affinity"><div class="cf-affinity-num">${aff}</div><div class="cf-affinity-text">${affText}</div></div>
            <a class="cf-person" href="profile.html?u=${encodeURIComponent(cf.profile.username)}">${avatarHtml(cf.profile, 'cf-avatar')}<span>${esc(theirName())}</span></a>
        </div>`;
}

function renderTabs() {
    const tabs = document.getElementById('cf-tabs');
    tabs.innerHTML = CF_TYPES.map(({ key, label, icon }) => {
        const r = cf.results[key];
        return `<button type="button" class="cf-tab${key === cfTab ? ' active' : ''}" data-tab="${key}" aria-pressed="${key === cfTab}">
            <span class="icon icon-${icon}" aria-hidden="true"></span> ${label} <span class="cf-tab-n">${r.shared.length}</span></button>`;
    }).join('');
    tabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        cfTab = b.dataset.tab;
        history.replaceState(null, '', `compare-friend.html?con=${encodeURIComponent(cf.profile.username)}&tab=${cfTab}`);
        renderTabs();
        renderSection();
    }));
}

function renderSection() {
    const type = cfTab;
    const { one } = CF_TYPES.find(t => t.key === type);
    const r = cf.results[type];
    const name = esc(theirName());
    const box = document.getElementById('cf-section');

    if (!r.mineCount && !r.theirsCount) { box.innerHTML = `<p class="cf-empty">Ninguno de los dos ha puntuado nada aquí todavía.</p>`; return; }

    // Resumen: afinidad de esta pestaña y quién puntúa más alto
    let summary = '';
    if (r.shared.length) {
        const gap = r.meanTheirs - r.meanMine;
        const who = Math.abs(gap) < 0.15 ? 'Puntuáis casi igual de alto'
            : gap > 0 ? `${name} puntúa más alto: +${fmt1(gap)} de media` : `Tú puntúas más alto: +${fmt1(-gap)} de media`;
        summary = `
            <div class="cf-stats">
                <div class="cf-stat"><div class="cf-stat-num">${r.shared.length >= MIN_SHARED ? r.affinity + '%' : '—'}</div><div class="cf-stat-label">afinidad</div></div>
                <div class="cf-stat"><div class="cf-stat-num">${r.shared.length}</div><div class="cf-stat-label">en común</div></div>
                <div class="cf-stat"><div class="cf-stat-num">${fmt1(r.meanMine)} <span>·</span> ${fmt1(r.meanTheirs)}</div><div class="cf-stat-label">media tuya · suya</div></div>
                <div class="cf-stat cf-stat-wide"><div class="cf-stat-label">${who}</div></div>
            </div>`;
    }

    const legend = `<div class="cf-legend"><span>Tú</span><span>${name}</span></div>`;
    const agree = r.shared.filter(s => s.diff < CLASH_MIN).sort((a, b) => a.diff - b.diff || (num(b.mine) + num(b.theirs)) - (num(a.mine) + num(a.theirs))).slice(0, 6);
    const clash = [...r.shared].filter(s => s.diff >= CLASH_MIN).sort((a, b) => b.diff - a.diff).slice(0, 6);
    const theyLove = r.onlyTheirs.filter(x => num(x) >= LOVE).sort((a, b) => num(b) - num(a)).slice(0, 8);
    const iLove = r.onlyMine.filter(x => num(x) >= LOVE).sort((a, b) => num(b) - num(a)).slice(0, 8);
    const trackClash = r.tracks.filter(t => t.diff >= 2).sort((a, b) => b.diff - a.diff).slice(0, 6);
    const trackAff = affinityOf(r.tracks);

    box.innerHTML = summary
        + (r.shared.length ? '' : `<p class="cf-empty">Aún no tenéis ningún${type === 'albums' ? '' : 'a'} ${one} en común.</p>`)
        + `<div class="cf-columns">`
        + block('Donde más coincidís', '', agree.length ? legend + agree.map(s => sharedRowHtml(type, s)).join('') : '')
        + block('Donde más chocáis', `Diferencia de ${fmt1(CLASH_MIN)} puntos o más`, clash.length ? legend + clash.map(s => sharedRowHtml(type, s)).join('') : '')
        + `</div>`
        + (type === 'albums' && r.tracks.length ? block('Canciones', `${r.tracks.length} canciones puntuadas por los dos${r.tracks.length >= MIN_SHARED ? ` · ${trackAff}% de afinidad` : ''}`,
              trackClash.length ? `<p class="cf-block-mini">Las que más os separan</p>` + legend + trackClash.map(trackRowHtml).join('') : '<p class="cf-block-mini">Ninguna canción os separa 2 puntos o más.</p>') : '')
        + `<div class="cf-columns">`
        + block(`A ${name} le encanta`, 'Y tú aún no lo has puntuado', theyLove.length ? `<div class="cf-minis">${theyLove.map(x => soloRowHtml(type, x, true)).join('')}</div>` : '')
        + block('A ti te encanta', `Y ${name} aún no lo ha puntuado`, iLove.length ? `<div class="cf-minis">${iLove.map(x => soloRowHtml(type, x, false)).join('')}</div>` : '')
        + `</div>`
        + (r.shared.length > 6 ? block('Todo lo que tenéis en común', '', `<details class="cf-all"><summary>Ver ${r.shared.length}</summary>${legend}${
              [...r.shared].sort((a, b) => (num(b.mine) + num(b.theirs)) - (num(a.mine) + num(a.theirs))).map(s => sharedRowHtml(type, s)).join('')}</details>`) : '');
}

// ── CRITERIOS ─────────────────────────────────────────────────────────────
function renderCriteria() {
    const get = (obj, path, fb) => path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj) ?? fb;
    const mine = p => setting(p);
    const theirs = (p, fb) => get(cf.them.settings || {}, p, fb);

    const METHODS = { mean: 'Media de las canciones', median: 'Mediana de las canciones', trimmed: 'Media sin la peor canción' };
    const paletteHtml = id => {
        const p = RATING_PALETTES[id] || RATING_PALETTES.classic;
        return `<span class="cf-palette"><span class="cf-swatches">${p.colors.map(c => `<i style="background:${c}"></i>`).join('')}</span>${esc(p.name)}</span>`;
    };
    const factorsHtml = list => (list || []).length
        ? (list || []).map(f => `<span class="cf-factor">${esc(f.name)} <b>${f.weight} %</b>${f.scope === 'selected' ? ' <em>(solo en algunos)</em>' : ''}</span>`).join('')
        : '<span class="cf-muted">Ninguno</span>';
    const replay = r => r?.enabled ? `Sí, ${r.weight} %` : 'No';
    const decimals = d => d === 'always' ? 'Siempre (8,0)' : 'Solo si hacen falta (8)';

    const rows = [
        ['Paleta de notas', paletteHtml(mine('display.palette') || 'classic'), paletteHtml(theirs('display.palette', 'classic')),
            (mine('display.palette') || 'classic') === theirs('display.palette', 'classic')],
        ['Nota del álbum', METHODS[mine('albumRating.method')] || METHODS.mean, METHODS[theirs('albumRating.method', 'mean')] || METHODS.mean,
            (mine('albumRating.method') || 'mean') === theirs('albumRating.method', 'mean')],
        ['Factores extra', factorsHtml(mine('albumRating.factors')), factorsHtml(theirs('albumRating.factors', [])),
            JSON.stringify((mine('albumRating.factors') || []).map(f => [f.name, f.weight])) === JSON.stringify((theirs('albumRating.factors', []) || []).map(f => [f.name, f.weight]))],
        ['"Volver a escucharlo"', replay(mine('albumRating.replay')), replay(theirs('albumRating.replay', {})),
            !!mine('albumRating.replay')?.enabled === !!theirs('albumRating.replay', {})?.enabled],
        ['Decimales', decimals(mine('display.decimals')), decimals(theirs('display.decimals', 'auto')),
            (mine('display.decimals') || 'auto') === theirs('display.decimals', 'auto')],
        ['Puntuado', CF_TYPES.map(({ key, many }) => `${cf.results[key].mineCount} ${many}`).join(' · '),
            CF_TYPES.map(({ key, many }) => `${cf.results[key].theirsCount} ${many}`).join(' · '), null],
    ];
    const same = rows.filter(r => r[3] === true).length, comparable = rows.filter(r => r[3] !== null).length;
    document.getElementById('cf-criteria').innerHTML = `
        <h2>Cómo puntuáis</h2>
        <p class="cf-block-sub">Coincidís en ${same} de ${comparable} criterios. Con factores o métodos distintos, la misma opinión puede dar notas de álbum distintas.</p>
        <div class="cf-criteria-table">
            <div class="cf-crit-head"><span></span><span>Tú</span><span>${esc(theirName())}</span></div>
            ${rows.map(([label, a, b, eq]) => `
                <div class="cf-crit-row${eq === true ? ' same' : ''}">
                    <span class="cf-crit-label">${label}${eq === true ? ' <span class="cf-same">Igual</span>' : ''}</span>
                    <span>${a}</span><span>${b}</span>
                </div>`).join('')}
        </div>`;
}

// ── ARRANQUE ──────────────────────────────────────────────────────────────
(async function initCompareFriend() {
    const params = new URLSearchParams(window.location.search);
    const username = params.get('con');
    const main = document.querySelector('main');
    if (!username) { window.location.replace('friends.html'); return; }
    if (CF_TYPES.some(t => t.key === params.get('tab'))) cfTab = params.get('tab');

    let data;
    try { data = await loadFriendForCompare(username); }
    catch (err) { console.error('Comparar:', err); main.innerHTML = '<p class="cf-empty">No se ha podido cargar. Recarga la página.</p>'; return; }
    if (data.self) { main.innerHTML = '<p class="cf-empty">Ese eres tú. Compárate con un amigo desde <a href="friends.html">Amigos</a>.</p>'; return; }
    if (data.blocked) { main.innerHTML = viewBlockedHtml(data); return; }

    cf = data;
    cf.myProfile = { ...(await getMyPublicProfile() || {}), ...(await getUserProfileFromDB().catch(() => ({})) || {}) };
    cf.results = computeAll();
    document.title = `BitRevs - Tú y ${theirName()}`;
    // Abre en la pestaña con más en común si no se pidió una
    if (!params.get('tab')) cfTab = [...CF_TYPES].sort((a, b) => cf.results[b.key].shared.length - cf.results[a.key].shared.length)[0].key;

    document.getElementById('cf-loading')?.remove();
    renderHero();
    renderTabs();
    renderSection();
    renderCriteria();
})();
