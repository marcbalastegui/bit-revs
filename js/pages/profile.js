// profile.js — Perfil de usuario

let currentProfileData = null;

const ACCENT_COLORS = ['#FF66CC','#B533FF','#3366FF','#66CC33','#FFD11A','#FF8533','#FF3333','#222222'];

// Element refs
const profileNameView    = document.getElementById('profile-name-view');
const profileNameEdit    = document.getElementById('profile-name-edit');
const avatarCircle       = document.getElementById('avatar-circle');
const avatarFallbackChar = document.getElementById('avatar-fallback-char');
const bannerView         = document.getElementById('profile-banner-view');
const btnEditProfile     = document.getElementById('btn-edit-profile');
const editActionsBar     = document.getElementById('edit-actions');
const btnCancelEdit      = document.getElementById('btn-cancel-edit');
const btnSaveEdit        = document.getElementById('btn-save-edit');
const bannerEditOverlay  = document.getElementById('banner-edit-overlay');
const avatarEditOverlay  = document.getElementById('avatar-edit-overlay');
const inputAvatar        = document.getElementById('input-avatar');
const inputBanner        = document.getElementById('input-banner');

let tempAvatarData  = null;
let tempBannerData  = null;
let tempAccentColor = '#FF66CC';

// ── HELPERS ───────────────────────────────────────────────────────────────

function getDefaultBannerGradient(accentColor) {
    const hex = accentColor.replace('#', '');
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `linear-gradient(135deg, rgba(${r},${g},${b},0.22) 0%, rgba(235,235,235,0.7) 100%)`;
}

// ── CARGA INICIAL ─────────────────────────────────────────────────────────

// profile.html?u=usuario → el perfil de otra persona, en solo lectura (si puedes verlo)
let viewing = null;

async function loadProfilePage() {
    viewing = await brViewAs();
    if (viewing?.blocked) {
        document.querySelector('main').innerHTML = viewBlockedHtml(viewing);
        document.title = `BitRevs - @${viewing.profile?.username || ''}`;
        return;
    }
    if (viewing) {
        document.title = `BitRevs - ${viewing.profile.displayName || '@' + viewing.profile.username}`;
        document.querySelector('main').insertAdjacentHTML('afterbegin', viewingBarHtml());
        const titles = { 'section-albums': 'Mejores álbumes' };
        Object.entries(titles).forEach(([id, text]) => { const el = document.querySelector(`#${id} .profile-section-title`); if (el) el.textContent = text; });
    }
    currentProfileData = viewing ? await getViewedUserProfile() : await getUserProfileFromDB();
    if (!currentProfileData.userName && viewing) currentProfileData.userName = viewing.profile.displayName || viewing.profile.username;
    applyProfileDataToUI(currentProfileData);
    if (viewing) brViewShown();
    renderProfileHandle();
    renderProfileArticles();

    const [allAlbums, allMovies, allSeries] = await Promise.all([
        getAllAlbumsFromDB(),
        getAllItemsFromDB('movies'),
        getAllItemsFromDB('series')
    ]);

    renderStatCards(allAlbums, allMovies, allSeries);
    renderScrollSection(allAlbums, 'scroll-albums', 'album');
    renderScrollSection(allMovies, 'scroll-movies', 'movie');
    renderScrollSection(allSeries, 'scroll-series', 'series');
    renderActivity(allAlbums, allMovies, allSeries);
}

// @usuario bajo el nombre (perfil público). Sin @usuario, un enlace para elegirlo en Ajustes.
async function renderProfileHandle() {
    const el = document.getElementById('profile-handle');
    if (!el) return;
    const PRIV = { friends: 'Solo amigos', private: 'Privado', public: 'Público' };
    if (viewing) {
        const p = viewing.profile;
        el.innerHTML = `<span class="profile-handle-name">@${esc(p.username)}</span>`;
        renderFriendButton();
        return;
    }
    const pub = await getMyPublicProfile();
    el.innerHTML = pub?.username
        ? `<span class="profile-handle-name">@${esc(pub.username)}</span><span class="profile-handle-privacy">${PRIV[pub.privacy] || ''}</span>`
        : `<a href="settings.html#sec-public" class="profile-handle-claim">Elige tu @usuario</a>`;
}

