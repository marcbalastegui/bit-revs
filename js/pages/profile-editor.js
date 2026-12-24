// profile-editor.js - Panel "Personaliza tu perfil" (se abre con Editar perfil).
//
// Trabaja sobre un borrador: cada cambio se ve al momento en la página y no se guarda hasta "Guardar cambios".
// profile.js lo abre y lo cierra, y recoge el borrador con profileEditor.result().

const profileEditor = (() => {
    const panel = document.getElementById('profile-editor');
    const $ = id => document.getElementById(id);
    let draft = null;      // estilo en edición
    let bgData = null;     // imagen de fondo en edición
    let onChange = () => {};
    let query = '', bgStore = 'all';
    const STORE_LABELS = { all: 'Todo', albums: 'Música', movies: 'Pelis', series: 'Series' };

    const BG_LABELS   = { none: 'Tema normal', color: 'Color', gradient: 'Degradado', image: 'Imagen', cover: 'Portada' };
    const ICON_LABELS = { default: 'BitRevs', letter: 'Tu inicial', avatar: 'Tu foto' };

    const segHtml = (labels, current) => Object.entries(labels).map(([k, label]) =>
        `<button type="button" data-v="${k}" aria-pressed="${k === current}">${label}</button>`).join('');

    function changed() {
        onChange();
        paintHints();
    }

    // ── Ambiente ──
    function paintBackground() {
        const bg = draft.bg, isPic = bg.type === 'image' || bg.type === 'cover';
        $('pf-bg-type').innerHTML = segHtml(BG_LABELS, bg.type);
        const show = (id, on) => $(id).classList.toggle('hidden', !on);
        show('pf-row-c1', bg.type !== 'none');
        show('pf-row-c2', bg.type === 'gradient');
        show('pf-row-angle', bg.type === 'gradient');
        show('pf-row-image', bg.type === 'image');
        show('pf-row-cover', bg.type === 'cover');
        show('pf-row-blur', isPic);
        show('pf-row-veil', isPic);
        show('pf-row-grain', bg.type !== 'none');
        show('pf-row-header', bg.type !== 'none');
        $('pf-c1-label').textContent = isPic ? 'Color del velo' : bg.type === 'gradient' ? 'Color inicial' : 'Color';
        ['c1', 'c2', 'angle', 'blur', 'veil', 'grain'].forEach(k => { $(`pf-${k}`).value = bg[k]; });
        ['angle', 'blur', 'veil', 'grain'].forEach(paintOutput);
        $('pf-header-alpha').value = draft.headerAlpha;
        $('pf-header-alpha-out').textContent = `${draft.headerAlpha} %`;
        $('pf-header').checked = draft.headerColors;
        $('btn-pf-image').textContent = bgData ? 'Cambiar imagen' : 'Elegir imagen';
        if (bg.type === 'cover') paintCovers();
    }

    function paintOutput(k) {
        $(`pf-${k}-out`).textContent = draft.bg[k] + { angle: '°', blur: ' px', veil: ' %', grain: ' %' }[k];
    }

    function paintCovers() {
        $('pf-cover-stores').innerHTML = segHtml(STORE_LABELS, bgStore);
        $('pf-covers').innerHTML = coversHtml(query, profileCoverItem(draft.bg.cover), bgStore);
    }
    function coversHtml(search, selected, only = 'all') {
        const q = search.trim().toLowerCase();
        const all = ['albums', 'movies', 'series'].filter(s => only === 'all' || s === only).flatMap(store => profileItems[store].map(i => ({ store, i })))
            .filter(({ i }) => i.coverBase64
                && (!q || `${i.title || ''} ${i.artist || i.director || i.creator || ''}`.toLowerCase().includes(q)))
            .sort((a, b) => (parseFloat(b.i.rating) || 0) - (parseFloat(a.i.rating) || 0))
            .slice(0, 60);
        return all.map(({ store, i }) =>
            `<button type="button" data-store="${store}" data-id="${esc(i.id)}" aria-pressed="${i === selected}" title="${esc(i.title)}" aria-label="${esc(i.title)}"><img src="${safeImg(i.coverBase64)}" alt="" loading="lazy"></button>`).join('')
            || `<p class="pf-hint">${q ? 'No hay portadas con ese nombre.' : 'Aún no tienes portadas aquí.'}</p>`;
    }

    // Avisos: no impiden nada, solo cuentan que algo se va a leer mal
    function paintHints() {
        const colors = profileColors(draft.bg);
        const notes = [];
        if (colors && colors.contrast < 4.5) {
            notes.push(draft.bg.type === 'gradient'
                ? 'Los dos colores son muy distintos: el texto se leerá mal en una parte. Prueba a acercarlos.'
                : 'En las zonas más claras u oscuras de la imagen el texto puede costar de leer. Sube el velo.');
        }
        if (colors && pfContrast(profileAccent(), colors.card) < 3) {
            notes.push('El color de acento casi no se distingue del fondo.');
        }
        const text = notes.join(' ');
        if ($('pf-contrast').textContent !== text) $('pf-contrast').textContent = text;
    }

    // ── Fuentes ──
    function paintFonts() {
        [['title', () => true], ['text', f => f[4]]].forEach(([kind, ok]) => {
            $(`pf-font-${kind}`).innerHTML = Object.entries(PROFILE_FONTS).filter(([, f]) => ok(f)).map(([k, f]) =>
                `<button type="button" data-v="${k}" aria-pressed="${k === draft.fonts[kind]}" style="font-family:${esc(f[1])};font-weight:${kind === 'title' ? f[3] : 400}">${f[0]}</button>`).join('');
        });
    }

    // ── Bloques ──
    const BLOCK_NAMES = { stats: 'Estadísticas', albums: 'Álbumes', movies: 'Películas', series: 'Series', articles: 'Artículos', activity: 'Actividad' };
    function paintBlocks() {
        $('pf-blocks').innerHTML = draft.blocks.map((b, i) => {
            const [, elId, title] = PROFILE_BLOCKS.find(([id]) => id === b.id);
            const name  = BLOCK_NAMES[b.id];
            const empty = $(elId)?.style.display === 'none';
            return `<div class="pf-block${b.visible ? '' : ' off'}" data-id="${b.id}">
                <label class="pf-check"><input type="checkbox" data-act="visible"${b.visible ? ' checked' : ''}> ${name}${empty ? ' <small>(vacío, no sale)</small>' : ''}</label>
                <span class="pf-block-move">
                    <button type="button" data-act="up" aria-label="Subir ${name}"${i === 0 ? ' disabled' : ''}><span class="icon icon-arrow-up" aria-hidden="true"></span></button>
                    <button type="button" data-act="down" aria-label="Bajar ${name}"${i === draft.blocks.length - 1 ? ' disabled' : ''}><span class="icon icon-arrow-down" aria-hidden="true"></span></button>
                </span>
                ${title ? `<input type="text" class="pf-text" data-act="title" maxlength="40" value="${esc(b.title)}" placeholder="${title}" aria-label="Título de ${name}">` : ''}
            </div>`;
        }).join('');
    }

    function paintTab() {
        $('pf-tab-icon').innerHTML = segHtml(ICON_LABELS, draft.tab.icon);
        $('pf-tab-title').value = draft.tab.title;
    }

    // ── LIENZO LIBRE (profile-canvas.js) ──
    let undo = [], undoKey = null;
    const item = () => draft?.canvas.items.find(i => i.id === profileCanvas.selected());
    const copyCanvas = c => ({
        on: c.on,
        items: c.items.map(i => ({ ...i, ref: i.ref && { ...i.ref } })),
        mobile: c.mobile && Object.fromEntries(Object.entries(c.mobile).map(([k, p]) => [k, { ...p }])),
    });
    // Llamar ANTES de cambiar el lienzo. Con la misma clave seguida (teclear, un deslizador) cuenta como un solo paso
    function remember(key = null) {
        if (key && key === undoKey) return;
        undoKey = key;
        undo.push(copyCanvas(draft.canvas));
        if (undo.length > 60) undo.shift();
        $('btn-pf-undo').disabled = false;
    }
    function canvasChanged(repaint = true) {
        changed();
        profileCanvas.measure();
        paintCanvasTools();
        if (repaint) paintItem();
    }
    function undoLast() {
        if (!undo.length) return;
        draft.canvas = copyCanvas(undo.pop());
        undoKey = null;
        canvasChanged();
        profileCanvas.select(item()?.id || null);
    }

    function paintCanvasTools() {
        const c = draft.canvas, phone = profileCanvas.device() === 'mobile';
        $('pf-mode').innerHTML = segHtml({ classic: 'Clásico', free: 'Lienzo libre' }, c.on ? 'free' : 'classic');
        $('pf-canvas-tools').classList.toggle('hidden', !c.on);
        $('pf-blocks-section').classList.toggle('hidden', c.on);
        $('pf-fonts-hint').classList.toggle('hidden', !c.on);
        $('pf-editor-hint').textContent = c.on
            ? 'Arrastra para mover, las esquinas para el tamaño, los lados para el ancho y el punto de abajo para girar. Ctrl+C y Ctrl+V copian y pegan. Ctrl + rueda acerca.'
            : 'El nombre, la bio, la foto y el banner se cambian en la propia página.';
        $('pf-device').innerHTML = segHtml({ desktop: 'Ordenador', mobile: 'Móvil' }, phone ? 'mobile' : 'desktop');
        $('pf-device-hint').textContent = !phone ? ''
            : c.mobile ? 'El móvil tiene su propia colocación.' : 'El móvil se coloca solo. Mueve algo y pasará a ser a tu manera.';
        $('btn-pf-mobile-auto').classList.toggle('hidden', !phone || !c.mobile);
        $('btn-pf-undo').disabled = !undo.length;
    }

    const ADD = {
        cover:  { w: 220, h: 220 }, text: { w: 460, h: 90, size: 32 }, lyrics: { w: 460, h: 120, size: 26 },
        scene:  { w: 560, h: 236 }, image: { w: 360, h: 260 }, box: { w: 420, h: 260 },
        name:   { w: 500, h: 80, size: 64 }, avatar: { w: 130, h: 130, shape: 'circle' }, bio: { w: 420, h: 30, size: 20 },
        banner: { w: 1160, h: 380 }, block: { w: 1160, h: 250 },
    };
    $('pf-add').innerHTML = Object.keys(ADD).map(k => `<button type="button" data-add="${k}">${CANVAS_TYPES[k]}</button>`).join('');
    $('pf-starters').innerHTML = Object.entries(CANVAS_STARTERS).map(([k, [name]]) => `<button type="button" data-starter="${k}">${name}</button>`).join('');

    function addItem(type) {
        const c = draft.canvas;
        if (c.items.length >= CANVAS_MAX_ITEMS) { brAlert(`Caben ${CANVAS_MAX_ITEMS} elementos como mucho.`, 'Lienzo'); return; }
        const extra = {};
        if (type === 'block') {
            const free = PROFILE_BLOCKS.find(([id]) => !c.items.some(i => i.block === id));
            if (!free) { brAlert('Ya has puesto todos los bloques.', 'Lienzo'); return; }
            extra.block = free[0];
        }
        remember();
        const at = profileCanvas.viewCenter(), size = ADD[type];
        // Varios seguidos no caen uno justo encima del otro
        const shift = (c.items.length % 5) * 24;
        const it = { id: canvasId(), type, ...size, ...extra, x: Math.round(Math.max(20, at.x - size.w / 2 + (size.w < 1000 ? shift : 0))), y: Math.round(Math.max(0, at.y - size.h / 2 + shift)) };
        // Las cajas van al fondo: están para poner cosas encima
        if (type === 'box' || type === 'banner') c.items.unshift(it); else c.items.push(it);
        draft.canvas = normalizeCanvas(c);
        canvasChanged();
        profileCanvas.select(it.id);
    }
    function removeItem() {
        const it = item();
        if (!it) return;
        remember();
        draft.canvas.items = draft.canvas.items.filter(i => i !== it);
        if (draft.canvas.mobile) delete draft.canvas.mobile[it.id];
        profileCanvas.select(null);
        canvasChanged();
    }

    // ── Copiar y pegar ──
    let clip = null;         // { it, pos: colocación en móvil, times: veces pegado }
    function copyItem() {
        const it = item();
        if (!it) return false;
        if (it.type === 'block') { brAlert('Cada bloque solo puede estar una vez en el lienzo.', 'Lienzo'); return false; }
        const pos = draft.canvas.mobile?.[it.id];
        clip = { it: { ...it, ref: it.ref && { ...it.ref } }, pos: pos && { ...pos }, times: 0 };
        return true;
    }
    function pasteItem() {
        const c = draft.canvas;
        if (!clip) return;
        if (c.items.length >= CANVAS_MAX_ITEMS) { brAlert(`Caben ${CANVAS_MAX_ITEMS} elementos como mucho.`, 'Lienzo'); return; }
        remember();
        const n = ++clip.times, id = canvasId();      // cada pegado, un poco más allá que el anterior
        c.items.push({ ...clip.it, ref: clip.it.ref && { ...clip.it.ref }, id, x: clip.it.x + 30 * n, y: clip.it.y + 30 * n });
        if (c.mobile && clip.pos) c.mobile[id] = { ...clip.pos, x: clip.pos.x + 16 * n, y: clip.pos.y + 16 * n };
        canvasChanged();
        profileCanvas.select(id);
        profileCanvas.focus(id);
    }

    // ── Opciones del elemento seleccionado ──
    let itemQuery = '', itemStore = 'all';           // el filtro se mantiene al pasar de una portada a otra
    // Las lyrics solo enlazan con álbumes
    const itemCovers = () => coversHtml(itemQuery, canvasFindItem(item().ref), item().type === 'lyrics' ? 'albums' : itemStore);
    const rowRange = (k, label, min, max, unit = '') => { const v = k === 'size' ? profileCanvas.fontSize() : item()[k]; return `<div class="pf-row"><label for="it-${k}">${label}</label><input type="range" id="it-${k}" data-k="${k}" data-unit="${unit}" min="${min}" max="${max}" value="${v}"><output>${v}${unit}</output></div>`; };
    const rowSeg = (k, label, options) => `<div class="pf-label">${label}</div><div class="pf-seg" role="group" aria-label="${label}" data-seg="${k}">${segHtml(options, item()[k])}</div>`;
    const rowCheck = (k, label) => `<label class="pf-check"><input type="checkbox" data-k="${k}"${item()[k] ? ' checked' : ''}> ${label}</label>`;
    const rowText = (k, placeholder, max, area) => (area
        ? `<textarea class="pf-text" rows="${area}" data-k="${k}" maxlength="${max}" placeholder="${placeholder}" aria-label="${placeholder}">${esc(item()[k])}</textarea>`
        : `<input type="text" class="pf-text" data-k="${k}" maxlength="${max}" value="${esc(item()[k])}" placeholder="${placeholder}" aria-label="${placeholder}">`);
    const pickerHtml = placeholder => `${item().type === 'cover' ? `<div class="pf-seg pf-stores" id="it-stores" role="group" aria-label="Qué portadas">${segHtml(STORE_LABELS, itemStore)}</div>` : ''}<input type="search" class="pf-text" id="it-search" value="${esc(itemQuery)}" placeholder="${placeholder}" aria-label="${placeholder}"><div class="pf-covers" id="it-covers">${itemCovers()}</div>`;

    // Escenas guardadas en las fichas de películas y series
    function scenesHtml() {
        const all = ['movies', 'series'].flatMap(store => profileItems[store].flatMap(m => (Array.isArray(m.scenes) ? m.scenes : [])
            .map((s, n) => ({ store, m, s, n })).filter(({ s }) => s?.type !== 'quote' && pfOwnImage(s?.image)))).slice(0, 60);
        if (!all.length) return '<p class="pf-hint">Las escenas que guardes en tus películas y series saldrán aquí para elegirlas.</p>';
        return `<div class="pf-label">Tus escenas</div><div class="pf-covers pf-scenes" id="it-scenes">${all.map(({ store, m, s, n }) =>
            `<button type="button" data-store="${store}" data-id="${esc(m.id)}" data-n="${n}" title="${esc(m.title)}" aria-label="Escena de ${esc(m.title)}"><img src="${safeImg(s.image)}" alt="" loading="lazy"></button>`).join('')}</div>`;
    }

    const TEXT_STYLES = { bold: ['<b>B</b>', 'Negrita', 'B'], italic: ['<i>I</i>', 'Cursiva', 'I'], underline: ['<u>U</u>', 'Subrayado', 'U'], strike: ['<s>S</s>', 'Tachado'] };
    // Palabras seleccionadas en el campo de texto; sin selección, el estilo es para todo
    function pickedText() {
        const t = document.activeElement;
        return t?.dataset?.k === 'text' && item()?.marks && t.selectionStart < t.selectionEnd ? [t.selectionStart, t.selectionEnd] : null;
    }
    function paintStyles() {
        const it = item(), at = pickedText();
        $('pf-item').querySelectorAll('[data-toggle]').forEach(b => {
            const k = b.dataset.toggle;
            b.setAttribute('aria-pressed', at ? Array.from({ length: at[1] - at[0] }, (_, i) => canvasStyled(it, k, at[0] + i)).every(Boolean) : it[k]);
        });
    }
    document.addEventListener('selectionchange', () => { if (draft && item() && CANVAS_TEXT.includes(item().type)) paintStyles(); });
    // Pulsar un botón de estilo no debe quitar la selección del texto
    $('pf-item').addEventListener('mousedown', e => { if (e.target.closest('[data-toggle]')) e.preventDefault(); });

    function toggleStyle(k) {
        const it = item();
        remember();
        const at = pickedText();
        if (at) canvasMarkRange(it, k, ...at);
        else {
            it[k] = !it[k];
            if (it.marks) it.marks = it.marks.filter(m => m.k !== k);      // para todo: fuera las excepciones
        }
        canvasChanged(false);
        paintStyles();
    }

    function paintItem() {
        const it = item(), box = $('pf-item');
        box.classList.toggle('hidden', !it);
        if (!it) { box.innerHTML = ''; return; }
        const parts = [];
        if (it.type === 'name') parts.push(`<input type="text" class="pf-text" data-field="profile-name-edit" value="${esc($('profile-name-edit').value)}" aria-label="Tu nombre">`);
        if (it.type === 'bio') parts.push(`<textarea class="pf-text" rows="2" maxlength="150" data-field="profile-bio-edit" aria-label="Tu bio">${esc($('profile-bio-edit').value)}</textarea>`);
        if (it.type === 'text') parts.push(rowText('text', 'Escribe aquí tu frase', 500, 3), '<div class="pf-label">Autor</div>', rowText('by', 'Quién lo dijo (opcional)', 80));
        if (it.type === 'lyrics') parts.push(rowText('text', `Un trozo de la letra, ${CANVAS_LYRICS_LINES} líneas como mucho`, 320, 5), '<div class="pf-label">Autor</div>', rowText('by', 'Artista y canción (opcional)', 80),
            '<div class="pf-label">Al pulsar, abre</div>', pickerHtml('Busca el álbum...'));
        if (it.type === 'cover') parts.push(pickerHtml('Busca una portada...'));
        if (it.type === 'scene') parts.push(scenesHtml());
        if (it.type === 'scene' || it.type === 'image') parts.push(`<button type="button" class="edit-btn" data-do="upload">${it.image ? 'Cambiar imagen' : 'Subir imagen'}</button>`);
        if (it.type === 'avatar') parts.push('<button type="button" class="edit-btn" data-do="avatar">Cambiar foto</button>');
        if (it.type === 'banner') parts.push('<button type="button" class="edit-btn" data-do="banner">Cambiar banner</button>');
        if (it.type === 'scene') parts.push(rowText('text', 'Pie de la escena', 160), rowSeg('caption', 'Estilo del pie', CANVAS_CAPTIONS));
        if (it.type === 'block') {
            const free = PROFILE_BLOCKS.filter(([id]) => id === it.block || !draft.canvas.items.some(i => i.block === id));
            parts.push(rowSeg('block', 'Qué enseña', Object.fromEntries(free.map(([id]) => [id, BLOCK_NAMES[id]]))));
        }
        if (CANVAS_PICS.includes(it.type)) parts.push(rowSeg('shape', 'Forma', CANVAS_SHAPES),
            `<div class="pf-label">Encuadre</div><button type="button" class="edit-btn" data-do="frame">Mover la imagen dentro</button>`,
            rowRange('zoom', 'Zoom', 100, 400, ' %'), rowRange('fx', 'Horizontal', 0, 100, ' %'), rowRange('fy', 'Vertical', 0, 100, ' %'), rowRange('alpha', 'Opacidad', 5, 100, ' %'));
        if (it.type === 'box') parts.push(rowSeg('shape', 'Forma', { square: 'Recta', soft: 'Suave', circle: 'Círculo' }), rowRange('alpha', 'Opacidad', 5, 100, ' %'));
        if ('shadow' in it) parts.push(rowCheck('shadow', 'Sombra'));
        if ('badge' in it) parts.push(rowCheck('badge', 'Enseñar la nota'));
        if (CANVAS_TEXT.includes(it.type)) {
            const fonts = Object.entries(PROFILE_FONTS).filter(([k]) => k !== 'inter').map(([k, f]) => `<button type="button" data-v="${k}" aria-pressed="${k === it.font}" style="font-family:${esc(f[1])}">${f[0]}</button>`).join('');
            const styles = Object.entries(TEXT_STYLES).map(([k, [mark, label, key]]) => `<button type="button" data-toggle="${k}" aria-pressed="${it[k]}" aria-label="${label}" title="${label}${key ? ` (Ctrl+${key})` : ''}">${mark}</button>`).join('');
            parts.push(rowRange('size', 'Tamaño', 10, 260), `<div class="pf-label">Estilo</div><div class="pf-seg pf-styles" role="group" aria-label="Estilo">${styles}</div>${it.marks ? '<p class="pf-hint">Selecciona palabras arriba, en el texto, para cambiar solo esas.</p>' : ''}`, rowSeg('align', 'Alineación', { left: 'Izquierda', center: 'Centro', right: 'Derecha' }),
                `<div class="pf-label">Fuente</div><div class="pf-fonts-grid pf-fonts-short" role="group" aria-label="Fuente" data-seg="font"><button type="button" data-v="" aria-pressed="${!it.font}">BitRevs</button>${fonts}</div>`);
        }
        if ('color' in it) parts.push(`<div class="pf-row"><label for="it-color">Color</label>${it.color ? '<button type="button" class="pf-reset pf-inline" data-do="nocolor">Automático</button>' : ''}<input type="color" id="it-color" data-k="color" value="${it.color || (it.type === 'box' ? '#888888' : profileColors(draft.bg)?.ink || '#1a1a1a')}"></div>`);
        parts.push(rowRange('r', 'Giro', -180, 180, '°'));
        const at = draft.canvas.items.indexOf(it), last = draft.canvas.items.length - 1;
        parts.push(`<div class="pf-seg pf-item-actions">
            <button type="button" data-do="front"${at === last ? ' disabled' : ''}>Traer delante</button><button type="button" data-do="back"${at === 0 ? ' disabled' : ''}>Enviar detrás</button>
            ${it.type === 'block' ? '' : '<button type="button" data-do="duplicate">Duplicar</button>'}<button type="button" data-do="remove">Quitar</button></div>`);
        box.innerHTML = `<div class="pf-item-title"><span>${CANVAS_TYPES[it.type]}</span><button type="button" class="pf-reset pf-inline" data-do="done">Listo</button></div>${parts.join('')}`;
    }

    $('pf-item').addEventListener('input', e => {
        const it = item(), t = e.target;
        if (!it) return;
        if (t.id === 'it-search') { itemQuery = t.value; $('it-covers').innerHTML = itemCovers(); return; }
        if (t.dataset.field) { $(t.dataset.field).value = t.value; changed(); return; }
        const k = t.dataset.k;
        if (!k) return;
        remember(`${it.id}-${k}`);
        if (k === 'text' && it.marks) it.marks = canvasShiftMarks(it.marks, it.text, t.value);
        if (k === 'size' && profileCanvas.device() === 'mobile') {
            profileCanvas.ownLayout();           // en móvil la letra tiene su propio tamaño
            draft.canvas.mobile[it.id].s = Number(t.value);
        } else it[k] = t.type === 'range' ? Number(t.value) : t.type === 'checkbox' ? t.checked : t.value;
        if (t.type === 'range') t.nextElementSibling.textContent = t.value + t.dataset.unit;
        canvasChanged(false);                    // sin repintar: se perdería el foco
        if (k === 'size' || k === 'r') profileCanvas.showGaps();
    });
    $('pf-item').addEventListener('click', e => {
        const it = item(), b = e.target.closest('button');
        if (!it || !b) return;
        const seg = b.closest('[data-seg]')?.dataset.seg;
        const items = draft.canvas.items, at = items.indexOf(it);
        if (b.dataset.toggle) { toggleStyle(b.dataset.toggle); return; }
        if (seg) {
            remember();
            it[seg] = b.dataset.v;
            if (seg === 'font' && it.type === 'name') {
                it.bold = canvasBoldName(it.font);
                $('pf-item').querySelector('[data-toggle="bold"]').setAttribute('aria-pressed', it.bold);
            }
            canvasChanged(false);
            b.closest('[data-seg]').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
            return;
        }
        if (b.closest('#it-stores')) {
            itemStore = b.dataset.v;
            b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
            $('it-covers').innerHTML = itemCovers();
            return;
        }
        if (b.closest('#it-covers')) {
            remember();
            it.ref = { store: b.dataset.store, id: b.dataset.id };
            const found = canvasFindItem(it.ref);
            if (it.type === 'lyrics' && !it.by) it.by = [found?.title, found?.artist].filter(Boolean).join(', ').slice(0, 80);
            // Las pelis y series, en su proporción de cartel; los discos, cuadrados
            if (it.type === 'cover') it.h = Math.round(b.dataset.store === 'albums' ? it.w : it.w * 1.5);
            if (it.type === 'cover' && draft.canvas.mobile?.[it.id]) { const p = draft.canvas.mobile[it.id]; p.h = Math.round(p.w * it.h / it.w); }
            canvasChanged();
            return;
        }
        if (b.closest('#it-scenes')) {
            const s = profileItems[b.dataset.store].find(m => String(m.id) === b.dataset.id)?.scenes[Number(b.dataset.n)];
            if (!s) return;
            remember();
            it.image = s.image;
            if (!it.text) it.text = String(s.subtitle || '').slice(0, 160);
            canvasChanged();
            return;
        }
        const act = b.dataset.do;
        if (act === 'done') profileCanvas.select(null);
        if (act === 'upload') $('input-pf-item').click();
        if (act === 'avatar') $('input-avatar').click();
        if (act === 'banner') $('input-banner').click();
        if (act === 'frame') profileCanvas.setFraming(b.getAttribute('aria-pressed') !== 'true');
        if (act === 'remove') removeItem();
        if (act === 'nocolor') { remember(); it.color = ''; canvasChanged(); }
        if (act === 'front' || act === 'back') {
            remember();
            items.splice(at, 1);
            if (act === 'front') items.push(it); else items.unshift(it);
            canvasChanged();
        }
        if (act === 'duplicate') { copyItem(); pasteItem(); }
    });
    $('input-pf-item').addEventListener('change', async e => {
        const file = e.target.files[0], id = item()?.id;
        e.target.value = '';
        if (!id || !file || !file.type.startsWith('image/')) return;
        let data;
        try { data = await resizeImageToDataURL(file, IMAGE_SIZES.frame, 0.82); }
        catch { brAlert('No se pudo leer esa imagen. Prueba con otra.', 'Imagen'); return; }
        const it = draft?.canvas.items.find(i => i.id === id);
        if (!it) return;
        remember();
        it.image = data;
        canvasChanged();
    });

    $('pf-add').addEventListener('click', e => { const b = e.target.closest('button'); if (b) addItem(b.dataset.add); });
    $('pf-starters').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        remember();
        profileCanvas.select(null);
        draft.canvas = normalizeCanvas({ on: true, items: canvasFromStarter(b.dataset.starter) });
        canvasChanged();
    });
    $('pf-mode').addEventListener('click', e => {
        const v = e.target.closest('button')?.dataset.v;
        if (!v) return;
        profileCanvas.select(null);
        draft.canvas.on = v === 'free';
        if (draft.canvas.on && !draft.canvas.items.length) draft.canvas = normalizeCanvas({ on: true, items: canvasFromStarter('notebook') });
        canvasChanged();
        $('pf-mode').querySelector(`[data-v="${v}"]`).focus();
    });
    $('pf-device').addEventListener('click', e => {
        const v = e.target.closest('button')?.dataset.v;
        if (!v) return;
        profileCanvas.setDevice(v);
        paintCanvasTools();
        $('pf-device').querySelector(`[data-v="${v}"]`).focus();
    });
    $('btn-pf-mobile-auto').addEventListener('click', () => { remember(); draft.canvas.mobile = null; canvasChanged(); });
    $('btn-pf-undo').addEventListener('click', undoLast);
    document.addEventListener('keydown', e => {
        if (!draft?.canvas.on || e.shiftKey || e.altKey || !(e.ctrlKey || e.metaKey)) return;
        // Negrita, cursiva y subrayado valen también mientras se escribe el texto del elemento
        const style = Object.keys(TEXT_STYLES).find(k => TEXT_STYLES[k][2]?.toLowerCase() === e.key.toLowerCase());
        if (style && item() && CANVAS_TEXT.includes(item().type)) { e.preventDefault(); toggleStyle(style); return; }
        // Escribiendo, o con texto de la página seleccionado, los atajos son los del navegador
        if (e.target.closest('input:not([type=range], [type=checkbox], [type=color]), textarea')) return;
        const key = e.key.toLowerCase();
        if ('cx'.includes(key) && (!item() || String(window.getSelection()))) return;
        const run = {
            z: undoLast,
            c: copyItem,
            x: () => { if (copyItem()) removeItem(); },
            v: clip && pasteItem,
        }[key];
        if (!run) return;
        e.preventDefault();
        run();
    });

    const canvasHooks = {
        get: () => draft.canvas,
        before: key => remember(key),
        change: () => canvasChanged(),
        remove: removeItem,
        select: () => { undoKey = null; itemQuery = ''; paintItem(); if (item()) document.querySelector('.pf-editor-body').scrollTop = 0; },
        framing: on => { const b = $('pf-item').querySelector('[data-do="frame"]'); if (b) { b.setAttribute('aria-pressed', on); b.textContent = on ? 'Listo, dejar así' : 'Mover la imagen dentro'; } },
        focusText: () => $('pf-item').querySelector('textarea, input[type="text"]')?.focus(),
    };

    // ── Eventos ──
    // Grupos de botones donde se elige uno
    function pick(id, apply) {
        $(id).addEventListener('click', e => {
            const b = e.target.closest('button[data-v]');
            if (!b) return;
            $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
            apply(b.dataset.v);
            changed();
        });
    }
    pick('pf-bg-type', v => {
        draft.bg.type = v;
        // paintBackground vuelve a crear los botones: devolver el foco al elegido
        paintBackground();
        $('pf-bg-type').querySelector(`[data-v="${v}"]`).focus();
        if (v === 'image' && !bgData) $('input-pf-bg').click();
    });
    pick('pf-font-title', v => { draft.fonts.title = v; });
    pick('pf-font-text',  v => { draft.fonts.text = v; });
    pick('pf-tab-icon',   v => { draft.tab.icon = v; });

    ['c1', 'c2'].forEach(k => $(`pf-${k}`).addEventListener('input', e => { draft.bg[k] = e.target.value; changed(); }));
    ['angle', 'blur', 'veil', 'grain'].forEach(k => $(`pf-${k}`).addEventListener('input', e => {
        draft.bg[k] = Number(e.target.value); paintOutput(k); changed();
    }));
    $('pf-header-alpha').addEventListener('input', e => {
        draft.headerAlpha = Number(e.target.value);
        $('pf-header-alpha-out').textContent = `${draft.headerAlpha} %`;
        changed();
    });
    $('pf-header').addEventListener('change', e => { draft.headerColors = e.target.checked; changed(); });
    $('pf-tab-title').addEventListener('input', e => { draft.tab.title = e.target.value; changed(); });

    $('btn-pf-image').addEventListener('click', () => $('input-pf-bg').click());
    $('input-pf-bg').addEventListener('change', async e => {
        const file = e.target.files[0];
        e.target.value = '';                      // poder elegir el mismo archivo otra vez
        if (!file || !file.type.startsWith('image/')) return;
        try {
            const data = await resizeImageToDataURL(file, IMAGE_SIZES.banner, 0.82);
            if (!draft) return;                   // se cerró el editor mientras se leía
            bgData = data;
        } catch { brAlert('No se pudo leer esa imagen. Prueba con otra.', 'Imagen de fondo'); return; }
        paintBackground();
        changed();
    });

    $('pf-cover-stores').addEventListener('click', e => {
        const v = e.target.closest('button')?.dataset.v;
        if (!v) return;
        bgStore = v;
        paintCovers();
        $('pf-cover-stores').querySelector(`[data-v="${v}"]`).focus();
    });
    $('pf-cover-search').addEventListener('input', e => { query = e.target.value; paintCovers(); });
    $('pf-covers').addEventListener('click', e => {
        const b = e.target.closest('button[data-id]');
        if (!b) return;
        draft.bg.cover = { store: b.dataset.store, id: b.dataset.id };
        $('pf-covers').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
        changed();
    });

    const blockOf = e => draft.blocks.findIndex(b => b.id === e.target.closest('.pf-block')?.dataset.id);
    $('pf-blocks').addEventListener('click', e => {
        const act = e.target.closest('button[data-act]')?.dataset.act;
        const i = blockOf(e);
        if (!act || i < 0) return;
        const j = act === 'up' ? i - 1 : i + 1;
        if (!draft.blocks[j]) return;
        const { id } = draft.blocks[i];
        [draft.blocks[i], draft.blocks[j]] = [draft.blocks[j], draft.blocks[i]];
        paintBlocks();
        // Seguir con el teclado en el mismo bloque (en el extremo, el botón que queda activo)
        const row = $('pf-blocks').querySelector(`[data-id="${id}"]`);
        (row.querySelector(`[data-act="${act}"]:not(:disabled)`) || row.querySelector('button:not(:disabled)'))?.focus();
        changed();
    });
    $('pf-blocks').addEventListener('change', e => {
        const i = blockOf(e);
        if (e.target.dataset.act !== 'visible' || i < 0) return;
        draft.blocks[i].visible = e.target.checked;
        e.target.closest('.pf-block').classList.toggle('off', !e.target.checked);
        changed();
    });
    $('pf-blocks').addEventListener('input', e => {
        const i = blockOf(e);
        if (e.target.dataset.act !== 'title' || i < 0) return;
        draft.blocks[i].title = e.target.value;
        changed();
    });

    $('btn-pf-reset').addEventListener('click', () => {
        profileCanvas.select(null);
        remember();                       // el lienzo se puede recuperar con Deshacer
        draft = { ...normalizeProfileStyle(null) };
        paintAll();
        changed();
    });

    function paintAll() {
        query = '';
        $('pf-cover-search').value = '';
        paintCanvasTools(); paintItem();
        paintBackground(); paintFonts(); paintBlocks(); paintTab(); paintHints();
    }

    return {
        open(style, image, change) {
            draft = normalizeProfileStyle(style);
            bgData = image || null;
            onChange = change;
            loadProfileFonts(Object.keys(PROFILE_FONTS));      // para enseñar cada fuente con su letra
            undo = []; undoKey = null;
            profileCanvas.startEdit(canvasHooks);
            paintAll();
            panel.style.setProperty('--pf-top', `${document.querySelector('header').offsetHeight}px`);
            panel.classList.remove('hidden');
            document.body.classList.add('pf-editing');
            change();                     // repintar ya en modo edición
        },
        close() {
            draft = null;
            profileCanvas.setDevice(null);
            profileCanvas.stopEdit();
            panel.classList.add('hidden');
            document.body.classList.remove('pf-editing');
        },
        result: () => ({ style: normalizeProfileStyle(draft), bgData }),
        refreshHints: () => { if (draft) paintHints(); },
        refreshItems: () => { if (draft) { paintBlocks(); if (draft.bg.type === 'cover') paintCovers(); } },
    };
})();
