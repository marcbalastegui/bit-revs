// profile-style.js - Estilo del perfil: fondo, fuentes, bloques y pestaña del navegador.
//
// Se guarda en users/{uid}/userProfile/config, junto al nombre y el banner:
//   style:  { bg, fonts, headerColors, tab, blocks, canvas }   (ver PROFILE_STYLE_DEFAULTS; canvas, en profile-canvas.js)
//   bgData: imagen de fondo (URL de Storage, como avatarData y bannerData)
// Sin `style`, el perfil se ve igual que siempre. Quien visita un perfil recibe datos escritos por otra persona:
// TODO pasa por normalizeProfileStyle(), que solo deja colores #rrggbb, números con límites y opciones de estas listas.

// clave: [nombre, familia CSS, familia y grosores para Google Fonts, grosor de los títulos, vale para textos]
const PROFILE_FONTS = {
    inter:      ['Inter',            "'Inter', sans-serif",              'Inter:ital,wght@1,400;1,700;1,900',                            900, true],
    grotesk:    ['Space Grotesk',    "'Space Grotesk', sans-serif",      'Space+Grotesk:wght@400;700',       700, true],
    poppins:    ['Poppins',          "'Poppins', sans-serif",            'Poppins:ital,wght@0,400;0,700;1,400;1,700',             700, true],
    nunito:     ['Nunito',           "'Nunito', sans-serif",             'Nunito:ital,wght@0,400;0,800;1,400;1,800',              800, true],
    lora:       ['Lora',             "'Lora', serif",                    'Lora:ital,wght@0,400;0,700;1,400;1,700',                700, true],
    playfair:   ['Playfair Display', "'Playfair Display', serif",        'Playfair+Display:ital,wght@0,400;0,800;1,400;1,800',    800, true],
    cormorant:  ['Cormorant',        "'Cormorant Garamond', serif",      'Cormorant+Garamond:ital,wght@0,500;0,700;1,500;1,700',  700, true],
    typewriter: ['Courier Prime',    "'Courier Prime', monospace",       'Courier+Prime:ital,wght@0,400;0,700;1,400;1,700',       700, true],
    mono:       ['Space Mono',       "'Space Mono', monospace",          'Space+Mono:ital,wght@0,400;0,700;1,400;1,700',          700, true],
    abril:      ['Abril Fatface',    "'Abril Fatface', serif",           'Abril+Fatface',                    400, false],
    bebas:      ['Bebas Neue',       "'Bebas Neue', sans-serif",         'Bebas+Neue',                       400, false],
    anton:      ['Anton',            "'Anton', sans-serif",              'Anton',                            400, false],
    unbounded:  ['Unbounded',        "'Unbounded', sans-serif",          'Unbounded:wght@400;700',               700, false],
    caveat:     ['Caveat',           "'Caveat', cursive",                'Caveat:wght@400;700',                  700, false],
    marker:     ['Permanent Marker', "'Permanent Marker', cursive",      'Permanent+Marker',                 400, false],
    pixel:      ['Press Start 2P',   "'Press Start 2P', monospace",      'Press+Start+2P',                   400, false],
};

// Bloques del perfil, en su orden por defecto: [id, elemento, título por defecto ('' = sin título)]
const PROFILE_BLOCKS = [
    ['stats',    'profile-stat-cards', ''],
    ['albums',   'section-albums',     'Mejores álbumes'],
    ['movies',   'section-movies',     'Películas mejor valoradas'],
    ['series',   'section-series',     'Series mejor valoradas'],
    ['articles', 'section-articles',   'Artículos'],
    ['activity', 'section-activity',   'Actividad reciente'],
];
const PROFILE_BG_TYPES  = ['none', 'color', 'gradient', 'image', 'cover'];
const PROFILE_TAB_ICONS = ['default', 'letter', 'avatar'];