// En el perfil de otra persona, en lugar de "Editar perfil": Amigos / Añadir / Aceptar…
async function renderFriendButton() {
    const p = viewing.profile;
    const btn = document.createElement('div');
    btn.className = 'profile-friend-actions';
    btnEditProfile.replaceWith(btn);
    const compare = `<a class="edit-btn" data-br-keep href="compare-friend.html?con=${encodeURIComponent(p.username)}"><span class="icon icon-swap" aria-hidden="true"></span> Comparar</a>`;
    const paint = async () => {
        if (await isBlockedByMe(p.uid)) {
            btn.innerHTML = `<span class="profile-friend-note">La has bloqueado</span>
                <button type="button" class="edit-btn" data-f="unblock">Desbloquear</button>`;
            return;
        }
        const s = await friendStatus(p.uid);
        btn.innerHTML = compare + (s === 'friends' ? `<a class="edit-btn" href="friends.html">Amigos <span class="icon icon-check" aria-hidden="true"></span></a>`
            : s === 'sent' ? `<span class="profile-friend-note">Solicitud enviada</span>`
            : s === 'received' ? `<button type="button" class="save-btn" data-f="accept">Aceptar solicitud</button>`
            : `<button type="button" class="save-btn" data-f="send">Añadir a amigos</button>`)
            + `<button type="button" class="profile-block-btn" data-f="block">Bloquear</button>`;
    };
    btn.addEventListener('click', async e => {
        const b = e.target.closest('[data-f]');
        if (!b) return;
        if (b.dataset.f === 'block' && !(await brConfirm(BLOCK_CONFIRM_TEXT, `¿Bloquear a @${p.username}?`))) return;
        b.disabled = true;
        try {
            if (b.dataset.f === 'send') await sendFriendRequest(p.uid);
            if (b.dataset.f === 'accept') await acceptFriendRequest(p.uid);
            if (b.dataset.f === 'block') await blockUser(p.uid);
            if (b.dataset.f === 'unblock') await unblockUser(p.uid);
        } catch (err) {
            // Mismo mensaje para cualquier permiso denegado: así quien está bloqueado no lo sabe
            await brAlert(err?.code === 'permission-denied'
                ? 'No se ha podido hacer. Prueba en un rato y, si sigue, avisa a Marc.'
                : (err.message || 'No se pudo hacer.'), 'Amigos');
        }
        paint();
    });
    paint();
}

// Artículos publicados (los tuyos o los de quien estás viendo)
async function renderProfileArticles() {
    const section = document.getElementById('section-articles');
    const box = document.getElementById('profile-articles');
    if (!section || !box) return;
    const list = (await getPublishedArticles())
        .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    if (!list.length) { section.style.display = 'none'; return; }
    section.style.display = '';
    const date = iso => iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    box.innerHTML = list.map(a => `
        <a class="profile-article" href="${viewHref(`article.html?id=${a.id}`)}">
            <div class="profile-article-cover">${a.coverThumb ? `<img src="${a.coverThumb}" alt="" loading="lazy">` : `<span>${esc((a.title || '?').charAt(0).toUpperCase())}</span>`}</div>
            <div class="profile-article-date">${date(a.publishedAt)}</div>
            <div class="profile-article-title">${esc(a.title || 'Sin título')}</div>
        </a>`).join('');
}

// ── APPLY PROFILE DATA ────────────────────────────────────────────────────

