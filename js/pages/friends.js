// friends.js - Amigos: buscar por @usuario, solicitudes y lista de amigos
//
// Datos y reglas en db.js (sección AMIGOS) y firestore.rules. Desde aquí se abre el BitRevs de un
// amigo en su perfil (profile.html?u=usuario), en solo lectura.
// friends.html?add=usuario  → busca ese usuario nada más entrar (lo usa "Enviar solicitud" de un perfil cerrado)

let overview = { friends: [], incoming: [], sent: [] };
let blocked = [];   // perfiles que has bloqueado
let searchTicket = 0;

const avatarHtml = (p, cls = 'friend-avatar') => safeImg(p.avatarUrl)
    ? `<img class="${cls}" src="${safeImg(p.avatarUrl)}" alt="">`
    : `<span class="${cls} friend-initial">${esc((p.displayName || p.username || '?').charAt(0).toUpperCase())}</span>`;
const nameHtml = p => `
    <span class="friend-names">
        <span class="friend-name">${esc(p.displayName || p.username)}</span>
        <span class="friend-handle">@${esc(p.username)}</span>
    </span>`;
const profileHref = p => `profile.html?u=${encodeURIComponent(p.username)}`;
const friendErrorText = err => err?.code === 'permission-denied'
    ? 'No se ha podido hacer. Prueba en un rato y, si sigue, avisa a Marc.'
    : (err?.message || 'No se pudo hacer. Prueba otra vez.');

function statusOf(uid) {
    if (overview.friends.some(f => f.uid === uid)) return 'friends';
    if (overview.incoming.some(f => f.uid === uid)) return 'received';
    if (overview.sent.some(f => f.uid === uid)) return 'sent';
    return 'none';
}

function actionsHtml(p) {
    const s = statusOf(p.uid);
    if (s === 'friends')  return `<a class="secondary-btn" href="${profileHref(p)}">Ver su BitRevs</a>`;
    if (s === 'received') return `<button type="button" class="save-btn" data-act="accept" data-uid="${p.uid}">Aceptar</button>
                                   <button type="button" class="secondary-btn" data-act="reject" data-uid="${p.uid}">Rechazar</button>
                                   <button type="button" class="friend-block-btn" data-act="block" data-uid="${p.uid}">Bloquear</button>`;
    if (s === 'sent')     return `<span class="friend-pending">Solicitud enviada</span>
                                   <button type="button" class="secondary-btn" data-act="cancel" data-uid="${p.uid}">Cancelar</button>`;
    return `<button type="button" class="save-btn" data-act="send" data-uid="${p.uid}">Añadir</button>`;
}

const rowHtml = p => `
    <div class="friend-row">
        <a class="friend-who" href="${profileHref(p)}">${avatarHtml(p)}${nameHtml(p)}</a>
        <div class="friend-actions">${actionsHtml(p)}</div>
    </div>`;

function renderLists() {
    const { friends, incoming, sent } = overview;
    document.getElementById('sec-incoming').hidden = !incoming.length;
    document.getElementById('count-incoming').textContent = incoming.length || '';
    document.getElementById('friends-incoming').innerHTML = incoming.map(rowHtml).join('');

    document.getElementById('sec-sent').hidden = !sent.length;
    document.getElementById('friends-sent').innerHTML = sent.map(rowHtml).join('');

    document.getElementById('sec-blocked').hidden = !blocked.length;
    document.getElementById('count-blocked').textContent = blocked.length || '';
    document.getElementById('friends-blocked').innerHTML = blocked.map(p => `
        <div class="friend-row">
            <span class="friend-who">${avatarHtml(p)}${p.username ? nameHtml(p) : `<span class="friend-names"><span class="friend-name">${esc(p.displayName)}</span></span>`}</span>
            <div class="friend-actions"><button type="button" class="secondary-btn" data-act="unblock" data-uid="${p.uid}">Desbloquear</button></div>
        </div>`).join('');

    document.getElementById('count-friends').textContent = friends.length || '';
    document.getElementById('friends-grid').innerHTML = friends.length ? friends.map(p => `
        <div class="friend-card">
            <a href="${profileHref(p)}" class="friend-card-link">
                ${avatarHtml(p, 'friend-card-avatar')}
                ${nameHtml(p)}
            </a>
            <a class="friend-card-compare" href="compare-friend.html?con=${encodeURIComponent(p.username)}" title="Comparar vuestros BitRevs"><span class="icon icon-swap" aria-hidden="true"></span> Comparar</a>
            <button type="button" class="friend-card-remove" data-act="remove" data-uid="${p.uid}" title="Dejar de ser amigos" aria-label="Dejar de ser amigos de @${esc(p.username)}"><span class="icon icon-x" aria-hidden="true"></span></button>
        </div>`).join('')
        : '<p class="friends-empty">Todavía no tienes amigos en BitRevs. Búscalos arriba por su @usuario.</p>';
}

