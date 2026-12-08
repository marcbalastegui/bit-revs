// article.js - Leer y escribir un artículo (diario personal)
//
//   article.html?id=3          → leerlo
//   article.html?id=3&edit=1   → editarlo
//   article.html?new=1         → nuevo (se guarda como borrador la primera vez)
//
// Datos (Firestore, users/{uid}/…):
//   articles/{id}: { id, title, subtitle, status: 'draft' | 'published', createdAt, updatedAt, publishedAt,
//                    coverImageId, coverThumb (miniatura para la lista), coverStyle: 'card' | 'full', blocks: [...] }
//   coverStyle: 'card' = imagen de cabecera en tarjeta redondeada; 'full' = a todo el ancho de la pantalla,
//               fundiéndose con el fondo por abajo, con el titular encima.
//   articleImages/{id}: { id, articleId, data }   imagen a 1600 px. Cada una va en su propio documento
//                    porque un documento de Firestore no puede pasar de 1 MB.
// Bloques:
//   p { html }  · h { text } · quote { html } · hr
//   image { imageId, caption }   (mientras no se guarda: { data } con la imagen en memoria)
//   card  { ref: { type: album | track | movie | series | list | collection, id, track? } }
//   embed { url }   YouTube o Spotify
// El texto con formato solo admite negrita, cursiva, enlaces y saltos de línea (cleanInline).

const artParams = new URLSearchParams(window.location.search);
let article     = null;              // el artículo tal como está guardado
let draft       = null;              // copia que se edita
let editing     = false;
let dirty       = false;
let lib         = null;              // tu biblioteca para las tarjetas (se carga una vez)
const imageCache = new Map();        // imageId → data URL

const BLOCK_TYPES = [
    ['p',     'Texto',     'pencil'],
    ['h',     'Subtítulo', 'list'],
    ['quote', 'Cita',      'quote'],
    ['image', 'Imagen',    'image'],
    ['card',  'Tarjeta',   'layers'],
    ['embed', 'Vídeo o Spotify', 'link'],
    ['hr',    'Separador', 'dots'],
];

// ── DATOS ─────────────────────────────────────────────────────────────────
async function loadLibrary() {
    if (lib) return lib;
    const [albums, movies, series, lists, collections] = await Promise.all([
        getAllAlbumsFromDB(), getAllItemsFromDB('movies'), getAllItemsFromDB('series'),
        getAllItemsFromDB('lists'), getAllItemsFromDB('collections'),
    ]);
    lib = { albums: albums || [], movies: movies || [], series: series || [], lists: lists || [], collections: collections || [] };
    return lib;
}

async function getImage(id) {
    if (!id) return '';
    if (imageCache.has(id)) return imageCache.get(id);
    const doc = await getItemByIdFromDB('articleImages', id);
    const data = doc?.data || '';
    imageCache.set(id, data);
    return data;
}

// Pinta las imágenes que esperan su data (<img data-image-id>), cuando llegan
function hydrateImages(root = document) {
    root.querySelectorAll('img[data-image-id]').forEach(async img => {
        const data = await getImage(Number(img.dataset.imageId));
        if (data) img.src = data;
        img.removeAttribute('data-image-id');
    });
}

// ── TEXTO ─────────────────────────────────────────────────────────────────
// Deja solo negrita, cursiva, enlaces http(s) y saltos de línea. Se usa al guardar y al pintar.
function cleanInline(html) {
    const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
    const walk = node => [...node.childNodes].map(n => {
        if (n.nodeType === 3) return esc(n.textContent);
        if (n.nodeType !== 1) return '';
        const tag = n.tagName.toLowerCase();
        const inner = walk(n);
        if (tag === 'b' || tag === 'strong') return inner ? `<strong>${inner}</strong>` : '';
        if (tag === 'i' || tag === 'em')     return inner ? `<em>${inner}</em>` : '';
        if (tag === 'a') {
            const href = (n.getAttribute('href') || '').trim();
            return /^https?:\/\//i.test(href) ? `<a href="${esc(href)}">${inner}</a>` : inner;
        }
        if (tag === 'br') return '<br>';
        if (tag === 'div' || tag === 'p') return inner ? `<br>${inner}` : '<br>';
        return inner;
    }).join('');
    return walk(doc.body.firstChild).replace(/^(<br>)+/, '').replace(/(<br>)+$/, '');
}
// Al leer: los enlaces externos se abren en otra pestaña
const readInline = html => cleanInline(html).replace(/<a href="/g, '<a target="_blank" rel="noopener" href="');
const plainText  = html => new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html').body.textContent || '';

function readingMinutes(a) {
    const words = [a.title, a.subtitle, ...(a.blocks || []).map(b => b.text || plainText(b.html) || b.caption || '')]
        .join(' ').split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 200));
}

function longDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}

// ── VÍDEO Y SPOTIFY ───────────────────────────────────────────────────────
function embedInfo(url) {
    const u = String(url || '').trim();
    let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/i);
    if (m) return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${m[1]}` };
    m = u.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]+)/i);
    if (m) return { kind: 'spotify', type: m[1].toLowerCase(), src: `https://open.spotify.com/embed/${m[1].toLowerCase()}/${m[2]}` };
    return null;
}

