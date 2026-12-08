// header.js - Logo y menú principal, iguales en todas las páginas.
//
// Cada página solo tiene en su HTML:
//   <header>
//       <div class="header-right"> ...botones propios de la página + avatar... </div>
//   </header>
//   <script src="js/core/header.js"></script>   ← justo después, sin defer
//
// Este script añade el logo y el menú al principio del <header> y marca la sección activa.
// Para añadir o renombrar una sección del menú basta con tocar este archivo.
(function renderSiteHeader() {
    const header = document.querySelector('header');
    if (!header || header.querySelector('nav')) return;

    // Página actual → sección del menú que se marca como activa
    const SECTION_BY_PAGE = {
        'index.html': 'home', 'home.html': 'home',
        'music.html': 'music', 'album.html': 'music', 'genre.html': 'music', 'artist.html': 'music',
        'compare.html': 'music', 'compare-artists.html': 'music',
        'movies.html': 'movies', 'country.html': 'movies', 'director.html': 'movies', 'movie-genre.html': 'movies',
        'series.html': 'series',
        'collections.html': 'collections',
        'articles.html': 'articles', 'article.html': 'articles',
        'top.html': 'top', 'wrapped.html': 'wrapped', 'lists.html': 'lists',
    };
    // Menú principal: un icono por sección (el nombre sale al pasar el ratón).
    // [sección, página, nombre, icono de style.css]; null = separador
    const NAV_ITEMS = [
        ['home',        'home.html',        'Inicio',      'home'],
        ['music',       'music.html',       'Música',      'music'],
        ['movies',      'movies.html',      'Películas',   'film'],
        ['series',      'series.html',      'Series',      'tv'],
        ['collections', 'collections.html', 'Colecciones', 'layers'],
        ['articles',    'articles.html',    'Artículos',   'article'],
        null,
        ['top',         'top.html',         'Top',         'trophy'],
        ['lists',       'lists.html',       'Listas',      'list'],
        ['wrapped',     'wrapped.html',     'Wrapped',     'rewind'],
    ];

    // Con direcciones limpias (bitrevs.com/music) la página llega sin .html
    let page = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (!page.endsWith('.html')) page += '.html';
    const section = page === 'media-detail.html'
        ? (new URLSearchParams(window.location.search).get('type') === 'series' ? 'series' : 'movies')
        : (SECTION_BY_PAGE[page] || '');
    const navHtml = NAV_ITEMS.map(item => {
        if (!item) return '<span class="nav-sep" aria-hidden="true"></span>';
        const [sec, href, label, icon] = item;
        const active = sec === section;
        return `<a href="${href}" class="nav-icon-link nav-${sec}${active ? ' active' : ''}" data-tip="${label}" aria-label="${label}"${active ? ' aria-current="page"' : ''}>
            <span class="icon icon-${icon}" aria-hidden="true"></span>
        </a>`;
    }).join('');

    header.insertAdjacentHTML('afterbegin', `
        <div class="header-left">
            <a href="home.html" class="logo">BitRevs</a>
        </div>
        <nav aria-label="Menú principal">${navHtml}</nav>`);

    // ── Menú de la foto de perfil: Perfil / Ajustes / Sobre BitRevs ───────
    const avatar = header.querySelector('.header-avatar');
    if (avatar) {
        const wrap = document.createElement('div');
        wrap.className = 'avatar-menu';
        avatar.parentNode.insertBefore(wrap, avatar);
        wrap.appendChild(avatar);
        if (page === 'profile.html' || page === 'settings.html' || page === 'about.html') avatar.classList.add('active');
        avatar.setAttribute('aria-haspopup', 'menu');
        avatar.setAttribute('aria-expanded', 'false');
        avatar.removeAttribute('title');

        const USER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a7 7 0 0 1 16 0v1"/></svg>`;
        const INFO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.6" r="0.6" fill="currentColor"/></svg>`;
        const GEAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
        wrap.insertAdjacentHTML('beforeend', `
            <div class="avatar-menu-list" role="menu">
                <a href="profile.html" role="menuitem"${page === 'profile.html' ? ' class="active"' : ''}>${USER_SVG}Perfil</a>
                <a href="settings.html" role="menuitem"${page === 'settings.html' ? ' class="active"' : ''}>${GEAR_SVG}Ajustes</a>
                <a href="about.html" role="menuitem"${page === 'about.html' ? ' class="active"' : ''}>${INFO_SVG}Sobre BitRevs</a>
            </div>`);

        const setOpen = open => {
            // Solo un menú de la cabecera abierto a la vez (el de Spotify escucha este evento)
            if (open) document.dispatchEvent(new CustomEvent('br-header-menu-open', { detail: wrap }));
            wrap.classList.toggle('open', open);
            avatar.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        avatar.addEventListener('click', e => { e.preventDefault(); setOpen(!wrap.classList.contains('open')); });
        document.addEventListener('click', e => { if (!wrap.contains(e.target)) setOpen(false); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
        document.addEventListener('br-header-menu-open', e => { if (e.detail !== wrap) setOpen(false); });
    }

    // En móvil el menú se desliza en horizontal: dejar visible la sección activa
    const nav    = header.querySelector('nav');
    const active = nav.querySelector('a.active');
    if (active && nav.scrollWidth > nav.clientWidth) {
        const offset = active.getBoundingClientRect().left - nav.getBoundingClientRect().left;
        if (offset + active.offsetWidth > nav.clientWidth) nav.scrollLeft = offset - 16;
    }
})();
