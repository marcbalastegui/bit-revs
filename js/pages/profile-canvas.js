// profile-canvas.js - Lienzo libre del perfil: cada elemento se coloca, gira, escala y superpone donde se quiera.
//
// Se guarda dentro del estilo (style.canvas, ver profile-style.js):
//   { on, items: [...], mobile: null | { id: { x, y, w, h, s } } }   (s: tamaño de letra en móvil)
// El lienzo mide siempre lo mismo por dentro (1200 px de ancho, 390 en móvil) y se escala entero al hueco que haya:
// así la composición es idéntica en todas las pantallas. El orden de `items` es el de las capas.
// En móvil, sin `mobile`, la colocación se calcula sola (canvasAutoMobile); en cuanto se retoca algo, se guarda.

const CANVAS_W = { desktop: 1200, mobile: 390 };
const CANVAS_MAX_ITEMS = 80;
const CANVAS_MIN_FONT = 13;          // en móvil el texto encoge con su caja, pero nunca por debajo de esto
// tipo: nombre en el editor
const CANVAS_TYPES = {
    name: 'Nombre', avatar: 'Foto', bio: 'Bio', banner: 'Banner', cover: 'Portada', text: 'Frase',
    lyrics: 'Lyrics', scene: 'Escena', image: 'Imagen', box: 'Caja', block: 'Bloque',
};
const CANVAS_TEXT  = ['name', 'bio', 'text', 'lyrics'];
const CANVAS_PICS  = ['avatar', 'banner', 'cover', 'scene', 'image'];
const CANVAS_LOCK  = ['avatar', 'cover'];          // escalan sin deformarse (con Mayús, libre)
const CANVAS_SHAPES = { square: 'Recta', soft: 'Suave', circle: 'Círculo', vinyl: 'Vinilo', polaroid: 'Polaroid' };
const CANVAS_CAPTIONS = { subtitle: 'Subtítulo', italic: 'Cursiva', poster: 'Cartel', hand: 'A mano' };
const CANVAS_LYRICS_LINES = 6;       // las letras tienen derechos de autor y el perfil puede ser público: solo un fragmento

// Hay fuentes de título con un solo grosor: en el nombre van tal cual, sin engordarlas
const canvasBoldName = font => PROFILE_FONTS[font || 'inter'][3] > 400;

// ── ESTILO POR PALABRAS ───────────────────────────────────────────────────
// `marks`: trozos del texto que llevan un estilo al contrario que el resto: { s: desde, e: hasta, k: cuál }.
// (Objetos y no listas dentro de listas, que Firestore no admite.)
const CANVAS_STYLES = ['bold', 'italic', 'underline', 'strike'];
const canvasStyled = (it, k, at) => it[k] !== it.marks.some(m => m.k === k && m.s <= at && at < m.e);

// Pone o quita un estilo en un trozo: si ya lo lleva entero, se lo quita
function canvasMarkRange(it, k, from, to) {
    const on = Array.from({ length: it.text.length }, (_, i) => canvasStyled(it, k, i));
    const value = !on.slice(from, to).every(Boolean);
    on.fill(value, from, to);
    const marks = it.marks.filter(m => m.k !== k);
    on.forEach((v, i) => {
        if (v === it[k]) return;
        const last = marks[marks.length - 1];
        if (last?.k === k && last.e === i) last.e++; else marks.push({ s: i, e: i + 1, k });
    });
    it.marks = marks;
}

// Al escribir, los trozos se mueven con sus palabras
function canvasShiftMarks(marks, before, after) {
    const max = Math.min(before.length, after.length);
    let p = 0, q = 0;
    while (p < max && before[p] === after[p]) p++;
    while (q < max - p && before[before.length - 1 - q] === after[after.length - 1 - q]) q++;
    const end = before.length - q, delta = after.length - before.length;
    return marks.map(m => ({
        k: m.k,
        s: m.s >= end ? m.s + delta : m.s <= p ? m.s : after.length - q,
        e: m.e <= p ? m.e : m.e >= end ? m.e + delta : p,
    })).filter(m => m.s < m.e);
}