function applyProfileDataToUI(data) {
    const accent = data.accentColor || '#FF66CC';
    document.documentElement.style.setProperty('--profile-accent', accent);

    // Name
    profileNameView.textContent = data.userName;
    profileNameEdit.value       = data.userName;

    // Bio
    const bioView = document.getElementById('profile-bio-view');
    const bioEdit = document.getElementById('profile-bio-edit');
    if (data.bio) {
        bioView.textContent = data.bio;
        bioView.classList.remove('hidden');
    } else {
        bioView.classList.add('hidden');
    }
    if (bioEdit) bioEdit.value = data.bio || '';

    // Avatar
    avatarCircle.style.backgroundImage = 'none';
    if (avatarFallbackChar) {
        avatarFallbackChar.style.display = 'flex';
        avatarFallbackChar.textContent   = data.userName.charAt(0).toUpperCase();
    }
    if (data.avatarData) {
        avatarCircle.style.backgroundImage    = `url(${data.avatarData})`;
        avatarCircle.style.backgroundSize     = 'cover';
        avatarCircle.style.backgroundPosition = 'center';
        if (avatarFallbackChar) avatarFallbackChar.style.display = 'none';
    }

    // Avatar ring color
    avatarCircle.style.boxShadow = `0 0 0 3px ${accent}`;

    // Banner
    if (data.bannerData) {
        bannerView.style.backgroundImage = `url(${data.bannerData})`;
    } else {
        bannerView.style.backgroundImage = getDefaultBannerGradient(accent);
    }
}

// ── STAT CARDS ────────────────────────────────────────────────────────────

function renderStatCards(allAlbums, allMovies, allSeries) {
    const el = document.getElementById('profile-stat-cards');
    if (!el) return;

    const rated = [...allAlbums, ...allMovies, ...allSeries].filter(i => parseFloat(i.rating) > 0);
    const total = rated.length;

    const avg = total > 0
        ? formatRating(Math.round(rated.reduce((s, i) => s + parseFloat(i.rating), 0) / total * 10) / 10)
        : '—';

    const artistSet = new Set(allAlbums.map(a => a.artist).filter(Boolean));

    const stats = [
        { num: total,           label: 'Notas' },
        { num: avg,             label: 'Nota media' },
        { num: allAlbums.length, label: 'Álbumes' },
        { num: artistSet.size,  label: 'Artistas' }
    ];

    el.innerHTML = stats.map(s => `
        <div class="profile-stat-card">
            <div class="profile-stat-num">${s.num}</div>
            <div class="profile-stat-label">${s.label}</div>
        </div>
    `).join('');
}

// ── SCROLL SECTIONS ───────────────────────────────────────────────────────

function renderScrollSection(items, containerId, type) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const isPortrait  = type === 'movie' || type === 'series';

    // Todas las puntuadas, de mejor a peor; la fila va cargando hasta 25/50 (Ajustes)
    const displayItems = [...items]
        .filter(i => parseFloat(i.rating) > 0)
        .sort((a, b) => {
            const rDiff = parseFloat(b.rating) - parseFloat(a.rating);
            if (rDiff !== 0) return rDiff;
            return isPortrait ? compareMediaTiebreak(a, b) : 0;   // desempate de Ajustes
        });

    if (displayItems.length === 0) {
        const section = container.closest('.profile-section');
        if (section) section.style.display = 'none';
        return;
    }

    // Viendo a otra persona: todo se abre en su BitRevs, en solo lectura (viewHref)
    const getHref = (item) => {
        if (type === 'album')  return viewHref(`album.html?id=${item.id}`);
        if (type === 'movie')  return viewHref(`media-detail.html?type=movies&id=${item.id}`);
        return viewHref(`media-detail.html?type=series&id=${item.id}`);
    };

    brRenderScrollRow(container, displayItems, item => {
        const badgeColor = getColorByRating(item.rating);
        const sub  = esc(item.artist || item.director || item.creator || '');
        const href = getHref(item);
        const portrait = isPortrait ? ' portrait' : '';

        return `<div class="ps-card${portrait}${href ? '' : ' no-link'}"${href ? ` onclick="window.location.href='${href}'"` : ''}>
            <div class="ps-card-cover${portrait}">
                <img src="${item.coverBase64 || ''}" alt="" onerror="this.style.display='none'">
                <div class="ps-card-badge" style="background:${badgeColor}">${formatRating(item.rating)}</div>
            </div>
            <div class="ps-card-title">${esc(item.title)}</div>
            <div class="ps-card-sub">${sub}${sub && item.year ? ' · ' : ''}${item.year || ''}</div>
        </div>`;
    });
}