function embedHtml(url) {
    const e = embedInfo(url);
    if (!e) return '';
    if (e.kind === 'youtube') {
        return `<div class="art-embed art-embed-video"><iframe src="${e.src}" title="Vídeo de YouTube" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`;
    }
    const tall = e.type === 'track' || e.type === 'episode' ? 152 : 352;
    return `<div class="art-embed art-embed-spotify"><iframe src="${e.src}" title="Spotify" height="${tall}" loading="lazy" allow="encrypted-media; fullscreen; clipboard-write"></iframe></div>`;
}

// ── TARJETAS DE BITREVS (con tu nota de ahora, no la de cuando escribiste) ──
function refItem(ref) {
    if (!lib || !ref) return null;
    const id = Number(ref.id);
    if (ref.type === 'album' || ref.type === 'track') return lib.albums.find(a => a.id === id) || null;
    if (ref.type === 'movie')      return lib.movies.find(m => m.id === id) || null;
    if (ref.type === 'series')     return lib.series.find(s => s.id === id) || null;
    if (ref.type === 'list')       return lib.lists.find(l => l.id === id) || null;
    if (ref.type === 'collection') return lib.collections.find(c => c.id === id) || null;
    return null;
}

// Portadas de una lista o colección (hasta 4), para el mosaico
function coversOf(items) {
    const out = [];
    (items || []).forEach(r => {
        if (out.length >= 4) return;
        let it = null;
        if (r.type === 'track') it = lib.albums.find(a => a.id === Number(r.albumId));
        else if (r.type === 'album') it = lib.albums.find(a => a.id === Number(r.id));
        else if (r.type === 'movie') it = lib.movies.find(m => m.id === Number(r.id));
        else if (r.type === 'series') it = lib.series.find(s => s.id === Number(r.id));
        if (it?.coverBase64) out.push(it.coverBase64);
    });
    return out;
}

const badge = rating => parseFloat(rating) > 0
    ? `<span class="art-card-badge" style="background:${getColorByRating(rating)}">${formatRating(rating)}</span>` : '';

function cardHtml(ref, opts = {}) {
    const it = refItem(ref);
    const tag = opts.link === false ? 'div' : 'a';
    if (!it) return `<div class="art-card art-card-missing">Este elemento ya no está en tu BitRevs.</div>`;
    const wrap = (href, inner, cls = '') => `<${tag} class="art-card ${cls}"${tag === 'a' ? ` href="${href}"` : ''}>${inner}</${tag}>`;
    const info = (kind, title, sub, rating) => `
        <div class="art-card-info">
            <span class="art-card-kind">${kind}</span>
            <span class="art-card-title">${esc(title)}</span>
            <span class="art-card-sub">${sub}</span>
        </div>${badge(rating)}`;

    if (ref.type === 'album') {
        return wrap(`album.html?id=${it.id}`, `<img class="art-card-cover" src="${it.coverBase64 || ''}" alt="">` +
            info(`${esc(it.type || 'Álbum')}${it.year ? ' · ' + esc(it.year) : ''}`, it.title, esc(it.artist || ''), it.rating));
    }
    if (ref.type === 'track') {
        const t = (it.tracks || []).find(x => x.title === ref.track);
        return wrap(`album.html?id=${it.id}`, `<img class="art-card-cover" src="${it.coverBase64 || ''}" alt="">` +
            info(`Canción · ${esc(it.title)}`, ref.track || '', esc(t?.artist || it.artist || ''), t?.rating));
    }
    if (ref.type === 'movie' || ref.type === 'series') {
        const typeParam = ref.type === 'movie' ? 'movies' : 'series';
        const who = ref.type === 'movie' ? it.director : it.creator;
        return wrap(`media-detail.html?type=${typeParam}&id=${it.id}`, `<img class="art-card-cover poster" src="${it.coverBase64 || ''}" alt="">` +
            info(`${ref.type === 'movie' ? 'Película' : 'Serie'}${it.year ? ' · ' + esc(it.year) : ''}`, it.title, esc(who || ''), it.rating), 'vertical');
    }
    const covers = coversOf(it.items);
    const mosaic = `<div class="art-card-mosaic" style="--accent:${esc(it.color || 'var(--accent-red)')}">${covers.map(c => `<img src="${c}" alt="">`).join('')}</div>`;
    const n = (it.items || []).length;
    const count = `${n} elemento${n !== 1 ? 's' : ''}`;
    if (ref.type === 'list') return wrap(`lists.html?id=${it.id}`, mosaic + info('Lista', it.name || 'Lista', count));
    return wrap(`collections.html?id=${it.id}`, mosaic + info('Colección', it.name || 'Colección', it.quote ? `${count} · ${esc(it.quote)}` : count));
}

// ── LEER ──────────────────────────────────────────────────────────────────
function blockViewHtml(b) {
    switch (b.type) {
        case 'p':     return b.html ? `<p>${readInline(b.html)}</p>` : '';
        case 'h':     return b.text ? `<h2>${esc(b.text)}</h2>` : '';
        case 'quote': return b.html ? `<blockquote>${readInline(b.html)}</blockquote>` : '';
        case 'hr':    return '<hr class="art-hr">';
        case 'image': return b.imageId || b.data ? `
            <figure class="art-figure">
                <img ${b.data ? `src="${b.data}"` : `data-image-id="${b.imageId}"`} alt="${esc(b.caption || '')}">
                ${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}
            </figure>` : '';
        case 'card':  return b.ref ? cardHtml(b.ref) : '';
        case 'embed': return embedHtml(b.url);
        default:      return '';
    }
}

