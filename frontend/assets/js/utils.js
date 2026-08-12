(function () {
  const ESC = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' };

  function safeText(v) {
    return (v ?? '').toString().replace(/[<>&"]/g, c => ESC[c]);
  }

  async function api(path, options = {}) {
    const res  = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...window.auth.headers(), ...(options.headers || {}) },
    });
    if (res.status === 401) { window.auth.logout(); return; }
    const ct   = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text().catch(() => null);
    if (!res.ok) {
      const err = new Error((data && data.message) ? data.message : `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function badge(status) {
    const s   = (status || 'pending').toLowerCase();
    const cls = s === 'approved' ? 'badge-approved' : s === 'rejected' ? 'badge-rejected' : 'badge-pending';
    return `<span class="badge ${cls}">${safeText(s)}</span>`;
  }

  window.utils = { safeText, api, badge };
})();