// ── ACTIVITY LIST ─────────────────────────────────────────────────────────

function renderActivity(allAlbums, allMovies, allSeries) {
    const container = document.getElementById('activity-list');
    if (!container) return;

    const all = [
        ...allAlbums.map(i => ({ ...i, _type: 'album' })),
        ...allMovies.map(i => ({ ...i, _type: 'movie' })),
        ...allSeries.map(i => ({ ...i, _type: 'series' }))
    ]
        .filter(i => parseFloat(i.rating) > 0)
        .sort((a, b) => b.id - a.id)
        .slice(0, 10);

    if (all.length === 0) {
        container.innerHTML = '<p style="color:var(--text-muted);padding:16px 0;">No hay actividad reciente todavía.</p>';
        return;
    }

    const labels = { album: 'Álbum', movie: 'Película', series: 'Serie' };
    const getHref = (item) => {
        if (item._type === 'album')  return viewHref(`album.html?id=${item.id}`);
        if (item._type === 'movie')  return viewHref(`media-detail.html?type=movies&id=${item.id}`);
        return viewHref(`media-detail.html?type=series&id=${item.id}`);
    };

    container.innerHTML = all.map(item => {
        const badgeColor = getColorByRating(item.rating);
        const sub  = esc(item.artist || item.director || item.creator || '');
        const href = getHref(item);

        return `<div class="activity-item${href ? '' : ' no-link'}"${href ? ` onclick="window.location.href='${href}'"` : ''}>
            <img class="activity-thumb" src="${item.coverBase64 || ''}" alt="" onerror="this.style.opacity='0'">
            <div class="activity-info">
                <div class="activity-title">${esc(item.title)}</div>
                <div class="activity-sub">${sub}${sub && item.year ? ' · ' : ''}${item.year || ''}</div>
            </div>
            <div class="activity-type">${labels[item._type]}</div>
            <div class="activity-badge" style="background:${badgeColor}">${formatRating(item.rating)}</div>
        </div>`;
    }).join('');
}

// ── ACCENT PICKER ─────────────────────────────────────────────────────────

function renderAccentPicker(currentAccent) {
    const swatchesEl = document.getElementById('accent-swatches');
    if (!swatchesEl) return;

    swatchesEl.innerHTML = '';
    ACCENT_COLORS.forEach(color => {
        const sw = document.createElement('div');
        sw.className = 'accent-swatch' + (color === currentAccent ? ' selected' : '');
        sw.style.background = color;
        sw.dataset.color = color;
        sw.addEventListener('click', () => {
            document.querySelectorAll('.accent-swatch').forEach(s => s.classList.remove('selected'));
            sw.classList.add('selected');
            tempAccentColor = color;
            // Live preview
            document.documentElement.style.setProperty('--profile-accent', color);
            avatarCircle.style.boxShadow = `0 0 0 3px ${color}`;
            if (!tempBannerData) {
                bannerView.style.backgroundImage = getDefaultBannerGradient(color);
            }
        });
        swatchesEl.appendChild(sw);
    });
}

// ── EDIT MODE ─────────────────────────────────────────────────────────────

function toggleEditMode(isEditing) {
    const bioView = document.getElementById('profile-bio-view');
    const bioEdit = document.getElementById('profile-bio-edit');
    const accentPicker = document.getElementById('accent-picker');

    if (isEditing) {
        btnEditProfile.classList.add('hidden');
        editActionsBar.classList.remove('hidden');
        bannerEditOverlay.classList.remove('hidden');
        avatarEditOverlay.classList.remove('hidden');
        profileNameView.classList.add('hidden');
        profileNameEdit.classList.remove('hidden');
        bioView.classList.add('hidden');
        bioEdit.classList.remove('hidden');
        accentPicker.classList.remove('hidden');
        renderAccentPicker(tempAccentColor);
        profileNameEdit.focus();
    } else {
        btnEditProfile.classList.remove('hidden');
        editActionsBar.classList.add('hidden');
        bannerEditOverlay.classList.add('hidden');
        avatarEditOverlay.classList.add('hidden');
        profileNameView.classList.remove('hidden');
        profileNameEdit.classList.add('hidden');
        bioEdit.classList.add('hidden');
        accentPicker.classList.add('hidden');
        // Show bio only if non-empty
        if (currentProfileData && currentProfileData.bio) {
            bioView.classList.remove('hidden');
        } else {
            bioView.classList.add('hidden');
        }
    }
}