async function renderView() {
    editing = false;
    await loadLibrary();
    const a = article;
    const root = document.getElementById('article-root');
    const draftNote = a.status !== 'published' ? '<span class="art-status draft">Borrador</span>' : '';
    const when = a.status === 'published' ? longDate(a.publishedAt) : `Editado el ${longDate(a.updatedAt)}`;
    document.title = `BitRevs - ${a.title || 'Artículo'}`;
    const hasCover = a.coverImageId || a.coverThumb;
    const full = hasCover && a.coverStyle === 'full';
    const coverImg = `<img src="${a.coverThumb || ''}" ${a.coverImageId ? `data-image-id="${a.coverImageId}"` : ''} alt="">`;
    root.innerHTML = `
        <article class="art${full ? ' art-full' : ''}">
            ${full ? `<div class="art-cover full">${coverImg}</div>` : ''}
            <div class="art-topbar">
                <a href="articles.html" class="art-back"><span class="icon icon-chevron-left" aria-hidden="true"></span> Artículos</a>
                <div class="art-topbar-actions">
                    <button type="button" class="secondary-btn" id="btn-edit"><span class="icon icon-pencil" aria-hidden="true"></span> Editar</button>
                </div>
            </div>
            ${hasCover && !full ? `<div class="art-cover">${coverImg}</div>` : ''}
            <div class="art-head">
                <div class="art-meta">${draftNote}<span>${when}</span><span>·</span><span>${readingMinutes(a)} min de lectura</span></div>
                <h1 class="art-title">${esc(a.title || 'Sin título')}</h1>
                ${a.subtitle ? `<p class="art-subtitle">${esc(a.subtitle)}</p>` : ''}
            </div>
            <div class="art-body">${(a.blocks || []).map(blockViewHtml).join('')}</div>
        </article>`;
    hydrateImages(root);
    document.getElementById('btn-edit').addEventListener('click', () => {
        history.replaceState(null, '', `article.html?id=${a.id}&edit=1`);
        startEditing();
    });
}

// ── ESCRIBIR ──────────────────────────────────────────────────────────────
function newDraft() {
    const now = new Date().toISOString();
    return { title: '', subtitle: '', status: 'draft', createdAt: now, updatedAt: now, publishedAt: null,
             coverImageId: null, coverThumb: '', coverStyle: 'card', blocks: [{ type: 'p', html: '' }] };
}

function setDirty(v = true) {
    dirty = v;
    const s = document.getElementById('ed-saved');
    if (s) s.textContent = v ? 'Cambios sin guardar' : 'Guardado';
}

// Lee del editor lo que se ha escrito en los bloques de texto (contenteditable e inputs)
function syncFromDom() {
    if (!editing) return;
    draft.title    = (document.getElementById('ed-title')?.value || '').replace(/\s+/g, ' ').trim();
    draft.subtitle = document.getElementById('ed-subtitle')?.value.trim() || '';
    document.querySelectorAll('#ed-blocks [data-i]').forEach(el => {
        const b = draft.blocks[Number(el.dataset.i)];
        if (!b) return;
        if (b.type === 'p' || b.type === 'quote') b.html = cleanInline(el.querySelector('[contenteditable]')?.innerHTML);
        if (b.type === 'h') b.text = el.querySelector('input')?.value.trim() || '';
        if (b.type === 'image') b.caption = el.querySelector('.ed-caption')?.value.trim() || '';
        if (b.type === 'embed') b.url = el.querySelector('.ed-embed-url')?.value.trim() || '';
    });
}

function insertMenuHtml(at) {
    return `<div class="ed-insert" data-at="${at}">
        <button type="button" class="ed-insert-toggle" aria-label="Añadir bloque" title="Añadir bloque">+</button>
        <div class="ed-insert-menu">${BLOCK_TYPES.map(([t, label, icon]) =>
            `<button type="button" data-type="${t}"><span class="icon icon-${icon}" aria-hidden="true"></span>${label}</button>`).join('')}</div>
    </div>`;
}