function normalizeCanvas(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const num = (v, min, max, d) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d);
    const one = (v, list, d) => (list.includes(v) ? v : d);
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const validId = v => typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v);
    const items = [], blocksUsed = new Set();
    (Array.isArray(src.items) ? src.items : []).slice(0, CANVAS_MAX_ITEMS).forEach(it => {
        if (!it || !validId(it.id) || items.some(x => x.id === it.id) || !Object.hasOwn(CANVAS_TYPES, it.type)) return;
        if (it.type === 'block' && (!PROFILE_BLOCKS.some(([id]) => id === it.block) || blocksUsed.has(it.block))) return;
        const o = {
            id: it.id, type: it.type,
            x: num(it.x, -1100, 1180, 0), y: num(it.y, -200, 8000, 0),
            w: num(it.w, 24, 1400, 200), h: num(it.h, 16, 3000, 200), r: num(it.r, -180, 180, 0),
        };
        if (CANVAS_TEXT.includes(o.type)) {
            o.size  = num(it.size, 10, 260, 28);
            o.font  = it.font !== 'inter' && Object.hasOwn(PROFILE_FONTS, it.font || '') ? it.font : '';      // '' = Inter, la de BitRevs
            o.align = one(it.align, ['left', 'center', 'right'], 'left');
            // Lo guardado antes de poder elegirlo se queda como se veía: nombres en negrita, lyrics en cursiva
            const heavy = o.type === 'name' ? canvasBoldName(o.font) : ['caveat', 'unbounded'].includes(o.font);
            o.bold   = typeof it.bold === 'boolean' ? it.bold : heavy;
            o.italic = typeof it.italic === 'boolean' ? it.italic : o.type === 'lyrics';
            o.underline = it.underline === true;
            o.strike    = it.strike === true;
        }
        if (CANVAS_TEXT.includes(o.type) || o.type === 'box') o.color = /^#[0-9a-f]{6}$/i.test(it.color) ? it.color.toLowerCase() : '';
        if (o.type === 'text') { o.text = str(it.text, 500); o.by = str(it.by, 80); }
        if (o.type === 'lyrics') {
            o.text = str(it.text, 320).split('\n').slice(0, CANVAS_LYRICS_LINES).join('\n');
            o.by = str(it.by, 80);
        }
        if (o.type === 'text' || o.type === 'lyrics') {
            o.marks = (Array.isArray(it.marks) ? it.marks : []).slice(0, 300)
                .filter(m => m && CANVAS_STYLES.includes(m.k) && Number.isInteger(m.s) && Number.isInteger(m.e) && m.s >= 0 && m.s < m.e)
                .map(m => ({ s: m.s, e: Math.min(m.e, o.text.length), k: m.k })).filter(m => m.s < m.e);
        }
        if (o.type === 'cover' || o.type === 'lyrics') {
            const ref = it.ref && typeof it.ref === 'object' ? it.ref : {};
            o.ref = ['albums', 'movies', 'series'].includes(ref.store) && ref.id != null ? { store: ref.store, id: String(ref.id) } : null;
        }
        if (o.type === 'cover') o.badge = it.badge === true;
        if (o.type === 'scene' || o.type === 'image') o.image = pfOwnImage(it.image) ? it.image : null;
        if (o.type === 'scene') { o.text = str(it.text, 160); o.caption = one(it.caption, Object.keys(CANVAS_CAPTIONS), 'subtitle'); }
        if (CANVAS_PICS.includes(o.type)) {
            o.fx = num(it.fx, 0, 100, 50); o.fy = num(it.fy, 0, 100, 50); o.zoom = num(it.zoom, 100, 400, 100);
        }
        if (CANVAS_PICS.includes(o.type) || o.type === 'box') {
            o.shape  = one(it.shape, Object.keys(CANVAS_SHAPES), 'soft');
            o.shadow = it.shadow === true;
        }
        if (CANVAS_PICS.includes(o.type) || o.type === 'box') o.alpha = num(it.alpha, 5, 100, 100);
        if (o.type === 'block') { o.block = it.block; blocksUsed.add(it.block); }
        items.push(o);
    });
    let mobile = null;
    if (src.mobile && typeof src.mobile === 'object') {
        mobile = {};
        items.forEach(({ id }) => {
            const p = Object.hasOwn(src.mobile, id) ? src.mobile[id] : null;
            if (!p) return;
            mobile[id] = { x: num(p.x, -360, 380, 0), y: num(p.y, -200, 20000, 0), w: num(p.w, 24, 700, 200), h: num(p.h, 16, 3000, 200) };
            const s = num(p.s, 8, 260, 0);
            if (s) mobile[id].s = s;
        });
    }
    return { on: src.on === true, items, mobile };
}

// ── COLOCACIÓN EN MÓVIL ───────────────────────────────────────────────────
const canvasFont = (it, w, own) => own || (w === it.w ? it.size : Math.max(CANVAS_MIN_FONT, it.size * w / it.w));

// Lo que se toca va junto (el nombre encima de una foto sigue encima); los grupos se reparten en filas de arriba abajo
function canvasAutoMobile(items) {
    const W = CANVAS_W.mobile, PAD = 14, GAP = 14, FULL = W - PAD * 2;
    const groups = [];
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    items.forEach(it => {
        const touching = it.type === 'block' ? [] : groups.filter(g => g[0].type !== 'block' && g.some(o => hit(o, it)));
        const joined = touching.flat().concat(it);
        touching.forEach(g => groups.splice(groups.indexOf(g), 1));
        groups.push(joined);
    });
    const boxes = groups.map(g => {
        const x = Math.min(...g.map(i => i.x)), y = Math.min(...g.map(i => i.y));
        return { g, x, y, w: Math.max(...g.map(i => i.x + i.w)) - x, h: Math.max(...g.map(i => i.y + i.h)) - y };
    });
    boxes.forEach(b => {
        const only = b.g.length === 1 ? b.g[0] : null;
        if (only?.type === 'block') { b.mw = FULL; b.mh = b.h; return; }
        b.mw = only && CANVAS_TEXT.includes(only.type) ? Math.min(FULL, Math.max(b.w * 0.7, 220))
            : b.w <= 420 ? Math.min(FULL, Math.max(100, b.w * 0.62)) : FULL;
        const s = b.mw / b.w;
        // Si la letra ha llegado a su mínimo, ocupa más líneas de las que tocarían
        const grow = only && CANVAS_TEXT.includes(only.type) ? (canvasFont(only, b.mw) / (only.size * s)) ** 2 : 1;
        b.mh = b.h * s * grow;
    });
    // Filas: lo que en el lienzo grande está más o menos a la misma altura
    boxes.sort((a, b) => (Math.abs(a.y - b.y) < 60 ? a.x - b.x : a.y - b.y));
    const out = {};
    let y = PAD, row = [];
    const flush = () => {
        if (!row.length) return;
        const total = row.reduce((s, b) => s + b.mw, 0) + GAP * (row.length - 1);
        const height = Math.max(...row.map(b => b.mh));
        let x = (W - total) / 2;
        row.forEach(b => {
            const s = b.mw / b.w, top = y + (height - b.mh) / 2;
            b.g.forEach(i => {
                out[i.id] = { x: Math.round(x + (i.x - b.x) * s), y: Math.round(top + (i.y - b.y) * s),
                    w: Math.round(i.w * s), h: Math.round(b.g.length === 1 ? b.mh : i.h * s) };
            });
            x += b.mw + GAP;
        });
        y += height + GAP;
        row = [];
    };
    boxes.forEach(b => {
        if (row.length && row.reduce((s, r) => s + r.mw + GAP, 0) + b.mw > FULL) flush();
        row.push(b);
    });
    flush();
    return out;
}

