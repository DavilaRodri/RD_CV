(function () {
  const A = ReyesAPI.crear('reyes-sesion');
  const esc = ReyesAPI.esc;
  const $ = (id) => document.getElementById(id);
  const ANIO = ReyesAPI.anioReyes();

  const PAPELES = [
    ['cuaderno', 'Cuaderno'], ['pergamino', 'Pergamino'], ['noche', 'Noche de Reyes'], ['aereo', 'Correo aéreo'],
    ['kraft', 'Papel kraft'], ['acebo', 'Acebo'], ['dorado', 'Dorado'], ['cuadricula', 'Cuadrícula'], ['rojo', 'Rojo'], ['menta', 'Menta'],
  ];
  const IDS_PAPEL = PAPELES.map((p) => p[0]);

  let yo = null;           // {id, nombre}
  let tutelados = new Set(); // niños cuya carta escribo yo
  let adminDe = new Set();   // familias que gestiono
  let grupos = [];         // [{id, nombre}]
  let grupoId = null;
  let miembros = [];       // [{id, nombre}]
  let cartas = [];         // cartas del grupo y año
  let deseos = [];         // deseos de esas cartas
  let regalados = [];      // regalados (solo de cartas ajenas); persona_id null = alguien de otra familia
  let compartidos = [];    // [{deseo_id, grupo_id}] en qué familias se ve cada deseo
  let miembrosDe = {};     // grupo_id -> [persona_id] de mis familias
  let abierta = null;      // persona_id de la carta abierta
  let decorando = false;
  let borrador = null;     // copia de la carta mientras se decora

  // ---------- utilidades ----------
  let tt;
  // El aviso va en la capa superior (popover) para que se vea también encima de una ventana abierta
  function toast(t) {
    const e = $('toast'); e.textContent = t; clearTimeout(tt);
    if (e.showPopover) { try { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } catch (er) {} }
    requestAnimationFrame(() => e.classList.add('ver'));
    tt = setTimeout(() => { e.classList.remove('ver'); tt = setTimeout(() => { try { e.hidePopover && e.hidePopover(); } catch (er) {} }, 250); }, 3200);
  }
  function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
  const puedoEscribir = (pid) => pid === yo.id || tutelados.has(pid);
  const nombreDe = (pid) => (miembros.find((m) => m.id === pid) || {}).nombre || '';
  const cartaDe = (pid) => cartas.find((c) => c.persona_id === pid);
  const todosDe = (c) => c ? deseos.filter((d) => d.carta_id === c.id).sort((a, b) => a.orden - b.orden || a.creado.localeCompare(b.creado)) : [];
  const seVeAqui = (did) => compartidos.some((x) => x.deseo_id === did && x.grupo_id === grupoId);
  const familiasDe = (did) => compartidos.filter((x) => x.deseo_id === did).map((x) => x.grupo_id);
  // En tu carta (o la de tu niño) ves todo; en la de los demás, solo lo que han compartido con esta familia.
  const deseosDe = (c) => !c ? [] : puedoEscribir(c.persona_id) ? todosDe(c) : todosDe(c).filter((d) => seVeAqui(d.id));
  const regaloDe = (did) => regalados.find((r) => r.deseo_id === did);
  function papelPorDefecto(pid) {
    // Cada persona del grupo, un papel distinto.
    const orden = miembros.map((m) => m.id).sort();
    const i = orden.indexOf(pid);
    return IDS_PAPEL[((i < 0 ? hash(pid) : i) + hash(grupoId || '')) % IDS_PAPEL.length];
  }
  function pegatinasPorDefecto(pid) {
    const h = hash(pid + grupoId), L = PEGATINAS.lista;
    return [
      { t: L[h % L.length], x: 0.84, y: 0.04, r: (h % 24) - 12 },
      { t: L[(h >> 3) % L.length], x: 0.06, y: 0.9, r: ((h >> 5) % 30) - 15 },
    ].filter((p, i, a) => i === 0 || p.t !== a[0].t);
  }
  const papelDe = (pid) => { const c = cartaDe(pid); return (c && IDS_PAPEL.includes(c.papel)) ? c.papel : papelPorDefecto(pid); };
  const pegatinasDe = (pid) => { const c = cartaDe(pid); return c && Array.isArray(c.pegatinas) && (c.pegatinas.length || c.papel) ? c.pegatinas : pegatinasPorDefecto(pid); };
  const saludoDe = (pid) => (cartaDe(pid) || {}).saludo || 'Queridos Reyes Magos:';
  const firmaDe = (pid) => (cartaDe(pid) || {}).firma || nombreDe(pid);

  function diasParaReyes() {
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const r = new Date(ANIO, 0, 6);
    return Math.round((r - hoy) / 864e5);
  }

  // ---------- entrada ----------
  function leerEnlace() {
    const m = location.hash.match(/e=([a-z0-9]+)\.([a-z0-9]+)/i);
    const inv = location.hash.match(/i=([a-z0-9]{10,40})/i);
    // Botón «A mi carta»: llega la ficha leída en el navegador de la persona
    const an = location.hash.match(/^#a=(.+)$/);
    if (an) { try { sessionStorage.setItem('reyes-anadir', decodeURIComponent(an[1])); } catch (e) {} history.replaceState(null, '', location.pathname); }
    if (m) {
      // Un enlace de otra persona en este móvil: se cierra la sesión anterior.
      try { const ant = JSON.parse(localStorage.getItem('reyes-enlace') || 'null'); if (ant && ant.slug !== m[1]) A.guardar(null); } catch (e) {}
      try { localStorage.setItem('reyes-enlace', JSON.stringify({ slug: m[1], token: m[2] })); } catch (e) {}
    }
    if (inv) { try { localStorage.setItem('reyes-invitacion', inv[1]); } catch (e) {} }
    if (m || inv) history.replaceState(null, '', location.pathname);
    try { return JSON.parse(localStorage.getItem('reyes-enlace') || 'null'); } catch (e) { return null; }
  }

  let pin = '';
  function pintarPin() { [...$('pinCajas').children].forEach((s, i) => { s.textContent = pin[i] ? '•' : ''; s.classList.toggle('lleno', !!pin[i]); }); }
  function prepararTeclado(enlace) {
    const t = $('teclado');
    t.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('') + '<span></span><button type="button" data-n="0">0</button><button type="button" class="borrar" data-b>Borrar</button>';
    const pulsar = async (n) => {
      if (n === 'b') { pin = pin.slice(0, -1); pintarPin(); return; }
      if (pin.length >= 4) return;
      pin += n; pintarPin(); $('pinError').textContent = '';
      if (pin.length === 4) {
        try { await A.entrarConEnlace(enlace.slug, enlace.token, pin); arrancar(); }
        catch (e) {
          $('pinError').textContent = e.status === 400 ? 'Ese número no es. Prueba otra vez.' : (e.status === 429 ? 'Demasiados intentos. Espera un poco.' : 'No hay conexión. Prueba otra vez.');
          $('sobre').classList.remove('temblor'); void $('sobre').offsetWidth; $('sobre').classList.add('temblor');
          pin = ''; pintarPin();
        }
      }
    };
    t.onclick = (e) => { const b = e.target.closest('button'); if (b) pulsar(b.dataset.b !== undefined ? 'b' : b.dataset.n); };
    document.onkeydown = (e) => { if ($('entrada').hidden) return; if (/^\d$/.test(e.key)) pulsar(e.key); if (e.key === 'Backspace') pulsar('b'); };
  }
  const invitacion = () => { try { return localStorage.getItem('reyes-invitacion'); } catch (e) { return null; } };
  async function mostrarEntrada() {
    const enlace = leerEnlace(), inv = invitacion();
    $('app').hidden = true; $('vistaCarta').hidden = true; $('entrada').hidden = false;
    $('conEnlace').hidden = !enlace; $('sinEnlace').hidden = true; $('registro').hidden = true;
    if (enlace) { pin = ''; pintarPin(); prepararTeclado(enlace); return; }
    if (inv) {
      let info = null;
      try { info = await publico({ accion: 'info', invitacion: inv }); } catch (e) {
        try { localStorage.removeItem('reyes-invitacion'); } catch (er) {}
        $('sinEnlace').hidden = false; $('sinEnlace').querySelector('p').textContent = e.message; return;
      }
      abrirRegistro(`Te han invitado a «${info.nombre}». Escribe tu nombre y elige un número para entrar.`, false);
      return;
    }
    $('sinEnlace').hidden = false;
  }
  async function publico(body) {
    const r = await fetch(ReyesAPI.API + '/functions/v1/reyes-unirse', { method: 'POST', headers: { apikey: ReyesAPI.KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'No hay conexión. Prueba otra vez.'), { status: r.status });
    return j;
  }
  function abrirRegistro(texto, conFamilia) {
    $('sinEnlace').hidden = true; $('registro').hidden = false;
    $('regTexto').textContent = texto;
    $('regFamiliaCampo').hidden = !conFamilia; $('regYaTengo').hidden = conFamilia;
    $('regNombre').focus();
  }
  $('quieroCrear').onclick = () => abrirRegistro('Crea tu carta y la pared de tu familia. Luego invitas a los demás.', true);
  $('registro').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('regNombre').value.trim(), p = $('regPin').value.trim(), fam = $('regFamilia').value.trim(), conFamilia = !$('regFamiliaCampo').hidden;
    if (!nombre) { $('regError').textContent = 'Escribe tu nombre.'; return; }
    if (conFamilia && !fam) { $('regError').textContent = 'Ponle nombre a tu familia.'; return; }
    if (!/^\d{4}$/.test(p)) { $('regError').textContent = 'El número tienen que ser 4 cifras.'; return; }
    $('regOk').disabled = true; $('regError').textContent = '';
    try {
      const inv = conFamilia ? null : invitacion();
      const r = await publico({ accion: 'registrar', nombre, pin: p, invitacion: inv });
      try { localStorage.setItem('reyes-enlace', JSON.stringify({ slug: r.slug, token: r.token })); localStorage.removeItem('reyes-invitacion'); } catch (er) {}
      await A.entrarConEnlace(r.slug, r.token, p);
      if (conFamilia) { const g = await A.fn('reyes-admin', { accion: 'crear_familia', nombre: fam }); sessionStorage.setItem('reyes-recien-unido', g.id); }
      else if (r.grupo_id) sessionStorage.setItem('reyes-recien-unido', r.grupo_id);
      sessionStorage.setItem('reyes-guarda-enlace', '1');
      await arrancar();
    } catch (er) { $('regError').textContent = er.message; }
    finally { $('regOk').disabled = false; }
  });
  async function unirmeSiHayInvitacion() {
    const inv = invitacion(); if (!inv) return;
    try { const r = await A.fn('reyes-unirse', { accion: 'unirme', invitacion: inv }); sessionStorage.setItem('reyes-recien-unido', r.grupo_id); }
    catch (e) { toast(e.message); }
    try { localStorage.removeItem('reyes-invitacion'); } catch (e) {}
  }
  function mostrarGuardaEnlace() {
    const enl = JSON.parse(localStorage.getItem('reyes-enlace') || 'null'); if (!enl) return;
    const url = ReyesAPI.enlaceDe(enl.slug, enl.token);
    $('gEnlace').textContent = url;
    $('gCopiar').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Copiado. Guárdalo bien.'); } catch (e) { Aviso.escribir('Copia tu enlace:', url, { no: null, si: 'Hecho' }); } };
    $('dlgGuarda').showModal();
  }

  // ---------- carga ----------
  async function arrancar() {
    leerEnlace();
    if (!A.sesion) return mostrarEntrada();
    try {
      const uid = A.jwt().sub;
      const ps = await A.sel('personas', 'select=id,nombre&user_id=eq.' + uid);
      if (!ps.length) throw Object.assign(new Error('sin persona'), { status: 401 });
      yo = ps[0];
      await unirmeSiHayInvitacion();
      const [ms, ts] = await Promise.all([
        A.sel('miembros', 'select=grupo_id,es_admin,grupos(id,nombre,creado,invitacion)&persona_id=eq.' + yo.id),
        A.sel('tutores', 'select=persona_id&tutor_id=eq.' + yo.id),
      ]);
      grupos = ms.map((m) => m.grupos).filter(Boolean).sort((a, b) => a.creado.localeCompare(b.creado));
      adminDe = new Set(ms.filter((m) => m.es_admin).map((m) => m.grupo_id));
      tutelados = new Set(ts.map((t) => t.persona_id));
      const todosMs = grupos.length ? await A.sel('miembros', 'select=grupo_id,persona_id&grupo_id=in.(' + grupos.map((g) => g.id).join(',') + ')') : [];
      miembrosDe = {}; todosMs.forEach((m) => { (miembrosDe[m.grupo_id] = miembrosDe[m.grupo_id] || []).push(m.persona_id); });
      const guardado = localStorage.getItem('reyes-grupo');
      const recien = sessionStorage.getItem('reyes-recien-unido');
      grupoId = (grupos.find((g) => g.id === recien) || grupos.find((g) => g.id === guardado) || grupos[0] || {}).id || null;
      if (recien) { sessionStorage.removeItem('reyes-recien-unido'); const g = grupos.find((x) => x.id === recien); if (g) setTimeout(() => toast('Ya estás en ' + g.nombre + '.'), 600); }
      $('entrada').hidden = true;
      pintarGrupos();
      await cargarGrupo();
      const m = location.hash.match(/^#c=([0-9a-f-]{36})$/);
      if (m && miembros.some((x) => x.id === m[1])) abrirCarta(m[1], false); else mostrarPared();
      abrirAnadido();
      if (sessionStorage.getItem('reyes-guarda-enlace')) { sessionStorage.removeItem('reyes-guarda-enlace'); mostrarGuardaEnlace(); }
    } catch (e) {
      if (e.status === 401 || e.status === 400) { A.guardar(null); return mostrarEntrada(); }
      document.body.insertAdjacentHTML('afterbegin', '<p style="padding:20px;text-align:center">No se ha podido cargar. Revisa la conexión y vuelve a abrir la página.</p>');
    }
  }
  async function cargarGrupo() {
    if (!grupoId) { miembros = []; cartas = []; deseos = []; regalados = []; compartidos = []; return; }
    const ms = await A.sel('miembros', 'select=persona_id,personas(id,nombre)&grupo_id=eq.' + grupoId);
    miembros = ms.map((m) => m.personas).filter(Boolean).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const pids = miembros.map((m) => m.id);
    cartas = pids.length ? await A.sel('cartas', 'select=*&grupo_id=is.null&anio=eq.' + ANIO + '&persona_id=in.(' + pids.join(',') + ')') : [];
    const ids = cartas.map((c) => c.id);
    deseos = ids.length ? await A.sel('deseos', 'select=*&carta_id=in.(' + ids.join(',') + ')') : [];
    const dids = deseos.map((d) => d.id);
    [compartidos, regalados] = dids.length ? await Promise.all([
      A.sel('deseo_familias', 'select=deseo_id,grupo_id&deseo_id=in.(' + dids.join(',') + ')'),
      A.rpc('regalos_en', { g: grupoId, deseos: dids }),
    ]) : [[], []];
  }

  // ---------- pared ----------
  function pintarGrupos() {
    const n = $('grupos');
    n.innerHTML = grupos.map((g) => `<button type="button" data-g="${g.id}" aria-pressed="${g.id === grupoId}">${esc(g.nombre)}</button>`).join('') + '<button type="button" class="nueva" data-nueva>+ Nueva familia</button>';
    $('btnGestionar').hidden = !adminDe.has(grupoId);
    $('btnGestionar').href = 'familia/?g=' + (grupoId || '');
    n.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.nueva !== undefined) { $('fNombre').value = ''; $('dlgFamilia').showModal(); return; }
      if (b.dataset.g === grupoId) return;
      grupoId = b.dataset.g; try { localStorage.setItem('reyes-grupo', grupoId); } catch (er) {}
      pintarGrupos(); $('pared').innerHTML = '<p style="grid-column:1/-1;text-align:center"><span class="cargando"></span></p>';
      await cargarGrupo(); pintarPared();
    };
  }
  function mostrarPared() {
    abierta = null; decorando = false;
    $('vistaCarta').hidden = true; $('app').hidden = false;
    pintarPared();
  }
  function pintarPared() {
    const d = diasParaReyes();
    $('cuentaAtras').textContent = d > 1 ? `Faltan ${d} días para Reyes` : d === 1 ? '¡Mañana vienen los Reyes!' : d === 0 ? '¡Hoy es día de Reyes!' : `Reyes ${ANIO}`;
    const g = grupos.find((x) => x.id === grupoId);
    const otros = miembros.filter((m) => m.id !== yo.id).map((m) => m.nombre);
    $('avisoGrupo').textContent = !g ? 'Todavía no estás en ninguna familia. Pídele a quien te invitó que te añada.' : otros.length ? `Estas cartas solo las veis ${otros.join(', ')} y tú.` : 'De momento solo estás tú en este grupo.';
    const ids = miembros.map((m) => m.id);
    const orden = [yo.id, ...ids.filter((id) => tutelados.has(id)), ...ids.filter((id) => id !== yo.id && !tutelados.has(id))].filter((id) => ids.includes(id));
    $('pared').innerHTML = orden.map((pid, i) => {
      const c = cartaDe(pid), ds = deseosDe(c), mia = pid === yo.id, escribo = puedoEscribir(pid);
      const sello = mia ? '<span class="tuya">Tu carta</span>' : escribo ? '<span class="tuya">La escribes tú</span>' : '';
      const giro = ((hash(pid) % 7) - 3) * 0.8;
      const pegas = pegatinasDe(pid).slice(0, 3).map((p) => `<span class="pegatina" style="left:${(p.x * 100).toFixed(1)}%;top:${(p.y * 100).toFixed(1)}%;transform:translate(-50%,-50%) rotate(${p.r || 0}deg) scale(.8)">${PEGATINAS.html(p.t)}</span>`).join('');
      if (!ds.length) {
        return `<button class="colgada vacia" style="--giro:${giro}deg;--i:${i}" data-p="${pid}"><span class="cinta"></span>${sello}
          <div class="hoja papel papel--${papelDe(pid)}">${pegas}<p class="quien">${esc(nombreDe(pid))}</p><p class="cuantos">${mia ? 'Toca aquí para escribir tu carta' : escribo ? 'Toca aquí para escribir su carta' : 'Todavía no ha escrito su carta'}</p></div></button>`;
      }
      const lis = ds.slice(0, 5).map((d) => `<li class="${regaloDe(d.id) ? 'cogido' : ''}">${esc(d.titulo)}</li>`).join('');
      return `<button class="colgada" style="--giro:${giro}deg;--i:${i}" data-p="${pid}"><span class="cinta"></span>${sello}
        <div class="hoja papel papel--${papelDe(pid)}">${pegas}<p class="quien">${esc(nombreDe(pid))}</p><p class="cuantos">${ds.length} ${ds.length === 1 ? 'deseo' : 'deseos'}</p><ul>${lis}</ul>${ds.length > 5 ? `<p class="mas">y ${ds.length - 5} más…</p>` : ''}</div></button>`;
    }).join('');
    $('pared').onclick = (e) => { const b = e.target.closest('.colgada'); if (b) abrirCarta(b.dataset.p, true); };
  }

  // ---------- carta abierta ----------
  function abrirCarta(pid, empujar) {
    abierta = pid; decorando = false;
    if (empujar) history.pushState({ c: pid }, '', '#c=' + pid);
    $('app').hidden = true; $('vistaCarta').hidden = false; window.scrollTo(0, 0);
    pintarCarta();
  }
  window.addEventListener('popstate', () => {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    if (!yo) return;
    const m = location.hash.match(/^#c=([0-9a-f-]{36})$/);
    if (m) abrirCarta(m[1], false); else { if (decorando) terminarDecorar(true); mostrarPared(); }
  });
  $('volver').onclick = () => { if (decorando) terminarDecorar(true); if (history.state && history.state.c) history.back(); else { history.replaceState(null, '', location.pathname); mostrarPared(); } };

  function pintarCarta() {
    const pid = abierta, mia = puedoEscribir(pid), dueno = pid === yo.id;
    const c = decorando ? borrador : cartaDe(pid);
    const papel = decorando ? borrador.papel : papelDe(pid);
    const pegas = decorando ? borrador.pegatinas : pegatinasDe(pid);
    const saludo = decorando ? borrador.saludo : saludoDe(pid);
    const firma = decorando ? borrador.firma : firmaDe(pid);
    const mensaje = (c || {}).mensaje || '';
    const ds = deseosDe(cartaDe(pid));
    const el = $('carta');
    el.className = 'carta papel papel--' + papel + (decorando ? ' decorando' : '');
    const li = ds.map((d, i) => {
      const r = !dueno && regaloDe(d.id), mioR = r && r.persona_id === yo.id;
      const foto = d.imagen ? `<img class="foto" src="${esc(d.imagen)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<div class=&quot;foto foto--sin&quot;>${PEGATINAS.html('regalo').replace(/"/g, '&quot;')}</div>'">` : `<div class="foto foto--sin">${PEGATINAS.html(['regalo', 'estrella', 'corona', 'campana'][hash(d.id) % 4])}</div>`;
      const datos = [d.tienda ? `<b>${esc(d.tienda)}</b>` : '', d.precio ? esc(d.precio) : ''].filter(Boolean).join(' · ');
      let acciones = '';
      if (d.enlace) acciones += `<a class="btn btn--claro" href="${esc(d.enlace)}" target="_blank" rel="noopener noreferrer"><svg><use href="#i-tienda"/></svg>Verlo en la tienda</a>`;
      if (mia) acciones += `<button class="btn btn--claro" data-editar="${d.id}"><svg><use href="#i-lapiz"/></svg>Cambiar</button>` + (i > 0 ? `<button class="btn btn--claro" data-subir="${d.id}" aria-label="Subir en la lista"><svg><use href="#i-subir"/></svg></button>` : '') + `<button class="btn btn--claro btn--quitar" data-quitar-deseo="${d.id}" aria-label="Quitar de la carta" title="Quitar de la carta"><svg><use href="#i-papelera"/></svg></button>`;
      if (!dueno && !r) acciones += `<button class="btn btn--verde" data-regalo="${d.id}"><svg><use href="#i-regalo"/></svg>Lo regalo yo</button>`;
      else if (!dueno && mioR) acciones += `<button class="btn btn--plano" data-deshacer="${d.id}">Ya no lo regalo</button>`;
      const marca = r ? `<span class="marca">${mioR ? 'Lo regalas tú' : r.persona_id ? 'Lo regala ' + esc(nombreDe(r.persona_id) || 'alguien') : 'Ya lo regala alguien'}</span>` : '';
      const aqui = !mia || seVeAqui(d.id) ? '' : '<p class="no-aqui">Esta familia no lo ve</p>';
      return `<li class="deseo${r ? ' cogido' : ''}${mioR ? ' mio-regalo' : ''}" style="--i:${i}">${marca}${foto}<div>
        ${d.muchas_ganas ? `<span class="ilusion"><svg><use href="#i-corazon"/></svg>Le hace mucha ilusión</span>`.replace('Le hace', dueno ? 'Me hace' : 'Le hace') : ''}
        ${aqui}<h3>${esc(d.titulo)}</h3>${datos ? `<p class="datos">${datos}</p>` : ''}${d.nota ? `<p class="nota">${esc(d.nota)}</p>` : ''}
        ${acciones ? `<div class="acciones">${acciones}</div>` : ''}</div></li>`;
    }).join('');
    const vacio = mia ? '<p class="vacio-carta">' + (dueno ? 'Todavía no has pedido nada.' : 'Todavía no hay nada pedido.') + ' Pulsa «Añadir deseo» para empezar.</p>' : '<p class="vacio-carta">Todavía no ha pedido nada.</p>';
    el.innerHTML = pegas.map((p, i) => `<span class="pegatina" data-i="${i}" style="left:${(p.x * 100).toFixed(2)}%;top:${(p.y * 100).toFixed(2)}%;transform:translate(-50%,-50%) rotate(${p.r || 0}deg)">${PEGATINAS.html(p.t)}${decorando ? `<button class="quitar" data-quitar="${i}" aria-label="Quitar pegatina">×</button>` : ''}</span>`).join('') +
      `<div class="contenido"><p class="saludo">${esc(saludo)}</p>${mensaje ? `<p class="mensaje">${esc(mensaje)}</p>` : ''}
      ${ds.length ? `<ul class="deseos">${li}</ul>` : vacio}
      <p class="firma">${esc(firma)}</p></div>`;
    $('flotanteMia').hidden = !mia || decorando;
    $('flotanteDecorando').hidden = !decorando;
    if (!mia && regalados.length === 0 && ds.length) { /* nada */ }
  }

  $('carta').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.editar) return abrirDeseo(deseos.find((d) => d.id === b.dataset.editar));
    if (b.dataset.subir) return subir(b.dataset.subir);
    if (b.dataset.quitarDeseo) {
      const d = deseos.find((x) => x.id === b.dataset.quitarDeseo); if (!d) return;
      return Aviso.confirmar('¿Quitar «' + d.titulo + '» de la carta?', { si: 'Quitar', peligro: true }).then(async (ok) => {
        if (!ok) return;
        try { await A.del('deseos', 'id=eq.' + d.id); deseos = deseos.filter((x) => x.id !== d.id); pintarCarta(); toast('Quitado de la carta.'); }
        catch (er) { toast('No se ha podido quitar.'); }
      });
    }
    if (b.dataset.quitar !== undefined) { borrador.pegatinas.splice(+b.dataset.quitar, 1); return pintarCarta(); }
    if (b.dataset.regalo) {
      b.disabled = true;
      try { await A.ins('regalados', { deseo_id: b.dataset.regalo, persona_id: yo.id }); regalados.push({ deseo_id: b.dataset.regalo, persona_id: yo.id }); toast('Apuntado. ' + nombreDe(abierta) + ' no lo verá.'); }
      catch (er) { toast(er.status === 409 ? 'Alguien se te ha adelantado.' : 'No se ha podido guardar.'); await cargarGrupo(); }
      return pintarCarta();
    }
    if (b.dataset.deshacer) {
      b.disabled = true;
      try { await A.del('regalados', 'deseo_id=eq.' + b.dataset.deshacer + '&persona_id=eq.' + yo.id); regalados = regalados.filter((r) => r.deseo_id !== b.dataset.deshacer); toast('Quitado. Vuelve a estar libre.'); }
      catch (er) { toast('No se ha podido quitar.'); }
      return pintarCarta();
    }
  });

  async function subir(did) {
    const ds = todosDe(cartaDe(abierta)); const i = ds.findIndex((d) => d.id === did); if (i < 1) return;
    [ds[i - 1], ds[i]] = [ds[i], ds[i - 1]];
    ds.forEach((d, k) => { d.orden = k; });
    pintarCarta();
    try { await Promise.all(ds.map((d, k) => A.upd('deseos', 'id=eq.' + d.id, { orden: k }))); } catch (e) { toast('No se ha podido guardar el orden.'); }
  }

  async function asegurarCarta() {
    const pid = abierta || yo.id;
    let c = cartaDe(pid);
    if (c) return c;
    c = await A.ins('cartas', { grupo_id: null, persona_id: pid, anio: ANIO, papel: papelPorDefecto(pid), pegatinas: pegatinasPorDefecto(pid), saludo: 'Queridos Reyes Magos:', firma: nombreDe(pid) || yo.nombre });
    cartas.push(c);
    return c;
  }

  // ---------- deseo ----------
  function abrirAnadido() {
    let d; try { d = JSON.parse(sessionStorage.getItem('reyes-anadir') || 'null'); } catch (e) {}
    sessionStorage.removeItem('reyes-anadir');
    if (!d || !/^https?:\/\//i.test(d.u || '')) return;
    abrirCarta(yo.id, true);
    abrirDeseo();
    let url = d.u;
    try { const u = new URL(url); [...u.searchParams.keys()].filter((k) => /^(utm_|gclid|gbraid|wbraid|fbclid|_gl$|_ga|mc_|srsltid|ref_?$|tag$|linkCode|ascsubtag)/i.test(k)).forEach((k) => u.searchParams.delete(k)); url = u.href.replace(/\?$/, ''); } catch (e) {}
    let t = String(d.t || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (t && t === t.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(t)) t = t.charAt(0) + t.slice(1).toLowerCase();
    let pr = String(d.p || '').trim();
    if (/^\d+([.,]\d+)?$/.test(pr)) pr = (+pr.replace(',', '.')).toFixed(2).replace('.', ',') + ' €';
    const img = /^https:\/\//i.test(d.i || '') ? d.i : null;
    let tienda = null; try { tienda = new URL(url).hostname.replace(/^www\.|^m\./, '').split('.').slice(-2, -1)[0]; tienda = tienda.charAt(0).toUpperCase() + tienda.slice(1); } catch (e) {}
    $('dEnlace').value = url; ultimoEnlace = url;
    if (t) { $('dTitulo').value = t; auto.titulo = t; }
    if (pr) { $('dPrecio').value = pr.slice(0, 30); auto.precio = $('dPrecio').value; }
    previa = { imagen: img, tienda, titulo: t, precio: pr };
    mostrarPrevia(previa);
    $('dPreviaTxt').textContent = (tienda ? 'De ' + tienda + '. ' : '') + 'Revisa que esté bien y pulsa «Guardar deseo».';
    // Si la tienda sí deja leerla, completamos con lo que dé (nombre oficial, foto mejor)
    A.fn('reyes-enlace', { enlace: url }).then((r) => {
      if ($('dEnlace').value.trim() !== url || r.bloqueada) return;
      if (r.tienda) previa.tienda = r.tienda;
      if (!previa.imagen && r.imagen) { previa.imagen = r.imagen; mostrarPrevia(previa); $('dPreviaTxt').textContent = 'De ' + previa.tienda + '. Revisa que esté bien y pulsa «Guardar deseo».'; }
      if (!$('dPrecio').value.trim() && r.precio) { $('dPrecio').value = r.precio; auto.precio = r.precio; }
    }).catch(() => {});
  }

  let editando = null, previa = null, auto = {}, fotoPropia = null;
  function abrirDeseo(d) {
    editando = d || null; previa = null; fotoPropia = null; ultimoEnlace = d?.enlace || '';
    $('dFotoTxt').textContent = d?.imagen ? 'Cambiar la foto' : 'Poner una foto';
    // Lo que había al abrir: si cambia el enlace, se puede sustituir por lo de la tienda nueva
    auto = d ? { titulo: d.titulo || '', precio: d.precio || '' } : {};
    $('dlgDeseoTitulo').textContent = d ? 'Cambiar deseo' : 'Un deseo nuevo';
    $('dEnlace').value = d?.enlace || ''; $('dTitulo').value = d?.titulo || ''; $('dNota').value = d?.nota || '';
    $('dPrecio').value = d?.precio || ''; $('dIlusion').checked = !!d?.muchas_ganas;
    $('dIlusionTxt').textContent = abierta === yo.id ? 'Me hace mucha ilusión' : 'Le hace mucha ilusión';
    $('dBorrar').hidden = !d;
    // ¿Qué familias lo ven? Las familias en las que están el dueño de la carta y yo.
    const fams = grupos.filter((g) => (miembrosDe[g.id] || []).includes(abierta));
    const marcadas = d ? familiasDe(d.id) : fams.map((g) => g.id);
    $('dFamilias').innerHTML = fams.map((g) => `<label class="check"><input type="checkbox" value="${g.id}" ${marcadas.includes(g.id) ? 'checked' : ''}> ${esc(g.nombre)}</label>`).join('');
    $('dFamiliasCampo').hidden = fams.length < 2;
    mostrarPrevia(d ? { imagen: d.imagen, tienda: d.tienda } : null);
    if (d) previa = { imagen: d.imagen, tienda: d.tienda };
    $('dPegar').hidden = !(navigator.clipboard && (navigator.clipboard.readText || navigator.clipboard.read));
    $('dlgDeseo').showModal();
  }
  function mostrarPrevia(p, cargando) {
    if (cargando) { $('dPrevia').hidden = false; $('dPreviaImg').hidden = true; $('dPreviaTxt').innerHTML = '<span class="cargando"></span> Mirando la tienda…'; return; }
    if (!p || (!p.imagen && !p.tienda)) { $('dPrevia').hidden = true; return; }
    $('dPrevia').hidden = false;
    $('dPreviaImg').hidden = !p.imagen; if (p.imagen) $('dPreviaImg').src = p.imagen;
    let txt = p.tienda ? 'De ' + p.tienda + '.' : '';
    if (p.bloqueada) txt += ' Esta tienda no deja leer su ficha. Escribe qué es y el precio, y pon una foto con el botón de abajo. El enlace se guarda igual.';
    else if (!p.imagen) txt += ' No hemos podido sacar la foto, pero el enlace se guarda.';
    else if (!p.precio && !$('dPrecio').value.trim()) txt += ' El precio no aparece: ponlo tú si lo sabes.';
    $('dPreviaTxt').textContent = txt.trim();
  }
  let ultimoEnlace = '';
  async function leerTienda() {
    const v = $('dEnlace').value.trim();
    const m = v.match(/https?:\/\/\S+/i);
    if (!m) return;
    let url = m[0];
    // Quitamos el rastreo de anuncios (gclid, utm…) para que el enlace quede limpio
    try { const u = new URL(url); [...u.searchParams.keys()].filter((k) => /^(utm_|gclid|gbraid|wbraid|fbclid|_gl$|_ga|mc_|srsltid|ref_?$|tag$|linkCode|ascsubtag)/i.test(k)).forEach((k) => u.searchParams.delete(k)); url = u.href.replace(/\?$/, ''); } catch (e) {}
    if (url === ultimoEnlace) return;
    // Al compartir desde la app de la tienda suele venir el nombre junto al enlace: lo aprovechamos
    const resto = v.replace(m[0], ' ').replace(/(mira|echa un vistazo a)\s+(este|esta)[^:]*:?/ig, '').replace(/\s+/g, ' ').replace(/^[\s:·\-–|]+|[\s:·\-–|]+$/g, '').trim();
    if (resto.length > 3 && !$('dTitulo').value.trim()) { $('dTitulo').value = resto === resto.toUpperCase() ? resto.charAt(0) + resto.slice(1).toLowerCase() : resto; auto.titulo = $('dTitulo').value; }
    ultimoEnlace = url; $('dEnlace').value = url;
    mostrarPrevia(null, true);
    try {
      const r = await A.fn('reyes-enlace', { enlace: url });
      if ($('dEnlace').value.trim() !== url) return;
      if (!r.imagen && fotoPropia) r.imagen = fotoPropia;
      previa = r;
      // Rellena solo lo que está vacío o lo que vino de otro enlace (nunca lo que ha escrito la persona)
      const cambiable = (id, k) => { const v = $(id).value.trim(); return !v || v === auto[k]; };
      if (r.titulo && r.titulo === r.titulo.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(r.titulo)) r.titulo = r.titulo.charAt(0) + r.titulo.slice(1).toLowerCase();
      if (r.titulo && cambiable('dTitulo', 'titulo')) { $('dTitulo').value = r.titulo; auto.titulo = r.titulo; }
      // Si el enlace nuevo no trae nombre, quitamos el del producto anterior para que no se quede uno equivocado
      if (!r.titulo && auto.titulo && cambiable('dTitulo', 'titulo')) { $('dTitulo').value = ''; auto.titulo = ''; }
      if (cambiable('dPrecio', 'precio')) { $('dPrecio').value = r.precio || ''; auto.precio = r.precio || ''; }
      mostrarPrevia(r);
    } catch (e) { previa = null; mostrarPrevia(null); }
  }
  $('dEnlace').addEventListener('input', () => { clearTimeout(leerTienda.t); leerTienda.t = setTimeout(leerTienda, 500); });
  $('dEnlace').addEventListener('change', leerTienda);
  // Al copiar desde «Compartir» el móvil guarda un enlace (text/uri-list), no texto: probamos los dos
  async function leerPortapapeles() {
    const cb = navigator.clipboard;
    if (cb.read) {
      try {
        let txt = '';
        for (const it of await cb.read()) {
          for (const tipo of ['text/uri-list', 'text/plain', 'text/html']) {
            if (!it.types.includes(tipo)) continue;
            let v = await (await it.getType(tipo)).text();
            if (tipo === 'text/html') v = (v.match(/href="(https?:[^"]+)"/i) || [])[1] || '';
            if (tipo === 'text/uri-list') v = v.split(/\r?\n/).find((l) => l && !l.startsWith('#')) || '';
            if (/https?:\/\//i.test(v)) return v.trim();
            if (!txt) txt = v;
          }
        }
        if (txt.trim()) return txt.trim();
      } catch (e) { if (!cb.readText || e.name === 'NotAllowedError') throw e; }
    }
    return ((await cb.readText()) || '').trim();
  }
  $('dPegar').onclick = async () => {
    let t;
    try { t = await leerPortapapeles(); }
    catch (e) { $('dEnlace').focus(); toast('Mantén el dedo en la casilla y pulsa «Pegar».'); return; }
    if (!/https?:\/\/\S+/i.test(t)) { toast('No tienes ningún enlace copiado. En la tienda pulsa «Compartir» y «Copiar».'); return; }
    $('dEnlace').value = t; ultimoEnlace = ''; leerTienda();
  };
  // Foto propia: se reduce en el móvil y se sube a la carpeta de la persona
  $('dFotoBtn').onclick = () => $('dFoto').click();
  $('dFoto').addEventListener('change', async () => {
    const f = $('dFoto').files[0]; $('dFoto').value = '';
    if (!f) return;
    const txt = $('dFotoTxt').textContent; $('dFotoTxt').textContent = 'Subiendo…'; $('dFotoBtn').disabled = true;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
      const ruta = yo.id + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.jpg';
      const r = await fetch(ReyesAPI.API + '/storage/v1/object/fotos/' + ruta, { method: 'POST', headers: { apikey: ReyesAPI.KEY, Authorization: 'Bearer ' + await A.token(), 'Content-Type': 'image/jpeg' }, body: blob });
      if (!r.ok) throw new Error('subida ' + r.status);
      fotoPropia = ReyesAPI.API + '/storage/v1/object/public/fotos/' + ruta;
      previa = { ...(previa || {}), imagen: fotoPropia, bloqueada: false };
      mostrarPrevia(previa); $('dPreviaTxt').textContent = 'Tu foto' + (previa.tienda ? ' · de ' + previa.tienda : '') + '.';
      $('dFotoTxt').textContent = 'Cambiar la foto';
    } catch (e) { $('dFotoTxt').textContent = txt; toast('No se ha podido subir la foto. Prueba con otra.'); }
    $('dFotoBtn').disabled = false;
  });
  $('formDeseo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const titulo = $('dTitulo').value.trim(); if (!titulo) { $('dTitulo').focus(); return; }
    const enl = ($('dEnlace').value.trim().match(/https?:\/\/\S+/i) || [])[0] || null;
    const fila = {
      titulo, enlace: enl, nota: $('dNota').value.trim() || null, precio: $('dPrecio').value.trim() || null, muchas_ganas: $('dIlusion').checked,
      imagen: previa && previa.imagen && /^https:/.test(previa.imagen) && (enl || previa.imagen === fotoPropia || editando) ? previa.imagen : null,
      tienda: enl && previa ? previa.tienda || null : null,
    };
    $('dGuardar').disabled = true;
    try {
      const quiero = [...$('dFamilias').querySelectorAll('input')].filter((x) => x.checked).map((x) => x.value);
      const posibles = [...$('dFamilias').querySelectorAll('input')].map((x) => x.value);
      if (posibles.length > 1 && !quiero.length) { toast('Marca al menos una familia.'); $('dGuardar').disabled = false; return; }
      const objetivo = posibles.length > 1 ? quiero : posibles;
      let did;
      if (editando) { Object.assign(editando, await A.upd('deseos', 'id=eq.' + editando.id, fila)); did = editando.id; }
      else {
        const c = await asegurarCarta();
        fila.carta_id = c.id; fila.orden = todosDe(c).length;
        const nuevo = await A.ins('deseos', fila); deseos.push(nuevo); did = nuevo.id;
      }
      const antes = familiasDe(did);
      const poner = objetivo.filter((g) => !antes.includes(g)), quitar = antes.filter((g) => !objetivo.includes(g));
      if (poner.length) { await A.rest('deseo_familias', { method: 'POST', body: JSON.stringify(poner.map((g) => ({ deseo_id: did, grupo_id: g }))) }); poner.forEach((g) => compartidos.push({ deseo_id: did, grupo_id: g })); }
      if (quitar.length) { await A.del('deseo_familias', `deseo_id=eq.${did}&grupo_id=in.(${quitar.join(',')})`); compartidos = compartidos.filter((x) => !(x.deseo_id === did && quitar.includes(x.grupo_id))); }
      $('dlgDeseo').close(); pintarCarta(); toast(editando ? 'Cambiado.' : '¡Apuntado en tu carta!');
    } catch (er) { toast('No se ha podido guardar. Prueba otra vez.'); }
    finally { $('dGuardar').disabled = false; ultimoEnlace = ''; }
  });
  $('dBorrar').onclick = async () => {
    if (!editando || !(await Aviso.confirmar('¿Quitar «' + editando.titulo + '» de tu carta?', { si: 'Quitar', peligro: true }))) return;
    try { await A.del('deseos', 'id=eq.' + editando.id); deseos = deseos.filter((d) => d.id !== editando.id); $('dlgDeseo').close(); pintarCarta(); toast('Quitado de tu carta.'); }
    catch (er) { toast('No se ha podido quitar.'); }
  };
  $('btnAnadir').onclick = () => abrirDeseo(null);

  // ---------- decorar ----------
  function empezarDecorar() {
    const pid = abierta, c = cartaDe(pid) || {};
    borrador = { papel: papelDe(pid), pegatinas: JSON.parse(JSON.stringify(pegatinasDe(pid))), saludo: saludoDe(pid), firma: firmaDe(pid), mensaje: c.mensaje || '' };
    decorando = true;
    $('papeles').innerHTML = PAPELES.map(([id, n]) => `<button type="button" class="papel papel--${id}" data-papel="${id}" aria-pressed="${id === borrador.papel}"><span>${n}</span></button>`).join('');
    $('pegas').innerHTML = PEGATINAS.lista.map((t) => `<button type="button" data-t="${t}" aria-label="${PEGATINAS.datos[t].nombre}">${PEGATINAS.html(t)}</button>`).join('');
    $('eSaludo').value = borrador.saludo; $('eFirma').value = borrador.firma; $('eMensaje').value = borrador.mensaje;
    pintarCarta();
    abrirPanel();
  }
  // El panel no tapa la carta: cada cambio se ve al momento detrás (abajo en el móvil, a la derecha en el ordenador)
  function abrirPanel() { document.body.classList.add('panel-abierto'); if (!$('dlgDecorar').open) $('dlgDecorar').show(); }
  $('dlgDecorar').addEventListener('close', () => document.body.classList.remove('panel-abierto'));
  $('btnSeguir').onclick = () => { if (decorando) abrirPanel(); };
  $('papeles').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; borrador.papel = b.dataset.papel; [...$('papeles').children].forEach((x) => x.setAttribute('aria-pressed', x === b)); pintarCarta(); };
  $('pegas').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (borrador.pegatinas.length >= 12) { toast('Como mucho 12 pegatinas.'); return; }
    const izq = borrador.pegatinas.length % 2 === 0;
    borrador.pegatinas.push({ t: b.dataset.t, x: izq ? 0.04 + Math.random() * 0.08 : 0.88 + Math.random() * 0.08, y: 0.04 + Math.random() * 0.9, r: Math.round(Math.random() * 30 - 15) });
    pintarCarta(); toast('Pegatina puesta. Arrástrala donde quieras.');
  };
  ['eSaludo', 'eFirma', 'eMensaje'].forEach((id) => $(id).addEventListener('input', () => {
    borrador.saludo = $('eSaludo').value; borrador.firma = $('eFirma').value; borrador.mensaje = $('eMensaje').value; pintarCartaMensaje();
  }));
  const pintarCartaMensaje = () => pintarCarta();
  $('eVer').onclick = () => { terminarDecorar(false); $('dlgDecorar').close(); };
  $('btnDecorar').onclick = empezarDecorar;
  $('btnListo').onclick = () => terminarDecorar(false);
  async function terminarDecorar(silencioso) {
    if (!decorando) return;
    const b = borrador; decorando = false;
    if ($('dlgDecorar').open) $('dlgDecorar').close();
    try {
      const c = await asegurarCarta();
      const fila = { papel: b.papel, pegatinas: b.pegatinas, saludo: b.saludo.trim() || 'Queridos Reyes Magos:', firma: b.firma.trim() || nombreDe(abierta), mensaje: b.mensaje.trim() || null, actualizado: new Date().toISOString() };
      Object.assign(c, await A.upd('cartas', 'id=eq.' + c.id, fila));
      if (!silencioso) toast('¡Qué bonita ha quedado!');
    } catch (e) { toast('No se ha podido guardar la decoración.'); }
    borrador = null;
    if (abierta) pintarCarta();
  }
  // Arrastrar pegatinas
  let arr = null;
  $('carta').addEventListener('pointerdown', (e) => {
    if (!decorando || e.target.closest('.quitar')) return;
    const p = e.target.closest('.pegatina'); if (!p) return;
    e.preventDefault(); p.setPointerCapture(e.pointerId);
    arr = { el: p, i: +p.dataset.i, rect: $('carta').getBoundingClientRect() };
  });
  $('carta').addEventListener('pointermove', (e) => {
    if (!arr) return;
    const x = Math.min(0.98, Math.max(0.02, (e.clientX - arr.rect.left) / arr.rect.width));
    const y = Math.min(0.99, Math.max(0.01, (e.clientY - arr.rect.top) / arr.rect.height));
    const pg = borrador.pegatinas[arr.i]; pg.x = x; pg.y = y;
    arr.el.style.left = (x * 100) + '%'; arr.el.style.top = (y * 100) + '%';
  });
  const soltar = () => { arr = null; };
  $('carta').addEventListener('pointerup', soltar); $('carta').addEventListener('pointercancel', soltar);

  // ---------- perfil ----------
  $('btnPerfil').onclick = async () => {
    $('pNombre').value = yo.nombre; $('pPin').value = '';
    $('pFamilias').innerHTML = grupos.map((g) => `<li><span>${esc(g.nombre)}</span>${adminDe.has(g.id) ? `<a class="btn btn--claro" href="familia/?g=${g.id}">Gestionar</a>` : `<button class="btn btn--plano" type="button" data-salir-familia="${g.id}">Salirme</button>`}</li>`).join('') || '<li>Todavía no estás en ninguna.</li>';
    $('pAnios').innerHTML = '<span class="cargando"></span>';
    $('dlgPerfil').showModal();
    try {
      const prev = await A.sel('cartas', `select=id,anio,grupo_id&persona_id=eq.${yo.id}&anio=lt.${ANIO}&order=anio.desc`);
      const mias = cartaDe(yo.id);
      const ant = prev.find((c) => c.grupo_id === null);
      let h = prev.length ? `<p style="margin:0 0 10px">Tienes cartas de ${[...new Set(prev.map((c) => c.anio))].join(', ')}.</p>` : '<p style="margin:0;color:var(--suave)">Este es tu primer año. El año que viene podrás traer aquí tus deseos de este.</p>';
      if (ant) h += `<button class="btn btn--claro btn--ancho" id="pCopiar" type="button">Traer mis deseos de ${ant.anio} a esta carta</button>`;
      $('pAnios').innerHTML = h;
      if (ant) $('pCopiar').onclick = async () => {
        try {
          const viejos = await A.sel('deseos', 'select=titulo,enlace,imagen,tienda,precio,nota,muchas_ganas,orden&carta_id=eq.' + ant.id);
          abierta = yo.id; const c = await asegurarCarta(); const ya = todosDe(c).length;
          const titulos = new Set(todosDe(c).map((d) => d.titulo));
          const nuevos = viejos.filter((v) => !titulos.has(v.titulo)).map((v, k) => ({ ...v, carta_id: c.id, orden: ya + k }));
          if (nuevos.length) {
            const r = await A.rest('deseos', { method: 'POST', body: JSON.stringify(nuevos), headers: { Prefer: 'return=representation' } }); deseos.push(...r);
            const filas = r.flatMap((d) => grupos.map((g) => ({ deseo_id: d.id, grupo_id: g.id })));
            if (filas.length) { await A.rest('deseo_familias', { method: 'POST', body: JSON.stringify(filas) }); compartidos.push(...filas); }
          }
          $('dlgPerfil').close(); toast(nuevos.length ? `Traídos ${nuevos.length} deseos. Quita los que ya no quieras.` : 'Ya los tenías todos.');
          abrirCarta(yo.id, true);
        } catch (e) { toast('No se han podido traer.'); }
      };
      void mias;
    } catch (e) { $('pAnios').textContent = ''; }
  };
  $('pGuardarNombre').onclick = async () => {
    const n = $('pNombre').value.trim(); if (!n) return;
    try { await A.upd('personas', 'id=eq.' + yo.id, { nombre: n }); yo.nombre = n; const m = miembros.find((x) => x.id === yo.id); if (m) m.nombre = n; toast('Nombre guardado.'); pintarPared(); }
    catch (e) { toast('No se ha podido guardar.'); }
  };
  $('pGuardarPin').onclick = async () => {
    const p = $('pPin').value.trim(); if (!/^\d{4}$/.test(p)) { toast('Tienen que ser 4 cifras.'); return; }
    try {
      await A.fn('reyes-admin', { accion: 'mi_pin', pin: p });
      const enl = JSON.parse(localStorage.getItem('reyes-enlace') || 'null');
      if (enl) await A.entrarConEnlace(enl.slug, enl.token, p);
      $('pPin').value = ''; toast('Número cambiado. Apúntalo bien.');
    } catch (e) { toast('No se ha podido cambiar.'); }
  };
  $('pFamilias').onclick = async (e) => {
    const b = e.target.closest('[data-salir-familia]'); if (!b) return;
    const g = grupos.find((x) => x.id === b.dataset.salirFamilia);
    if (!(await Aviso.confirmar(`¿Salirte de «${g.nombre}»? Dejarás de ver sus cartas y ellos la tuya.`, { si: 'Salirme', peligro: true }))) return;
    try { await A.del('miembros', `grupo_id=eq.${g.id}&persona_id=eq.${yo.id}`); location.reload(); } catch (er) { toast('No se ha podido.'); }
  };
  $('pEnlace').onclick = async () => {
    try {
      const r = await A.fn('reyes-admin', { accion: 'mi_enlace' });
      const url = ReyesAPI.enlaceDe(r.slug, r.token);
      try { await navigator.clipboard.writeText(url); toast('Enlace copiado. Tu número es ' + r.pin + '.'); } catch (e) { Aviso.escribir('Tu enlace (tu número es ' + r.pin + '):', url, { no: null, si: 'Hecho' }); }
    } catch (e) { toast('No se ha podido.'); }
  };
  $('pNuevaFamilia').onclick = () => { $('dlgPerfil').close(); $('fNombre').value = ''; $('dlgFamilia').showModal(); };
  $('formFamilia').addEventListener('submit', async (e) => {
    e.preventDefault(); const n = $('fNombre').value.trim(); if (!n) return;
    try { const g = await A.fn('reyes-admin', { accion: 'crear_familia', nombre: n }); $('dlgFamilia').close(); location.href = 'familia/?g=' + g.id + '&nueva=1'; }
    catch (er) { toast(er.message); }
  });
  $('pSalir').onclick = async () => { if (!(await Aviso.confirmar('Para volver a entrar necesitarás tu enlace y tu número. ¿Salir?', { si: 'Salir' }))) return; await A.salir(); location.reload(); };

  document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => { if (e.target.closest('[data-cerrar]') || e.target === d) d.close(); });
  });

  arrancar();
})();
