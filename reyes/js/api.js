// Acceso a Supabase (REST) compartido por la app, el panel de familia y el superadmin.
window.ReyesAPI = (function () {
  const API = 'https://jhcjicqmwanzxkrbuguv.supabase.co', KEY = 'sb_publishable_uXXQRRFTJ0XIU4-Zp9ODBA_UXlhszKB';
  const DOMINIO = '@reyes.rodrigodavila.com';
  function crear(clave) {
    let sesion = null;
    try { sesion = JSON.parse(localStorage.getItem(clave) || 'null'); } catch (e) {}
    const guardar = (s) => {
      sesion = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || (Date.now() / 1000 + s.expires_in) } : null;
      try { s ? localStorage.setItem(clave, JSON.stringify(sesion)) : localStorage.removeItem(clave); } catch (e) {}
    };
    async function auth(path, body, method = 'POST', conToken = false) {
      const h = { apikey: KEY, 'Content-Type': 'application/json' };
      if (conToken) h.Authorization = 'Bearer ' + await token();
      const r = await fetch(API + '/auth/v1/' + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error_description || j.msg || j.message || 'error'), { status: r.status });
      return j;
    }
    let refrescando = null;
    async function token() {
      if (!sesion) throw Object.assign(new Error('Sin sesión'), { status: 401 });
      if (sesion.expires_at - 60 < Date.now() / 1000) {
        refrescando = refrescando || auth('token?grant_type=refresh_token', { refresh_token: sesion.refresh_token })
          .then(guardar).catch((e) => { if (e.status === 400 || e.status === 401) guardar(null); throw e; })
          .finally(() => { refrescando = null; });
        await refrescando;
      }
      return sesion.access_token;
    }
    async function rest(path, opts = {}) {
      const r = await fetch(API + '/rest/v1/' + path, { ...opts, headers: { apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json', ...(opts.headers || {}) } });
      if (r.status === 401) { throw Object.assign(new Error('Sesión caducada'), { status: 401 }); }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.message || ('Error ' + r.status)), { status: r.status }); }
      return r.status === 204 ? null : r.json().catch(() => null);
    }
    const sel = (t, q) => rest(t + '?' + q);
    const ins = (t, row) => rest(t, { method: 'POST', body: JSON.stringify(row), headers: { Prefer: 'return=representation' } }).then(r => Array.isArray(r) ? r[0] : r);
    const upd = (t, q, row) => rest(t + '?' + q, { method: 'PATCH', body: JSON.stringify(row), headers: { Prefer: 'return=representation' } }).then(r => Array.isArray(r) ? r[0] : r);
    const del = (t, q) => rest(t + '?' + q, { method: 'DELETE' });
    const rpc = (fn, args) => rest('rpc/' + fn, { method: 'POST', body: JSON.stringify(args || {}) });
    async function fn(nombre, body) {
      const r = await fetch(API + '/functions/v1/' + nombre, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || ('Error ' + r.status)), { status: r.status });
      return j;
    }
    const jwt = () => { try { return JSON.parse(decodeURIComponent(escape(atob(sesion.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return {}; } };
    async function salir() {
      if (sesion) fetch(API + '/auth/v1/logout', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + sesion.access_token } }).catch(() => {});
      guardar(null);
    }
    return {
      get sesion() { return sesion; }, guardar, auth, token, rest, sel, ins, upd, del, rpc, fn, jwt, salir,
      entrarConEnlace: async (slug, tok, pin) => guardar(await auth('token?grant_type=password', { email: slug + DOMINIO, password: tok + pin })),
    };
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Año de los próximos Reyes: hasta el 6 de enero inclusive cuenta el año en curso.
  const anioReyes = (d = new Date()) => (d.getMonth() === 0 && d.getDate() <= 6) ? d.getFullYear() : d.getFullYear() + 1;
  const enlaceDe = (slug, tok) => location.origin + location.pathname.replace(/(familia|superadmin)\/?(index\.html)?$/, '').replace(/index\.html$/, '') + '#e=' + slug + '.' + tok;
  const invitacionDe = (tok) => enlaceDe('', '').replace(/#e=\.$/, '') + '#i=' + tok;
  return { crear, esc, anioReyes, enlaceDe, invitacionDe, API, KEY };
})();