function blockEditHtml(b, i) {
    const tools = `<div class="ed-block-tools">
        <button type="button" data-act="up" title="Subir" aria-label="Subir"${i === 0 ? ' disabled' : ''}><span class="icon icon-arrow-up" aria-hidden="true"></span></button>
        <button type="button" data-act="down" title="Bajar" aria-label="Bajar"${i === draft.blocks.length - 1 ? ' disabled' : ''}><span class="icon icon-arrow-down" aria-hidden="true"></span></button>
        <button type="button" data-act="del" title="Quitar" aria-label="Quitar"><span class="icon icon-x" aria-hidden="true"></span></button>
    </div>`;
    let inner = '';
    if (b.type === 'p') inner = `<div class="ed-text" contenteditable="true" data-placeholder="Escribe aquí…">${cleanInline(b.html)}</div>`;
    else if (b.type === 'quote') inner = `<div class="ed-text ed-quote" contenteditable="true" data-placeholder="Una cita…">${cleanInline(b.html)}</div>`;
    else if (b.type === 'h') inner = `<input type="text" class="ed-h" placeholder="Subtítulo" value="${esc(b.text || '')}">`;
    else if (b.type === 'hr') inner = '<hr class="art-hr">';
    else if (b.type === 'image') inner = `
        <figure class="art-figure">
            <img ${b.data ? `src="${b.data}"` : `data-image-id="${b.imageId}"`} alt="">
            <input type="text" class="ed-caption" placeholder="Pie de foto (opcional)" value="${esc(b.caption || '')}">
        </figure>`;
    else if (b.type === 'card') inner = `<div class="ed-card">${cardHtml(b.ref, { link: false })}
        <button type="button" class="secondary-btn ed-card-change" data-act="card">Cambiar</button></div>`;
    else if (b.type === 'embed') inner = `
        <input type="url" class="ed-embed-url" placeholder="Pega un enlace de YouTube o de Spotify" value="${esc(b.url || '')}">
        <div class="ed-embed-preview">${embedHtml(b.url) || (b.url ? '<p class="ed-hint">Ese enlace no es de YouTube ni de Spotify.</p>' : '')}</div>`;
    return `<div class="ed-block ed-block-${b.type}" data-i="${i}">${tools}${inner}</div>`;
}

function renderBlocks() {
    const box = document.getElementById('ed-blocks');
    box.innerHTML = insertMenuHtml(0) + draft.blocks.map((b, i) => blockEditHtml(b, i) + insertMenuHtml(i + 1)).join('');
    hydrateImages(box);
}

function renderCoverEditor() {
    const box = document.getElementById('ed-cover');
    const src = draft.coverData || draft.coverThumb;
    const has = !!(src || draft.coverImageId);
    const full = has && draft.coverStyle === 'full';
    box.classList.toggle('full', full);
    box.innerHTML = has ? `
        <img src="${src || ''}" ${!draft.coverData && draft.coverImageId ? `data-image-id="${draft.coverImageId}"` : ''} alt="">
        <div class="ed-cover-actions">
            <div class="ed-cover-style" role="group" aria-label="Formato de la cabecera">
                <button type="button" data-cover-style="card" aria-pressed="${!full}" class="${full ? '' : 'active'}">Tarjeta</button>
                <button type="button" data-cover-style="full" aria-pressed="${full}" class="${full ? 'active' : ''}">Pantalla completa</button>
            </div>
            <button type="button" class="secondary-btn" data-cover="change">Cambiar imagen</button>
            <button type="button" class="secondary-btn" data-cover="remove">Quitar</button>
        </div>` : `
        <button type="button" class="ed-cover-empty" data-cover="change"><span class="icon icon-image" aria-hidden="true"></span> Añadir imagen de cabecera</button>`;
    hydrateImages(box);
}

function updateStatusUi() {
    const pub = draft.status === 'published';
    document.getElementById('ed-status').textContent = pub ? 'Publicado' : 'Borrador';
    document.getElementById('ed-status').className = `art-status ${pub ? 'published' : 'draft'}`;
    document.getElementById('btn-publish').textContent = pub ? 'Pasar a borrador' : 'Publicar';
    document.getElementById('btn-publish').className = pub ? 'secondary-btn' : 'save-btn';
}

async function startEditing() {
    editing = true;
    await loadLibrary();
    draft = JSON.parse(JSON.stringify(article || newDraft()));
    if (!draft.blocks || !draft.blocks.length) draft.blocks = [{ type: 'p', html: '' }];
    document.title = 'BitRevs - Escribir';
    const root = document.getElementById('article-root');
    root.innerHTML = `
        <div class="ed">
            <div class="ed-bar">
                <a href="${article?.id ? `article.html?id=${article.id}` : 'articles.html'}" class="art-back" id="ed-back"><span class="icon icon-chevron-left" aria-hidden="true"></span> ${article?.id ? 'Ver' : 'Artículos'}</a>
                <span id="ed-status" class="art-status draft">Borrador</span>
                <span id="ed-saved" class="ed-saved">${article?.id ? 'Guardado' : ''}</span>
                <div class="ed-format" role="toolbar" aria-label="Formato del texto">
                    <button type="button" data-cmd="bold" title="Negrita (Ctrl+B)" aria-label="Negrita"><strong>B</strong></button>
                    <button type="button" data-cmd="italic" title="Cursiva (Ctrl+I)" aria-label="Cursiva"><em>I</em></button>
                    <button type="button" data-cmd="link" title="Enlace" aria-label="Enlace"><span class="icon icon-link" aria-hidden="true"></span></button>
                </div>
                <div class="ed-bar-actions">
                    ${article?.id ? '<button type="button" class="danger-btn" id="btn-delete">Borrar</button>' : ''}
                    <button type="button" class="secondary-btn" id="btn-save">Guardar</button>
                    <button type="button" class="save-btn" id="btn-publish">Publicar</button>
                </div>
            </div>
            <div class="ed-cover" id="ed-cover"></div>
            <textarea id="ed-title" class="ed-title" placeholder="Titular" rows="1" maxlength="160">${esc(draft.title)}</textarea>
            <textarea id="ed-subtitle" class="ed-subtitle" placeholder="Subtítulo (opcional)" rows="1" maxlength="300">${esc(draft.subtitle)}</textarea>
            <div id="ed-blocks" class="ed-blocks"></div>
            <input type="file" id="ed-file" accept="image/*" hidden>
        </div>`;
    renderCoverEditor();
    renderBlocks();
    updateStatusUi();
    bindEditor();
    autoGrow(document.getElementById('ed-subtitle'));
    autoGrow(document.getElementById('ed-title'));
    // El titular es una sola línea aunque se vea en varias: Intro pasa al subtítulo
    document.getElementById('ed-title').addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); document.getElementById('ed-subtitle').focus(); }
    });
    if (!draft.title) document.getElementById('ed-title').focus();
}

