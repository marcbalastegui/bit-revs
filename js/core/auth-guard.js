// auth-guard.js - Redirige a login si no hay sesión activa
// También mantiene la marca br_signed_in que usa settings.js para no pintar la página sin sesión.
(function () {
    brAuth.onAuthStateChanged(function (user) {
        try {
            if (user) localStorage.setItem('br_signed_in', '1');
            else localStorage.removeItem('br_signed_in');
        } catch (e) { /* sin localStorage */ }
        if (!user) {
            window.location.replace('auth.html?next=' + encodeURIComponent(window.location.pathname + window.location.search));
        }
    });
})();
