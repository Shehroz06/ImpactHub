(function () {
  function getToken() { return localStorage.getItem('authToken'); }
  function getRole() { return (localStorage.getItem('userRole') || '').toLowerCase(); }

  function clearSession() {
    localStorage.removeItem('authToken');
    localStorage.removeItem('userRole');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('userName');
  }

  // Hamburger nav toggle — works on any page with #menu-toggle + #main-nav
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('menu-toggle');
    const nav    = document.getElementById('main-nav');
    if (!toggle || !nav) return;
    toggle.addEventListener('click', () => {
      toggle.classList.toggle('open');
      nav.classList.toggle('open');
    });
    nav.addEventListener('click', e => {
      if (e.target.tagName === 'A' && e.target.id !== 'logout-link') {
        toggle.classList.remove('open');
        nav.classList.remove('open');
      }
    });
  });

  // Logout handler — clear storage and go home
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t && t.id === 'logout-link') {
      e.preventDefault();
      clearSession();
      window.location.href = '/home.html';
    }
  });

  window.auth = {
    token: getToken,
    role: getRole,
    headers() {
      const token = getToken();
      return token ? { Authorization: `Bearer ${token}` } : {};
    },
    logout(redirectUrl = '/login.html') {
      clearSession();
      window.location.href = redirectUrl;
    },
    requireRole(...roles) {
      const token = getToken();
      const role  = getRole();

      if (!token) { window.location.href = '/login.html'; return false; }

      if (roles.length && !roles.includes(role)) {
        const target =
          (role === 'admin') ? '/admin/admin.html' :
          (role === 'staff') ? '/staff/staff-dashboard.html' :
          '/dashboard.html';
        window.location.href = target;
        return false;
      }
      return true;
    }
  };
})();