const PROFILE_STYLE_DEFAULTS = {
    bg: {
        type: 'none',               // none = el tema de siempre
        c1: '#14121f', c2: '#3a1c4a', angle: 160,
        cover: null,                // { store: 'albums' | 'movies' | 'series', id }; null = tu mejor álbum
        blur: 24, veil: 70,         // solo imagen y portada: desenfoque (px) y velo del color c1 (%)
        grain: 0,                   // grano de película (%)
    },
    fonts: { title: 'inter', text: 'inter' },
    headerColors: true,             // la cabecera de la web también coge los colores
    headerAlpha: 100,               // opacidad de esa cabecera (%)
    tab: { icon: 'default', title: '' },
    blocks: PROFILE_BLOCKS.map(([id]) => ({ id, visible: true, title: '' })),
};

function normalizeProfileStyle(raw) {
    const D = PROFILE_STYLE_DEFAULTS;
    const obj   = v => (v && typeof v === 'object' ? v : {});
    const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
    const num   = (v, min, max, d) => (typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d);
    const one   = (v, list, d) => (list.includes(v) ? v : d);
    const text  = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const s = obj(raw), bg = obj(s.bg), fonts = obj(s.fonts), tab = obj(s.tab), cover = obj(bg.cover);
    const fontKeys = Object.keys(PROFILE_FONTS);

    const known = PROFILE_BLOCKS.map(([id]) => id);
    const blocks = [];
    (Array.isArray(s.blocks) ? s.blocks : []).forEach(b => {
        if (!b || !known.includes(b.id) || blocks.some(x => x.id === b.id)) return;
        blocks.push({ id: b.id, visible: b.visible !== false, title: text(b.title, 40) });
    });
    // Un bloque nuevo (de una versión posterior) entra detrás del que tiene antes en la lista
    known.forEach((id, i) => {
        if (blocks.some(b => b.id === id)) return;
        blocks.splice(blocks.findIndex(b => b.id === known[i - 1]) + 1, 0, { id, visible: true, title: '' });
    });

    return {
        bg: {
            type:  one(bg.type, PROFILE_BG_TYPES, D.bg.type),
            c1:    color(bg.c1, D.bg.c1),
            c2:    color(bg.c2, D.bg.c2),
            angle: num(bg.angle, 0, 360, D.bg.angle),
            cover: ['albums', 'movies', 'series'].includes(cover.store) && cover.id != null
                ? { store: cover.store, id: String(cover.id) } : null,
            blur:  num(bg.blur, 0, 60, D.bg.blur),
            veil:  num(bg.veil, 0, 95, D.bg.veil),
            grain: bg.grain === true ? 16 : num(bg.grain, 0, 100, D.bg.grain),      // antes era sí o no
        },
        fonts: {
            title: one(fonts.title, fontKeys, D.fonts.title),
            text:  one(fonts.text, fontKeys.filter(k => PROFILE_FONTS[k][4]), D.fonts.text),
        },
        headerColors: s.headerColors !== false,
        headerAlpha: num(s.headerAlpha, 0, 100, D.headerAlpha),
        tab: { icon: one(tab.icon, PROFILE_TAB_ICONS, 'default'), title: text(tab.title, 40) },
        blocks,
        canvas: normalizeCanvas(s.canvas),
    };
}

