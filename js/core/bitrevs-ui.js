// bitrevs-ui.js - Alertas y confirmaciones con diseño propio

// Inyectar el HTML del sistema de diálogos al cargar
(function injectDialogs() {
    if (document.getElementById('br-dialog-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'br-dialog-overlay';
    overlay.style.cssText = `
        position: fixed; inset: 0;
        background: rgba(0,0,0,0.5);
        backdrop-filter: blur(4px);
        display: flex; align-items: center; justify-content: center;
        z-index: 9999;
        opacity: 0; visibility: hidden;
        transition: opacity 0.2s, visibility 0.2s;
    `;

    overlay.innerHTML = `
        <div id="br-dialog-box" style="
            background: var(--bg-card);
            border-radius: 16px;
            padding: 32px;
            width: 100%;
            max-width: 400px;
            box-shadow: 0 20px 60px rgba(0,0,0,0.2);
            transform: translateY(12px);
            transition: transform 0.2s;
            font-family: 'Inter', -apple-system, sans-serif;
        ">
            <h3 id="br-dialog-title" style="
                font-size: 1.2rem;
                font-weight: 800;
                color: var(--text-main);
                margin: 0 0 10px;
                letter-spacing: -0.3px;
            "></h3>
            <p id="br-dialog-message" style="
                font-size: 0.92rem;
                color: var(--text-muted);
                line-height: 1.6;
                margin: 0 0 24px;
            "></p>
            <div id="br-dialog-actions" style="
                display: flex;
                justify-content: flex-end;
                gap: 10px;
            ">
                <button id="br-dialog-cancel" style="
                    background: var(--bg-secondary);
                    color: var(--text-main);
                    border: none;
                    padding: 10px 20px;
                    border-radius: 10px;
                    font-weight: 700;
                    font-size: 0.9rem;
                    cursor: pointer;
                    font-family: inherit;
                    transition: background 0.15s;
                ">Cancelar</button>
                <button id="br-dialog-confirm" style="
                    background: var(--accent-red);
                    color: white;
                    border: none;
                    padding: 10px 20px;
                    border-radius: 10px;
                    font-weight: 700;
                    font-size: 0.9rem;
                    cursor: pointer;
                    font-family: inherit;
                    transition: background 0.15s;
                ">Aceptar</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    const dialogBox = overlay.querySelector('#br-dialog-box');
    dialogBox.setAttribute('role', 'alertdialog');
    dialogBox.setAttribute('aria-modal', 'true');
    dialogBox.setAttribute('aria-labelledby', 'br-dialog-title');
    dialogBox.setAttribute('aria-describedby', 'br-dialog-message');

    // Hover en botones
    const cancelBtn  = overlay.querySelector('#br-dialog-cancel');
    const confirmBtn = overlay.querySelector('#br-dialog-confirm');
    cancelBtn.addEventListener('mouseover',  () => cancelBtn.style.background  = 'var(--border-color)');
    cancelBtn.addEventListener('mouseout',   () => cancelBtn.style.background  = 'var(--bg-secondary)');
    confirmBtn.addEventListener('mouseover', () => confirmBtn.style.background = '#c12a36');
    confirmBtn.addEventListener('mouseout',  () => confirmBtn.style.background = 'var(--accent-red)');
})();

// ── SHOW / HIDE ───────────────────────────────────────────────────────────
function brShowDialog(title, message, showCancel = false) {
    return new Promise((resolve) => {
        const overlay    = document.getElementById('br-dialog-overlay');
        const box        = document.getElementById('br-dialog-box');
        const titleEl    = document.getElementById('br-dialog-title');
        const messageEl  = document.getElementById('br-dialog-message');
        const cancelBtn  = document.getElementById('br-dialog-cancel');
        const confirmBtn = document.getElementById('br-dialog-confirm');

        titleEl.textContent   = title;
        messageEl.textContent = message;
        cancelBtn.style.display  = showCancel ? 'block' : 'none';
        confirmBtn.textContent   = showCancel ? 'Confirmar' : 'Aceptar';

        // Mostrar
        const opener = document.activeElement;
        // visibility sin transición al abrir: si no, el navegador aún lo ve oculto y rechaza el foco
        overlay.style.transition = 'opacity 0.2s';
        overlay.style.visibility = 'visible';
        overlay.style.opacity    = '1';
        box.style.transform      = 'translateY(0)';
        // Foco dentro del aviso. Si es "¿Seguro?", en Cancelar: Enter sin mirar no borra nada.
        const firstBtn = showCancel ? cancelBtn : confirmBtn;
        firstBtn.focus();

        const close = (result) => {
            overlay.style.transition = 'opacity 0.2s, visibility 0.2s';
            overlay.style.opacity    = '0';
            overlay.style.visibility = 'hidden';
            box.style.transform      = 'translateY(12px)';
            confirmBtn.removeEventListener('click', onConfirm);
            cancelBtn.removeEventListener('click',  onCancel);
            document.removeEventListener('keydown', onKey, true);
            if (opener && opener.isConnected && opener !== document.body) opener.focus();
            resolve(result);
        };

        const onConfirm = () => close(true);
        const onCancel  = () => close(false);

        confirmBtn.addEventListener('click', onConfirm);
        cancelBtn.addEventListener('click',  onCancel);

        // Escape cierra; Tab no sale del aviso
        const onKey = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); return; }
            if (e.key === 'Tab') {
                e.preventDefault();
                const btns = showCancel ? [cancelBtn, confirmBtn] : [confirmBtn];
                const i = btns.indexOf(document.activeElement);
                btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus();
            }
        };
        document.addEventListener('keydown', onKey, true);
    });
}

// ── API PÚBLICA ───────────────────────────────────────────────────────────

// Reemplaza alert() — solo botón Aceptar
window.brAlert = function(message, title = 'BitRevs') {
    return brShowDialog(title, message, false);
};

// Reemplaza confirm() — botones Cancelar + Confirmar
window.brConfirm = function(message, title = '¿Seguro?') {
    return brShowDialog(title, message, true);
};

// ── PÁGINA NO ENCONTRADA ─────────────────────────────────────────────────
// Para páginas de detalle cuando el id de la URL no existe (enlace viejo o borrado).
window.brRenderNotFound = function(container, message, backHref, backLabel) {
    if (!container) return;
    container.innerHTML = `
        <div style="text-align:center; padding:80px 20px; color:var(--text-muted);">
            <p style="font-size:1.1rem; font-weight:700; color:var(--text-main); margin-bottom:8px;">${message}</p>
            <p style="margin-bottom:20px;">Puede que se haya borrado o que el enlace sea antiguo.</p>
            <a href="${backHref}" class="save-btn" style="text-decoration:none; display:inline-block;">${backLabel}</a>
        </div>`;
};

// ── FILAS DESLIZABLES (Inicio, Perfil...) ─────────────────────────────────
// brRenderScrollRow(contenedor, items, renderItem): pinta los primeros elementos y va
// añadiendo más al acercarse al final de la fila, hasta el máximo de Ajustes (25 o 50).
// renderItem(item) devuelve el HTML de una tarjeta.
window.brRenderScrollRow = function(container, items, renderItem, opts = {}) {
    if (!container) return;
    const rowsMax = typeof setting === 'function' ? setting('display.rowsMax', 50) : 50;
    const max  = Math.min(items.length, opts.max || rowsMax);
    const step = opts.step || 12;
    let shown  = 0;

    if (container._brRowScroll) container.removeEventListener('scroll', container._brRowScroll);
    container.innerHTML = '';

    const appendMore = () => {
        if (shown >= max) return false;
        const next = items.slice(shown, Math.min(shown + step, max));
        container.insertAdjacentHTML('beforeend', next.map(renderItem).join(''));
        shown += next.length;
        return true;
    };
    const nearEnd = () => container.scrollLeft + container.clientWidth > container.scrollWidth - 480;
    const onScroll = () => { if (nearEnd()) appendMore(); };

    appendMore();
    // Si todo lo cargado cabe en pantalla, cargar más hasta llenar la fila
    let guard = 0;
    while (shown < max && container.scrollWidth <= container.clientWidth + 480 && guard++ < 10) appendMore();

    container._brRowScroll = onScroll;
    container.addEventListener('scroll', onScroll, { passive: true });
};

// Arrastrar con el ratón cualquier fila horizontal (en móvil ya se desliza con el dedo).
// Si se ha arrastrado, el clic que llega al soltar no abre la tarjeta.
(function initDragScroll() {
    const ROWS = '.home-scroll-grid, .profile-scroll-row, .timeline-strip, [data-drag-scroll]';
    let row = null, startX = 0, startLeft = 0, moved = false, swallowClick = false;

    document.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        const target = e.target.closest(ROWS);
        if (!target || target.scrollWidth <= target.clientWidth) return;
        row = target; startX = e.clientX; startLeft = target.scrollLeft; moved = false;
    });
    document.addEventListener('mousemove', e => {
        if (!row) return;
        const dx = e.clientX - startX;
        if (!moved && Math.abs(dx) > 6) { moved = true; row.classList.add('is-dragging'); }
        if (moved) { row.scrollLeft = startLeft - dx; e.preventDefault(); }
    });
    document.addEventListener('mouseup', () => {
        if (!row) return;
        row.classList.remove('is-dragging');
        if (moved) { swallowClick = true; setTimeout(() => { swallowClick = false; }, 0); }
        row = null;
    });
    document.addEventListener('click', e => {
        if (swallowClick) { e.preventDefault(); e.stopPropagation(); swallowClick = false; }
    }, true);
    // Que el navegador no intente "arrastrar" las imágenes de las tarjetas
    document.addEventListener('dragstart', e => { if (e.target.closest(ROWS)) e.preventDefault(); });
})();

// ── VISTA NORMAL / MINI-CUADRÍCULA (Música, Películas, Series) ───────────
// Markup: <div class="view-toggle" data-grid="ID-de-la-cuadrícula" data-setting="defaults.musicView">
//           <button class="view-toggle-btn" data-view="mini">…</button>
//           <button class="view-toggle-btn" data-view="normal">…</button>
//         </div>
// La mini-cuadrícula solo enseña portada + nota (.card-mini-badge). Se guarda en Ajustes.
(function initViewToggles() {
    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('.view-toggle[data-grid]').forEach(group => {
            const grid = document.getElementById(group.dataset.grid);
            const path = group.dataset.setting;
            if (!grid) return;

            const apply = view => {
                grid.classList.toggle('mini-grid', view === 'mini');
                group.querySelectorAll('.view-toggle-btn').forEach(btn => {
                    const isActive = btn.dataset.view === view;
                    btn.classList.toggle('active', isActive);
                    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
                });
            };

            apply((path && window.brSettings && brSettings.get(path)) || 'normal');

            group.querySelectorAll('.view-toggle-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    apply(btn.dataset.view);
                    if (path && window.brSettings) brSettings.set(path, btn.dataset.view);
                });
            });
        });
    });
})();

// ── SPOTIFY BUTTON (todas las páginas) ───────────────────────────────────
(function injectSpotifyHeaderBtn() {
    const SPOTIFY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="9"/>
        <path d="M7.5 10.3c3-1 6.2-1 9.2.2"/>
        <path d="M8 13.4c2.5-.8 5-.8 7.4.1"/>
        <path d="M8.6 16.3c1.8-.5 3.6-.5 5.3.1"/>
    </svg>`;

    function spotifyIsConnected() {
        return !!(localStorage.getItem('spotify_refresh_token') || localStorage.getItem('spotify_access_token'));
    }

    const SPOTIFY_KEYS = ['spotify_code_verifier', 'spotify_auth_state', 'spotify_access_token',
                          'spotify_refresh_token', 'spotify_expires_at'];
    const icon = name => `<span class="icon icon-${name}" aria-hidden="true"></span>`;

    function refresh(btn) {
        const connected = spotifyIsConnected();
        btn.classList.toggle('connected', connected);
        btn.title = connected ? 'Spotify conectado' : 'Spotify';
    }

    // Menú: importar datos (historial de reproducción) y conectar / desconectar la cuenta.
    // Son cosas distintas: importar lee los archivos que exportas de Spotify; conectar usa su API.
    function menuItems() {
        const connected = spotifyIsConnected();
        return `
            <button type="button" role="menuitem" data-action="import" title="Escuchas y minutos desde tu historial de Spotify">
                ${icon('upload')}Importar historial
            </button>
            ${connected
                ? `<button type="button" role="menuitem" data-action="disconnect" title="Conectada en este navegador">${icon('unlink')}Desconectar cuenta</button>`
                : `<button type="button" role="menuitem" data-action="connect" title="Sugerencias y portadas al añadir álbumes">${icon('link')}Conectar cuenta</button>`}`;
    }

    async function runAction(action, btn) {
        if (action === 'import') {
            if (typeof window.openSpotifyImport === 'function') window.openSpotifyImport();
            else window.location.href = 'settings.html?spotify=import';
        } else if (action === 'connect') {
            // El Redirect URI de Spotify es music.html: el login tiene que empezar allí
            if (typeof spotifyLogin === 'function' && /\/music(\.html)?$/i.test(window.location.pathname)) spotifyLogin();
            else window.location.href = 'music.html?spotify=connect';
        } else if (action === 'disconnect') {
            const ok = typeof brConfirm === 'function'
                ? await brConfirm('Se cerrará la conexión con tu cuenta de Spotify en este navegador.', 'Desconectar Spotify')
                : confirm('¿Desconectar Spotify?');
            if (!ok) return;
            if (typeof spotifyLogout === 'function') spotifyLogout();
            else SPOTIFY_KEYS.forEach(k => localStorage.removeItem(k));
            refresh(btn);
            document.dispatchEvent(new CustomEvent('br-spotify-changed', { detail: { connected: false } }));
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const existing = document.getElementById('spotify-connect-btn');
        if (existing) { refresh(existing); return; }

        const headerRight = document.querySelector('.header-right');
        if (!headerRight) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'spotify-connect-btn';
        btn.className = 'spotify-connect-btn';
        btn.innerHTML = SPOTIFY_SVG;
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-label', 'Spotify');
        refresh(btn);

        const wrap = document.createElement('div');
        wrap.className = 'spotify-menu';
        const list = document.createElement('div');
        list.className = 'spotify-menu-list';
        list.setAttribute('role', 'menu');
        wrap.append(btn, list);

        const setOpen = open => {
            if (open) {
                list.innerHTML = menuItems();
                // Solo un menú de la cabecera abierto a la vez
                document.dispatchEvent(new CustomEvent('br-header-menu-open', { detail: wrap }));
            }
            wrap.classList.toggle('open', open);
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        btn.addEventListener('click', () => setOpen(!wrap.classList.contains('open')));
        document.addEventListener('br-header-menu-open', e => { if (e.detail !== wrap) setOpen(false); });
        list.addEventListener('click', e => {
            const item = e.target.closest('button[data-action]');
            if (!item) return;
            setOpen(false);
            runAction(item.dataset.action, btn);
        });
        document.addEventListener('click', e => { if (!wrap.contains(e.target)) setOpen(false); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });

        const avatarEl = headerRight.querySelector('.header-avatar');
        const avatar   = avatarEl ? (avatarEl.closest('.avatar-menu') || avatarEl) : null;
        if (avatar) headerRight.insertBefore(wrap, avatar);
        else headerRight.appendChild(wrap);
    });
})();

// ── LETTERBOXD BUTTON (todas las páginas) ────────────────────────────────
// Al lado del de Spotify y con el mismo formato. Abre el importador de Letterboxd
// (js/pages/letterboxd-import.js); fuera de Ajustes, lleva a Ajustes y lo abre allí.
// Apagado si nunca has importado o si la última importación tiene más de
// letterboxd.staleDays días (Ajustes → Datos). Encendido: contorno naranja y logo a color.
(function injectLetterboxdHeaderBtn() {
    // Logo de Letterboxd: tres círculos (naranja, verde, azul) que se solapan;
    // los solapes van en gris azulado, como en el logo original
    const LETTERBOXD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true">
        <defs>
            <clipPath id="lb-clip-orange"><circle cx="4.4"  cy="12" r="4.4"/></clipPath>
            <clipPath id="lb-clip-blue"><circle   cx="19.6" cy="12" r="4.4"/></clipPath>
        </defs>
        <circle class="lb-dot lb-dot-orange" cx="4.4"  cy="12" r="4.4"/>
        <circle class="lb-dot lb-dot-green"  cx="12"   cy="12" r="4.4"/>
        <circle class="lb-dot lb-dot-blue"   cx="19.6" cy="12" r="4.4"/>
        <circle class="lb-overlap" cx="12" cy="12" r="4.4" clip-path="url(#lb-clip-orange)"/>
        <circle class="lb-overlap" cx="12" cy="12" r="4.4" clip-path="url(#lb-clip-blue)"/>
    </svg>`;

    // ¿Hay una importación reciente? Devuelve los días desde la última (o null si no cuenta)
    function letterboxdState() {
        const s    = window.brSettings;
        const last = s ? s.get('letterboxd.lastImportAt') : null;
        if (!last) return { fresh: false, days: null };
        const days  = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
        const limit = Number(s.get('letterboxd.staleDays')) || 0;
        return { fresh: limit === 0 || days <= limit, days };
    }

    function refresh(btn) {
        const { fresh, days } = letterboxdState();
        btn.classList.toggle('imported', fresh);
        const when = days === null ? '' : days === 0 ? 'hoy' : `hace ${days} día${days !== 1 ? 's' : ''}`;
        btn.title = days === null ? 'Importar desde Letterboxd'
            : fresh ? `Letterboxd importado ${when}`
            : `Última importación de Letterboxd ${when}: vuelve a importar`;
        btn.setAttribute('aria-label', btn.title);
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('letterboxd-import-btn')) return;
        const headerRight = document.querySelector('.header-right');
        if (!headerRight) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'letterboxd-import-btn';
        btn.className = 'letterboxd-import-btn';
        btn.innerHTML = LETTERBOXD_SVG;
        refresh(btn);
        btn.addEventListener('click', () => {
            if (typeof window.openLetterboxdImport === 'function') window.openLetterboxdImport();
            else window.location.href = 'settings.html?letterboxd=import';
        });
        // Al importar, al cambiar los días en Ajustes o al llegar los ajustes de la nube
        document.addEventListener('br-settings-changed', () => refresh(btn));

        // Justo antes del de Spotify (o del avatar si aún no está): Letterboxd · Spotify · avatar
        const spotifyBtn = document.getElementById('spotify-connect-btn');
        const spotify  = spotifyBtn ? (spotifyBtn.closest('.spotify-menu') || spotifyBtn) : null;
        const avatarEl = headerRight.querySelector('.header-avatar');
        const avatar   = avatarEl ? (avatarEl.closest('.avatar-menu') || avatarEl) : null;
        const ref = (spotify && spotify.parentNode === headerRight) ? spotify : avatar;
        if (ref) headerRight.insertBefore(btn, ref);
        else headerRight.appendChild(btn);
    });
})();

// ── STATS.FM BUTTON (todas las páginas) ──────────────────────────────────
// Sincronización MANUAL de tus escuchas con stats.fm (js/statsfm/statsfm-sync.js, que se carga
// al pulsar "Sincronizar ahora"). Menú: sincronizar, cuándo fue la última vez y cambiar usuario.
// Encendido (verde) si ya has sincronizado alguna vez.
(function injectStatsfmHeaderBtn() {
    const STATSFM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <rect x="3.6" y="11.5" width="4.4" height="8.5" rx="2.2"/><rect x="9.8" y="4" width="4.4" height="16" rx="2.2"/><rect x="16" y="8.5" width="4.4" height="11.5" rx="2.2"/>
    </svg>`;
    const icon = name => `<span class="icon icon-${name}" aria-hidden="true"></span>`;
    const get  = path => (window.brSettings ? window.brSettings.get(path) : null);

    function lastSyncText() {
        const last = get('statsfm.lastSyncAt');
        if (!last) return 'Nunca sincronizado';
        const mins = Math.floor((Date.now() - new Date(last).getTime()) / 60000);
        if (mins < 1)  return 'Última sync: ahora mismo';
        if (mins < 60) return `Última sync: hace ${mins} min`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `Última sync: hace ${hours} h`;
        const days = Math.floor(hours / 24);
        return `Última sync: hace ${days} día${days !== 1 ? 's' : ''}`;
    }

    function refresh(btn) {
        const synced = !!get('statsfm.lastSyncAt');
        btn.classList.toggle('synced', synced);
        btn.classList.toggle('busy', !!(window.statsfmSync && window.statsfmSync.isRunning()));
        btn.title = synced ? `stats.fm · ${lastSyncText().replace('Última sync: ', 'sincronizado ')}` : 'stats.fm · sin sincronizar';
        btn.setAttribute('aria-label', btn.title);
    }

    // Carga statsfm-sync.js con la misma versión (?v=) que este archivo
    function loadSync() {
        if (window.statsfmSync) return Promise.resolve(window.statsfmSync);
        return new Promise((resolve, reject) => {
            const me = document.querySelector('script[src*="js/core/bitrevs-ui.js"]');
            const v  = me && me.src.includes('?') ? me.src.slice(me.src.indexOf('?')) : '';
            const sc = document.createElement('script');
            sc.src = `js/statsfm/statsfm-sync.js${v}`;
            sc.onload  = () => window.statsfmSync ? resolve(window.statsfmSync) : reject(new Error('stats.fm no cargó'));
            sc.onerror = () => reject(new Error('No se pudo cargar la sincronización de stats.fm'));
            document.head.appendChild(sc);
        });
    }

    function menuItems() {
        const user = get('statsfm.user');
        return `
            <button type="button" role="menuitem" data-action="sync">${icon('history')}Sincronizar ahora</button>
            <div class="menu-note">${lastSyncText()}</div>
            <button type="button" role="menuitem" data-action="user">${icon('pencil')}${user ? `Cambiar usuario (${esc(user)})` : 'Poner usuario'}</button>`;
    }

    async function runAction(action, btn) {
        try {
            const sync = await loadSync();
            if (action === 'sync') {
                const p = sync.run();
                refresh(btn);
                await p;
            } else if (action === 'user') {
                await sync.changeUser();
            }
        } catch (err) {
            if (typeof brAlert === 'function') brAlert(err.message || String(err), 'stats.fm');
        }
        refresh(btn);
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('statsfm-btn')) return;
        const headerRight = document.querySelector('.header-right');
        if (!headerRight) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'statsfm-btn';
        btn.className = 'statsfm-btn';
        btn.innerHTML = STATSFM_SVG;
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        refresh(btn);

        const wrap = document.createElement('div');
        wrap.className = 'spotify-menu statsfm-menu';
        const list = document.createElement('div');
        list.className = 'spotify-menu-list';
        list.setAttribute('role', 'menu');
        wrap.append(btn, list);

        const setOpen = open => {
            if (open) {
                list.innerHTML = menuItems();
                document.dispatchEvent(new CustomEvent('br-header-menu-open', { detail: wrap }));
            }
            wrap.classList.toggle('open', open);
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        btn.addEventListener('click', () => setOpen(!wrap.classList.contains('open')));
        document.addEventListener('br-header-menu-open', e => { if (e.detail !== wrap) setOpen(false); });
        list.addEventListener('click', e => {
            const item = e.target.closest('button[data-action]');
            if (!item) return;
            setOpen(false);
            runAction(item.dataset.action, btn);
        });
        document.addEventListener('click', e => { if (!wrap.contains(e.target)) setOpen(false); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
        document.addEventListener('br-settings-changed', () => refresh(btn));
        document.addEventListener('br-statsfm-synced', () => refresh(btn));

        // Letterboxd · Spotify · stats.fm · avatar
        const avatarEl = headerRight.querySelector('.header-avatar');
        const avatar   = avatarEl ? (avatarEl.closest('.avatar-menu') || avatarEl) : null;
        if (avatar && avatar.parentNode === headerRight) headerRight.insertBefore(wrap, avatar);
        else headerRight.appendChild(wrap);
    });

    // Para Ajustes → Datos
    window.brStatsfm = { load: loadSync, lastSyncText };
})();

// ── BRILLO EN EL BORDE DE LAS TARJETAS ──────────────────────────────────
// Al pasar el ratón, el borde se ilumina alrededor del puntero (en vez de que la tarjeta
// suba). Se añade un <span class="br-glow"> a la tarjeta la primera vez y se le pasa la
// posición del ratón con --mx / --my. Para añadir un tipo de tarjeta: GLOW_CARDS y el CSS.
(function initCardGlow() {
    const GLOW_CARDS = '.album-card, .stat-card[onclick], .genre-movie-card, .ps-card, .scene-card, .dir-movie-card, .genre-album-card, .collection-card, .col-item, .home-card, .home-artist-card, .home-flashback-card, .timeline-card, .home-mosaic-card';
    document.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse') return;
        const card = e.target.closest?.(GLOW_CARDS);
        if (!card) return;
        let glow = card.lastElementChild;
        if (!glow || !glow.classList.contains('br-glow')) {
            glow = document.createElement('span');
            glow.className = 'br-glow';
            glow.setAttribute('aria-hidden', 'true');
            card.appendChild(glow);
        }
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
    }, { passive: true });
})();

// ── DESPLEGABLES (<select>) CON EL ESTILO DE LOS MENÚS DE BITREVS ─────────
// El <select> se queda tal cual (aspecto cerrado, valor y eventos 'change' de cada
// página no cambian); solo se sustituye la lista que se abre por una propia, igual
// que los menús de la cabecera. En pantallas táctiles se usa la nativa del móvil.
// Para dejar uno con la lista nativa: <select data-native>.
(function initCustomSelects() {
    const fine = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
    const usable = sel => sel && sel.tagName === 'SELECT' && !sel.multiple && !sel.disabled
        && !sel.hasAttribute('data-native') && sel.size <= 1 && (!fine || fine.matches);
    let open = null;   // { sel, menu }

    function close(refocus) {
        if (!open) return;
        open.menu.remove();
        if (refocus) open.sel.focus();
        open = null;
    }

    function place(sel, menu) {
        const r = sel.getBoundingClientRect();
        menu.style.minWidth = `${Math.max(r.width, 180)}px`;
        const below = window.innerHeight - r.bottom;
        const h = Math.min(menu.scrollHeight, 320);
        menu.style.left = `${Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)}px`;
        menu.style.top = (below < h + 12 && r.top > below) ? `${r.top - h - 6}px` : `${r.bottom + 6}px`;
    }

    function choose(sel, value) {
        close(true);
        if (sel.value === value) return;
        sel.value = value;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function openFor(sel) {
        close(false);
        document.dispatchEvent(new CustomEvent('br-header-menu-open', { detail: null }));
        const menu = document.createElement('div');
        menu.className = 'br-select-menu';
        menu.setAttribute('role', 'listbox');
        [...sel.options].forEach(o => {
            if (o.hidden) return;
            const item = document.createElement('button');
            item.type = 'button';
            item.setAttribute('role', 'option');
            item.dataset.value = o.value;
            item.disabled = o.disabled;
            item.className = o.selected ? 'selected' : '';
            item.setAttribute('aria-selected', o.selected ? 'true' : 'false');
            item.innerHTML = `<span class="br-select-label"></span><span class="icon icon-check" aria-hidden="true"></span>`;
            item.firstChild.textContent = o.textContent;
            menu.appendChild(item);
        });
        menu.addEventListener('mousedown', e => e.preventDefault());   // no perder el foco del select
        menu.addEventListener('click', e => {
            const item = e.target.closest('button[data-value]');
            if (item && !item.disabled) choose(sel, item.dataset.value);
        });
        document.body.appendChild(menu);
        place(sel, menu);
        open = { sel, menu };
        const current = menu.querySelector('.selected') || menu.querySelector('button:not(:disabled)');
        if (current) { current.classList.add('active'); current.scrollIntoView({ block: 'nearest' }); }
    }

    function move(dir) {
        const items = [...open.menu.querySelectorAll('button:not(:disabled)')];
        const i = items.findIndex(b => b.classList.contains('active'));
        const next = items[Math.max(0, Math.min(items.length - 1, i + dir))];
        items.forEach(b => b.classList.remove('active'));
        if (next) { next.classList.add('active'); next.scrollIntoView({ block: 'nearest' }); }
    }

    document.addEventListener('mousedown', e => {
        const sel = e.target.closest('select');
        if (usable(sel) && e.button === 0) {
            e.preventDefault();                                     // sin la lista nativa
            if (open && open.sel === sel) close(true);
            else { sel.focus(); openFor(sel); }
            return;
        }
        if (open && !open.menu.contains(e.target)) close(false);
    });
    document.addEventListener('keydown', e => {
        if (open) {
            if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(e.key === 'Escape'); }
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
            else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                const active = open.menu.querySelector('button.active');
                if (active) choose(open.sel, active.dataset.value);
            }
            return;
        }
        const sel = e.target;
        if (usable(sel) && (e.key === 'Enter' || e.key === ' ' || (e.altKey && e.key === 'ArrowDown'))) {
            e.preventDefault();
            openFor(sel);
        }
    });
    // Si la página se mueve, la lista se cierra (como la nativa)
    window.addEventListener('scroll', e => { if (open && !open.menu.contains(e.target)) close(false); }, true);
    window.addEventListener('resize', () => close(false));
    document.addEventListener('br-header-menu-open', e => { if (e.detail) close(false); });
})();

// ═══════════════════════════════════════════════════════════════════════════
// BUSCADOR GLOBAL
// ═══════════════════════════════════════════════════════════════════════════
(function initGlobalSearch() {

    // ── INYECTAR UI ──────────────────────────────────────────────────────
    document.addEventListener('DOMContentLoaded', () => {
        const headerRight = document.querySelector('.header-right');
        if (!headerRight) return;

        const wrap = document.createElement('div');
        wrap.className = 'gs-wrap';
        wrap.innerHTML = `
            <svg class="gs-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input type="search" id="gs-input" class="gs-input" placeholder="Buscar…" autocomplete="off" spellcheck="false"
                   role="combobox" aria-label="Buscar en tu BitRevs" aria-expanded="false" aria-controls="gs-results" aria-autocomplete="list">
            <div id="gs-results" class="gs-results" role="listbox" aria-label="Resultados"></div>`;

        // Insert as first child of header-right
        headerRight.insertBefore(wrap, headerRight.firstChild);
        setupSearch();
    });

    // ── ESTADO ───────────────────────────────────────────────────────────
    let _cache     = null;
    let _debounce  = null;
    let _focused   = -1;
    let _results   = [];   // flat list of navigable items

    // ── CONTEXTO ─────────────────────────────────────────────────────────
    function getContext() {
        const page   = (window.location.pathname.split('/').pop() || '').replace('.html', '');
        const params = new URLSearchParams(window.location.search);
        const musicPages = ['music','album','artist','genre','compare','compare-artists'];
        const moviePages = ['movies','director','country','movie-genre'];
        if (musicPages.includes(page)) return 'music';
        if (moviePages.includes(page)) return 'movies';
        if (page === 'series') return 'series';
        if (page === 'media-detail') return params.get('type') === 'movies' ? 'movies' : 'series';
        return 'all';
    }

    // ── CACHÉ ─────────────────────────────────────────────────────────────
    async function loadCache() {
        if (_cache) return _cache;
        const ctx = getContext();
        const c   = { albums: [], movies: [], series: [] };
        try {
            if (ctx === 'all' || ctx === 'music')  c.albums  = await getAllAlbumsFromDB();
            if (ctx === 'all' || ctx === 'movies') c.movies  = await getAllItemsFromDB('movies');
            if (ctx === 'all' || ctx === 'series') c.series  = await getAllItemsFromDB('series');
        } catch(e) {}
        _cache = c;
        return c;
    }

    // ── SCORING ──────────────────────────────────────────────────────────
    // Sin acentos ni mayúsculas: "dano" encuentra "Daño" y "beyonce" a "Beyoncé"
    const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    function score(text, q) {
        if (!text) return 0;
        const t = norm(text), qL = norm(q.trim());
        if (t === qL)              return 100;
        if (t.startsWith(qL))     return 80;
        if (t.includes(' '+qL))   return 60;
        if (t.includes(qL))       return 40;
        return 0;
    }

    // ── BÚSQUEDA ─────────────────────────────────────────────────────────
    async function search(q) {
        if (!q.trim()) { hide(); return; }
        const ctx = getContext();
        const c   = await loadCache();
        const groups = [];

        // Helper
        function col(clr) { return (typeof getColorByRating==='function') ? getColorByRating(clr) : '#666'; }
        function fmt(r)   { return (typeof formatRating==='function') ? formatRating(r) : r; }

        // ── ÁLBUMES ──
        if (ctx==='all'||ctx==='music') {
            const rows = [];
            c.albums.forEach(a => {
                const s = Math.max(score(a.title,q), score(a.artist,q)*0.8);
                if (!s) return;
                const boost = Math.min(20,(a.tracks?.filter(t=>parseFloat(t.rating)>0).length||0))
                            + (parseFloat(a.rating)||0);
                rows.push({ type:'album', title:a.title,
                    sub:`${a.artist||''}${a.year?' · '+a.year:''}`,
                    cover:a.coverBase64, href:`album.html?id=${a.id}`,
                    rating:a.rating, sc:s+boost });
            });
            rows.sort((a,b)=>b.sc-a.sc);
            if (rows.length) groups.push({ label:'Álbumes', items:rows.slice(0,4) });
        }

        // ── CANCIONES ──
        if (ctx==='all'||ctx==='music') {
            const rows=[], seen=new Set();
            c.albums.forEach(a => {
                (a.tracks||[]).forEach(t => {
                    if (t.isInterlude) return;
                    const k = t.title+'__'+(a.artist||'');
                    if (seen.has(k)) return;
                    const s = score(t.title,q);
                    if (!s) return;
                    seen.add(k);
                    rows.push({ type:'track', title:t.title,
                        sub:`${a.artist||''} · ${a.title}`,
                        cover:a.coverBase64, href:`album.html?id=${a.id}`,
                        rating:t.rating, sc:s+(parseFloat(t.rating)||0)+(parseFloat(a.rating)||0)*0.5 });
                });
            });
            rows.sort((a,b)=>b.sc-a.sc);
            if (rows.length) groups.push({ label:'Canciones', items:rows.slice(0,4) });
        }

        // ── ARTISTAS ──
        if (ctx==='all'||ctx==='music') {
            const map={};
            c.albums.forEach(a => {
                if (!a.artist) return;
                if (!map[a.artist]) map[a.artist]={count:0};
                map[a.artist].count++;
            });
            const rows=[];
            Object.entries(map).forEach(([name,st]) => {
                const s=score(name,q); if(!s) return;
                rows.push({ type:'artist', title:name,
                    sub:`${st.count} álbum${st.count!==1?'es':''}`,
                    cover:null, href:`artist.html?name=${encodeURIComponent(name)}`,
                    rating:null, sc:s+st.count*4 });
            });
            rows.sort((a,b)=>b.sc-a.sc);
            if (rows.length) groups.push({ label:'Artistas', items:rows.slice(0,3) });
        }

        // ── PELÍCULAS ──
        if (ctx==='all'||ctx==='movies') {
            const rows=[];
            c.movies.forEach(m => {
                const s=Math.max(score(m.title,q),score(m.director,q)*0.8);
                if(!s) return;
                rows.push({ type:'movie', title:m.title,
                    sub:`${m.director?m.director+' · ':''}${m.year||''}`,
                    cover:m.coverBase64, href:`media-detail.html?type=movies&id=${m.id}`,
                    rating:m.rating, sc:s+(parseFloat(m.rating)||0) });
            });
            rows.sort((a,b)=>b.sc-a.sc);
            if (rows.length) groups.push({ label:'Películas', items:rows.slice(0,4) });
        }

        // ── DIRECTORES ──
        if (ctx==='all'||ctx==='movies') {
            const map={};
            c.movies.forEach(m=>{ if(!m.director) return; if(!map[m.director]) map[m.director]={count:0}; map[m.director].count++; });
            const rows=[];
            Object.entries(map).forEach(([name,st])=>{
                const s=score(name,q); if(!s) return;
                rows.push({ type:'director', title:name,
                    sub:`${st.count} película${st.count!==1?'s':''}`,
                    cover:null, href:`director.html?name=${encodeURIComponent(name)}`,
                    rating:null, sc:s+st.count*4 });
            });
            rows.sort((a,b)=>b.sc-a.sc);
            if (rows.length) groups.push({ label:'Directores', items:rows.slice(0,2) });
        }

        // ── SERIES ──
        if (ctx==='all'||ctx==='series') {
            const rows=[];
            c.series.forEach(s => {
                const sc=Math.max(score(s.title,q),score(s.creator,q)*0.8);
                if(!sc) return;
                rows.push({ type:'series', title:s.title,
                    sub:`${s.creator?s.creator+' · ':''}${s.year||''}`,
                    cover:s.coverBase64, href:`media-detail.html?type=series&id=${s.id}`,
                    rating:s.rating, sc:sc+(parseFloat(s.rating)||0) });
            });
            rows.sort((a,b)=>b.sc-a.sc);
            if (rows.length) groups.push({ label:'Series', items:rows.slice(0,4) });
        }

        render(groups);
    }

    // ── RENDER ───────────────────────────────────────────────────────────
    function render(groups) {
        const box = document.getElementById('gs-results');
        if (!box) return;
        _results = [];

        if (!groups.length) {
            box.innerHTML = '<div class="gs-empty">Sin resultados</div>';
            box.classList.add('open'); return;
        }

        function col(r) { return (typeof getColorByRating==='function') ? getColorByRating(r) : '#888'; }
        function fmt(r) { return (typeof formatRating==='function') ? formatRating(r) : (r||''); }

        let html = '';
        groups.forEach(g => {
            html += `<div class="gs-group"><div class="gs-group-label">${g.label}</div>`;
            g.items.forEach(item => {
                const idx = _results.length;
                _results.push(item);
                const c = item.rating && parseFloat(item.rating)>0 ? col(item.rating) : '#4D4D4D';
                const badge = item.rating && parseFloat(item.rating)>0
                    ? `<span class="gs-badge" style="background:${c}">${fmt(item.rating)}</span>` : '';
                const media = item.cover
                    ? `<img class="gs-thumb" src="${item.cover}" alt="">`
                    : `<div class="gs-avatar" style="background:${c}">${(item.title||'?').charAt(0).toUpperCase()}</div>`;
                html += `<div class="gs-item" id="gs-opt-${idx}" role="option" aria-selected="false" data-idx="${idx}">
                    ${media}
                    <div class="gs-item-info">
                        <div class="gs-item-title">${esc(item.title)}</div>
                        <div class="gs-item-sub">${item.sub}</div>
                    </div>${badge}</div>`;
            });
            html += `</div>`;
        });

        box.innerHTML = html;
        box.classList.add('open');
        document.getElementById('gs-input')?.setAttribute('aria-expanded', 'true');
        _focused = -1;

        box.querySelectorAll('.gs-item').forEach(el => {
            el.addEventListener('mousedown', e => {
                e.preventDefault();
                const item = _results[parseInt(el.dataset.idx)];
                if (item) window.location.href = item.href;
            });
        });
    }

    function hide() {
        const box = document.getElementById('gs-results');
        if (box) box.classList.remove('open');
        document.getElementById('gs-input')?.setAttribute('aria-expanded', 'false');
        document.getElementById('gs-input')?.removeAttribute('aria-activedescendant');
        _focused = -1;
    }

    function moveFocus(dir) {
        const items = document.querySelectorAll('.gs-item');
        if (!items.length) return;
        _focused = Math.max(-1, Math.min(_focused + dir, items.length - 1));
        items.forEach((el,i) => { el.classList.toggle('gs-focused', i===_focused); el.setAttribute('aria-selected', i===_focused); });
        const input = document.getElementById('gs-input');
        if (_focused>=0) input?.setAttribute('aria-activedescendant', items[_focused].id); else input?.removeAttribute('aria-activedescendant');
        if (_focused>=0) items[_focused].scrollIntoView({block:'nearest'});
    }

    // ── SETUP ─────────────────────────────────────────────────────────────
    function setupSearch() {
        const input = document.getElementById('gs-input');
        if (!input) return;

        input.addEventListener('input', () => {
            clearTimeout(_debounce);
            _debounce = setTimeout(() => search(input.value), 140);
        });

        input.addEventListener('keydown', e => {
            if (e.key==='ArrowDown')  { e.preventDefault(); moveFocus(1); }
            else if (e.key==='ArrowUp')   { e.preventDefault(); moveFocus(-1); }
            else if (e.key==='Enter') {
                e.preventDefault();
                if (_focused>=0 && _results[_focused]) window.location.href = _results[_focused].href;
                else if (_results.length) window.location.href = _results[0].href;
            }
            else if (e.key==='Escape') { hide(); input.blur(); }
        });

        input.addEventListener('focus', () => { if (input.value.trim()) search(input.value); });
        input.addEventListener('blur',  () => { setTimeout(hide, 160); });
        document.addEventListener('click', e => { if (!e.target.closest('.gs-wrap')) hide(); });
    }

})();
// ── COMPARTIR CON ENLACE ──────────────────────────────────────────────────
// brShareItem('albums', currentAlbum): ventana con tu enlace (lo crea la primera vez), Copiar, Compartir…
// (menú del móvil) y Desactivar enlace. Los datos y el enlace están en db.js (createShare).
window.brShareItem = async function (storeName, item) {
    if (!item?.id) return;
    document.querySelector('.br-share-overlay')?.remove();
    const ov = document.createElement('div');
    ov.className = 'br-share-overlay';
    ov.innerHTML = `<div class="br-share" role="dialog" aria-modal="true" aria-labelledby="br-share-title">
        <button type="button" class="br-share-close" aria-label="Cerrar"><span class="icon icon-x" aria-hidden="true"></span></button>
        <h2 id="br-share-title">Compartir</h2>
        <div class="br-share-body"><p class="br-share-hint">Creando el enlace…</p></div>
    </div>`;
    document.body.appendChild(ov);
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('.br-share-close').onclick = close;
    const body = ov.querySelector('.br-share-body');

    let share;
    try { share = await createShare(storeName, item); }
    catch (err) {
        body.innerHTML = err.message === 'NO_USERNAME'
            ? `<p class="br-share-hint">Para compartir necesitas un <strong>@usuario</strong>: el enlace lleva a tu BitRevs.</p>
               <a class="save-btn" href="settings.html#sec-public">Elegirlo en Ajustes</a>`
            : `<p class="br-share-hint">No se ha podido crear el enlace. Inténtalo otra vez.</p>`;
        console.error('Compartir:', err);
        return;
    }
    const url = shareUrlOf(share.id);
    const who = share.privacy === 'public' ? 'Podrá abrirlo cualquiera con cuenta en BitRevs; sin cuenta, solo se ve la vista previa.'
              : share.privacy === 'private' ? 'Tu BitRevs es privado: nadie podrá abrirlo, solo verán la vista previa.'
              : 'Solo podrán abrirlo tus amigos; el resto verá la vista previa.';
    body.innerHTML = `
        <p class="br-share-hint">En WhatsApp y otras apps se verá la portada, tu nota y tu review. ${who}</p>
        <div class="br-share-row">
            <input type="text" readonly value="${url}" aria-label="Enlace">
            <button type="button" class="save-btn br-share-copy">Copiar</button>
        </div>
        <div class="br-share-actions">
            ${navigator.share ? '<button type="button" class="secondary-btn br-share-native"><span class="icon icon-share" aria-hidden="true"></span> Compartir…</button>' : ''}
            <button type="button" class="danger-btn br-share-revoke"><span class="icon icon-unlink" aria-hidden="true"></span> Desactivar enlace</button>
        </div>`;
    const input = body.querySelector('input');
    input.addEventListener('focus', () => input.select());
    body.querySelector('.br-share-copy').onclick = async e => {
        try { await navigator.clipboard.writeText(url); } catch { input.select(); document.execCommand('copy'); }
        e.target.textContent = 'Copiado';
        setTimeout(() => { e.target.textContent = 'Copiar'; }, 1600);
    };
    body.querySelector('.br-share-native')?.addEventListener('click', () => {
        navigator.share({ title: share.title, url }).catch(() => {});
    });
    const revoke = body.querySelector('.br-share-revoke');
    revoke.onclick = async () => {
        if (!revoke.dataset.sure) {   // dos toques: el enlace deja de funcionar para siempre
            revoke.dataset.sure = '1';
            revoke.innerHTML = '¿Seguro? Quien lo tenga ya no podrá abrirlo';
            return;
        }
        revoke.disabled = true;
        try {
            await deleteShare(share.id);
            body.innerHTML = '<p class="br-share-hint">Enlace desactivado. Si vuelves a compartir, se creará uno nuevo.</p>';
        } catch (err) {
            console.error('Compartir:', err);
            revoke.disabled = false;
            revoke.textContent = 'No se ha podido desactivar. Reintentar';
        }
    };
};

// ── ACCESIBILIDAD: TECLADO EN TARJETAS Y VENTANAS ─────────────────────────
// Global, como la tinta de las notas (db.js): no hay que tocar cada página.
//  1. Lo que navega con onclick (tarjetas, filas, cajas de Wrapped) se puede
//     enfocar con Tab, se anuncia como enlace y se abre con Enter.
//  2. Las ventanas .modal: al abrirse el foco entra, Tab no se escapa,
//     Escape pulsa su botón de Cancelar/Cerrar (lo mismo que hacer clic) y al
//     cerrarse el foco vuelve al botón que la abrió.
(function brA11y() {
    const NAV = /location\.href|location\.assign|brGo\(/;
    const CANDIDATES = '[onclick], [data-href], .album-card, .home-card';
    const INTERACTIVE = 'a, button, input, select, textarea, label, summary';

    function navigates(el) {
        if (el.matches(INTERACTIVE) || el.hasAttribute('data-br-key')) return false;
        if (el.dataset.href) return true;
        const attr = el.getAttribute('onclick');
        if (attr) return NAV.test(attr);
        return typeof el.onclick === 'function' && NAV.test(String(el.onclick));
    }
    // A dónde lleva: data-href (tarjetas con onclick puesto desde JS) o lo escrito en onclick="…href='…'"
    function hrefOf(el) {
        if (el.dataset.href) return el.dataset.href;
        const m = (el.getAttribute('onclick') || '').match(/(?:location\.href\s*=\s*|brGo\(\s*)(['"])(.+?)\1/);
        return m && !m[2].includes('…') ? m[2] : null;
    }
    function nameOf(el) {
        const t = el.getAttribute('title');
        if (t) return t;   // "Kid A · Radiohead"
        const h = el.querySelector('h1, h2, h3, h4, [class*="title"], [class*="name"]');
        return (h?.textContent || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    }
    const OVER = 'button, a, input, select, textarea, label, [onclick], [contenteditable="true"]';
    function enhance(el) {
        el.setAttribute('data-br-key', '');
        const href = hrefOf(el);
        const cs = getComputedStyle(el);
        if (href && !/^(TR|TBODY|TABLE|TD)$/.test(el.tagName) && cs.display !== 'inline') {
            // "Enlace estirado": un <a href> de verdad que cubre la tarjeta. Da clic central, Ctrl+clic,
            // "Abrir en pestaña nueva", la dirección al pasar el ratón, Tab y Enter. Los botones de la
            // tarjeta quedan por encima (posicionados y después en el árbol), así que siguen funcionando.
            if (cs.position === 'static') el.style.position = 'relative';
            el.querySelectorAll(OVER).forEach(x => { if (getComputedStyle(x).position === 'static') x.style.position = 'relative'; });
            const a = document.createElement('a');
            a.className = 'br-card-link';
            a.href = href;
            a.setAttribute('aria-label', nameOf(el));
            a.draggable = false;   // si la tarjeta se arrastra para reordenar, que se arrastre ella y no el enlace
            // El enlace navega solo; que no dispare también el onclick de la tarjeta (Ctrl+clic abriría dos veces)
            a.addEventListener('click', e => e.stopPropagation());
            el.insertBefore(a, el.firstChild);
            return;
        }
        // Filas de tabla y casos sin dirección legible: como antes, enfocable y con Enter
        if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
        if (!el.hasAttribute('role')) el.setAttribute('role', 'link');
        const t = el.getAttribute('title');
        if (t && !el.hasAttribute('aria-label')) el.setAttribute('aria-label', t);
    }
    function scan(root) {
        (root || document).querySelectorAll(CANDIDATES).forEach(el => { if (navigates(el)) enhance(el); });
    }

    // Enter abre la tarjeta enfocada (solo si el foco está en la tarjeta, no en un botón suyo)
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.repeat) return;
        const el = e.target;
        if (el && el.hasAttribute && el.hasAttribute('data-br-key')) { e.preventDefault(); el.click(); }
    });

    // ── Ventanas ──
    const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
    const touch = window.matchMedia && matchMedia('(hover: none)').matches;
    let lastFocus = null;
    document.addEventListener('focusin', (e) => { if (!e.target.closest('.modal')) lastFocus = e.target; });

    const isOpen = m => !m.classList.contains('hidden') && m.isConnected && getComputedStyle(m).display !== 'none';
    const boxOf  = m => m.querySelector('.modal-content, .review-modal-content') || m;
    const visibleFocusables = m => [...m.querySelectorAll(FOCUSABLE)].filter(el => !el.disabled && el.getClientRects().length > 0);
    const topModal = () => [...document.querySelectorAll('.modal')].filter(isOpen).pop() || null;

    function onOpen(m) {
        const box = boxOf(m);
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        if (!box.hasAttribute('tabindex')) box.tabIndex = -1;
        const h = box.querySelector('h2, h3');
        if (h) { if (!h.id) h.id = `${m.id || 'modal'}-titulo`; box.setAttribute('aria-labelledby', h.id); }
        const active = document.activeElement;
        m._brOpener = active && active !== document.body && !m.contains(active) ? active : lastFocus;
        // Esperar a que la página rellene la ventana (algunas la pintan justo después)
        requestAnimationFrame(() => setTimeout(() => {
            if (!isOpen(m) || m.contains(document.activeElement)) return;
            // En el móvil, enfocar un campo abriría el teclado: se enfoca la ventana
            const field = !touch && visibleFocusables(m).find(el => el.matches('input, select, textarea, [contenteditable="true"]'));
            (field || box).focus({ preventScroll: true });
        }, 0));
    }
    function onClose(m) {
        const o = m._brOpener; m._brOpener = null;
        if (o && o.isConnected && !topModal()) o.focus({ preventScroll: true });
    }
    function closeButton(m) {
        return [...m.querySelectorAll('button')].find(b =>
            /^btn-(cancel|close)/.test(b.id) || /^(cancelar|cerrar)$/i.test(b.textContent.trim()));
    }

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' && e.key !== 'Tab') return;
        if (document.getElementById('br-dialog-overlay')?.style.visibility === 'visible') return;   // manda el aviso
        const m = topModal();
        if (!m) return;
        if (e.key === 'Escape') {
            const ae = document.activeElement;
            // Seguro: si estás escribiendo, el primer Escape solo te saca del texto
            if (ae && m.contains(ae) && ae.matches('textarea, [contenteditable="true"], input[type="text"], input:not([type])') && (ae.value || ae.textContent || '').trim()) {
                e.preventDefault(); boxOf(m).focus({ preventScroll: true }); return;
            }
            const btn = closeButton(m);
            if (btn) { e.preventDefault(); btn.click(); }
            return;
        }
        const f = visibleFocusables(m);
        if (!f.length) { e.preventDefault(); return; }
        const first = f[0], last = f[f.length - 1], ae = document.activeElement;
        if (!m.contains(ae)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && (ae === first || ae === boxOf(m))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && ae === last) { e.preventDefault(); first.focus(); }
    });

    // Un solo observador: tarjetas nuevas y ventanas que se abren o cierran
    let queued = false;
    const flush = () => { queued = false; scan(); };
    const watch = () => {
        scan();
        document.querySelectorAll('.modal').forEach(m => { m._brWasOpen = isOpen(m); if (m._brWasOpen) onOpen(m); });
        new MutationObserver(list => {
            for (const r of list) {
                if (r.type === 'attributes') {
                    const m = r.target;
                    if (!m.classList || !m.classList.contains('modal')) continue;
                    const open = isOpen(m);
                    if (open && !m._brWasOpen) onOpen(m);
                    if (!open && m._brWasOpen) onClose(m);
                    m._brWasOpen = open;
                } else if (r.addedNodes.length && !queued) {
                    queued = true; requestAnimationFrame(flush);
                }
            }
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    };
    if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();

// ── ESTADO VACÍO CON ACCIONES ─────────────────────────────────────────────
// Música, Películas y Series sin nada todavía: una invitación con botones, no "no se encontraron".
// actions: [{ label, href } | { label, open: 'id-del-botón-que-abre-la-ventana' }], la primera es la principal.
// Viendo a un amigo, solo el texto (no puedes añadir nada a su BitRevs).
function brEmptyStateHtml({ title, text, actions = [], friendText }) {
    if (typeof BR_VIEW_UID !== 'undefined' && BR_VIEW_UID) {
        return `<div class="br-empty"><p class="br-empty-title">${esc(friendText || 'Aún no hay nada por aquí')}</p></div>`;
    }
    const btns = actions.map((a, i) => a.open
        ? `<button type="button" class="br-empty-btn${i === 0 ? ' primary' : ''}" onclick="document.getElementById('${a.open}')?.click()">${esc(a.label)}</button>`
        : `<a class="br-empty-btn${i === 0 ? ' primary' : ''}" href="${a.href}">${esc(a.label)}</a>`).join('');
    return `<div class="br-empty">
        <p class="br-empty-title">${esc(title)}</p>
        <p class="br-empty-text">${esc(text)}</p>
        ${btns ? `<div class="br-empty-actions">${btns}</div>` : ''}
    </div>`;
}
