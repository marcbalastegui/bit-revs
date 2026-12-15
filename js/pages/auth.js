// auth.js - Lógica de la página de autenticación

// ── TABS (puro DOM, sin depender de Firebase) ─────────────────────────────
document.getElementById('tab-login').addEventListener('click', () => {
    document.getElementById('tab-login').classList.add('active');
    document.getElementById('tab-register').classList.remove('active');
    document.getElementById('form-login').classList.add('active');
    document.getElementById('form-register').classList.remove('active');
});

// Desde la portada ("Crear cuenta") se llega con ?registro=1: abrir directamente el registro
if (new URLSearchParams(window.location.search).has('registro')) {
    setTimeout(() => document.getElementById('tab-register').click(), 0);
}

document.getElementById('tab-register').addEventListener('click', () => {
    document.getElementById('tab-register').classList.add('active');
    document.getElementById('tab-login').classList.remove('active');
    document.getElementById('form-register').classList.add('active');
    document.getElementById('form-login').classList.remove('active');
});

// Adónde ir al entrar: a la página que te mandó aquí (?next=, p. ej. un enlace compartido) o a tu inicio
const NEXT_URL = (() => {
    const n = new URLSearchParams(window.location.search).get('next') || '';
    return /^\/(?![\/\\])[^\s]*$/.test(n) ? n : '';   // solo rutas de esta web
})();
function afterLoginUrl() {
    return NEXT_URL || (window.brSettings ? brSettings.startPage() : 'home.html');
}

// ── FIREBASE (solo si cargó correctamente) ────────────────────────────────
if (typeof brAuth !== 'undefined') {
    // Si ya hay sesión activa → redirigir a home
    brAuth.onAuthStateChanged(user => {
        try { if (user) localStorage.setItem('br_signed_in', '1'); else localStorage.removeItem('br_signed_in'); } catch { /* nada */ }
        if (user) window.location.href = afterLoginUrl();
    });
} else {
    console.warn('Firebase no disponible. Comprueba la conexión a internet.');
}

// ── LOGIN ─────────────────────────────────────────────────────────────────
document.getElementById('btn-login').addEventListener('click', async () => {
    const email    = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const errorEl  = document.getElementById('login-error');
    const btn      = document.getElementById('btn-login');

    errorEl.style.display = 'none';

    if (!email || !password) {
        showError(errorEl, 'Falta el correo o la contraseña.');
        return;
    }
    if (typeof brAuth === 'undefined') {
        showError(errorEl, 'No se ha podido conectar. Recarga la página.');
        return;
    }

    btn.disabled    = true;
    btn.textContent = 'Entrando...';
    try {
        await brAuth.signInWithEmailAndPassword(email, password);
        window.location.href = afterLoginUrl();
    } catch (err) {
        btn.disabled    = false;
        btn.textContent = 'Entrar';
        showError(errorEl, getAuthErrorMsg(err.code));
    }
});

document.getElementById('login-password').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('btn-login').click();
});

// ── REGISTRO ──────────────────────────────────────────────────────────────
document.getElementById('btn-register').addEventListener('click', async () => {
    const email     = document.getElementById('register-email').value.trim();
    const password  = document.getElementById('register-password').value;
    const password2 = document.getElementById('register-password2').value;
    const errorEl   = document.getElementById('register-error');
    const btn       = document.getElementById('btn-register');

    errorEl.style.display = 'none';

    if (!email || !password || !password2) {
        showError(errorEl, 'Falta el correo o la contraseña.');
        return;
    }
    if (password !== password2) {
        showError(errorEl, 'Las contraseñas no coinciden.');
        return;
    }
    if (password.length < 6) {
        showError(errorEl, 'La contraseña debe tener al menos 6 caracteres.');
        return;
    }
    if (typeof brAuth === 'undefined') {
        showError(errorEl, 'No se ha podido conectar. Recarga la página.');
        return;
    }

    btn.disabled    = true;
    btn.textContent = 'Creando cuenta...';
    try {
        await brAuth.createUserWithEmailAndPassword(email, password);
        window.location.href = afterLoginUrl();
    } catch (err) {
        btn.disabled    = false;
        btn.textContent = 'Crear cuenta';
        showError(errorEl, getAuthErrorMsg(err.code));
    }
});

document.getElementById('register-password2').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('btn-register').click();
});

// ── ENTRAR CON UN ENLACE POR CORREO (sin contraseña) ─────────────────────
// Firebase manda un correo con un enlace que vuelve a esta página. El correo se guarda en este
// navegador para no tener que escribirlo otra vez; si abres el enlace en otro dispositivo, se pide.
// Requiere activar "Vínculo de correo electrónico (acceso sin contraseña)" en Firebase →
// Authentication → Método de acceso → Correo electrónico/contraseña.
const LINK_EMAIL_KEY = 'br_emailForSignIn';

function showLinkPanel(html, { confirm = false } = {}) {
    document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
    document.querySelector('.auth-tabs').hidden = true;
    document.getElementById('form-link').classList.add('active');
    const info = document.getElementById('link-info');
    info.innerHTML = html || '';
    info.style.display = html ? 'block' : 'none';
    document.getElementById('link-confirm').hidden = !confirm;
}

