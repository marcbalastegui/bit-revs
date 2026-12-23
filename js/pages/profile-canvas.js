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
        }
        if (CANVAS_TEXT.includes(o.type) || o.type === 'box') o.color = /^#[0-9a-f]{6}$/i.test(it.color) ? it.color.toLowerCase() : '';
        if (o.type === 'text') { o.text = str(it.text, 500); o.by = str(it.by, 80); }
        if (o.type === 'lyrics') {
            o.text = str(it.text, 320).split('\n').slice(0, CANVAS_LYRICS_LINES).join('\n');
            o.by = str(it.by, 80);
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
        if (o.type === 'box') o.alpha = num(it.alpha, 5, 100, 100);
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
    const guideX = document.getElementById('cv-guide-x'), guideY = document.getElementById('cv-guide-y');
    const els = new Map();                                       // id → elemento
    const blockEls = Object.fromEntries(PROFILE_BLOCKS.map(([id, elId]) => [id, document.getElementById(elId)]));

    let current = null;      // lienzo que se está viendo
    let ctx = {};
    let scale = 1;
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
        return `<div class="cv-pic cv-${it.shape}${it.shadow ? ' cv-shadow' : ''}${url ? '' : ' cv-empty'}"><div class="cv-frame">${img}${extra}</div></div>`;
    }
    function textHtml(it, text, tag = 'div') {
        const font = PROFILE_FONTS[it.font];
        const family = (font || PROFILE_FONTS.inter)[1];
        const weight = it.type === 'name' ? (font || PROFILE_FONTS.inter)[3] : 400;
        const by = it.by ? `<small>${esc(it.by)}</small>` : '';
        return `<${tag} class="cv-text cv-${it.type}" style="font-family:${esc(family)};font-weight:${weight};text-align:${it.align};${it.color ? `color:${it.color}` : ''}">${esc(text)}${by}</${tag}>`;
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
        const wasOn = !!current?.on;
        // Lo que está sin rellenar solo se ve editando: que no deje huecos a quien visita el perfil
        if (canvas.on && !edit) canvas = { ...canvas, items: canvas.items.filter(i => !isEmpty(i, newCtx || ctx)) };
        current = canvas;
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
        loadProfileFonts(canvas.items.map(i => i.font).filter(Boolean));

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
    function snap(id, p, h) {
        const W = CANVAS_W[deviceNow()], T = 6 / scale;
        const xs = [0, 20, W / 2, W - 20, W], ys = [];
        current.items.forEach(o => {
            if (o.id === id || o.r) return;
            const q = layout[o.id], qh = els.get(o.id)?.offsetHeight || q.h;
            xs.push(q.x, q.x + q.w / 2, q.x + q.w);
            ys.push(q.y, q.y + qh / 2, q.y + qh);
        });
        const best = (lines, start, size) => {
            let r = null;
            lines.forEach(l => [0, size / 2, size].forEach(o => {
                const d = l - (start + o);
                if (Math.abs(d) <= T && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, l };
            }));
            return r;
        };
        return [best(xs, p.x, p.w), best(ys, p.y, h)];
    }
    function guides(gx, gy) {
        guideX.classList.toggle('hidden', !gx);
        guideY.classList.toggle('hidden', !gy);
        if (gx) guideX.style.left = `${gx.l}px`;
        if (gy) guideY.style.top = `${gy.l}px`;
    }

    stage.addEventListener('pointerdown', e => {
        if (!edit || e.button) return;
        const handle = e.target.closest('[data-handle]')?.dataset.handle;
        const id = handle ? selected : e.target.closest('.cv-item')?.dataset.id;
        if (!id) { select(null); return; }
        e.preventDefault();
        if (id !== selected) select(id);
        els.get(id).focus({ preventScroll: true });

        const start = { x: e.clientX, y: e.clientY, scroll: window.scrollY };
        const it0 = { ...item(id) }, p0 = { ...layout[id] };
        const h0 = els.get(id).offsetHeight, f0 = it0.size ? fontOf(it0) : 0;
        const rad = it0.r * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
        const rect = stage.getBoundingClientRect();
        const center = { x: rect.left + (p0.x + p0.w / 2) * scale, y: rect.top + (p0.y + h0 / 2) * scale };
        const mode = handle || (framing ? 'frame' : 'move');
        let moved = false;

        const onMove = ev => {
            const dx = (ev.clientX - start.x) / scale, dy = (ev.clientY - start.y + window.scrollY - start.scroll) / scale;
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
                p.x = p0.x + dx; p.y = p0.y + dy;
                const [gx, gy] = ev.altKey || it.r ? [null, null] : snap(id, p, h0);
                p.x = Math.round(p.x + (gx?.d || 0)); p.y = Math.round(p.y + (gy?.d || 0));
                guides(gx, gy);
            } else if (mode === 'rotate') {
                let deg = Math.atan2(ev.clientY - center.y, ev.clientX - center.x) * 180 / Math.PI - 90;
                deg = ((Math.round(deg) + 540) % 360) - 180;
                const right = Math.round(deg / 45) * 45;
                it.r = !ev.altKey && Math.abs(deg - right) <= 4 ? (right === -180 ? 180 : right) : deg;
            } else if (mode === 'resize' || mode === 'left' || mode === 'right') {
                // En los ejes del elemento, aunque esté girado, y sin que se mueva el lado contrario.
                // Los lados cambian solo el ancho (el texto se parte en más líneas); la esquina, el tamaño entero.
                const text = CANVAS_TEXT.includes(it.type), side = mode === 'left' ? -1 : 1;
                const min = text ? 40 : 24;
                let w = Math.round(Math.max(min, p0.w + side * (dx * cos + dy * sin)));
                let h = text ? h0 : p0.h;
                if (mode === 'resize' && text) {
                    const f = Math.min(260, Math.max(10, Math.floor(f0 * w / p0.w)));
                    w = Math.round(p0.w * f / f0);               // caja y letra crecen igual: las líneas no se parten de otra forma
                    if (deviceNow() === 'mobile') p.s = f; else it.size = f;
                } else if (mode === 'resize') {
                    h = CANVAS_LOCK.includes(it.type) !== ev.shiftKey ? w * p0.h / p0.w : Math.max(16, p0.h - dx * sin + dy * cos);
                }
                p.w = w;
                if (text) { place(it); h = els.get(id).offsetHeight; }
                const ox = side * (w - p0.w) / 2, oy = (h - (text ? h0 : p0.h)) / 2;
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
        };
        const onEnd = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onEnd);
            window.removeEventListener('pointercancel', onEnd);
            guides(null, null);
            stage.classList.remove('cv-dragging');
            if (moved && edit) { measure(); edit.change(); }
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
        } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edit.remove(); }
        else if (e.key === 'Escape') { if (framing) setFraming(false); else select(null); }
    });
    function setFraming(on) { framing = on; paintSelection(); edit?.framing(on); }

    new ResizeObserver(() => { if (current?.on) { const d = deviceNow(); if (stage.dataset.device !== d) { stage.dataset.device = d; render(current); } else fit(); } }).observe(wrap);
    document.fonts?.addEventListener?.('loadingdone', () => { if (current?.on) fit(); });

    return {
        render, select, setFraming, measure, ownLayout,
        focus: id => els.get(id)?.focus({ preventScroll: true }),
        fontSize: () => Math.round(fontOf(item(selected))),
        startEdit(hooks) { edit = hooks; device = window.innerWidth < 700 ? 'mobile' : 'desktop'; stage.classList.add('cv-editing'); },
        stopEdit() { edit = null; device = null; selected = null; framing = false; stage.classList.remove('cv-editing', 'cv-framing'); paintSelection(); },
        setDevice(d) { device = d; stage.dataset.device = d; wrap.classList.toggle('cv-phone', d === 'mobile' && window.innerWidth >= 700); if (current) render(current); },
        device: deviceNow,
        selected: () => selected,
        // Punto del lienzo que está a la vista, para que lo nuevo aparezca donde se está mirando
        viewCenter() {
            const r = stage.getBoundingClientRect();
            return { x: CANVAS_W.desktop / 2, y: Math.max(120, Math.round((window.innerHeight * 0.45 - r.top) / scale)) };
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
