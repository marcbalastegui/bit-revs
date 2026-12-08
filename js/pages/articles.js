// articles.js - Tus artículos (diario personal): publicados y borradores
//
// Los datos y el editor están en article.js. Aquí solo se listan: cada artículo guarda una
// miniatura de su imagen de cabecera (coverThumb) para no tener que leer las imágenes grandes.

let allArticles = [];
const _aq = new URLSearchParams(window.location.search);
let articlesTab = _aq.get('tab') === 'drafts' ? 'drafts' : 'published';

const plainOf = html => new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html').body.textContent || '';

// Primer párrafo, para la entradilla de la tarjeta si no hay subtítulo
function excerpt(a) {
    if (a.subtitle) return a.subtitle;
    const p = (a.blocks || []).find(b => (b.type === 'p' || b.type === 'quote') && plainOf(b.html).trim());
    const text = p ? plainOf(p.html).trim() : '';
    return text.length > 180 ? text.slice(0, 177).replace(/\s+\S*$/, '') + '…' : text;
}

function minutes(a) {
    const words = [a.title, a.subtitle, ...(a.blocks || []).map(b => b.text || plainOf(b.html) || b.caption || '')]
        .join(' ').split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 200));
}

const longDateEs = iso => iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

function articleCardHtml(a, featured) {
    const pub  = a.status === 'published';
    const href = pub ? `article.html?id=${a.id}` : `article.html?id=${a.id}&edit=1`;
    const date = pub ? longDateEs(a.publishedAt) : `Editado el ${longDateEs(a.updatedAt)}`;
    const initial = esc((a.title || '?').trim().charAt(0).toUpperCase() || '?');
    return `
        <a class="article-card${featured ? ' featured' : ''}" href="${href}">
            <div class="article-card-cover">
                ${a.coverThumb ? `<img src="${a.coverThumb}" alt="" loading="lazy">` : `<span class="article-card-initial">${initial}</span>`}
            </div>
            <div class="article-card-body">
                <div class="article-card-meta">${pub ? '' : '<span class="art-status draft">Borrador</span>'}<span>${date}</span><span>·</span><span>${minutes(a)} min</span></div>
                <h2 class="article-card-title">${esc(a.title || 'Sin título')}</h2>
                ${excerpt(a) ? `<p class="article-card-excerpt">${esc(excerpt(a))}</p>` : ''}
            </div>
        </a>`;
}

function renderArticles() {
    const published = allArticles.filter(a => a.status === 'published')
        .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const drafts = allArticles.filter(a => a.status !== 'published')
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

    const tabs = document.getElementById('articles-tabs');
    tabs.innerHTML = [['published', 'Publicados', published.length], ['drafts', 'Borradores', drafts.length]].map(([v, label, n]) =>
        `<button type="button" class="articles-tab${v === articlesTab ? ' active' : ''}" data-tab="${v}" aria-pressed="${v === articlesTab}">${label} <span class="articles-tab-n">${n}</span></button>`).join('');
    tabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        articlesTab = b.dataset.tab;
        history.replaceState(null, '', articlesTab === 'drafts' ? 'articles.html?tab=drafts' : 'articles.html');
        renderArticles();
    }));

    const list = articlesTab === 'drafts' ? drafts : published;
    const grid = document.getElementById('articles-grid');
    if (!list.length) {
        grid.innerHTML = `
            <div class="articles-empty">
                <span class="icon icon-article" aria-hidden="true"></span>
                <p>${BR_VIEW_UID ? 'Todavía no ha publicado ningún artículo.' : articlesTab === 'drafts' ? 'No tienes borradores.' : allArticles.length ? 'Aún no has publicado nada. Tus borradores te esperan.' : 'Todavía no has escrito ningún artículo.'}</p>
                <p class="articles-empty-sub br-edit">Escribe sobre un disco que te ha cambiado, una racha de películas o lo que sea. Con tarjetas de tus álbumes, películas y listas, que siempre muestran tu nota de ahora.</p>
                <a class="save-btn br-edit" href="article.html?new=1">Escribir un artículo</a>
            </div>`;
        return;
    }
    grid.innerHTML = list.map((a, i) => articleCardHtml(a, i === 0 && articlesTab === 'published')).join('');
}

(async function initArticles() {
    await viewReady();
    if (BR_VIEW_BLOCKED) return;   // db.js ya pone el aviso de "no puedes verlo"
    if (BR_VIEW_UID) {
        // Viendo a un amigo: solo sus publicados (las reglas no dejan leer borradores) y sin pestañas
        articlesTab = 'published';
        allArticles = await getPublishedArticles();
        const name = BR_VIEW_PROFILE?.displayName || '@' + BR_VIEW_PROFILE?.username;
        document.querySelector('.articles-hero p').textContent = `El diario de ${name}: lo que escucha, lo que ve y lo que piensa de ello`;
        renderArticles();
        document.getElementById('articles-tabs').hidden = true;
        return;
    }
    allArticles = await getAllItemsFromDB('articles');
    renderArticles();
})();
