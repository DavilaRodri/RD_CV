// Panel para gestionar una familia: personas, grupos y quién ve a quién.
// Lo usan el administrador de la familia (familia/) y el superadmin (superadmin/).
window.ReyesPanel = function (A, raiz, opciones) {
  const esc = ReyesAPI.esc;
  const familiaId = opciones.familiaId;
  const superadmin = !!opciones.superadmin;
  let personas = [], grupos = [], miembros = [], accesos = {};

  const toast = opciones.toast || ((t) => alert(t));
  const fnAdmin = (body) => A.fn('reyes-admin', superadmin ? { ...body, familia_id: familiaId } : body);

  async function cargar() {
    raiz.innerHTML = '<p><span class="cargando"></span> Cargando…</p>';
    [personas, grupos] = await Promise.all([
      A.sel('reyes_personas', 'select=id,nombre,es_admin,slug,creado&familia_id=eq.' + familiaId + '&order=creado'),
      A.sel('reyes_grupos', 'select=id,nombre,creado&familia_id=eq.' + familiaId + '&order=creado'),
    ]);
    miembros = grupos.length ? await A.sel('reyes_miembros', 'select=grupo_id,persona_id&grupo_id=in.(' + grupos.map((g) => g.id).join(',') + ')') : [];
    const lista = await fnAdmin({ accion: 'enlaces' });
    accesos = Object.fromEntries(lista.map((x) => [x.id, x]));
    pintar();
  }
  const esMiembro = (g, p) => miembros.some((m) => m.grupo_id === g && m.persona_id === p);

  function pintar() {
    raiz.innerHTML = `
      <section class="pn-bloque">
        <h2>Quién ve a quién</h2>
        <p class="pn-ayuda">Cada columna es un grupo. Las personas marcadas en un grupo ven las cartas de las demás de ese mismo grupo, y nadie más. Toca una casilla para meter o sacar a alguien.</p>
        ${grupos.length ? `<div class="pn-tabla-env"><table class="pn-tabla">
          <thead><tr><th>Persona</th>${grupos.map((g) => `<th><button class="pn-link" data-rgrupo="${g.id}">${esc(g.nombre)}</button></th>`).join('')}</tr></thead>
          <tbody>${personas.map((p) => `<tr><th><button class="pn-link" data-rpersona="${p.id}">${esc(p.nombre)}</button>${p.es_admin ? ' <span class="pn-chip">gestiona</span>' : ''}</th>${grupos.map((g) => `<td><label class="pn-casilla"><input type="checkbox" data-g="${g.id}" data-p="${p.id}" ${esMiembro(g.id, p.id) ? 'checked' : ''}><span class="sr">${esc(p.nombre)} en ${esc(g.nombre)}</span></label></td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>` : '<p>Todavía no hay grupos. Crea el primero aquí abajo.</p>'}
        <form class="pn-fila" id="pnNuevoGrupo"><input name="n" maxlength="60" placeholder="Nombre del grupo nuevo (p. ej. Familia de Nane)" required><button class="btn btn--verde">Crear grupo</button></form>
      </section>
      <section class="pn-bloque">
        <h2>Personas e invitaciones</h2>
        <p class="pn-ayuda">Cada persona entra con su enlace y su número de 4 cifras. Mándaselo por WhatsApp con el botón «Copiar invitación».</p>
        <ul class="pn-personas">${personas.map((p) => {
          const a = accesos[p.id] || {};
          return `<li><div class="pn-nombre"><b>${esc(p.nombre)}</b><span>Número: <b class="pn-pin">${esc(a.pin || '—')}</b></span></div>
            <div class="pn-acc">
              <button class="btn btn--verde" data-invitar="${p.id}">Copiar invitación</button>
              <button class="btn btn--claro" data-pin="${p.id}">Nuevo número</button>
              <button class="btn btn--claro" data-admin="${p.id}">${p.es_admin ? 'Quitar gestión' : 'Que gestione'}</button>
              <button class="btn btn--plano" data-borrar="${p.id}">Borrar</button>
            </div></li>`;
        }).join('')}</ul>
        <form class="pn-nueva" id="pnNuevaPersona">
          <label class="campo"><span>Nombre de la persona nueva</span><input name="n" maxlength="40" placeholder="Como la llamáis en casa" required></label>
          ${grupos.length ? `<p class="subt">En qué grupos está</p><div class="pn-grupos-sel">${grupos.map((g) => `<label class="check"><input type="checkbox" name="g" value="${g.id}"> ${esc(g.nombre)}</label>`).join('')}</div>` : ''}
          <label class="check"><input type="checkbox" name="admin"> Puede gestionar la familia (como tú)</label>
          <button class="btn">Añadir persona</button>
        </form>
      </section>`;

    raiz.querySelectorAll('.pn-tabla input[type=checkbox]').forEach((c) => c.addEventListener('change', async () => {
      const g = c.dataset.g, p = c.dataset.p;
      c.disabled = true;
      try {
        if (c.checked) { await A.rest('reyes_miembros', { method: 'POST', body: JSON.stringify({ grupo_id: g, persona_id: p }) }); miembros.push({ grupo_id: g, persona_id: p }); }
        else { await A.del('reyes_miembros', `grupo_id=eq.${g}&persona_id=eq.${p}`); miembros = miembros.filter((m) => !(m.grupo_id === g && m.persona_id === p)); }
        toast('Guardado.');
      } catch (e) { c.checked = !c.checked; toast('No se ha podido guardar: ' + e.message); }
      c.disabled = false;
    }));
    raiz.querySelector('#pnNuevoGrupo').addEventListener('submit', async (e) => {
      e.preventDefault(); const n = e.target.n.value.trim(); if (!n) return;
      try { await A.ins('reyes_grupos', { nombre: n, familia_id: familiaId }); toast('Grupo creado.'); cargar(); } catch (er) { toast('No se ha podido crear: ' + er.message); }
    });
    raiz.querySelector('#pnNuevaPersona').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const n = f.n.value.trim(); if (!n) return;
      const gs = [...f.querySelectorAll('input[name=g]:checked')].map((x) => x.value);
      f.querySelector('button').disabled = true;
      try { await fnAdmin({ accion: 'crear_persona', nombre: n, grupos: gs, es_admin: f.admin.checked }); toast(n + ' añadida. Ahora copia su invitación.'); await cargar(); }
      catch (er) { toast('No se ha podido añadir: ' + er.message); f.querySelector('button').disabled = false; }
    });
    raiz.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const P = (id) => personas.find((x) => x.id === id);
      if (b.dataset.invitar) {
        const p = P(b.dataset.invitar), a = accesos[p.id];
        if (!a || !a.token) return toast('Esta persona no tiene enlace.');
        const txt = `Hola ${p.nombre}. Este año las cartas a los Reyes van en la misma pared, como en casa de la abuela.\n\nTu carta: ${ReyesAPI.enlaceDe(p.slug, a.token)}\nTu número secreto: ${a.pin}\n\nAbre el enlace, escribe el número y pide lo que quieras.`;
        try { await navigator.clipboard.writeText(txt); toast('Invitación copiada. Pégala en WhatsApp.'); }
        catch (er) { prompt('Copia este texto:', txt); }
      }
      if (b.dataset.pin) {
        const p = P(b.dataset.pin);
        if (!confirm(`¿Dar un número nuevo a ${p.nombre}? El antiguo dejará de valer en móviles nuevos.`)) return;
        try { const r = await fnAdmin({ accion: 'nuevo_pin', persona_id: p.id }); accesos[p.id].pin = r.pin; pintar(); toast('Nuevo número de ' + p.nombre + ': ' + r.pin); } catch (er) { toast(er.message); }
      }
      if (b.dataset.admin) {
        const p = P(b.dataset.admin);
        try { await fnAdmin({ accion: 'cambiar_admin', persona_id: p.id, es_admin: !p.es_admin }); p.es_admin = !p.es_admin; pintar(); toast('Hecho.'); } catch (er) { toast(er.message); }
      }
      if (b.dataset.borrar) {
        const p = P(b.dataset.borrar);
        if (!confirm(`¿Borrar a ${p.nombre}? Se borran también sus cartas y lo que había marcado para regalar. No se puede deshacer.`)) return;
        try { await fnAdmin({ accion: 'borrar_persona', persona_id: p.id }); toast('Borrado.'); cargar(); } catch (er) { toast(er.message); }
      }
      if (b.dataset.rpersona) {
        const p = P(b.dataset.rpersona); const n = prompt('Nombre de ' + p.nombre + ':', p.nombre);
        if (n && n.trim() && n.trim() !== p.nombre) { try { await A.upd('reyes_personas', 'id=eq.' + p.id, { nombre: n.trim() }); p.nombre = n.trim(); pintar(); toast('Nombre cambiado.'); } catch (er) { toast(er.message); } }
      }
      if (b.dataset.rgrupo) {
        const g = grupos.find((x) => x.id === b.dataset.rgrupo);
        const n = prompt('Nuevo nombre del grupo (o escribe BORRAR para eliminarlo):', g.nombre);
        if (!n || n.trim() === g.nombre) return;
        try {
          if (n.trim() === 'BORRAR') { if (!confirm(`¿Borrar el grupo «${g.nombre}» y todas sus cartas? No se puede deshacer.`)) return; await A.del('reyes_grupos', 'id=eq.' + g.id); toast('Grupo borrado.'); return cargar(); }
          await A.upd('reyes_grupos', 'id=eq.' + g.id, { nombre: n.trim() }); g.nombre = n.trim(); pintar(); toast('Grupo renombrado.');
        } catch (er) { toast(er.message); }
      }
    };
  }
  return { cargar };
};