// Posición de cada elemento según el dispositivo. Los añadidos después de retocar el móvil van debajo de lo que hay.
function canvasLayout(canvas, device) {
    if (device !== 'mobile') return Object.fromEntries(canvas.items.map(i => [i.id, i]));
    if (!canvas.mobile) return canvasAutoMobile(canvas.items);
    const out = { ...canvas.mobile };
    const missing = canvas.items.filter(i => !out[i.id]);
    if (missing.length) {
        const bottom = Math.max(0, ...Object.values(out).map(p => p.y + p.h));
        Object.entries(canvasAutoMobile(missing)).forEach(([id, p]) => { out[id] = { ...p, y: p.y + bottom }; });
    }
    return out;
}

const canvasFindItem = ref => (ref && profileItems[ref.store]?.find(i => String(i.id) === ref.id)) || null;

// ── PINTAR Y EDITAR ───────────────────────────────────────────────────────
const profileCanvas = (() => {
    const main = document.querySelector('main');
    const wrap = document.getElementById('profile-canvas');
    const stage = document.getElementById('cv-stage');
    const parking = document.getElementById('cv-parking');       // bloques que no están en el lienzo
    const sel = document.getElementById('cv-selection');
    const gapsBox = document.getElementById('cv-gaps');
    const els = new Map();                                       // id → elemento
    const blockEls = Object.fromEntries(PROFILE_BLOCKS.map(([id, elId]) => [id, document.getElementById(elId)]));

    let current = null;      // lienzo que se está viendo
    let ctx = {};
    let scale = 1;
    let zoom = 1;            // lupa del editor; no se guarda
    let layout = {};
    let edit = null;         // { get, before, change, select } mientras se edita
    let device = null;       // dispositivo forzado desde el editor
    let selected = null;
    let framing = false;     // arrastrar mueve la foto dentro de su marco

    const deviceNow = () => device || (window.innerWidth < 700 ? 'mobile' : 'desktop');

    // ── Contenido de cada elemento ──
    function picHtml(it, url, extra = '') {
        const pos = `${it.fx}% ${it.fy}%`;
        const img = url ? `<img src="${url}" alt="" draggable="false" style="object-position:${pos};transform-origin:${pos};transform:scale(${it.zoom / 100})">` : '';
        return `<div class="cv-pic cv-${it.shape}${it.shadow ? ' cv-shadow' : ''}${url ? '' : ' cv-empty'}"${it.alpha < 100 ? ` style="opacity:${it.alpha / 100}"` : ''}><div class="cv-frame">${img}${extra}</div></div>`;
    }
    function textHtml(it, text, tag = 'div') {
        const [, family, , heavy] = PROFILE_FONTS[it.font || 'inter'];
        const css = on => {
            const weight = !on.bold ? 400 : it.type === 'name' ? Math.max(700, heavy) : heavy === 800 ? 800 : 700;
            const line = [on.underline && 'underline', on.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
            return `font-weight:${weight};font-style:${on.italic ? 'italic' : 'normal'};text-decoration:${line}`;
        };
        // Un tramo por cada cambio de estilo
        const marks = it.marks || [];
        const cuts = [...new Set([0, text.length, ...marks.flatMap(m => [m.s, m.e])])].filter(c => c <= text.length).sort((a, b) => a - b);
        const runs = cuts.slice(0, -1).map((from, n) => {
            const on = Object.fromEntries(CANVAS_STYLES.map(k => [k, canvasStyled({ ...it, marks }, k, from)]));
            return `<span style="${css(on)}">${esc(text.slice(from, cuts[n + 1]))}</span>`;
        }).join('');
        // El autor va aparte: no hereda ni la negrita ni el subrayado
        const by = it.by ? `<small>${esc(it.by)}</small>` : '';
        return `<${tag} class="cv-text cv-${it.type}" style="font-family:${esc(family)};text-align:${it.align};${it.color ? `color:${it.color}` : ''}">${runs}${by}</${tag}>`;
    }
    function innerHtml(it) {
        const link = (item, store, html) => {
            if (edit || !item) return html;
            const href = store === 'albums' ? `album.html?id=${encodeURIComponent(item.id)}` : `media-detail.html?type=${store}&id=${encodeURIComponent(item.id)}`;
            return `<a href="${esc(viewHref(href))}" class="cv-link" aria-label="${esc(item.title)}">${html}</a>`;
        };
        switch (it.type) {
            case 'name':   return textHtml(it, ctx.name || '', 'h1');
            case 'bio':    return textHtml(it, ctx.bio || (edit ? 'Tu bio' : ''));
            case 'text':   return textHtml(it, it.text || (edit ? 'Escribe aquí tu frase' : ''));
            case 'lyrics': { const i = canvasFindItem(it.ref); return link(i, it.ref?.store, textHtml(it, it.text || (edit ? 'Pega aquí un trozo\nde la letra' : ''))); }
            case 'avatar': {
                const url = safeImg(ctx.avatar);
                return picHtml(it, url, url ? '' : `<span class="cv-initial">${esc((Array.from(ctx.name || 'U')[0]).toUpperCase())}</span>`);
            }
            case 'banner': return picHtml(it, safeImg(ctx.banner), safeImg(ctx.banner) ? '' : `<div class="cv-gradient" style="background:${getDefaultBannerGradient(ctx.accent)}"></div>`);
            case 'cover': {
                const i = canvasFindItem(it.ref), url = safeImg(i?.coverBase64);
                const badge = it.badge && i && parseFloat(i.rating) > 0 ? `<div class="ps-card-badge" style="background:${getColorByRating(i.rating)}">${formatRating(i.rating)}</div>` : '';
                return link(i, it.ref?.store, picHtml(it, url).replace(/<\/div>$/, `${badge}</div>`));
            }
            case 'image':  return picHtml(it, safeImg(it.image));
            case 'scene': {
                const cap = it.text ? `<div class="cv-caption cv-cap-${it.caption}">${esc(it.text)}</div>` : '';
                // El subtítulo va sobre la imagen; los demás pies, debajo
                return it.caption === 'subtitle' ? picHtml(it, safeImg(it.image), cap) : picHtml(it, safeImg(it.image)) + cap;
            }
            case 'box':    return `<div class="cv-pic cv-${it.shape}${it.shadow ? ' cv-shadow' : ''}"><div class="cv-frame" style="background:${it.color || 'var(--bg-card)'};opacity:${it.alpha / 100}"></div></div>`;
            default:       return '';
        }
    }

    const fontOf = it => (deviceNow() === 'mobile' ? canvasFont(it, layout[it.id].w, layout[it.id].s) : it.size);

    function place(it) {
        const el = els.get(it.id), p = layout[it.id];
        if (!el || !p) return;
        el.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${it.r}deg)`;
        el.style.width = `${p.w}px`;
        el.style.height = CANVAS_TEXT.includes(it.type) ? 'auto' : `${p.h}px`;
        if (it.size) el.style.fontSize = `${fontOf(it)}px`;
    }

    function fit() {
        if (!current?.on) return;
        const W = CANVAS_W[deviceNow()];
        const avail = wrap.clientWidth;
        scale = deviceNow() === 'mobile' && avail > 600 ? 1 : avail / W;     // vista de móvil en el ordenador: tamaño real
        scale *= zoom;
        const bottom = Math.max(200, ...current.items.map(i => {
            const p = layout[i.id];
            return p.y + (CANVAS_TEXT.includes(i.type) ? els.get(i.id)?.offsetHeight || p.h : p.h);
        }));
        const H = bottom + (edit ? 260 : 40);                                // editando, sitio de sobra para bajar cosas
        stage.style.width = `${W}px`;
        stage.style.height = `${H}px`;
        stage.style.transform = `scale(${scale})`;
        stage.style.left = `${Math.max(0, (avail - W * scale) / 2)}px`;
        stage.style.setProperty('--cv-k', 1 / scale);                        // tiradores siempre del mismo tamaño
        wrap.style.height = `${H * scale}px`;
        paintSelection();
    }

    function isEmpty(it, c) {
        if (it.type === 'text' || it.type === 'lyrics') return !it.text.trim();
        if (it.type === 'image' || it.type === 'scene') return !it.image;
        if (it.type === 'cover') return !canvasFindItem(it.ref)?.coverBase64;
        if (it.type === 'bio') return !c.bio;
        return false;
    }

    function render(canvas, newCtx) {
        showGaps(null);          // las medidas de antes ya no valen (deshacer, cambiar de pantalla...)
        const wasOn = !!current?.on;
        // Lo que está sin rellenar solo se ve editando: que no deje huecos a quien visita el perfil
        if (canvas.on && !edit) canvas = { ...canvas, items: canvas.items.filter(i => !isEmpty(i, newCtx || ctx)) };
        current = canvas;
        paintZoom();
        if (newCtx) ctx = newCtx;
        main.classList.toggle('cv-on', canvas.on);
        wrap.classList.toggle('hidden', !canvas.on);
        // El botón Editar (o Amigos, Bloquear...) y el @usuario viven en la tarjeta clásica: aquí, en una barra encima
        const actions = main.querySelector('#btn-edit-profile, .profile-friend-actions');
        const handle = document.getElementById('profile-handle');
        const bar = document.getElementById('cv-bar');
        if (canvas.on !== (actions?.parentNode === bar)) {
            if (canvas.on) bar.append(handle, actions);
            else {
                document.querySelector('.profile-header-row > div').append(handle);
                document.querySelector('.profile-header-row').append(actions);
            }
        }
        if (!canvas.on) {
            Object.values(blockEls).forEach(el => { if (stage.contains(el)) parking.append(el); });   // antes de quitar sus cajas
            if (wasOn) { stage.querySelectorAll('.cv-item').forEach(e => e.remove()); els.clear(); }
            return;                                  // applyProfileBlocks devuelve los bloques a su sitio
        }
        layout = canvasLayout(canvas, deviceNow());
        loadProfileFonts(canvas.items.map(i => i.font || (i.italic || i.marks?.some(m => m.k === 'italic') ? 'inter' : '')).filter(Boolean));

        const usedBlocks = new Set(canvas.items.map(i => i.block).filter(Boolean));
        Object.entries(blockEls).forEach(([id, el]) => {
            el.classList.remove('pf-block-off');
            if (!usedBlocks.has(id) && el.parentNode !== parking) parking.append(el);
        });
        const ids = new Set(canvas.items.map(i => i.id));
        [...els].forEach(([id, el]) => {
            if (ids.has(id)) return;
            const block = el.querySelector(':scope > .profile-section, :scope > .profile-stat-cards');
            if (block) parking.append(block);
            el.remove(); els.delete(id);
        });
        canvas.items.forEach((it, z) => {
            let el = els.get(it.id);
            if (!el) {
                el = document.createElement('div');
                el.dataset.id = it.id;
                els.set(it.id, el);
                stage.insertBefore(el, sel);
            }
            el.className = `cv-item cv-type-${it.type}`;
            el.style.zIndex = z + 1;
            if (edit) { el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', `${CANVAS_TYPES[it.type]}, elemento del lienzo`); }
            else { el.removeAttribute('tabindex'); el.removeAttribute('role'); el.removeAttribute('aria-label'); }
            if (it.type === 'block') { if (blockEls[it.block].parentNode !== el) el.append(blockEls[it.block]); }
            else {
                const html = innerHtml(it);
                if (el._html !== html) { el.innerHTML = html; el._html = html; }     // no recargar imágenes que no cambian
            }
            place(it);
        });
        fit();
    }

    // ── Selección ──
    const item = id => current?.items.find(i => i.id === id);
    function select(id, opts = {}) {
        if (id !== selected) framing = false;
        selected = id && item(id) ? id : null;
        showGaps(null);
        paintSelection();
        if (!opts.silent) edit?.select(selected);
    }
    function paintSelection() {
        const it = edit && selected ? item(selected) : null;
        sel.classList.toggle('hidden', !it);
        stage.classList.toggle('cv-framing', framing);
        if (!it) return;
        const p = layout[it.id];
        const h = CANVAS_TEXT.includes(it.type) ? els.get(it.id).offsetHeight : p.h;
        sel.style.width = `${p.w}px`;
        sel.style.height = `${h}px`;
        sel.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${it.r}deg)`;
        sel.classList.toggle('cv-short', h * scale < 60);      // en lo bajito, los lados no se pisan con las esquinas
    }

    // ── Márgenes: distancia a los vecinos, como en Canva ──
    // Cada elemento como rectángulo por ejes: a = el eje que se mide, b = el otro. Los girados, por lo que ocupan.
    function rectOf(i, axis, p = layout[i.id]) {
        const h = els.get(i.id)?.offsetHeight || p.h, rad = i.r * Math.PI / 180;
        const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
        const w2 = (p.w * c + h * s) / 2, h2 = (p.w * s + h * c) / 2, cx = p.x + p.w / 2, cy = p.y + h / 2;
        return axis === 'x' ? { id: i.id, a0: cx - w2, a1: cx + w2, b0: cy - h2, b1: cy + h2 }
            : { id: i.id, a0: cy - h2, a1: cy + h2, b0: cx - w2, b1: cx + w2 };
    }
    const rects = (axis, skip) => current.items.filter(i => i.id !== skip && layout[i.id]).map(i => rectOf(i, axis));
    const linesOf = r => [r.a0, (r.a0 + r.a1) / 2, r.a1];
    const stageLines = axis => { const W = CANVAS_W[deviceNow()]; return axis === 'x' ? [0, 20, W / 2, W - 20, W] : []; };
    const inside = (r, o) => r.a0 >= o.a0 && r.a1 <= o.a1 && r.b0 >= o.b0 && r.b1 <= o.b1;
    const facing = (r, s) => r.b0 < s.b1 && s.b0 < r.b1;
    const nextTo = (r, list) => list.filter(o => o.a0 >= r.a1 && facing(r, o)).sort((m, n) => m.a0 - n.a0)[0];
    const prevTo = (r, list) => list.filter(o => o.a1 <= r.a0 && facing(r, o)).sort((m, n) => n.a1 - m.a1)[0];
    const gapOf = (from, to) => ({ from, to, size: to.a0 - from.a1 });
    // Huecos entre los demás elementos: con los que se compara el que se mueve
    const otherGaps = list => list.map(r => [r, nextTo(r, list)]).filter(([, n]) => n).map(([r, n]) => gapOf(r, n)).filter(g => g.size > 0);

    // Imán de márgenes: centrado entre dos vecinos, o con el mismo hueco que ya hay entre otros
    function snapGap(axis, id, me) {
        const list = rects(axis, id), T = 6 / scale;
        const prev = prevTo(me, list), next = nextTo(me, list);
        const moves = [];
        if (prev && next) moves.push(((next.a0 - me.a1) - (me.a0 - prev.a1)) / 2);
        otherGaps(list).forEach(({ size }) => {
            if (prev) moves.push(prev.a1 + size - me.a0);
            if (next) moves.push(next.a0 - size - me.a1);
        });
        const d = moves.filter(m => Math.abs(m) <= T).sort((m, n) => Math.abs(m) - Math.abs(n))[0];
        return d === undefined ? null : { d };
    }

    let gapsTimer = null;
    function showGaps(id) {
        clearTimeout(gapsTimer);
        gapsBox.innerHTML = '';
        if (!id || !edit || !layout[id]) return;
        const refs = new Set();          // con quién se compara: se marca su contorno
        const add = (cls, style, html = '') => {
            const el = document.createElement('div');
            el.className = cls;
            Object.entries(style).forEach(([k, v]) => { el.style[k] = `${v}px`; });
            el.innerHTML = html;
            gapsBox.append(el);
        };
        const found = [];
        ['x', 'y'].forEach(axis => {
            const all = rects(axis), me = all.find(r => r.id === id), list = all.filter(r => r.id !== id);
            // Alineación: una línea por cada borde o centro que coincide, de un elemento al otro
            linesOf(me).forEach(at => {
                const same = list.filter(o => linesOf(o).some(l => Math.abs(l - at) <= 0.6));
                const page = stageLines(axis).some(l => Math.abs(l - at) <= 0.6);
                if (!same.length && !page) return;
                same.forEach(o => refs.add(o.id));
                const from = page ? 0 : Math.min(me.b0, ...same.map(o => o.b0)) - 8;
                const to = page ? (axis === 'x' ? stage.offsetHeight : stage.offsetWidth) : Math.max(me.b1, ...same.map(o => o.b1)) + 8;
                add(`cv-guide cv-guide-${axis}`, axis === 'x' ? { left: at, top: from, height: to - from } : { top: at, left: from, width: to - from });
            });
            // Encima de otro: márgenes hasta sus bordes. Y al revés, si es él quien contiene a otros.
            const area = o => (o.a1 - o.a0) * (o.b1 - o.b0);
            const holder = list.filter(o => inside(me, o)).sort((m, n) => area(m) - area(n))[0];
            const held = holder ? [] : list.filter(o => inside(o, me));
            const edges = (out, r) => [gapOf({ ...r, a1: out.a0 }, r), gapOf(r, { ...r, a0: out.a1 })];
            const prev = prevTo(me, list), next = nextTo(me, list);
            let mine = [prev && gapOf(prev, me), next && gapOf(me, next)];
            if (holder) {
                refs.add(holder.id);
                mine = edges(holder, me).map((g, n) => (mine[n] && mine[n].size < g.size ? mine[n] : g));
            } else if (held.length) {
                const all4 = k => held.map(o => o[k]);
                mine.push(...edges(me, { a0: Math.min(...all4('a0')), a1: Math.max(...all4('a1')), b0: Math.min(...all4('b0')), b1: Math.max(...all4('b1')) }));
            }
            mine = mine.filter(g => g && Math.round(g.size) > 0);
            // De los demás, solo los que miden lo mismo: son los que confirman que está igualado
            const same = otherGaps(list).filter(g => mine.some(m => Math.abs(m.size - g.size) <= 1));
            [...mine, ...same].forEach(g => found.push({ ...g, axis }));
        });
        found.forEach(g => {
            // Se admite 1 px: entre dos vecinos con hueco impar no hay centro exacto
            const twins = found.filter(o => Math.abs(o.size - g.size) <= 1);
            const mid = (Math.max(g.from.b0, g.to.b0) + Math.min(g.from.b1, g.to.b1)) / 2;
            add(`cv-gap cv-gap-${g.axis}${twins.length > 1 ? ' cv-gap-equal' : ''}`,
                g.axis === 'x' ? { left: g.from.a1, top: mid, width: g.size } : { top: g.from.a1, left: mid, height: g.size },
                `<span>${Math.round(Math.min(...twins.map(o => o.size)))}</span>`);
        });
        refs.forEach(o => { const r = rectOf(item(o), 'x'); add('cv-ref', { left: r.a0, top: r.b0, width: r.a1 - r.a0, height: r.b1 - r.b0 }); });
    }
    // Solo salen al mover o cambiar de tamaño; al soltar, un segundo más para leerlos
    function hideGapsSoon() {
        clearTimeout(gapsTimer);
        gapsTimer = setTimeout(() => { gapsBox.innerHTML = ''; }, 1000);
    }

    // ── Gestos: mover, escalar, girar y encuadrar ──
    // En móvil, el primer retoque guarda la colocación automática como punto de partida
    function ownLayout() {
        const c = edit.get();
        if (deviceNow() === 'mobile') {
            const auto = canvasLayout(c, 'mobile');
            c.mobile = Object.fromEntries(c.items.map(i => {
                const { x, y, w, h, s } = auto[i.id];
                // La letra se apunta aparte: estrechar la caja no debe encogerla
                return [i.id, i.size ? { x, y, w, h, s: Math.round(canvasFont(i, w, s)) } : { x, y, w, h }];
            }));
        }
        current = c;
        layout = canvasLayout(c, deviceNow());
    }

    // Imán: bordes y centro de los demás elementos y del lienzo
    function nearestLine(axis, id, points) {
        const lines = [...stageLines(axis), ...rects(axis, id).flatMap(linesOf)];
        let r = null;
        lines.forEach(l => points.forEach(p => {
            const d = l - p;
            if (Math.abs(d) <= 6 / scale && (!r || Math.abs(d) < Math.abs(r.d))) r = { d };
        }));
        return r;
    }
    // Entre alinear bordes e igualar márgenes, gana lo que quede más cerca
    function snap(axis, id, p) {
        const me = rectOf(item(id), axis, p);
        const g = nearestLine(axis, id, linesOf(me)), m = snapGap(axis, id, me);
        return (g && m ? (Math.abs(m.d) < Math.abs(g.d) ? m : g) : g || m)?.d || 0;
    }

    // ── Lupa: Ctrl + rueda (o pellizco en el panel táctil) y los botones de abajo ──
    const zoomBar = document.getElementById('cv-zoom');
    // El punto (x, y) de la pantalla se queda quieto mientras lo demás crece
    function setZoom(z, x, y) {
        const r = stage.getBoundingClientRect(), px = (x - r.left) / scale, py = (y - r.top) / scale;
        zoom = Math.min(4, Math.max(0.5, z));
        if (Math.abs(zoom - 1) < 0.03) zoom = 1;
        paintZoom();
        fit();
        const to = stage.getBoundingClientRect();
        wrap.scrollLeft += to.left + px * scale - x;
        window.scrollBy({ top: to.top + py * scale - y, behavior: 'instant' });
    }
    function paintZoom() {
        zoomBar.classList.toggle('hidden', !edit || !current?.on);
        wrap.classList.toggle('cv-zoomed', zoom > 1);
        zoomBar.querySelector('[data-zoom="reset"]').textContent = `${Math.round(zoom * 100)} %`;
    }
    wrap.addEventListener('wheel', e => {
        if (!edit || !e.ctrlKey) return;
        e.preventDefault();
        setZoom(zoom * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.003), e.clientX, e.clientY);
    }, { passive: false });
    zoomBar.addEventListener('click', e => {
        const act = e.target.closest('button')?.dataset.zoom;
        if (!act) return;
        // Hacia lo seleccionado si está a la vista; si no, hacia el centro
        const view = wrap.getBoundingClientRect(), s = selected && sel.getBoundingClientRect();
        let x = (view.left + view.right) / 2, y = window.innerHeight / 2;
        if (s && s.bottom > 0 && s.top < window.innerHeight && s.right > view.left && s.left < view.right) { x = (s.left + s.right) / 2; y = (s.top + s.bottom) / 2; }
        setZoom(act === 'in' ? zoom * 1.25 : act === 'out' ? zoom / 1.25 : 1, x, y);
    });
    // Arrastrar el fondo pasea por el lienzo; un clic sin mover, `onClick`
    function pan(e, onClick) {
        e.preventDefault();
        let x = e.clientX, y = e.clientY, moved = false;
        const move = ev => {
            if (!moved && Math.hypot(ev.clientX - x, ev.clientY - y) < 4) return;
            moved = true;
            stage.classList.add('cv-panning');
            wrap.scrollLeft -= ev.clientX - x;
            window.scrollBy({ top: y - ev.clientY, behavior: 'instant' });
            x = ev.clientX; y = ev.clientY;
        };
        const end = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            stage.classList.remove('cv-panning');
            if (!moved) onClick?.();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
    }
    stage.addEventListener('mousedown', e => { if (edit && e.button === 1) e.preventDefault(); });   // sin el desplazamiento automático del navegador

    stage.addEventListener('pointerdown', e => {
        if (edit && e.button === 1) { pan(e); return; }          // con la rueda pulsada, también encima de los elementos
        if (!edit || e.button) return;
        const handle = e.target.closest('[data-handle]')?.dataset.handle;
        const id = handle ? selected : e.target.closest('.cv-item')?.dataset.id;
        if (!id) { if (e.pointerType === 'touch') select(null); else pan(e, () => select(null)); return; }
        e.preventDefault();
        if (id !== selected) select(id);
        els.get(id).focus({ preventScroll: true });

        const start = { x: e.clientX, y: e.clientY, scroll: window.scrollY, left: wrap.scrollLeft };
        const it0 = { ...item(id) }, p0 = { ...layout[id] };
        const h0 = els.get(id).offsetHeight, f0 = it0.size ? fontOf(it0) : 0;
        const rad = it0.r * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
        const rect = stage.getBoundingClientRect();
        const center = { x: rect.left + (p0.x + p0.w / 2) * scale, y: rect.top + (p0.y + h0 / 2) * scale };
        const mode = handle || (framing ? 'frame' : 'move');
        // Qué lado sigue al ratón: esquinas nw, ne, sw y se; en los laterales, solo el ancho
        const corner = ['nw', 'ne', 'sw', 'se'].includes(mode);
        const sx = mode === 'left' || mode === 'nw' || mode === 'sw' ? -1 : 1;
        const sy = mode === 'nw' || mode === 'ne' ? -1 : 1;
        let moved = false;

        const onMove = ev => {
            let dx = (ev.clientX - start.x + wrap.scrollLeft - start.left) / scale, dy = (ev.clientY - start.y + window.scrollY - start.scroll) / scale;
            if (!moved) {
                if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;   // un clic no mueve nada
                moved = true;
                edit.before();
                ownLayout();
                stage.classList.add('cv-dragging');
            }
            const it = item(id), p = layout[id];
            if (mode === 'move') {
                // Cerca del borde de la pantalla, la página acompaña
                if (ev.clientY > window.innerHeight - 50) window.scrollBy(0, 14);
                else if (ev.clientY < 90) window.scrollBy(0, -14);
                if (zoom > 1) {
                    const view = wrap.getBoundingClientRect();
                    if (ev.clientX > view.right - 30) wrap.scrollLeft += 14;
                    else if (ev.clientX < view.left + 30) wrap.scrollLeft -= 14;
                }
                p.x = p0.x + dx; p.y = p0.y + dy;
                const sxy = ev.altKey ? [0, 0] : [snap('x', id, p), snap('y', id, p)];
                p.x = Math.round(p.x + sxy[0]); p.y = Math.round(p.y + sxy[1]);
            } else if (mode === 'rotate') {
                let deg = Math.atan2(ev.clientY - center.y, ev.clientX - center.x) * 180 / Math.PI - 90;
                deg = ((Math.round(deg) + 540) % 360) - 180;
                const right = Math.round(deg / 45) * 45;
                it.r = !ev.altKey && Math.abs(deg - right) <= 4 ? (right === -180 ? 180 : right) : deg;
            } else if (corner || mode === 'left' || mode === 'right') {
                // En los ejes del elemento, aunque esté girado, y sin que se mueva el lado contrario.
                // Los lados cambian solo el ancho (el texto se parte en más líneas); la esquina, el tamaño entero.
                const text = CANVAS_TEXT.includes(it.type);
                const min = text ? 40 : 24;
                // El borde que se estira también se engancha a los demás (girado no: sus lados no van rectos)
                if (!it.r && !ev.altKey) {
                    dx += nearestLine('x', id, [(sx > 0 ? p0.x + p0.w : p0.x) + dx])?.d || 0;
                    if (corner) dy += nearestLine('y', id, [(sy > 0 ? p0.y + p0.h : p0.y) + dy])?.d || 0;
                }
                let w = Math.round(Math.max(min, p0.w + sx * (dx * cos + dy * sin)));
                let h = text ? h0 : p0.h;
                if (corner && text) {
                    const f = Math.min(260, Math.max(10, Math.floor(f0 * w / p0.w)));
                    w = Math.round(p0.w * f / f0);               // caja y letra crecen igual: las líneas no se parten de otra forma
                    if (deviceNow() === 'mobile') p.s = f; else it.size = f;
                } else if (corner) {
                    h = CANVAS_LOCK.includes(it.type) !== ev.shiftKey ? w * p0.h / p0.w : Math.max(16, p0.h + sy * (dy * cos - dx * sin));
                }
                p.w = w;
                if (text) { place(it); h = els.get(id).offsetHeight; }
                const ox = sx * (w - p0.w) / 2, oy = sy * (h - (text ? h0 : p0.h)) / 2;
                const cy0 = p0.y + (text ? h0 : p0.h) / 2;
                p.h = Math.round(h);
                p.x = Math.round(p0.x + p0.w / 2 + ox * cos - oy * sin - w / 2);
                p.y = Math.round(cy0 + ox * sin + oy * cos - h / 2);
            } else {
                it.fx = Math.round(Math.min(100, Math.max(0, it0.fx - dx / p0.w * 100 * (100 / it0.zoom + 0.5))));
                it.fy = Math.round(Math.min(100, Math.max(0, it0.fy - dy / p0.h * 100 * (100 / it0.zoom + 0.5))));
                const img = els.get(id).querySelector('img');
                if (img) img.style.objectPosition = img.style.transformOrigin = `${it.fx}% ${it.fy}%`;
                return;
            }
            place(it);
            paintSelection();
            showGaps(id);
        };
        const onEnd = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onEnd);
            window.removeEventListener('pointercancel', onEnd);
            stage.classList.remove('cv-dragging');
            if (moved && edit) { measure(); edit.change(); if (mode !== 'frame') showGaps(id); }
            hideGapsSoon();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onEnd);
        window.addEventListener('pointercancel', onEnd);
    });

    // La altura de los textos la decide su contenido: se apunta para poder colocar el móvil solo
    function measure() {
        if (!edit || deviceNow() === 'mobile') return;
        edit.get().items.forEach(i => { if (CANVAS_TEXT.includes(i.type) && els.get(i.id)) i.h = els.get(i.id).offsetHeight || i.h; });
    }

    stage.addEventListener('dblclick', e => {
        const it = edit && item(e.target.closest('.cv-item')?.dataset.id || selected);
        if (it && CANVAS_PICS.includes(it.type)) setFraming(true);
        else if (it) edit.focusText();
    });
    stage.addEventListener('focusin', e => {
        const id = e.target.classList.contains('cv-item') ? e.target.dataset.id : null;
        if (edit && id && id !== selected) select(id);
    });
    // Editando, los enlaces y las tarjetas de los bloques no llevan a ningún sitio
    stage.addEventListener('click', e => { if (edit) { e.preventDefault(); e.stopPropagation(); } }, true);
    stage.addEventListener('keydown', e => {
        if (!edit || !selected) return;
        const step = e.shiftKey ? 10 : 1;
        const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (move) {
            e.preventDefault();
            edit.before('keys');
            ownLayout();
            layout[selected].x += move[0]; layout[selected].y += move[1];
            edit.change();
            showGaps(selected);
            hideGapsSoon();
        } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edit.remove(); }
        else if (e.key === 'Escape') { if (framing) setFraming(false); else select(null); }
    });
    function setFraming(on) { framing = on; paintSelection(); edit?.framing(on); }

    new ResizeObserver(() => { if (current?.on) { const d = deviceNow(); if (stage.dataset.device !== d) { stage.dataset.device = d; render(current); } else fit(); } }).observe(wrap);
    document.fonts?.addEventListener?.('loadingdone', () => { if (current?.on) fit(); });

    return {
        render, select, setFraming, measure, ownLayout,
        focus: id => els.get(id)?.focus({ preventScroll: true }),
        showGaps: () => { if (selected) { showGaps(selected); hideGapsSoon(); } },
        fontSize: () => Math.round(fontOf(item(selected))),
        startEdit(hooks) { edit = hooks; device = window.innerWidth < 700 ? 'mobile' : 'desktop'; stage.classList.add('cv-editing'); },
        stopEdit() { edit = null; zoom = 1; wrap.scrollLeft = 0; paintZoom(); fit(); device = null; selected = null; framing = false; stage.classList.remove('cv-editing', 'cv-framing'); paintSelection(); showGaps(null); },
        setDevice(d) { device = d; zoom = 1; wrap.scrollLeft = 0; stage.dataset.device = d; wrap.classList.toggle('cv-phone', d === 'mobile' && window.innerWidth >= 700); if (current) render(current); },
        device: deviceNow,
        selected: () => selected,
        // Punto del lienzo que está a la vista, para que lo nuevo aparezca donde se está mirando
        viewCenter() {
            const r = stage.getBoundingClientRect(), view = wrap.getBoundingClientRect();
            const x = zoom > 1 && deviceNow() === 'desktop' ? Math.round(((view.left + view.right) / 2 - r.left) / scale) : CANVAS_W.desktop / 2;
            return { x, y: Math.max(120, Math.round((window.innerHeight * 0.45 - r.top) / scale)) };
        },
    };
})();