// ── COLORES ───────────────────────────────────────────────────────────────
const pfRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
// Mezcla: t = 0 → a, t = 1 → b
function pfMix(a, b, t) {
    const x = pfRgb(a), y = pfRgb(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function pfLum(hex) {
    const c = pfRgb(hex).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function pfContrast(a, b) {
    const x = pfLum(a), y = pfLum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Del fondo elegido salen los demás colores. El del texto no se elige: es el claro u oscuro que mejor se lee.
// `contrast` es el peor caso (en una imagen, un punto blanco o negro puro bajo el velo).
function profileColors(bg) {
    if (bg.type === 'none') return null;
    const veil = bg.veil / 100;
    const ends = bg.type === 'gradient' ? [bg.c1, bg.c2]
        : bg.type === 'color' ? [bg.c1]
        : [pfMix('#000000', bg.c1, veil), pfMix('#ffffff', bg.c1, veil)];
    const base  = bg.type === 'gradient' ? pfMix(bg.c1, bg.c2, 0.5) : bg.c1;
    // En imagen y portada manda el color del velo, que es el que se ve de media
    const inkOn = bg.type === 'gradient' ? ends : [base];
    const worst = (ink, list) => Math.min(...list.map(c => pfContrast(ink, c)));
    const [LIGHT, DARK] = ['#f5f5f5', '#141414'];
    const ink   = worst(LIGHT, inkOn) >= worst(DARK, inkOn) ? LIGHT : DARK;
    const other = ink === LIGHT ? '#000000' : '#ffffff';
    // Tarjetas un poco más cerca del texto; si el fondo es un tono medio, hacia el otro lado para no perder contraste
    const card  = pfContrast(ink, base) > 7 ? pfMix(base, ink, 0.06) : pfMix(base, other, 0.14);
    let muted = ink;
    for (let t = 0.32; t >= 0; t -= 0.04) {
        const m = pfMix(ink, base, t);
        if (worst(m, [card, ...inkOn]) >= 4.5) { muted = m; break; }
    }
    return { base, ink, muted, card, dark: ink === LIGHT, contrast: worst(ink, ends),
        second: pfMix(card, ink, 0.08), border: pfMix(card, ink, 0.16) };
}

const PF_VARS = c => ({
    '--bg-primary': c.base, '--bg-secondary': c.second, '--bg-card': c.card, '--bg-input': c.second,
    '--text-main': c.ink, '--text-muted': c.muted, '--border-color': c.border,
    '--shadow-subtle': 'none', 'color-scheme': c.dark ? 'dark' : 'light',
});
function pfSetVars(el, colors) {
    if (!el) return;
    if (colors) Object.entries(PF_VARS(colors)).forEach(([k, v]) => el.style.setProperty(k, v));
    else Object.keys(PF_VARS({})).forEach(k => el.style.removeProperty(k));
}

// ── FUENTES ───────────────────────────────────────────────────────────────
const _pfFontsLoaded = new Set();
function loadProfileFonts(keys) {
    const wanted = keys.filter(k => PROFILE_FONTS[k]?.[2] && !_pfFontsLoaded.has(k));
    if (!wanted.length) return;
    wanted.forEach(k => _pfFontsLoaded.add(k));
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?${wanted.map(k => 'family=' + PROFILE_FONTS[k][2]).join('&')}&display=swap`;
    document.head.appendChild(link);
}

// ── FONDO ─────────────────────────────────────────────────────────────────
// Solo imágenes subidas a BitRevs (o recién elegidas): así un perfil no puede cargar una URL de fuera
const pfOwnImage = u => typeof u === 'string'
    && (/^data:image\/(png|jpe?g|gif|webp|avif);/i.test(u) || u.startsWith('https://firebasestorage.googleapis.com/'));
const pfCssUrl = u => `url("${String(u).replace(/["\\\n\r]/g, encodeURIComponent)}")`;

let profileItems = { albums: [], movies: [], series: [] };   // lo rellena profile.js al cargar

// Portada elegida para el fondo; sin elegir (o si ya no existe), la de tu álbum mejor puntuado
function profileCoverItem(cover) {
    const found = cover && profileItems[cover.store]?.find(i => String(i.id) === cover.id);
    if (found?.coverBase64) return found;
    return [...profileItems.albums, ...profileItems.movies, ...profileItems.series]
        .filter(i => i.coverBase64 && parseFloat(i.rating) > 0)
        .sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating))[0] || null;
}

function paintProfileBackground(bg, bgData) {
    let layer = document.getElementById('pf-bg');
    if (bg.type === 'none') { layer?.remove(); return; }
    if (!layer) {
        layer = document.createElement('div');
        layer.id = 'pf-bg';
        layer.setAttribute('aria-hidden', 'true');
        layer.innerHTML = '<div class="pf-bg-img"></div><div class="pf-bg-veil"></div><div class="pf-bg-grain"></div>';
        document.body.prepend(layer);
    }
    const [img, veil, grain] = layer.children;
    const url = bg.type === 'image' ? (pfOwnImage(bgData) ? bgData : '')
        : bg.type === 'cover' ? safeImg(profileCoverItem(bg.cover)?.coverBase64).replace(/&amp;/g, '&') : '';
    layer.style.background = bg.type === 'gradient' ? `linear-gradient(${bg.angle}deg, ${bg.c1}, ${bg.c2})` : bg.c1;
    img.style.backgroundImage = url ? pfCssUrl(url) : 'none';
    img.style.filter = url && bg.blur ? `blur(${bg.blur}px)` : 'none';
    img.style.inset  = `-${bg.blur * 2}px`;          // el desenfoque aclara los bordes: que queden fuera
    veil.style.background = url ? bg.c1 : 'none';
    veil.style.opacity    = bg.veil / 100;
    grain.style.display   = bg.grain ? '' : 'none';
    grain.style.opacity   = bg.grain / 100;
}

// ── PESTAÑA DEL NAVEGADOR ─────────────────────────────────────────────────
let _pfTabDefaults = null;
function applyProfileTab(tab, colors, ctx) {
    const link = document.querySelector('link[rel="icon"]');
    if (!_pfTabDefaults) _pfTabDefaults = { title: document.title, icon: link?.getAttribute('href') };
    const title = tab.title.trim();
    document.title = title ? `${title} · BitRevs` : _pfTabDefaults.title;
    if (link) {
        let href = _pfTabDefaults.icon;
        if (tab.icon === 'avatar' && pfOwnImage(ctx.avatar)) href = ctx.avatar;
        if (tab.icon === 'letter') {
            const accent = /^#[0-9a-f]{6}$/i.test(ctx.accent) ? ctx.accent : '#FF66CC';
            const ink = pfContrast('#ffffff', accent) >= pfContrast('#141414', accent) ? '#ffffff' : '#141414';
            const letter = esc((Array.from(ctx.name || 'B')[0] || 'B').toUpperCase());
            href = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${accent}"/><text x="32" y="46" font-family="Arial, sans-serif" font-size="40" font-weight="700" text-anchor="middle" fill="${ink}">${letter}</text></svg>`);
        }
        link.removeAttribute('type');                // deja de ser siempre PNG
        if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    }
    // Color de la barra del navegador, en los que lo admiten (sobre todo móviles)
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!colors) { meta?.remove(); return; }
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
    meta.content = colors.base;
}