document.getElementById('btn-email-link').addEventListener('click', async () => {
    const email   = document.getElementById('login-email').value.trim();
    const errorEl = document.getElementById('login-error');
    const btn     = document.getElementById('btn-email-link');
    errorEl.style.display = 'none';
    if (!email) {
        showError(errorEl, 'Escribe tu correo arriba y te mandamos el enlace.');
        document.getElementById('login-email').focus();
        return;
    }
    if (typeof brAuth === 'undefined') { showError(errorEl, 'No se ha podido conectar. Recarga la página.'); return; }
    btn.disabled = true;
    btn.textContent = 'Enviando...';
    try {
        brAuth.languageCode = 'es';
        await brAuth.sendSignInLinkToEmail(email, {
            url: window.location.origin + window.location.pathname + (NEXT_URL ? '?next=' + encodeURIComponent(NEXT_URL) : ''),
            handleCodeInApp: true,
        });
        try { localStorage.setItem(LINK_EMAIL_KEY, email); } catch { /* sin localStorage: se pedirá al volver */ }
        showLinkPanel(`Te llegará un enlace a <strong>${escHtml(email)}</strong>. Ábrelo y entrarás directamente.<br><br>` +
                      'Si no llega en un par de minutos, mira en la carpeta de spam.');
    } catch (err) {
        showError(errorEl, getAuthErrorMsg(err.code));
    } finally {
        btn.disabled = false;
        btn.textContent = 'Entrar con un enlace por correo';
    }
});

async function finishEmailLink(email) {
    const errorEl = document.getElementById('link-error');
    errorEl.style.display = 'none';
    try {
        await brAuth.signInWithEmailLink(email, window.location.href);
        try { localStorage.removeItem(LINK_EMAIL_KEY); } catch { /* nada */ }
        window.location.replace(afterLoginUrl());
    } catch (err) {
        showLinkPanel('', { confirm: err.code === 'auth/invalid-email' });
        showError(errorEl, getAuthErrorMsg(err.code));
    }
}

// Al volver desde el enlace del correo
if (typeof brAuth !== 'undefined' && brAuth.isSignInWithEmailLink(window.location.href)) {
    let saved = null;
    try { saved = localStorage.getItem(LINK_EMAIL_KEY); } catch { /* nada */ }
    if (saved) {
        showLinkPanel('Entrando…');
        finishEmailLink(saved);
    } else {
        showLinkPanel('Has abierto el enlace en otro dispositivo o navegador. Escribe el correo al que te llegó.', { confirm: true });
    }
}
document.getElementById('btn-link-confirm').addEventListener('click', () => {
    const email = document.getElementById('link-email').value.trim();
    if (!email) { showError(document.getElementById('link-error'), 'Escribe tu correo.'); return; }
    finishEmailLink(email);
});
document.getElementById('link-email').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('btn-link-confirm').click();
});
document.getElementById('btn-link-back').addEventListener('click', () => {
    window.location.replace(window.location.pathname + (NEXT_URL ? '?next=' + encodeURIComponent(NEXT_URL) : ''));    // sin el código del enlace
});

// ── CONTRASEÑA OLVIDADA ───────────────────────────────────────────────────
document.getElementById('btn-forgot').addEventListener('click', async () => {
    const email   = document.getElementById('login-email').value.trim();
    const errorEl = document.getElementById('login-error');
    errorEl.style.display = 'none';
    if (!email) {
        showError(errorEl, 'Escribe tu correo arriba y te mandamos un enlace para cambiar la contraseña.');
        document.getElementById('login-email').focus();
        return;
    }
    try {
        brAuth.languageCode = 'es';
        await brAuth.sendPasswordResetEmail(email);
        showLinkPanel(`Si hay una cuenta con <strong>${escHtml(email)}</strong>, te llegará un correo para cambiar la contraseña.` +
                      '<br><br>Si no lo ves, mira en la carpeta de spam. También puedes entrar con un enlace, sin contraseña.');
    } catch (err) {
        showError(errorEl, getAuthErrorMsg(err.code));
    }
});

// ── HELPERS ───────────────────────────────────────────────────────────────
function escHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showError(el, msg) {
    el.textContent   = msg;
    el.style.display = 'block';
}

function getAuthErrorMsg(code) {
    const msgs = {
        'auth/user-not-found':         'No existe ninguna cuenta con ese correo.',
        'auth/wrong-password':         'Contraseña incorrecta.',
        'auth/invalid-email':          'El correo electrónico no es válido.',
        'auth/email-already-in-use':   'Ya existe una cuenta con ese correo.',
        'auth/weak-password':          'La contraseña es demasiado débil (mínimo 6 caracteres).',
        'auth/too-many-requests':      'Demasiados intentos. Espera un momento.',
        'auth/network-request-failed': 'Error de red. Comprueba tu conexión.',
        'auth/invalid-credential':     'Correo o contraseña incorrectos.',
        'auth/operation-not-allowed':  'Ahora mismo no se puede entrar con enlace. Entra con contraseña.',
        'auth/invalid-action-code':    'Este enlace ya se ha usado o ha caducado. Pide otro.',
        'auth/expired-action-code':    'Este enlace ha caducado. Pide otro.',
        'auth/missing-email':          'Escribe tu correo.',
        'auth/unauthorized-continue-uri': 'Ahora mismo no se pueden mandar enlaces. Entra con contraseña.',
        'auth/quota-exceeded':         'Se ha alcanzado el límite de correos de hoy. Prueba mañana o entra con contraseña.',
    };
    return msgs[code] || 'Algo ha fallado. Prueba otra vez.';
}
