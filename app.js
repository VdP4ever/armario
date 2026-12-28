'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const daysAgo = s => Math.round((new Date(today() + 'T12:00') - new Date(s + 'T12:00')) / 864e5);
const euro = n => n === '' || n == null ? 'Sin precio' : Number(n).toLocaleString('es-ES', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : ''; };

const FIELDS = [['titulo', 'Título'], ['descripcion', 'Descripción'], ['categoria', 'Categoría'], ['marca', 'Marca'], ['talla', 'Talla'], ['estado', 'Estado'], ['color', 'Color'], ['material', 'Material']];
const ESTADOS = ['', 'Nuevo con etiquetas', 'Nuevo sin etiquetas', 'Muy bueno', 'Bueno', 'Satisfactorio'];

/* ---------- Datos: todo se guarda en el propio teléfono ---------- */
let db, items = [], cfg = { dias: 14, tope: 15, bajada: 0, copia: '' };
const openDb = () => new Promise((ok, ko) => {
  const r = indexedDB.open('armario', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('items', { keyPath: 'id' });
    r.result.createObjectStore('photos', { keyPath: 'id' });
    r.result.createObjectStore('cfg');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
const get = (store, key) => new Promise((ok, ko) => {
  const s = db.transaction(store).objectStore(store);
  const r = key === undefined ? s.getAll() : s.get(key);
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
const write = fn => new Promise((ok, ko) => {
  const t = db.transaction(['items', 'photos', 'cfg'], 'readwrite');
  t.oncomplete = () => ok();
  t.onerror = t.onabort = () => ko(t.error);
  fn(t.objectStore('items'), t.objectStore('photos'), t.objectStore('cfg'));
});
const reload = async () => { items = await get('items'); };
const saveItem = async it => { await write(s => s.put(it)); await reload(); };
const saveCfg = () => write((a, b, c) => c.put(cfg, 'cfg'));
const photoBlob = async id => { const p = await get('photos', id); return p && new Blob([p.buf], { type: 'image/jpeg' }); };

/* ---------- Pantallas ---------- */
let view = 'hoy', form = null, wiz = null, query = '', filter = 'activa', urls = [], busy = false;
const url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }

const dueDate = it => it.pospuesta || addDays(it.fecha, cfg.dias);
const doneToday = () => items.reduce((n, i) => n + (i.historial || []).filter(h => h.tipo === 'republicada' && h.fecha === today()).length, 0);
const due = () => items.filter(i => i.status === 'activa' && dueDate(i) <= today())
  .sort((a, b) => dueDate(a).localeCompare(dueDate(b)) || (b.favoritos || 0) - (a.favoritos || 0));

function row(it, action) {
  const info = it.status === 'vendida' ? 'Vendida' : it.status === 'pendiente' ? 'Sin publicar'
    : daysAgo(it.fecha) <= 0 ? 'Publicada hoy' : `Publicada hace ${daysAgo(it.fecha)} ${daysAgo(it.fecha) === 1 ? 'día' : 'días'}`;
  return `<button class="item" data-a="${action}" data-id="${esc(it.id)}">${it.photos[0] ? `<img alt="" data-photo="${esc(it.photos[0])}">` : '<i class="noimg"></i>'}
    <span><b>${esc(it.titulo || 'Sin título')}</b><small>${esc([it.marca, it.talla && 'Talla ' + it.talla].filter(Boolean).join(' · '))}</small><small>${esc(euro(it.precio))} · ${info}</small></span></button>`;
}

function hoy() {
  const pend = items.filter(i => i.status === 'pendiente'), all = due(), left = Math.max(0, cfg.tope - doneToday()), list = all.slice(0, left);
  const stale = items.length && (!cfg.copia || daysAgo(cfg.copia) >= 7);
  return `<h1>Hoy</h1><p class="soft">${doneToday()} republicadas hoy, de un máximo de ${cfg.tope}</p>
    <button class="main wide" data-a="paste">Pegar anuncio</button>
    ${stale ? '<button class="wide warn" data-a="export">Hacer copia de seguridad</button>' : ''}
    <h2>Toca republicar (${list.length})</h2>${list.map(i => row(i, 'wizard')).join('') || `<p class="soft">${all.length ? 'Has llegado al máximo de hoy.' : 'Nada por ahora.'}</p>`}
    ${all.length > list.length ? `<p class="soft">Pendientes para los próximos días: ${all.length - list.length}</p>` : ''}
    <h2>Por publicar (${pend.length})</h2>${pend.map(i => row(i, 'wizard')).join('') || '<p class="soft">No hay prendas esperando.</p>'}`;
}
function listHtml() {
  const q = query.toLowerCase();
  const l = items.filter(i => i.status === filter && (!q || [i.titulo, i.marca, i.talla, i.categoria].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => b.creada - a.creada);
  return l.map(i => row(i, 'edit')).join('') || '<p class="soft">No hay prendas aquí.</p>';
}
function prendas() {
  const n = s => items.filter(i => i.status === s).length;
  return `<h1>Prendas</h1><label>Buscar<input id="q" type="search" value="${esc(query)}" placeholder="Título, marca o talla"></label>
    <label>Mostrar<select id="f">${[['activa', 'Publicadas'], ['pendiente', 'Sin publicar'], ['vendida', 'Vendidas']].map(([v, t]) => `<option value="${v}" ${v === filter ? 'selected' : ''}>${t} (${n(v)})</option>`).join('')}</select></label>
    <h2></h2><div id="list">${listHtml()}</div>`;
}
function formHtml() {
  const i = form.item, input = (k, t, x = '') => `<label>${t}<input data-k="${k}" value="${esc(i[k])}" ${x}></label>`;
  return `<button class="back" data-a="go" data-v="${form.nueva ? 'hoy' : 'prendas'}">‹ Volver</button><h1>${form.nueva ? 'Nueva prenda' : 'Prenda'}</h1>
    <div class="photos">${form.photos.map((p, n) => `<div><img alt="Foto ${n + 1}" src="${p.url}"><div class="row">${n ? `<button data-a="left" data-n="${n}" aria-label="Mover la foto ${n + 1} antes">←</button>` : ''}<button class="warn" data-a="rmphoto" data-n="${n}" aria-label="Quitar la foto ${n + 1}">✕</button></div></div>`).join('')}</div>
    <button class="wide" data-a="pick">Añadir fotos</button>
    ${input('titulo', 'Título')}
    <label>Descripción<textarea data-k="descripcion">${esc(i.descripcion)}</textarea></label>
    ${input('categoria', 'Categoría', 'placeholder="Mujer › Vestidos"')}
    <div class="two">${input('marca', 'Marca')}${input('talla', 'Talla')}${input('color', 'Color')}${input('material', 'Material')}</div>
    <label>Estado<select data-k="estado">${[...new Set([...ESTADOS, i.estado || ''])].map(e => `<option ${e === (i.estado || '') ? 'selected' : ''} value="${esc(e)}">${esc(e || 'Elegir')}</option>`).join('')}</select></label>
    <div class="two">${input('precio', 'Precio (€)', 'inputmode="decimal"')}${input('minimo', 'Precio mínimo (€)', 'inputmode="decimal"')}</div>
    <div class="two"><label>Situación<select data-k="status">${[['pendiente', 'Sin publicar'], ['activa', 'Publicada'], ['vendida', 'Vendida']].map(([v, t]) => `<option value="${v}" ${v === i.status ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${input('fecha', 'Publicada el', `type="date" max="${today()}"`)}</div>
    ${input('favoritos', 'Favoritos', 'inputmode="numeric"')}
    ${form.nueva && i.vinted ? '<button class="main wide" data-a="save" data-next="wizard">Guardar y republicar</button><button class="wide" data-a="save">Guardar para más tarde</button>' : '<button class="main wide" data-a="save">Guardar</button>'}
    ${form.nueva ? '' : `${i.status !== 'vendida' ? `<button class="wide" data-a="wizard" data-id="${esc(i.id)}">${i.status === 'activa' ? 'Republicar ahora' : 'Publicar ahora'}</button><button class="wide" data-a="sold" data-id="${esc(i.id)}">Marcar como vendida</button>` : ''}
    <button class="wide" data-a="dup">Crear otra parecida</button><button class="wide warn" data-a="del">Eliminar de Armario</button>`}`;
}
function wizHtml() {
  const i = wiz.item, rep = i.status === 'activa'; let n = 1;
  return `<button class="back" data-a="go" data-v="hoy">‹ Volver</button><h1>${rep || i.relist ? 'Republicar' : 'Publicar'}</h1><p>${esc(i.titulo || 'Sin título')}</p>
    ${rep ? `<div class="step"><h2>${n++}. Borra el anuncio antiguo</h2><p class="soft">Hazlo en Vinted. Aquí siguen guardadas las fotos y los datos.</p><button class="wide" data-a="deleted">Ya lo he borrado</button></div>` : ''}
    <div class="step"><h2>${n++}. Guarda las fotos</h2><p class="soft">Toca el botón y elige «Guardar imágenes». Luego estarán al final de tu carrete.</p><button class="wide" data-a="share" ${wiz.files.length ? '' : 'disabled'}>Pasar ${wiz.files.length} ${wiz.files.length === 1 ? 'foto' : 'fotos'} al carrete</button></div>
    <div class="step"><h2>${n++}. Copia los datos en Vinted</h2>
      <label>Precio de esta publicación (€)<input id="wprice" inputmode="decimal" value="${esc(wiz.precio)}"></label>
      ${wiz.precio !== i.precio ? `<p class="soft">Antes: ${esc(euro(i.precio))}</p>` : ''}
      ${FIELDS.filter(([k]) => i[k]).map(([k, t]) => `<div class="copy"><div><small>${t}</small>${esc(i[k])}</div><button data-a="copy" data-k="${k}">Copiar</button></div>`).join('')}
      <button class="wide" data-a="vinted">Abrir Vinted</button></div>
    <button class="main wide" data-a="published">Ya está publicada</button>
    ${rep ? '<button class="wide" data-a="later">Recordármelo en 3 días</button>' : ''}
    <button class="wide" data-a="sold" data-id="${esc(i.id)}">Se ha vendido</button>
    <button class="wide" data-a="edit" data-id="${esc(i.id)}">Editar datos</button>`;
}
function pegar() {
  return `<button class="back" data-a="go" data-v="hoy">‹ Volver</button><h1>Pegar anuncio</h1>
    <label>Mantén pulsado el recuadro y toca «Pegar»<textarea id="raw"></textarea></label>
    <button class="main wide" data-a="readraw">Continuar</button>
    <p class="soft">Primero tienes que usar «Guardar en Armario» en un anuncio. <a href="atajo.html" target="_blank" rel="noopener">Ver cómo se monta</a></p>`;
}
function ajustes() {
  return `<h1>Ajustes</h1>
    <label>Republicar pasados estos días<input data-c="dias" inputmode="numeric" value="${cfg.dias}"></label>
    <label>Máximo de republicaciones al día<input data-c="tope" inputmode="numeric" value="${cfg.tope}"></label>
    <label>Bajar el precio al republicar (%)<input data-c="bajada" inputmode="numeric" value="${cfg.bajada}"></label>
    <h2>Traer anuncios de Vinted</h2><p class="soft">Con un atajo del iPhone puedes traer un anuncio desde el botón Compartir de Safari.</p><p><a href="atajo.html" target="_blank" rel="noopener">Montar el atajo</a></p>
    <h2>Copia de seguridad</h2><p class="soft">Las prendas solo están en este teléfono. Guarda una copia en iCloud Drive cada semana. ${cfg.copia ? 'Última copia: ' + new Date(cfg.copia + 'T12:00').toLocaleDateString('es-ES') : 'Aún no has hecho ninguna.'}</p>
    <button class="wide" data-a="export">Hacer copia</button><button class="wide" data-a="import">Recuperar una copia</button>
    <h2>Espacio</h2><p class="soft">Quita las fotos de las prendas vendidas y conserva sus datos.</p><button class="wide warn" data-a="purge">Borrar fotos de vendidas</button>`;
}
function render(top = true) {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  if (form) form.photos.forEach(p => { p.url = url(p.blob); });
  $('#main').innerHTML = { hoy, prendas, form: formHtml, wizard: wizHtml, ajustes, pegar }[view]();
  const tab = view === 'wizard' || view === 'pegar' ? 'hoy' : view === 'form' ? (form.nueva ? 'nueva' : 'prendas') : view;
  $('#nav').innerHTML = [['hoy', 'Hoy'], ['prendas', 'Prendas'], ['nueva', 'Añadir'], ['ajustes', 'Ajustes']].map(([v, t]) => `<button data-a="go" data-v="${v}" ${v === tab ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  thumbs();
  if (top) scrollTo(0, 0);
}
const seen = new IntersectionObserver(es => es.forEach(async e => {
  if (!e.isIntersecting) return;
  seen.unobserve(e.target);
  const b = await photoBlob(e.target.dataset.photo);
  if (b && e.target.isConnected) e.target.src = url(b);
}), { rootMargin: '300px' });
function thumbs() { seen.disconnect(); document.querySelectorAll('img[data-photo]').forEach(i => seen.observe(i)); }

function go(v) {
  form = wiz = null;
  if (v === 'nueva') return openForm({ id: uid(), status: 'pendiente', fecha: today(), photos: [], historial: [], creada: Date.now() }, [], true);
  view = v; render();
}
function openForm(item, photos, nueva) { wiz = null; form = { item: structuredClone(item), photos, nueva, dirty: false }; view = 'form'; render(); }
async function loadPhotos(it) {
  const out = [];
  for (const id of it.photos) { const blob = await photoBlob(id); if (blob) out.push({ id, blob }); }
  return out;
}

/* Reduce la foto y elimina sus metadatos (incluida la ubicación). */
async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = u; await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    c.width = c.height = 0;
    if (!b) throw new Error('foto');
    return b;
  } finally { URL.revokeObjectURL(u); }
}
async function shareFiles(files) {
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; throw e; }
  }
  for (const f of files) { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  return true;
}

async function copyText(text) {
  try { return await navigator.clipboard.writeText(text); } catch (e) { /* permiso denegado: método clásico */ }
  const t = document.createElement('textarea');
  t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
  document.body.append(t); t.focus(); t.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy'); t.remove();
  if (!ok) throw new Error('No se pudo copiar');
}

/* Copia: 4 bytes con el tamaño del índice + índice JSON + fotos seguidas. */
async function makeBackup() {
  const photos = [], parts = [];
  for (const it of items) for (const id of it.photos) {
    const b = await photoBlob(id); if (b) { photos.push([id, b.size]); parts.push(b); }
  }
  const head = new TextEncoder().encode(JSON.stringify({ app: 'armario', v: 1, items, cfg, photos }));
  const len = new DataView(new ArrayBuffer(4)); len.setUint32(0, head.length);
  return new File([len.buffer, head, ...parts], `armario-${today()}.armario`, { type: 'application/octet-stream' });
}
async function readBackup(file) {
  const len = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
  const d = JSON.parse(await file.slice(4, 4 + len).text());
  if (d.app !== 'armario' || !Array.isArray(d.items)) throw new Error('formato');
  let pos = 4 + len;
  if (pos + d.photos.reduce((n, p) => n + p[1], 0) !== file.size) throw new Error('incompleta');
  for (const [id, size] of d.photos) {
    const buf = await file.slice(pos, pos + size).arrayBuffer(); pos += size;
    await write((s, p) => p.put({ id, buf }));
  }
  cfg = { ...cfg, ...d.cfg };
  await write((s, p, c) => { d.items.forEach(i => s.put(i)); c.put(cfg, 'cfg'); });
  await reload();
  return d.items.length;
}

/* Anuncio que trae el atajo: datos en la primera línea y, después, las fotos en base64. */
function fechaSubida(t) {
  const m = /(\d+|una?)\s+(d[ií]a|semana|mes|año)/i.exec(t || '');
  return m ? addDays(today(), -(parseInt(m[1]) || 1) * { d: 1, s: 7, m: 30, a: 365 }[m[2][0].toLowerCase()]) : today();
}
async function importAd(text) {
  text = String(text).trim();
  if (text.startsWith('ERROR:')) return toast(text.split('\n')[0].slice(7));
  const m = /^ARMARIO1:([A-Za-z0-9+/=]+)/.exec(text);
  if (!m) { view = 'pegar'; render(); return toast('No hay ningún anuncio copiado'); }
  const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  const d = JSON.parse(new TextDecoder().decode(bytes(m[1])));
  const same = items.find(i => i.vinted === d.vinted && i.status !== 'vendida');
  if (same) { openForm(same, await loadPhotos(same), false); return toast('Este anuncio ya estaba guardado'); }
  toast('Preparando el anuncio…');
  // Cada foto empieza por la firma de WebP, JPEG o PNG.
  const parts = text.slice(m[0].length).split(/\s+(?=UklGR|\/9j\/|iVBOR)/).map(x => x.replace(/\s+/g, '')).filter(x => /^(UklGR|\/9j\/|iVBOR)/.test(x));
  const photos = [];
  for (const x of parts) try { photos.push({ id: uid(), blob: await shrink(new Blob([bytes(x)])) }); } catch (e) { console.error(e); }
  const s = k => typeof d[k] === 'string' ? d[k] : '';
  const item = { id: uid(), vinted: s('vinted'), status: 'activa', fecha: fechaSubida(d.subido), photos: [], historial: [], creada: Date.now(), precio: num(d.precio) };
  FIELDS.forEach(([k]) => { item[k] = s(k); });
  openForm(item, photos, true); form.dirty = true;
  toast(photos.length < d.fotos || d.parcial ? `Han llegado ${photos.length} fotos. Revisa si falta alguna.` : `Anuncio copiado con ${photos.length} ${photos.length === 1 ? 'foto' : 'fotos'}`);
}

let backupFile = null;
const actions = {
  async go(b) { if (form?.dirty && !confirm('¿Salir sin guardar los cambios?')) return; go(b.dataset.v); },
  async paste() {
    let t; try { t = await navigator.clipboard.readText(); } catch (e) { view = 'pegar'; return render(); }
    await importAd(t);
  },
  async readraw() { await importAd($('#raw').value); },
  pick() { $('#pick').click(); },
  left(b) { const n = +b.dataset.n; [form.photos[n - 1], form.photos[n]] = [form.photos[n], form.photos[n - 1]]; form.dirty = true; render(false); },
  rmphoto(b) { form.photos.splice(+b.dataset.n, 1); form.dirty = true; render(false); },
  async save(b) {
    const it = form.item;
    if (!it.titulo?.trim()) return toast('Falta el título');
    for (const k of ['precio', 'minimo', 'favoritos']) it[k] = num(it[k] ?? '');
    if (!it.fecha) it.fecha = today();
    const old = items.find(i => i.id === it.id);
    if (old && old.fecha !== it.fecha) delete it.pospuesta;
    const keep = form.photos.map(p => p.id), fresh = [];
    for (const p of form.photos) if (!old?.photos.includes(p.id)) fresh.push({ id: p.id, buf: await p.blob.arrayBuffer() });
    it.photos = keep;
    await write((s, ph) => { fresh.forEach(p => ph.put(p)); old?.photos.filter(id => !keep.includes(id)).forEach(id => ph.delete(id)); s.put(it); });
    await reload(); navigator.storage?.persist?.();
    if (b.dataset.next === 'wizard' && it.status !== 'vendida') { form.dirty = false; return actions.wizard({ dataset: { id: it.id } }); }
    const v = it.status === 'pendiente' ? 'hoy' : 'prendas'; if (v === 'prendas') filter = it.status;
    go(v); toast('Guardada');
  },
  async edit(b) { const it = items.find(i => i.id === b.dataset.id); openForm(it, await loadPhotos(it), false); },
  dup() {
    const { titulo, descripcion, categoria, marca, talla, color, material, estado, precio, minimo } = form.item;
    openForm({ id: uid(), titulo, descripcion, categoria, marca, talla, color, material, estado, precio, minimo, status: 'pendiente', fecha: today(), photos: [], historial: [], creada: Date.now() }, [], true);
    toast('Datos copiados. Añade sus fotos.');
  },
  async del() {
    if (!confirm('¿Eliminar esta prenda y sus fotos? No se puede deshacer.')) return;
    const it = items.find(i => i.id === form.item.id);
    await write((s, p) => { s.delete(it.id); it.photos.forEach(id => p.delete(id)); });
    await reload(); go('prendas'); toast('Eliminada');
  },
  async wizard(b) {
    if (form?.dirty && !confirm('¿Continuar sin guardar los cambios?')) return;
    const item = items.find(i => i.id === b.dataset.id);
    const files = (await loadPhotos(item)).map((p, n) => new File([p.blob], `foto-${n + 1}.jpg`, { type: 'image/jpeg' }));
    let precio = item.precio;
    if ((item.status === 'activa' || item.relist) && cfg.bajada && precio !== '') precio = Math.min(precio, Math.max(Math.round(precio * (100 - cfg.bajada)) / 100, item.minimo || 0));
    form = null; wiz = { item, files, precio }; view = 'wizard'; render();
  },
  async deleted() { wiz.item = { ...wiz.item, status: 'pendiente', relist: true }; await saveItem(wiz.item); render(); },
  async share() { if (await shareFiles(wiz.files)) toast('Fotos listas'); },
  async copy(b) { await copyText(String(wiz.item[b.dataset.k])); b.textContent = 'Copiado'; b.classList.add('done'); },
  vinted() { window.open('https://www.vinted.es/items/new', '_blank', 'noopener'); },
  async published() {
    const it = { ...wiz.item }, rep = it.status === 'activa' || it.relist;
    it.precio = num($('#wprice').value); it.status = 'activa'; it.fecha = today(); it.favoritos = '';
    it.historial = [...(it.historial || []), { fecha: today(), tipo: rep ? 'republicada' : 'publicada', precio: it.precio }];
    delete it.relist; delete it.pospuesta; delete it.vinted; // el anuncio nuevo tendrá otro número
    await saveItem(it); go('hoy'); toast(`Hecho. Vuelve a salir en ${cfg.dias} días.`);
  },
  async later() { await saveItem({ ...wiz.item, pospuesta: addDays(today(), 3) }); go('hoy'); toast('Pospuesta 3 días'); },
  async sold(b) {
    if (form?.dirty && !confirm('¿Continuar sin guardar los cambios?')) return;
    const it = items.find(i => i.id === b.dataset.id);
    await saveItem({ ...it, status: 'vendida', historial: [...(it.historial || []), { fecha: today(), tipo: 'vendida', precio: it.precio }] });
    go('hoy'); toast('Marcada como vendida');
  },
  async export(b) {
    // iOS exige un toque reciente para compartir: primero se prepara y luego se guarda.
    if (!backupFile) { b.textContent = 'Preparando…'; backupFile = await makeBackup(); b.textContent = 'Guardar la copia'; return; }
    const f = backupFile; backupFile = null;
    if (await shareFiles([f])) { cfg.copia = today(); await saveCfg(); toast('Copia creada'); }
    render(false);
  },
  import() { $('#pickBackup').click(); },
  async purge() {
    const sold = items.filter(i => i.status === 'vendida' && i.photos.length);
    if (!sold.length) return toast('No hay fotos que borrar');
    if (!confirm(`¿Borrar las fotos de ${sold.length} prendas vendidas? No se puede deshacer.`)) return;
    await write((s, p) => sold.forEach(i => { i.photos.forEach(id => p.delete(id)); s.put({ ...i, photos: [] }); }));
    await reload(); toast('Fotos borradas');
  }
};
const fail = e => { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'No queda espacio. Borra fotos de vendidas.' : 'Algo ha fallado. Inténtalo otra vez.'); };

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || busy) return;
  if (b.dataset.a !== 'export') backupFile = null;
  busy = true;
  try { await actions[b.dataset.a](b); } catch (err) { fail(err); } finally { busy = false; }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.k && form) { form.item[t.dataset.k] = t.value; form.dirty = true; }
  if (t.id === 'q') { query = t.value; $('#list').innerHTML = listHtml(); thumbs(); }
  if (t.id === 'wprice') wiz.precio = num(t.value);
});
document.addEventListener('change', async e => {
  const t = e.target;
  try {
    if (t.id === 'f') { filter = t.value; $('#list').innerHTML = listHtml(); thumbs(); }
    if (t.dataset.c) {
      const k = t.dataset.c, [min, max] = { dias: [1, 365], tope: [1, 200], bajada: [0, 90] }[k], n = Math.round(num(t.value));
      if (t.value.trim() !== '' && n >= min && n <= max) { cfg[k] = n; await saveCfg(); toast('Guardado'); } else toast(`Pon un número entre ${min} y ${max}`);
      t.value = cfg[k];
    }
    if (t.id === 'pick' && t.files.length) {
      const files = [...t.files], target = form; t.value = ''; toast('Preparando fotos…');
      for (const f of files) target.photos.push({ id: uid(), blob: await shrink(f) });
      target.dirty = true; if (form === target) render(false);
    }
    if (t.id === 'pickBackup' && t.files.length) {
      const f = t.files[0]; t.value = '';
      if (!confirm('Se añadirán las prendas de la copia. Las que ya existan se reemplazarán. ¿Continuar?')) return;
      let n; try { n = await readBackup(f); } catch (err) { console.error(err); return toast('Esa copia no es válida o está incompleta'); }
      go('hoy'); toast(`${n} prendas recuperadas`);
    }
  } catch (err) { fail(err); }
});
// Al volver a la app otro día, la lista se pone al día.
document.addEventListener('visibilitychange', () => { if (!document.hidden && db && view === 'hoy' && !backupFile && !busy) render(false); });

(async () => {
  try {
    db = await openDb(); cfg = { ...cfg, ...(await get('cfg', 'cfg')) }; await reload(); render();
  } catch (e) { console.error(e); $('#main').textContent = 'No se puede guardar en este navegador. Abre Armario en Safari, fuera del modo privado.'; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
})();