// ── PUNTOS DE PARTIDA ─────────────────────────────────────────────────────
const canvasId = () => 'k' + Math.random().toString(36).slice(2, 10);
const CANVAS_STARTERS = {
    notebook: ['Cuaderno', () => {
        const [a1] = canvasBest('albums', 1), [m1] = canvasBest('movies', 1);
        return [
            { type: 'banner', x: 20, y: 0, w: 1160, h: 430 },
            { type: 'avatar', x: 56, y: 300, w: 92, h: 92, shape: 'circle' },
            { type: 'name', x: 168, y: 318, w: 700, h: 56, size: 46 },
            { type: 'cover', ref: m1, x: 40, y: 480, w: 270, h: 440, badge: false },
            { type: 'cover', ref: a1, x: 350, y: 500, w: 240, h: 240 },
            { type: 'scene', x: 620, y: 480, w: 560, h: 260, text: '' },
            { type: 'text', x: 640, y: 780, w: 520, h: 110, size: 34 },
            { type: 'block', block: 'albums', x: 20, y: 980, w: 1160, h: 250 },
        ];
    }],
    orbit: ['Órbita', () => {
        const items = canvasBest('albums', 5).concat(canvasBest('movies', 3));
        return [
            ...items.map((ref, i) => {
                const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
                return { type: 'cover', ref, x: Math.round(600 + Math.cos(a) * 470 - 85), y: Math.round(430 + Math.sin(a) * 320 - 85),
                    w: 170, h: 170, r: [-8, 6, -4, 9, -6, 5, -9, 4][i], shape: ['polaroid', 'vinyl', 'soft'][i % 3], shadow: true };
            }),
            { type: 'avatar', x: 530, y: 250, w: 140, h: 140, shape: 'circle' },
            { type: 'name', x: 300, y: 410, w: 600, h: 100, size: 84, align: 'center' },
            { type: 'bio', x: 380, y: 530, w: 440, h: 30, size: 20, align: 'center' },
        ];
    }],
    blank: ['En blanco', () => [
        { type: 'name', x: 300, y: 200, w: 600, h: 100, size: 84, align: 'center' },
    ]],
};
function canvasBest(store, n) {
    return profileItems[store].filter(i => i.coverBase64 && parseFloat(i.rating) > 0)
        .sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating)).slice(0, n).map(i => ({ store, id: String(i.id) }));
}
function canvasFromStarter(key) {
    return CANVAS_STARTERS[key][1]().map(i => ({ id: canvasId(), ...i }));
}
