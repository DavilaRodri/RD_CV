// Panel para gestionar UNA familia: invitar, perfiles, niños, quién gestiona.
// Lo usan quien gestiona esa familia (familia/?g=...) y el superadmin.
window.ReyesPanel = function (A, raiz, opciones) {
  const esc = ReyesAPI.esc;
  const g = opciones.grupoId;
  const superadmin = !!opciones.superadmin;
  const toast = opciones.toast || ((t) => Aviso.mostrar(t));
  let grupo = null, yo = null, personas = [], miembros = [], tutores = [], accesos = {}, conocidos = [];

  async function cargar() {
    raiz.innerHTML = '<p><span class="cargando"></span> Cargando…</p>';
    if (!superadmin) { const [p] = await A.sel('personas', 'select=id,nombre&user_id=eq.' + A.jwt().sub); yo = p || null; }
    [[grupo], miembros] = await Promise.all([
      A.sel('grupos', 'select=id,nombre,invitacion,creado&id=eq.' + g),
      A.sel('miembros', 'select=persona_id,es_admin,personas(id,nombre,creado_por,es_nino,user_id)&grupo_id=eq.' + g),
    ]);
    if (!grupo) { raiz.innerHTML = '<section class="pn-bloque"><p>No tienes acceso a esta familia.</p></section>'; return; }
    personas = miembros.map((m) => ({ ...m.personas, es_admin: m.es_admin })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const ids = personas.map((p) => p.id);
    tutores = ids.length ? await A.sel('tutores', 'select=persona_id,tutor_id&persona_id=in.(' + ids.join(',') + ')') : [];
    const lista = await A.fn('reyes-admin', { accion: 'enlaces', grupo_id: g });
    accesos = Object.fromEntries(lista.map((x) => [x.id, x]));
    // Personas de mis otras familias que aún no están en esta
    conocidos = superadmin ? [] : (await A.sel('personas', 'select=id,nombre&order=nombre')).filter((p) => !ids.includes(p.id));
    if (opciones.onNombre) opciones.onNombre(grupo.nombre);
    pintar();
  }
  const nombre = (id) => (personas.find((p) => p.id === id) || {}).nombre || '';
  const tutoresDe = (id) => tutores.filter((t) => t.persona_id === id).map((t) => t.tutor_id);
  const soyTutor = (id) => superadmin || (yo && tutoresDe(id).includes(yo.id));
  const yoCree = (p) => superadmin || (yo && p.creado_por === yo.id);
  const lista = (arr) => arr.length > 1 ? arr.slice(0, -1).join(', ') + ' y ' + arr[arr.length - 1] : arr.join('');

  function pintar() {
    raiz.innerHTML = `
      <section class="pn-bloque">
        <h2>Invitar a alguien</h2>
        <p class="pn-ayuda">Manda esta invitación por WhatsApp. Quien la abra escribe su nombre, elige su número y entra en «${esc(grupo.nombre)}». Si ya usa las cartas con otra familia, se le añade a esta también.</p>
        <div class="pn-acc">
          <button class="btn btn--verde" data-copiar-inv>Copiar invitación</button>
          <button class="btn btn--claro" data-renovar-inv>Anular y crear otra</button>
          <button class="btn btn--claro" data-renombrar-familia>Cambiar el nombre</button>
        </div>
      </section>
      <section class="pn-bloque">
        <h2>Quién está en ${esc(grupo.nombre)}</h2>
        <p class="pn-ayuda">Todos ven las cartas de todos los de esta familia. Nadie de fuera ve nada.</p>
        <ul class="pn-personas">${personas.map((p) => {
          const a = accesos[p.id], ts = tutoresDe(p.id), esYo = yo && p.id === yo.id;
          const sub = p.es_nino || !p.user_id ? `Su carta la escribe${ts.length > 1 ? 'n' : ''} ${esc(lista(ts.map(nombre).filter(Boolean)) || 'nadie todavía')}` : (a ? `Número: <b class="pn-pin">${esc(a.pin || '—')}</b>` : 'Entra con su propio enlace');
          let acc = '';
          if (a && !esYo) acc += `<button class="btn btn--verde" data-enlace="${p.id}">Copiar su enlace</button><button class="btn btn--claro" data-pin="${p.id}">Nuevo número</button>`;
          if ((p.es_nino || !p.user_id) && soyTutor(p.id)) {
            const posibles = personas.filter((x) => x.user_id && x.id !== p.id && !ts.includes(x.id));
            if (posibles.length) acc += `<select class="pn-select" data-tutor="${p.id}" aria-label="Que también escriba su carta"><option value="">Que también la escriba…</option>${posibles.map((x) => `<option value="${x.id}">${esc(x.nombre)}</option>`).join('')}</select>`;
            acc += `<button class="btn btn--claro" data-cuenta="${p.id}">Darle su propio enlace</button>`;
          }
          if (!esYo && p.user_id) acc += `<button class="btn btn--claro" data-admin="${p.id}" data-v="${p.es_admin}">${p.es_admin ? 'Quitar gestión' : 'Que gestione'}</button>`;
          if (yoCree(p) && !esYo) acc += `<button class="btn btn--claro" data-renombrar="${p.id}">Cambiar nombre</button>`;
          if (!esYo) acc += `<button class="btn btn--plano" data-sacar="${p.id}">Sacar de la familia</button>`;
          return `<li><div class="pn-nombre"><b>${esc(p.nombre)}${esYo ? ' (tú)' : ''}</b><span>${p.es_admin ? 'Gestiona la familia · ' : ''}${sub}</span></div><div class="pn-acc">${acc}</div></li>`;
        }).join('')}</ul>
      </section>
      <section class="pn-bloque">
        <h2>Añadir a alguien tú mismo</h2>
        <p class="pn-ayuda">Para quien no se apaña con la invitación, o para los niños.</p>
        <form class="pn-nueva" id="pnNueva">
          <label class="campo"><span>Nombre</span><input name="n" maxlength="40" placeholder="Como le llamáis en casa" required></label>
          <label class="check"><input type="radio" name="tipo" value="adulto" checked> Tiene móvil: le mando su enlace y su número</label>
          <label class="check"><input type="radio" name="tipo" value="nino"> Es un niño o no usa móvil: escribo yo su carta</label>
          <button class="btn">Añadir</button>
        </form>
        ${conocidos.length ? `<p class="subt" style="margin-top:18px">De tus otras familias</p><ul class="lista-simple">${conocidos.map((p) => `<li><span>${esc(p.nombre)}</span><button class="btn btn--claro" data-anadir="${p.id}">Añadir aquí</button></li>`).join('')}</ul>` : ''}
      </section>
      <section class="pn-bloque">
        <h2>Borrar la familia</h2>
        <p class="pn-ayuda">Se borran sus cartas para siempre. Las personas siguen existiendo en sus otras familias.</p>
        <button class="btn btn--plano" data-borrar-familia>Borrar «${esc(grupo.nombre)}»</button>
      </section>`;

    raiz.querySelector('#pnNueva').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const n = f.n.value.trim(); if (!n) return;
      const nino = f.tipo.value === 'nino';
      f.querySelector('button').disabled = true;
      try {
        const r = await A.fn('reyes-admin', { accion: 'crear_persona', grupo_id: g, nombre: n, nino });
        await cargar();
        if (!nino) { await copiar(mensajeEnlace(n, r.slug, r.token, r.pin)); toast(n + ' añadido. Su invitación está copiada: pégala en WhatsApp.'); }
        else toast(n + ' añadido. Su carta la escribes tú.');
      } catch (er) { toast(er.message); f.querySelector('button').disabled = false; }
    });
    raiz.querySelectorAll('[data-tutor]').forEach((s) => s.addEventListener('change', async () => {
      if (!s.value) return;
      try { await A.ins('tutores', { persona_id: s.dataset.tutor, tutor_id: s.value }); toast('Hecho.'); cargar(); } catch (er) { toast(er.message); }
    }));
    raiz.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const P = (id) => personas.find((x) => x.id === id);
      try {
        if (b.dataset.copiarInv !== undefined) {
          await copiar(`Este año las cartas a los Reyes de «${grupo.nombre}» van en la misma pared, como en casa de la abuela.\n\nEntra aquí, pon tu nombre y elige un número de 4 cifras:\n${ReyesAPI.invitacionDe(grupo.invitacion)}`);
          toast('Invitación copiada. Pégala en WhatsApp.');
        }
        if (b.dataset.renovarInv !== undefined) {
          if (!(await Aviso.confirmar('La invitación anterior dejará de valer. ¿Seguro?'))) return;
          const r = await A.fn('reyes-admin', { accion: 'nueva_invitacion', grupo_id: g }); grupo.invitacion = r.invitacion; toast('Invitación nueva lista.');
        }
        if (b.dataset.renombrarFamilia !== undefined) {
          const n = await Aviso.escribir('Nombre de la familia:', grupo.nombre);
          if (n && n.trim()) { await A.upd('grupos', 'id=eq.' + g, { nombre: n.trim() }); cargar(); }
        }
        if (b.dataset.enlace) { const p = P(b.dataset.enlace), a = accesos[p.id]; await copiar(mensajeEnlace(p.nombre, a.slug, a.token, a.pin)); toast('Copiado. Pégalo en WhatsApp.'); }
        if (b.dataset.pin) {
          const p = P(b.dataset.pin);
          if (!(await Aviso.confirmar(`¿Dar un número nuevo a ${p.nombre}?`))) return;
          const r = await A.fn('reyes-admin', { accion: 'nuevo_pin', persona_id: p.id }); toast('Nuevo número de ' + p.nombre + ': ' + r.pin); cargar();
        }
        if (b.dataset.cuenta) {
          const p = P(b.dataset.cuenta);
          if (!(await Aviso.confirmar(`¿Dar a ${p.nombre} su propio enlace? Podrá escribir su carta desde su móvil y ya no verá lo que le vais a regalar.`))) return;
          const r = await A.fn('reyes-admin', { accion: 'dar_cuenta', persona_id: p.id });
          await copiar(mensajeEnlace(p.nombre, r.slug, r.token, r.pin)); toast('Enlace de ' + p.nombre + ' copiado.'); cargar();
        }
        if (b.dataset.admin) {
          await A.upd('miembros', `grupo_id=eq.${g}&persona_id=eq.${b.dataset.admin}`, { es_admin: b.dataset.v !== 'true' }); toast('Hecho.'); cargar();
        }
        if (b.dataset.renombrar) {
          const p = P(b.dataset.renombrar); const n = await Aviso.escribir('Nombre:', p.nombre);
          if (n && n.trim()) { await A.upd('personas', 'id=eq.' + p.id, { nombre: n.trim() }); cargar(); }
        }
        if (b.dataset.sacar) {
          const p = P(b.dataset.sacar);
          if (!(await Aviso.confirmar(`¿Sacar a ${p.nombre} de «${grupo.nombre}»?`, { si: 'Sacar', peligro: true }))) return;
          await A.del('miembros', `grupo_id=eq.${g}&persona_id=eq.${p.id}`);
          await A.del('cartas', `grupo_id=eq.${g}&persona_id=eq.${p.id}`).catch(() => {});
          toast(p.nombre + ' ya no está en esta familia.'); cargar();
        }
        if (b.dataset.anadir) {
          await A.rest('miembros', { method: 'POST', body: JSON.stringify({ grupo_id: g, persona_id: b.dataset.anadir }) }); toast('Añadido.'); cargar();
        }
        if (b.dataset.borrarFamilia !== undefined) {
          const n = await Aviso.escribir(`Para borrar escribe el nombre exacto: ${grupo.nombre}`, '', { si: 'Borrar', peligro: true });
          if (n !== grupo.nombre) return;
          await A.del('grupos', 'id=eq.' + g); toast('Familia borrada.');
          if (opciones.onBorrada) opciones.onBorrada();
        }
      } catch (er) { toast(er.message); }
    };
  }
  function mensajeEnlace(n, slug, token, pin) {
    return `Hola ${n}. Este año las cartas a los Reyes van en la misma pared, como en casa de la abuela.\n\nTu carta: ${ReyesAPI.enlaceDe(slug, token)}\nTu número secreto: ${pin}\n\nAbre el enlace, escribe el número y pide lo que quieras.`;
  }
  async function copiar(t) { try { await navigator.clipboard.writeText(t); } catch (e) { await Aviso.escribir('Copia este texto:', t, { no: null, si: 'Hecho' }); } }
  return { cargar };
};