function autoGrow(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
}

let pendingImageFor = null;    // 'cover' o la posición donde va la imagen nueva
let pickerAt = null;           // posición (o bloque a cambiar) de la tarjeta que se está eligiendo

function addBlock(type, at) {
    syncFromDom();
    if (type === 'image') { pendingImageFor = at; document.getElementById('ed-file').click(); return; }
    if (type === 'card')  { openPicker({ insertAt: at }); return; }
    const b = type === 'h' ? { type, text: '' } : type === 'embed' ? { type, url: '' } : type === 'hr' ? { type } : { type, html: '' };
    draft.blocks.splice(at, 0, b);
    setDirty();
    renderBlocks();
    const el = document.querySelector(`#ed-blocks [data-i="${at}"]`);
    el?.querySelector('[contenteditable], input')?.focus();
}

function bindEditor() {
    const root = document.getElementById('article-root');
    root.addEventListener('input', e => {
        setDirty();
        if (e.target.id === 'ed-subtitle' || e.target.id === 'ed-title') autoGrow(e.target);
        if (e.target.classList.contains('ed-embed-url')) {
            const prev = e.target.parentElement.querySelector('.ed-embed-preview');
            const v = e.target.value.trim();
            prev.innerHTML = embedHtml(v) || (v ? '<p class="ed-hint">Ese enlace no es de YouTube ni de Spotify.</p>' : '');
        }
    });
    // Pegar siempre como texto plano: el formato de otras webs ensucia el artículo
    root.addEventListener('paste', e => {
        if (!e.target.closest('[contenteditable]')) return;
        e.preventDefault();
        document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
    });
    root.addEventListener('click', async e => {
        const toggle = e.target.closest('.ed-insert-toggle');
        if (toggle) {
            const ins = toggle.parentElement;
            const open = !ins.classList.contains('open');
            document.querySelectorAll('.ed-insert.open').forEach(x => x.classList.remove('open'));
            ins.classList.toggle('open', open);
            return;
        }
        const typeBtn = e.target.closest('.ed-insert-menu button');
        if (typeBtn) {
            typeBtn.closest('.ed-insert').classList.remove('open');
            addBlock(typeBtn.dataset.type, Number(typeBtn.closest('.ed-insert').dataset.at));
            return;
        }
        const act = e.target.closest('[data-act]');
        if (act) {
            const i = Number(act.closest('[data-i]').dataset.i);
            syncFromDom();
            if (act.dataset.act === 'card') { openPicker({ replace: i }); return; }
            if (act.dataset.act === 'del') {
                const b = draft.blocks[i];
                const hasContent = (b.html && plainText(b.html).trim()) || b.text || b.imageId || b.data || b.ref || b.url;
                if (hasContent && !(await brConfirm('Se quitará este bloque del artículo.', '¿Quitar el bloque?'))) return;
                draft.blocks.splice(i, 1);
                if (!draft.blocks.length) draft.blocks.push({ type: 'p', html: '' });
            }
            if (act.dataset.act === 'up' && i > 0) [draft.blocks[i - 1], draft.blocks[i]] = [draft.blocks[i], draft.blocks[i - 1]];
            if (act.dataset.act === 'down' && i < draft.blocks.length - 1) [draft.blocks[i + 1], draft.blocks[i]] = [draft.blocks[i], draft.blocks[i + 1]];
            setDirty();
            renderBlocks();
            return;
        }
        const style = e.target.closest('[data-cover-style]');
        if (style) {
            syncFromDom();
            draft.coverStyle = style.dataset.coverStyle;
            setDirty();
            renderCoverEditor();
            return;
        }
        const cover = e.target.closest('[data-cover]');
        if (cover) {
            if (cover.dataset.cover === 'change') { pendingImageFor = 'cover'; document.getElementById('ed-file').click(); }
            else { draft.coverData = null; draft.coverThumb = ''; draft.coverImageId = null; setDirty(); renderCoverEditor(); }
            return;
        }
        if (!e.target.closest('.ed-insert')) document.querySelectorAll('.ed-insert.open').forEach(x => x.classList.remove('open'));
    });

    // Barras de formato (la de arriba y la flotante): mousedown para no perder la selección del texto
    const onFormat = async e => {
        const btn = e.target.closest('[data-cmd]');
        if (!btn) return;
        e.preventDefault();
        const sel = window.getSelection();
        const node = sel.anchorNode;
        const inText = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('[contenteditable]');
        if (!sel.rangeCount || !inText) return;
        if (btn.dataset.cmd === 'link') {
            const range = sel.getRangeAt(0).cloneRange();
            if (range.collapsed) { await brAlert('Selecciona primero el texto que quieres enlazar.', 'Enlace'); return; }
            const url = await askLink();
            sel.removeAllRanges(); sel.addRange(range);
            if (url === null) return;
            if (url === '') document.execCommand('unlink');
            else document.execCommand('createLink', false, /^https?:\/\//i.test(url) ? url : `https://${url}`);
        } else {
            document.execCommand(btn.dataset.cmd);
        }
        setDirty();
        placeBubble();
    };
    root.querySelector('.ed-format').addEventListener('mousedown', onFormat);

    // Barra flotante: al seleccionar texto aparece encima de la selección con B, I y enlace,
    // así no hace falta subir hasta la barra de arriba en un artículo largo
    document.getElementById('ed-bubble')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
        <div class="ed-bubble" id="ed-bubble" role="toolbar" aria-label="Formato del texto seleccionado" hidden>
            <button type="button" data-cmd="bold" title="Negrita (Ctrl+B)" aria-label="Negrita"><strong>B</strong></button>
            <button type="button" data-cmd="italic" title="Cursiva (Ctrl+I)" aria-label="Cursiva"><em>I</em></button>
            <button type="button" data-cmd="link" title="Enlace" aria-label="Enlace"><span class="icon icon-link" aria-hidden="true"></span></button>
        </div>`);
    const bubble = document.getElementById('ed-bubble');
    bubble.addEventListener('mousedown', onFormat);
    function placeBubble() {
        const sel = window.getSelection();
        const node = sel.rangeCount ? sel.anchorNode : null;
        const inText = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('#ed-blocks [contenteditable]');
        if (!editing || !inText || sel.isCollapsed) { bubble.hidden = true; return; }
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (!r.width && !r.height) { bubble.hidden = true; return; }
        bubble.hidden = false;
        const w = bubble.offsetWidth, h = bubble.offsetHeight;
        const top = r.top - h - 10 < (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0) + 60
            ? r.bottom + 10 : r.top - h - 10;            // si no cabe encima (pegado a la barra), debajo
        bubble.style.top  = `${Math.round(top)}px`;
        bubble.style.left = `${Math.round(Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2)))}px`;
    }
    document.addEventListener('selectionchange', placeBubble);
    window.addEventListener('scroll', placeBubble, { passive: true });
    window.addEventListener('resize', placeBubble);

    document.getElementById('ed-file').addEventListener('change', async e => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file || pendingImageFor === null) return;
        try {
            const data = await resizeImageToDataURL(file, 1600, 0.82);
            if (pendingImageFor === 'cover') {
                draft.coverData = data;
                draft.coverThumb = await resizeImageToDataURL(data, 480, 0.75);
                renderCoverEditor();
            } else {
                draft.blocks.splice(pendingImageFor, 0, { type: 'image', data, caption: '' });
                renderBlocks();
                document.querySelector(`#ed-blocks [data-i="${pendingImageFor}"] .ed-caption`)?.focus();
            }
            setDirty();
        } catch (err) {
            await brAlert(err.message || 'No se pudo leer la imagen.', 'Imagen');
        }
        pendingImageFor = null;
    });

    document.getElementById('btn-save').addEventListener('click', () => save());
    document.getElementById('btn-publish').addEventListener('click', () => {
        syncFromDom();
        save(draft.status === 'published' ? 'draft' : 'published');
    });
    document.getElementById('btn-delete')?.addEventListener('click', removeArticle);
    document.getElementById('ed-back').addEventListener('click', async e => {
        if (!dirty) return;
        e.preventDefault();
        if (await brConfirm('Tienes cambios sin guardar. Si sales, se pierden.', '¿Salir sin guardar?')) {
            dirty = false;
            window.location.href = e.currentTarget.href;
        }
    });
    document.addEventListener('keydown', e => {
        if (editing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    });
}