async function refresh() {
    try { overview = await getFriendsOverview(); }
    catch (err) { console.error('Amigos:', err); }
    try { blocked = await getBlockedProfiles(); }
    catch (err) { console.warn('Bloqueados:', err); blocked = []; }
    renderLists();
    runSearch(true);
    document.dispatchEvent(new CustomEvent('br-friends-changed'));
}

async function runSearch(keep = false) {
    const input = document.getElementById('friends-search');
    const box = document.getElementById('friends-results');
    const q = normalizeUsername(input.value);
    const ticket = ++searchTicket;
    if (q.length < 2) { box.innerHTML = q ? '<p class="friends-hint">Escribe al menos 2 letras.</p>' : ''; return; }
    if (!keep) box.innerHTML = '<p class="friends-hint">Buscando…</p>';
    try {
        const hidden = new Set(blocked.map(b => b.uid));
        const found = (await searchProfiles(q)).filter(p => !hidden.has(p.uid));   // a quien bloqueaste no lo vuelves a ver
        if (ticket !== searchTicket) return;
        box.innerHTML = found.length ? found.map(rowHtml).join('') : `<p class="friends-hint">Nadie con un @usuario que empiece por "${esc(q)}".</p>`;
    } catch (err) {
        if (ticket === searchTicket) box.innerHTML = '<p class="friends-hint">No se pudo buscar. Revisa la conexión.</p>';
    }
}

document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn || !btn.closest('.friends-page')) return;
    const uid = btn.dataset.uid;
    const who = [...overview.friends, ...overview.incoming, ...overview.sent, ...blocked].find(p => p.uid === uid);
    try {
        if (btn.dataset.act === 'remove') {
            if (!(await brConfirm(`Dejaréis de ver vuestros BitRevs. Podéis volver a ser amigos cuando queráis.`, `¿Dejar de ser amigo de @${who?.username || ''}?`))) return;
        }
        if (btn.dataset.act === 'block') {
            if (!(await brConfirm(BLOCK_CONFIRM_TEXT, `¿Bloquear a @${who?.username || ''}?`))) return;
        }
        btn.disabled = true;
        if (btn.dataset.act === 'send')   await sendFriendRequest(uid);
        if (btn.dataset.act === 'cancel') await cancelFriendRequest(uid);
        if (btn.dataset.act === 'accept') await acceptFriendRequest(uid);
        if (btn.dataset.act === 'reject') await rejectFriendRequest(uid);
        if (btn.dataset.act === 'remove') await removeFriend(uid);
        if (btn.dataset.act === 'block')   await blockUser(uid);
        if (btn.dataset.act === 'unblock') await unblockUser(uid);
        await refresh();
    } catch (err) {
        btn.disabled = false;
        await brAlert(friendErrorText(err), 'Amigos');
    }
});

(async function initFriends() {
    const input = document.getElementById('friends-search');
    let t = null;
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => runSearch(), 250); });
    const add = new URLSearchParams(window.location.search).get('add');
    if (add) input.value = normalizeUsername(add);
    const mine = await getMyPublicProfile();
    document.getElementById('friends-need-username').hidden = !!mine;
    await refresh();
    renderFeed();
    if (mine) ensureActivitySeeded();
})();

// Lo último de tus amigos: notas nuevas, cambios de nota y artículos publicados
async function renderFeed() {
    const sec = document.getElementById('novedades');
    const box = document.getElementById('friends-feed');
    try {
        const { friends, items } = await getFriendsFeed(40);
        if (!friends) return;
        sec.hidden = false;
        box.innerHTML = items.length ? items.map(feedItemHtml).join('')
            : '<p class="friends-empty">Cuando tus amigos puntúen algo o publiquen un artículo, saldrá aquí.</p>';
        if (location.hash === '#novedades') sec.scrollIntoView({ block: 'start' });
    } catch (err) { console.warn('Novedades:', err); }
}