btnEditProfile.addEventListener('click', () => {
    tempAvatarData  = currentProfileData.avatarData  ?? null;
    tempBannerData  = currentProfileData.bannerData  ?? null;
    tempAccentColor = currentProfileData.accentColor ?? '#FF66CC';
    toggleEditMode(true);
});

btnCancelEdit.addEventListener('click', () => {
    toggleEditMode(false);
    applyProfileDataToUI(currentProfileData);
});

btnSaveEdit.addEventListener('click', async () => {
    const newName = profileNameEdit.value.trim();
    if (!newName) {
        await brAlert('El nombre de usuario no puede estar vacío.', 'Campo requerido');
        return;
    }

    const bioEditEl = document.getElementById('profile-bio-edit');
    const newBio    = bioEditEl ? bioEditEl.value.trim() : '';

    const updatedProfile = {
        key:         'config',
        userName:    newName,
        bio:         newBio,
        avatarData:  tempAvatarData,
        bannerData:  tempBannerData,
        accentColor: tempAccentColor
    };

    btnSaveEdit.disabled    = true;
    btnSaveEdit.textContent = 'Guardando…';

    try {
        await saveUserProfileToDB(updatedProfile);
        currentProfileData = updatedProfile;
        toggleEditMode(false);
        applyProfileDataToUI(updatedProfile);

        // Update header avatar
        const headerAvatar = document.getElementById('global-header-avatar');
        if (headerAvatar) {
            if (tempAvatarData) {
                headerAvatar.style.backgroundImage    = `url(${tempAvatarData})`;
                headerAvatar.style.backgroundSize     = 'cover';
                headerAvatar.style.backgroundPosition = 'center';
                headerAvatar.textContent = '';
            } else {
                headerAvatar.style.backgroundImage = '';
                headerAvatar.textContent = newName.charAt(0).toUpperCase();
            }
        }
    } catch (err) {
        console.error('Error al guardar perfil:', err);
        await brAlert('No se pudo guardar el perfil. Comprueba tu conexión e inténtalo de nuevo.', 'Error al guardar');
    } finally {
        btnSaveEdit.disabled    = false;
        btnSaveEdit.textContent = 'Guardar cambios';
    }
});

// ── IMAGES ────────────────────────────────────────────────────────────────

avatarEditOverlay.addEventListener('click', () => inputAvatar.click());
bannerEditOverlay.addEventListener('click', () => inputBanner.click());

inputAvatar.addEventListener('change', (e) => processImageFile(e.target.files[0], 'avatar'));
inputBanner.addEventListener('change', (e) => processImageFile(e.target.files[0], 'banner'));

async function processImageFile(file, type) {
    if (!file || !file.type.startsWith('image/')) return;
    const dataURL = type === 'avatar'
        ? await resizeImageToDataURL(file, IMAGE_SIZES.avatar)
        : await resizeImageToDataURL(file, IMAGE_SIZES.banner, 0.82);
    if (type === 'avatar') {
        tempAvatarData = dataURL;
        avatarCircle.style.backgroundImage    = `url(${dataURL})`;
        avatarCircle.style.backgroundSize     = 'cover';
        avatarCircle.style.backgroundPosition = 'center';
        if (avatarFallbackChar) avatarFallbackChar.style.display = 'none';
    } else {
        tempBannerData = dataURL;
        bannerView.style.backgroundImage = `url(${dataURL})`;
    }
}

// Backup, importar y optimizar imágenes están ahora en Ajustes (js/pages/settings.js).

loadProfilePage();
