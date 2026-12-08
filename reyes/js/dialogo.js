// Avisos propios (sin confirm/prompt del navegador, que el móvil puede bloquear).
window.Aviso = (function () {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function abrir(texto, { si = 'Sí', no = 'Cancelar', campo = null, peligro = false } = {}) {
    return new Promise((resolver) => {
      const d = document.createElement('dialog');
      d.className = 'aviso';
      d.innerHTML = `<form method="dialog" class="dlg"><div class="dlg__cuerpo"><p class="aviso__texto">${esc(texto)}</p>
        ${campo !== null ? `<input class="aviso__campo" value="${esc(campo)}" maxlength="80">` : ''}</div>
        <div class="dlg__pie">${no ? `<button class="btn btn--claro" value="no" type="submit">${esc(no)}</button>` : ''}
        <button class="btn${peligro ? '' : ' btn--verde'}" value="si" type="submit">${esc(si)}</button></div></form>`;
      document.body.appendChild(d);
      const inp = d.querySelector('input');
      d.addEventListener('close', () => {
        const ok = d.returnValue === 'si';
        resolver(campo !== null ? (ok ? inp.value.trim() : null) : ok);
        d.remove();
      });
      d.showModal();
      if (inp) { inp.focus(); inp.select(); }
    });
  }
  return {
    confirmar: (t, o) => abrir(t, o),
    escribir: (t, valor = '', o = {}) => abrir(t, { si: 'Aceptar', ...o, campo: valor }),
    mostrar: (t) => abrir(t, { si: 'Vale', no: null }),
  };
})();