// ── APLICAR ───────────────────────────────────────────────────────────────
function applyProfileBlocks(blocks) {
    const main = document.querySelector('main');
    const els = blocks.map(b => document.getElementById(PROFILE_BLOCKS.find(([id]) => id === b.id)[1]));
    const now = [...main.children].filter(el => els.includes(el));
    // Solo se mueven si cambia el orden: recolocarlos pierde el desplazamiento de las filas
    if (els.some((el, i) => el !== now[i])) els.forEach(el => el && main.appendChild(el));
    blocks.forEach((b, i) => {
        if (!els[i]) return;
        els[i].classList.toggle('pf-block-off', !b.visible);
        paintBlockTitle(b);
    });
}
function paintBlockTitle(b) {
    const [, elId, text] = PROFILE_BLOCKS.find(([id]) => id === b.id);
    const title = document.querySelector(`#${elId} .profile-section-title`);
    if (title) title.textContent = b.title.trim() || text;
}

// ctx: { bgData, accent, name, bio, avatar, banner }
function applyProfileStyle(raw, ctx = {}) {
    const s = normalizeProfileStyle(raw);
    const main = document.querySelector('main');
    const colors = profileColors(s.bg);

    document.documentElement.classList.toggle('pf-custom-bg', !!colors);
    pfSetVars(main, colors);
    const header = document.querySelector('header');
    pfSetVars(header, s.headerColors ? colors : null);
    header.classList.toggle('pf-header-clear', s.headerAlpha < 100);
    header.style.setProperty('--pf-header-alpha', `${s.headerAlpha}%`);
    paintProfileBackground(s.bg, ctx.bgData);

    loadProfileFonts([s.fonts.title, s.fonts.text]);
    const title = PROFILE_FONTS[s.fonts.title];
    main.classList.toggle('pf-fonts', s.fonts.title !== 'inter' || s.fonts.text !== 'inter');
    main.style.setProperty('--pf-title', title[1]);
    main.style.setProperty('--pf-title-weight', title[3]);
    main.style.setProperty('--pf-text', PROFILE_FONTS[s.fonts.text][1]);

    profileCanvas.render(s.canvas, ctx);
    if (s.canvas.on) s.blocks.forEach(b => paintBlockTitle(b));
    else applyProfileBlocks(s.blocks);
    applyProfileTab(s.tab, colors, ctx);
}