// Ventanita para pedir la dirección de un enlace. Devuelve la URL, '' para quitarlo o null si cancelas
function askLink() {
    return new Promise(resolve => {
        document.body.insertAdjacentHTML('beforeend', `
            <div class="modal" id="ed-link-modal" role="dialog" aria-modal="true" aria-labelledby="ed-link-title">
                <div class="modal-content" style="max-width:440px;">
                    <h2 id="ed-link-title">Enlace</h2>
                    <input type="url" id="ed-link-input" placeholder="https://…">
                    <div class="modal-actions">
                        <button type="button" class="secondary-btn" data-v="cancel">Cancelar</button>
                        <button type="button" class="secondary-btn" data-v="remove">Quitar enlace</button>
                        <button type="button" class="save-btn" data-v="ok">Enlazar</button>
                    </div>
                </div>
            </div>`);
        const modal = document.getElementById('ed-link-modal');
        const input = modal.querySelector('input');
        const done = v => { modal.remove(); resolve(v); };
        modal.addEventListener('click', e => {
            const b = e.target.closest('[data-v]');
            if (e.target === modal || b?.dataset.v === 'cancel') done(null);
            else if (b?.dataset.v === 'remove') done('');
            else if (b?.dataset.v === 'ok') done(input.value.trim() || null);
        });
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') done(input.value.trim() || null);
            if (e.key === 'Escape') done(null);
        });
        setTimeout(() => input.focus(), 30);
    });
}

// ── ELEGIR UNA TARJETA ────────────────────────────────────────────────────
const PICK_TABS = [['all', 'Todo'], ['album', 'Álbumes'], ['track', 'Canciones'], ['movie', 'Películas'],
                   ['series', 'Series'], ['list', 'Listas'], ['collection', 'Colecciones']];
let pickTab = 'all';

function pickPool() {
    const out = [];
    const add = (type, arr, fn) => { if (pickTab === 'all' || pickTab === type) arr.forEach(x => out.push(fn(x))); };
    add('album', lib.albums, a => ({ ref: { type: 'album', id: a.id }, img: a.coverBase64, title: a.title, sub: `${a.artist || ''}${a.year ? ' · ' + a.year : ''}`, kind: 'Álbum' }));
    if (pickTab === 'track') lib.albums.forEach(a => (a.tracks || []).forEach(t => {
        if (!t.isInterlude) out.push({ ref: { type: 'track', id: a.id, track: t.title }, img: a.coverBase64, title: t.title, sub: `${a.title} · ${t.artist || a.artist || ''}`, kind: 'Canción' });
    }));
    add('movie', lib.movies, m => ({ ref: { type: 'movie', id: m.id }, img: m.coverBase64, title: m.title, sub: `${m.director || ''}${m.year ? ' · ' + m.year : ''}`, kind: 'Película' }));
    add('series', lib.series, s => ({ ref: { type: 'series', id: s.id }, img: s.coverBase64, title: s.title, sub: `${s.creator || ''}${s.year ? ' · ' + s.year : ''}`, kind: 'Serie' }));
    add('list', lib.lists, l => ({ ref: { type: 'list', id: l.id }, img: coversOf(l.items)[0] || '', title: l.name || 'Lista', sub: `${(l.items || []).length} elementos`, kind: 'Lista' }));
    add('collection', lib.collections, c => ({ ref: { type: 'collection', id: c.id }, img: coversOf(c.items)[0] || '', title: c.name || 'Colección', sub: `${(c.items || []).length} elementos`, kind: 'Colección' }));
    return out;
}

function renderPickResults() {
    const q = (document.getElementById('pick-search')?.value || '').toLowerCase().trim();
    const pool = pickPool().filter(x => !q || `${x.title} ${x.sub}`.toLowerCase().includes(q)).slice(0, 60);
    const box = document.getElementById('pick-results');
    box.innerHTML = pool.length ? pool.map((x, k) => `
        <button type="button" class="pick-item" data-k="${k}">
            ${x.img ? `<img src="${x.img}" alt="">` : '<span class="pick-noimg"></span>'}
            <span class="pick-info"><span class="pick-title">${esc(x.title)}</span><span class="pick-sub">${esc(x.sub)}</span></span>
            <span class="pick-kind">${x.kind}</span>
        </button>`).join('') : `<p class="ed-hint" style="padding:16px;">${pickTab === 'track' && !q ? 'Escribe el nombre de una canción.' : 'Nada con ese nombre.'}</p>`;
    box.querySelectorAll('.pick-item').forEach(btn => btn.addEventListener('click', () => choosePick(pool[Number(btn.dataset.k)].ref)));
}

function openPicker(target) {
    pickerAt = target;
    pickTab = 'all';
    document.getElementById('pick-modal')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
        <div class="modal" id="pick-modal" role="dialog" aria-modal="true" aria-labelledby="pick-title">
            <div class="modal-content pick-modal">
                <h2 id="pick-title">Añadir una tarjeta</h2>
                <div class="pick-tabs" role="tablist">${PICK_TABS.map(([v, l]) => `<button type="button" role="tab" data-tab="${v}" class="${v === 'all' ? 'active' : ''}">${l}</button>`).join('')}</div>
                <input type="search" id="pick-search" placeholder="Buscar en tu BitRevs…" autocomplete="off">
                <div id="pick-results" class="pick-results"></div>
                <div class="modal-actions"><button type="button" class="secondary-btn" id="pick-cancel">Cancelar</button></div>
            </div>
        </div>`);
    const modal = document.getElementById('pick-modal');
    modal.addEventListener('click', e => { if (e.target === modal || e.target.id === 'pick-cancel') modal.remove(); });
    modal.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
        pickTab = b.dataset.tab;
        modal.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('active', x === b));
        renderPickResults();
    }));
    modal.querySelector('#pick-search').addEventListener('input', renderPickResults);
    modal.addEventListener('keydown', e => { if (e.key === 'Escape') modal.remove(); });
    renderPickResults();
    setTimeout(() => modal.querySelector('#pick-search').focus(), 30);
}

function choosePick(ref) {
    document.getElementById('pick-modal')?.remove();
    if (pickerAt?.replace !== undefined) draft.blocks[pickerAt.replace].ref = ref;
    else draft.blocks.splice(pickerAt.insertAt, 0, { type: 'card', ref });
    setDirty();
    renderBlocks();
}

// ── GUARDAR ───────────────────────────────────────────────────────────────
let saving = false;
async function save(status) {
    if (saving) return;
    syncFromDom();
    if (status === 'published' && !draft.title) {
        await brAlert('Ponle un titular antes de publicarlo.', 'Falta el titular');
        document.getElementById('ed-title').focus();
        return;
    }
    saving = true;
    const buttons = ['btn-save', 'btn-publish'].map(id => document.getElementById(id));
    buttons.forEach(b => { if (b) b.disabled = true; });
    const savedEl = document.getElementById('ed-saved');
    if (savedEl) savedEl.textContent = 'Guardando…';
    try {
        const now = new Date().toISOString();
        const next = JSON.parse(JSON.stringify(draft));
        if (status) next.status = status;
        if (next.status === 'published' && !next.publishedAt) next.publishedAt = now;
        next.updatedAt = now;
        // Bloques vacíos fuera (menos uno de texto, para poder seguir escribiendo)
        next.blocks = next.blocks.filter(b => b.type === 'hr' || b.data || b.imageId || b.ref || b.url || b.text || (b.html && plainText(b.html).trim()));
        if (!next.blocks.length) next.blocks = [{ type: 'p', html: '' }];
        if (!next.id) next.id = await saveItemToDB('articles', { ...next, blocks: [], coverData: undefined });   // reserva el id

        // Imágenes nuevas: cada una a su documento
        for (const b of next.blocks) {
            if (b.type === 'image' && b.data) {
                const imageId = await saveItemToDB('articleImages', { articleId: next.id, data: b.data });
                imageCache.set(imageId, b.data);
                b.imageId = imageId;
                delete b.data;
            }
        }
        if (next.coverData) {
            if (next.coverImageId) await deleteItemFromDB('articleImages', next.coverImageId);
            next.coverImageId = await saveItemToDB('articleImages', { articleId: next.id, data: next.coverData });
            imageCache.set(next.coverImageId, next.coverData);
            delete next.coverData;
        }
        // Imágenes que ya no están en el artículo: se borran
        const used = new Set([next.coverImageId, ...next.blocks.filter(b => b.imageId).map(b => b.imageId)].filter(Boolean));
        const before = [article?.coverImageId, ...(article?.blocks || []).filter(b => b.imageId).map(b => b.imageId)].filter(Boolean);
        for (const id of before) if (!used.has(id)) await deleteItemFromDB('articleImages', id);

        await saveItemToDB('articles', next);
        article = next;
        draft = JSON.parse(JSON.stringify(next));
        history.replaceState(null, '', `article.html?id=${next.id}&edit=1`);
        const back = document.getElementById('ed-back');
        if (back) { back.href = `article.html?id=${next.id}`; back.innerHTML = '<span class="icon icon-chevron-left" aria-hidden="true"></span> Ver'; }
        if (!document.getElementById('btn-delete')) {
            document.getElementById('btn-save').insertAdjacentHTML('beforebegin', '<button type="button" class="danger-btn" id="btn-delete">Borrar</button>');
            document.getElementById('btn-delete').addEventListener('click', removeArticle);
        }
        renderBlocks();
        renderCoverEditor();
        updateStatusUi();
        setDirty(false);
        if (status === 'published') {
            window.location.href = `article.html?id=${next.id}`;
        }
    } catch (err) {
        console.error('Artículo: no se pudo guardar', err);
        if (savedEl) savedEl.textContent = 'Cambios sin guardar';
        await brAlert(`No se pudo guardar: ${err.message || err}`, 'Error al guardar');
    } finally {
        saving = false;
        buttons.forEach(b => { if (b) b.disabled = false; });
    }
}

async function removeArticle() {
    if (!article?.id) return;
    if (!(await brConfirm(`"${article.title || 'Sin título'}" se borrará para siempre, con sus imágenes. No se puede deshacer.`, '¿Borrar el artículo?'))) return;
    const ids = [article.coverImageId, ...(article.blocks || []).filter(b => b.imageId).map(b => b.imageId)].filter(Boolean);
    for (const id of ids) await deleteItemFromDB('articleImages', id);
    await deleteItemFromDB('articles', article.id);
    dirty = false;
    window.location.href = 'articles.html';
}

// Alto de la cabecera de la web (también fija), para que la barra del editor se quede justo debajo
function measureHeader() {
    const h = document.querySelector('body > header')?.offsetHeight || 0;
    document.documentElement.style.setProperty('--header-h', `${h}px`);
}
measureHeader();
window.addEventListener('resize', measureHeader);

window.addEventListener('beforeunload', e => {
    if (editing && dirty) { e.preventDefault(); e.returnValue = ''; }
});

// ── ARRANQUE ──────────────────────────────────────────────────────────────
(async function initArticle() {
    const id = Number(artParams.get('id'));
    if (artParams.get('new') || !id) {
        article = null;
        await startEditing();
        return;
    }
    article = await getItemByIdFromDB('articles', id);
    if (!article) {
        brRenderNotFound(document.getElementById('article-root'), 'Este artículo no existe', 'articles.html', 'Ver tus artículos');
        return;
    }
    if (artParams.get('edit')) await startEditing();
    else await renderView();
})();
