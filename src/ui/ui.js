/* global deck, ICONS */
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const call = deck.call;

const svg = (name, attributes = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${attributes}>${ICONS[name]}</svg>`;
const icon = (name) => {
  const node = el('i', { ariaHidden: 'true' });
  node.innerHTML = svg(name, `class="i-${name}"`);
  return node;
};
for (const place of document.querySelectorAll('[data-icon]')) place.replaceWith(icon(place.dataset.icon));

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const drawer = matchMedia('(max-width: 1099px)'); // igual que en style.css

let state = null;
let selected = null; // "col,fila"
let inspected = null; // id de la tecla cuyo panel está abierto

// ---------- Teclas ----------

const SIZE = 144; // resolución en pantalla
const cells = new Map();

// Rehace la rejilla cuando cambia el aparato conectado.
function buildDeck({ cols, rows, side }) {
  const wide = side ? cols - 1 : cols;
  cells.clear();
  const [at, line] = (selected || '0,0').split(',').map(Number);
  if (at >= cols || line >= rows) selected = null;
  $('deck').replaceChildren();
  $('deck').style.gridTemplateColumns = `repeat(${wide}, 1fr)${side ? ' calc(var(--u) * 1.2) 1fr' : ''}`;
  // Ancho entre alto, con los márgenes de style.css: la rejilla crece sin salirse por abajo.
  const key = (94 - 1.6 * (cols - 1) - (side ? 2.8 : 0)) / cols;
  $('deck').style.setProperty('--ratio', 100 / (key * rows + 1.6 * (rows - 1) + 6));
  $('deck').style.setProperty('--widest', `${Math.min(980, cols * 175)}px`);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) buildKey(col, row, side && col === wide, row * wide + col + 1);
  }
}

function buildKey(col, row, side, number) {
  const pos = `${col},${row}`;
  if (side) $('deck').append(el('span'));
  const canvas = el('canvas', { width: SIZE, height: SIZE });
  const name = side ? t('Pantalla lateral {0}', row + 1) : t('Tecla {0}', number);
  const button = el('button', { className: side ? 'key side' : 'key', title: name }, canvas, icon('plus'));
  button.onclick = () => {
    select(pos);
    if (!state.keys[pos]) openRadial(pos);
  };
  button.oncontextmenu = (event) => { event.preventDefault(); openMenu(pos, event.clientX, event.clientY); };
  button.ondragover = (event) => { event.preventDefault(); button.classList.add('over'); };
  button.ondragleave = () => button.classList.remove('over');
  button.ondrop = (event) => {
    event.preventDefault();
    button.classList.remove('over');
    const from = event.dataTransfer.getData('deck/key');
    if (from) return move(from, pos);
    const action = event.dataTransfer.getData('text/plain');
    if (state.actions.some((g) => g.actions.some((a) => a.uuid === action))) assign(pos, action);
  };
  button.ondragstart = (event) => {
    event.dataTransfer.setData('deck/key', pos);
    button.classList.add('dragging');
  };
  button.ondragend = () => button.classList.remove('dragging');
  $('deck').append(button);
  cells.set(pos, { button, canvas, name, busy: false, next: undefined });
}

const loadImage = (src) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => resolve(null);
  image.src = src;
});

const glyphUrl = (name, color) => `data:image/svg+xml,${encodeURIComponent(svg(name,
  `width="96" height="96" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"`))}`;
function artUrl({ badge, glyph, style, tint }) {
  return badge || (Object.hasOwn(ICONS, glyph ?? '') ? glyphUrl(glyph, style?.color || tint || '#fff') : null);
}

// Si llega otra imagen mientras se dibuja una, solo se conserva la última.
async function draw(pos, content) {
  const cell = cells.get(pos);
  if (!cell) return; // no cabe en este aparato
  cell.next = content;
  if (cell.busy) return;
  cell.busy = true;
  while (cell.next !== undefined) {
    const current = cell.next;
    cell.next = undefined;
    const art = current && artUrl(current);
    const [image, drawing] = await Promise.all([current?.image, art].map((src) => (src ? loadImage(src) : null)));
    cell.scene = current && { content: current, image, drawing };
    if (!drawing) cell.motion = null;
    paint(cell.canvas, current, image, drawing, ...moment(cell));
    if (pos === selected) paintPreview();
    if (state?.formats.length) call('frame', pos, await toPanels(cell.canvas));
  }
  cell.busy = false;
}

// ---------- Iconos animados ----------
// Al pulsar una tecla, su icono hace un gesto; las imágenes animadas se mueven siempre.
// El MSD admite unas 30 imágenes por segundo entre todas las teclas: durante el gesto son para la pulsada, y las
// imágenes animadas usan menos de la mitad, para que lo que se pulsa salga enseguida.

const TICK = 28;
const MOTION_TIME = 900;
let blankScreen = false;
let onScreen = true; // con la ventana escondida solo se dibuja lo que va al MSD
let quietUntil = 0; // tras pulsar o cambiar de página, el aparato es para las imágenes nuevas
let ticks = 0;

const isStrip = (scene) => scene?.content.frames?.length > 1 && scene.image;
function moment(cell, now = performance.now()) {
  const t = cell.motion == null ? 0 : (now - cell.motion) / MOTION_TIME;
  return [t, isStrip(cell.scene) && state?.animate ? frameAt(cell.scene.content.frames, now) : 0];
}

function startMotion(cell) {
  if (state?.animate && !calm.matches && cell.scene?.drawing) cell.motion = performance.now();
}

async function sendMoment(pos, cell) {
  const { scene } = cell;
  cell.sending = true;
  cell.sentAt = performance.now();
  const frames = await toPanels(cell.canvas);
  cell.sending = false;
  if (cell.scene === scene && !cell.busy) call('frame', pos, frames); // si entretanto cambió la tecla, este fotograma ya no vale
}

setInterval(() => {
  if (!state || blankScreen) return;
  const now = performance.now();
  const quiet = now < quietUntil;
  ticks++;
  let oldest = null;
  for (const [pos, cell] of cells) {
    if (!cell.scene || cell.busy) continue;
    const moving = cell.motion != null;
    if (!moving && !(isStrip(cell.scene) && state.animate)) continue;
    if (quiet && !moving && pos !== pressedPos) continue;
    if (!moving && !onScreen && ticks % 3) continue;
    const ended = moving && now - cell.motion >= MOTION_TIME;
    if (ended && cell.sending) continue; // la postura final tiene que salir la última
    if (ended) cell.motion = null;
    const { content, image, drawing } = cell.scene;
    paint(cell.canvas, content, image, drawing, ...moment(cell, now));
    if (pos === selected) paintPreview();
    if (state.status !== 'connected') continue;
    if (ended) sendMoment(pos, cell);
    else if (!cell.sending && (!oldest || (cell.sentAt || 0) < (oldest[1].sentAt || 0))) oldest = [pos, cell];
  }
  if (oldest && (oldest[1].motion != null || ticks % 3 === 0)) sendMoment(...oldest);
}, TICK);

let pressedPos = null;
function pressed(pos, down) {
  if (!cells.has(pos)) return;
  cells.get(pos).button.classList.toggle('pressed', down);
  if (!down) return;
  pressedPos = pos;
  quietUntil = performance.now() + MOTION_TIME;
  startMotion(cells.get(pos));
}

function paintPreview() {
  $('preview').firstChild.getContext('2d').drawImage(cells.get(selected).canvas, 0, 0);
}

// `motion`: por dónde va el gesto del icono, de 0 a 1.
function paint(canvas, content, image, drawing, motion = 0, frame = 0) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); // sin pasar por la gráfica: cada imagen se lee para el MSD
  ctx.fillStyle = content?.style?.bg || '#000';
  ctx.fillRect(0, 0, SIZE, SIZE);
  if (!content) return;
  if (image && content.frames) ctx.drawImage(image, 0, frame * SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
  else if (image) ctx.drawImage(image, 0, 0, SIZE, SIZE);
  if (drawing) {
    const lift = content.dots ? 10 : 0;
    const size = (content.title ? (content.badge ? 74 : 62) : 84) - lift;
    const middle = (!content.title ? SIZE / 2 : content.style?.align === 'top' ? 94 : 50) - lift;
    ctx.imageSmoothingQuality = 'high';
    if (motion > 0 && motion < 1 && !content.badge) {
      paintGesture(ctx, content.glyph, content.style?.color || content.tint || '#fff', SIZE / 2, middle, size, motion);
    } else {
      const side = size * logoSize(content.badge ? motion : 0);
      ctx.drawImage(drawing, (SIZE - side) / 2, middle - side / 2, side, side);
    }
  }
  if (content.title) paintTitle(ctx, String(content.title), !!image, content.size || (drawing ? 21 : 24), content.style || {}, !!drawing, content.dots ? 16 : 0);
  if (content.dots) paintDots(ctx, ...content.dots);
  if (content.flash) {
    ctx.fillStyle = content.flash === 'ok' ? '#1f9d61' : '#d9a400';
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 48px "Segoe UI"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(content.flash === 'ok' ? '✓' : '!', SIZE / 2, SIZE / 2 + 2);
  }
}

// Un circulito por modo, con el actual más grande.
function paintDots(ctx, current, count) {
  const gap = Math.min(18, (SIZE - 24) / count);
  for (let i = 0; i < count; i++) {
    ctx.beginPath();
    ctx.arc(SIZE / 2 + (i - (count - 1) / 2) * gap, SIZE - 11, Math.min(i === current ? 6.5 : 3.5, gap / 2), 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.fillStyle = i === current ? '#fff' : '#8d93a1';
    ctx.fill();
  }
}

function paintTitle(ctx, title, hasImage, autoSize, style, hasDrawing, lift) {
  const size = Number(style.size) || autoSize;
  const align = style.align || (hasImage || hasDrawing ? 'bottom' : 'middle');
  ctx.font = `600 ${size}px "Segoe UI"`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const lines = [];
  for (const part of title.split('\n')) {
    let line = '';
    for (const word of part.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(longer).width > SIZE - 12) {
        lines.push(line);
        line = word;
      } else line = longer;
    }
    lines.push(line);
  }
  // Con icono solo caben dos líneas.
  if (hasDrawing && lines.length > 2) lines.splice(1, Infinity, `${lines[1]}…`);
  const height = size * 1.12;
  const rest = (lines.length - 1) * height;
  let y = { top: size + 4, middle: SIZE / 2 + size * 0.37 - rest / 2 - lift / 2, bottom: SIZE - 12 - rest - lift }[align];
  for (const line of lines) {
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#000';
    ctx.strokeText(line, SIZE / 2, y, SIZE - 8);
    ctx.fillStyle = style.color || '#fff';
    ctx.fillText(line, SIZE / 2, y, SIZE - 8);
    y += height;
  }
}

// La tecla en cada formato que piden las pantallas conectadas, «lado:giro»: algunas van montadas giradas.
const toPanels = async (source) => Object.fromEntries(await Promise.all(state.formats.map(async (format) => {
  const [side, degrees] = format.split(':').map(Number);
  const canvas = new OffscreenCanvas(side, side);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(side / 2, side / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(source, -side / 2, -side / 2, side, side);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  return [format, new Uint8Array(await blob.arrayBuffer())];
})));

// ---------- Estado ----------

const closed = new Set(JSON.parse(localStorage.closed || '[]')); // grupos plegados

let gridDrawn = '';
let drawn = ''; // lista de acciones ya dibujada: rehacerla sin cambios perdería el foco y los plegados

function render(next) {
  const before = state?.current;
  if (before && before.page !== next.current.page) {
    $('radial').hidePopover(); // apuntaba a una tecla de otra página
    for (const cell of cells.values()) cell.motion = null;
    pressedPos = null;
    quietUntil = performance.now() + 1200;
  }
  state = next;
  const grid = JSON.stringify(state.layout);
  if (grid !== gridDrawn) {
    gridDrawn = grid;
    buildDeck(state.layout);
  }

  // Los programas salen plegados la primera vez que aparecen: son muchas teclas.
  const seen = JSON.parse(localStorage.seenApps || '[]');
  const fresh = state.actions.filter((group) => group.folded && !seen.includes(group.name)).map((group) => group.name);
  if (fresh.length) {
    localStorage.seenApps = JSON.stringify([...seen, ...fresh]);
    fresh.forEach((name) => closed.add(name));
    localStorage.closed = JSON.stringify([...closed]);
  }
  const signature = JSON.stringify(state.actions);
  if (signature !== drawn) {
    drawn = signature;
    renderActions();
  }

  $('profile').replaceChildren(...grouped(state.profiles).map(([label, list]) => el('optgroup', { label }, ...list.map((p) =>
    el('option', { value: p.id, textContent: p.name, selected: p.id === state.current.profile })))));
  const profile = state.profiles.find((p) => p.id === state.current.profile);
  $('remove-profile').disabled = state.profiles.length === 1;
  renderPages(profile);

  $('status').className = state.status;
  $('status').textContent = {
    connected: state.devices.length === 1 ? t('{0} conectado', state.devices[0]) : t('{0} pantallas conectadas', state.devices.length),
    vendor: t('Cerrando MARS GAMING MSD…'),
    disconnected: t('Ningún aparato conectado'),
  }[state.status];
  $('status').title = state.devices.join(', ') || $('status').textContent;
  renderRemote();
  renderObs();
  if (document.activeElement !== $('brightness')) $('brightness').value = state.brightness;
  $('brightness-value').textContent = `${state.brightness}%`;
  $('undo').disabled = !state.canUndo;

  $('autostart').checked = state.autostart;
  $('language').value = state.language;
  $('follow').checked = state.follow;
  $('version').textContent = state.version;
  renderUpdate(state.update);
  $('animate').checked = state.animate;
  $('screen-off').value = state.screenOff;
  $('profile-name').textContent = profile.name;
  if (document.activeElement !== $('profile-title')) $('profile-title').value = profile.name;
  $('home').checked = $('home').disabled = state.home === profile.id; // siempre hay uno: se cambia activándolo en otro
  $('fixed').checked = state.fixed && state.home === profile.id;
  if (document.activeElement !== $('profile-app')) $('profile-app').value = profile.app || '';

  for (const [pos, { button, name }] of cells) {
    const key = state.keys[pos];
    button.draggable = !!key;
    button.classList.toggle('filled', !!key);
    button.ariaLabel = `${name}: ${key ? key.title || actionInfo(key.action)?.name || key.action : t('vacía')}`;
  }
  renderEditor();
  if (before && before.page !== state.current.page) {
    slidePage(before, profile);
    sweep();
  }
}

// Marca las acciones que no necesitan tener su programa delante.
const star = () => el('span', { className: 'star', title: t('Funciona desde cualquier app') }, icon('star'));

// Los del usuario primero; aparte, los que venían hechos. Un grupo vacío no sale.
const grouped = (profiles) => [[t('Mis perfiles'), profiles.filter((p) => !p.preset)], [t('Perfiles ya hechos'), profiles.filter((p) => p.preset)]]
  .filter(([, list]) => list.length);

function logoOf(group) {
  const logo = el('span', { className: 'logo' }, group.icon ? el('img', { src: group.icon, alt: '' }) : icon(group.glyph || 'puzzle'));
  if (group.tint) logo.style.color = group.tint;
  return logo;
}

function renderActions() {
  const scroll = $('actions').scrollTop;
  const visible = state.actions.filter((group) => !group.hidden).filter((group) => group.uuid || group.actions.some((action) => action.only !== 'step'));
  $('actions').replaceChildren(...visible.map((group) => {
    const title = el('summary', {}, icon('chevron-right'), logoOf(group), group.title);
    if (group.uuid) {
      title.append(el('button', {
        title: t('Desinstalar'), ariaLabel: t('Desinstalar {0}', group.title), onclick: (event) => { event.preventDefault(); call('removePlugin', group.uuid); },
      }, icon('trash-2')));
    }
    const id = group.uuid || group.name;
    const details = el('details', { open: !closed.has(id) },
      title,
      ...(group.error ? [el('p', { className: 'error', textContent: group.error })] : []),
      ...(group.note ? [el('p', { className: 'legend', textContent: group.note })] : []),
      ...(group.actions.some((action) => action.anywhere) ? [el('p', { className: 'legend' }, star(), t('Funciona desde cualquier app'))] : []),
      ...group.actions.filter((action) => action.only !== 'step').map((action) => {
        const art = el('span', {}, action.icon ? el('img', { src: action.icon, alt: '' }) : icon(action.glyph || 'puzzle'));
        if (action.tint) art.style.color = action.tint;
        const button = el('button', {
          className: 'action', draggable: true, title: action.tooltip || '',
          ondragstart: (event) => {
            event.dataTransfer.setData('text/plain', action.uuid);
            setTimeout(() => openLibrary(false)); // si se cierra antes, el arrastre se cancela
          },
          onclick: () => add(action.uuid),
        }, art, el('span', { textContent: action.name }), ...(action.anywhere ? [star()] : []));
        return button;
      }));
    title.onclick = () => {
      if ($('search').value) return; // al buscar se abren todos, pero no se recuerda
      closed[details.open ? 'add' : 'delete'](id);
      localStorage.closed = JSON.stringify([...closed]);
    };
    details.dataset.id = id;
    return details;
  }));
  $('actions').scrollTop = scroll;
  filterActions();
}

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function filterActions() {
  const words = plain($('search').value).split(/\s+/).filter(Boolean);
  let any = false;
  for (const details of $('actions').children) {
    const group = plain(details.firstChild.textContent);
    let found = false;
    for (const button of details.querySelectorAll('.action')) {
      const text = `${group} ${plain(button.textContent)}`;
      button.hidden = !words.every((word) => text.includes(word));
      found ||= !button.hidden;
    }
    details.hidden = words.length > 0 && !found;
    details.open = words.length ? true : !closed.has(details.dataset.id);
    any ||= found;
  }
  $('no-results').hidden = any || !words.length;
}

// Ventana de categorías. La lista se crea al abrirla: así, al desactivar una con un filtro puesto, no salta de sitio.
let categoryFilter = 'all';
function renderCategories() {
  $('category-list').replaceChildren(...state.actions.filter((group) => group.count).map((group) => {
    const about = [t(group.count === 1 ? '{0} acción' : '{0} acciones', group.count)];
    if (group.kind === 'program') about.push(group.installed ? t('Instalado') : t('No instalado'));
    if (group.kind === 'plugin') about.push('Plugin');
    if (group.note) about.push(group.note);
    const input = el('input', { type: 'checkbox', className: 'switch', role: 'switch', checked: !group.hidden });
    input.onchange = () => {
      call('category', group.uuid || group.name, input.checked);
      countCategories();
    };
    const row = el('label', {}, logoOf(group), el('span', {}, el('strong', { textContent: group.title }), el('small', { textContent: about.join(' · ') })), input);
    row.dataset.name = `${group.title} ${group.note || ''}`;
    row.dataset.kind = group.kind;
    row.dataset.installed = group.kind !== 'program' || group.installed;
    return row;
  }));
  filterCategories();
  countCategories();
}

function filterCategories() {
  const words = plain($('category-search').value).split(/\s+/).filter(Boolean);
  let any = false;
  for (const row of $('category-list').children) {
    const name = plain(row.dataset.name);
    const fits = { all: true, on: row.querySelector('input').checked, installed: row.dataset.installed === 'true' }[categoryFilter] ?? row.dataset.kind === categoryFilter;
    row.hidden = !fits || !words.every((word) => name.includes(word));
    any ||= !row.hidden;
  }
  for (const button of $('category-filters').children) button.ariaPressed = String(button.dataset.filter === categoryFilter);
  $('no-categories').hidden = any;
}

// Categorías y plugins comparten vista: cuadrícula o lista.
function setView(view) {
  localStorage.view = view;
  for (const dialog of document.querySelectorAll('.browser')) dialog.dataset.view = view;
  for (const button of document.querySelectorAll('.view button')) button.ariaPressed = String(button.dataset.view === view);
}

// Buscador de plugins. La lista llega entera una vez y se filtra aquí.
const STORE_ROWS = 50;
let store = [];
async function openStore() {
  $('store-search').value = '';
  $('store').showModal();
  if (!store.length) {
    $('store-list').replaceChildren();
    $('store-status').textContent = t('Buscando en GitHub…');
  }
  const found = await call('store');
  if (found) store = found;
  if (store.length) renderStore();
  else $('store-status').textContent = t('No se pudo cargar la lista.');
}

function renderStore() {
  const words = plain($('store-search').value).split(/\s+/).filter(Boolean);
  const found = store.filter((p) => words.every((word) => plain(`${p.name} ${p.owner} ${p.about}`).includes(word)));
  $('store-status').textContent = !found.length ? t('Ningún plugin coincide.')
    : found.length > STORE_ROWS ? t('{0} plugins. Se muestran los {1} más votados.', found.length, STORE_ROWS)
      : t(found.length === 1 ? '{0} plugin' : '{0} plugins', found.length);
  $('store-list').replaceChildren(...found.slice(0, STORE_ROWS).map((p) => {
    const install = el('button', { textContent: p.installed ? t('Actualizar') : t('Instalar'), ariaLabel: `${p.installed ? t('Actualizar') : t('Instalar')} ${p.name}` });
    install.onclick = async () => {
      install.disabled = true;
      install.textContent = t('Descargando…');
      const done = await call('installFrom', p.repo);
      if (done) p.installed = true;
      install.disabled = false;
      install.textContent = p.installed ? t('Actualizar') : t('Instalar');
      if (done) notify(t('{0} instalado.', p.name));
    };
    const about = [p.owner, `★ ${p.stars}`, new Date(p.updated).toLocaleDateString(document.documentElement.lang, { month: 'short', year: 'numeric' })];
    if (p.installed) about.push(t('Instalado'));
    const letter = el('span', { className: 'letter', textContent: p.name[0].toUpperCase(), ariaHidden: 'true' });
    letter.style.setProperty('--hue', [...p.name].reduce((sum, c) => sum + c.charCodeAt(0), 0) * 47 % 360);
    return el('article', {}, letter,
      el('div', {}, el('strong', { textContent: p.name }), el('small', { textContent: about.join(' · ') }), el('p', { textContent: p.about })),
      el('button', { className: 'icon', title: t('Ver en GitHub'), ariaLabel: t('Ver {0} en GitHub', p.name), onclick: () => call('openRepo', p.repo) }, icon('globe')),
      install);
  }));
  $('store-list').scrollTop = 0;
}

function countCategories() {
  const all = [...$('category-list').querySelectorAll('input')];
  $('category-count').textContent = t('{0} de {1} activadas', all.filter((input) => input.checked).length, all.length);
}

function renderPages(profile) {
  const ids = JSON.stringify(profile.pages);
  if ($('pages').dataset.ids !== ids) {
    $('pages').dataset.ids = ids;
    $('pages').replaceChildren(
      ...profile.pages.map((page) => el('button', {
        id: `page-${page.id}`, textContent: page.name, title: t('Doble clic para renombrar'),
        onclick: () => call('show', profile.id, page.id), ondblclick: renamePage,
      })),
      el('button', { className: 'icon', title: t('Añadir página'), ariaLabel: t('Añadir página'), onclick: () => call('addPage') }, icon('plus')),
      el('button', { className: 'icon', title: t('Renombrar esta página'), ariaLabel: t('Renombrar esta página'), onclick: renamePage }, icon('pencil')),
      ...(profile.pages.length > 1 ? [el('button', { className: 'icon', title: t('Borrar esta página'), ariaLabel: t('Borrar esta página'), onclick: () => call('removePage') }, icon('trash-2'))] : []),
    );
  }
  const from = pill.isConnected && pill.getBoundingClientRect();
  for (const page of profile.pages) {
    $(`page-${page.id}`).ariaCurrent = String(page.id === state.current.page);
  }
  slidePill($(`page-${state.current.page}`), from);
}

// ---------- Movimiento ----------

// Muelle de BaseStudio.
const EASE_SPRING = 'linear(0, 0.21 6%, 0.62 14%, 0.92 23%, 1.04 31%, 1.06 38%, 1.03 49%, 1 64%, 0.995 80%, 1)';

// Fondo de la página activa: viaja de un botón a otro.
const pill = el('span', { className: 'pill' });
function slidePill(button, from) {
  if (pill.parentNode === button) return;
  button.prepend(pill);
  if (!from || calm.matches) return;
  const to = pill.getBoundingClientRect();
  pill.animate([
    { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width}, ${from.height / to.height})` },
    { transform: 'none' },
  ], { duration: 420, easing: EASE_SPRING });
}

// Barrido en el borde superior al cambiar de página.
function sweep() {
  if (calm.matches) return;
  $('sweep').animate([
    { transform: 'scaleX(0)', opacity: 1, easing: EASE_OUT },
    { transform: 'scaleX(1)', opacity: 1, offset: 0.57 },
    { transform: 'scaleX(1)', opacity: 0 },
  ], 740);
}

// Las teclas entran por el lado de la página a la que se va.
function slidePage(before, profile) {
  const index = (id) => profile.pages.findIndex((page) => page.id === id);
  const side = before.profile === state.current.profile && index(state.current.page) < index(before.page) ? -1 : 1;
  for (const [pos, { canvas }] of cells) {
    const col = parseInt(pos, 10);
    canvas.animate([
      { opacity: 0, ...(calm.matches ? {} : { transform: `translateX(${side * 14}px)` }) },
      { opacity: getComputedStyle(canvas).opacity, transform: 'none' },
    ], { duration: 200, easing: EASE_OUT, delay: (side > 0 ? col : state.layout.cols - 1 - col) * 14, fill: 'backwards' });
  }
}

// La tecla desplazada viaja a su sitio nuevo; la soltada ya está donde la dejó el ratón.
function travel(from, to) {
  const [a, b] = [cells.get(from).button, cells.get(to).button];
  if (!state.keys[from] || calm.matches) return;
  const [start, end] = [b.getBoundingClientRect(), a.getBoundingClientRect()];
  a.animate([
    { transform: `translate(${start.x - end.x}px, ${start.y - end.y}px)`, zIndex: 1 },
    { transform: 'none', zIndex: 1 },
  ], { duration: 240, easing: EASE_IN_OUT });
}

const pop = (pos) => cells.get(pos).canvas.animate(
  [{ opacity: 0, ...(calm.matches ? {} : { transform: 'scale(0.9)' }) }, { opacity: 1, transform: 'none' }],
  { duration: 200, easing: EASE_OUT },
);

const actionInfo = (uuid) => state.actions.flatMap((g) => g.actions).find((a) => a.uuid === uuid);

function select(pos) {
  selected = pos;
  renderEditor();
}

function openLibrary(open) {
  document.body.classList.toggle('library-open', open);
  $('toggle-library').ariaExpanded = String(open);
  if (open && drawer.matches) $('search').focus({ preventScroll: true });
}

// Sin tecla elegida, la acción va al primer hueco.
function add(action) {
  const pos = selected ?? [...cells.keys()].find((p) => !state.keys[p]);
  if (!pos) return notify(t('No quedan huecos en esta página. Elige la tecla que quieras cambiar.'));
  assign(pos, action);
}

async function assign(pos, action) {
  const replaced = !!state.keys[pos];
  selected = pos;
  openLibrary(false);
  await call('assign', pos, action);
  pop(pos);
  if (replaced) notify(t('Tecla sustituida.'), true);
}

async function clear(pos) {
  if (!state.keys[pos]) return;
  await call('clear', pos);
  notify(t('Tecla vaciada.'), true);
}

async function paste(pos) {
  const replaced = !!state.keys[pos];
  await call('paste', pos);
  pop(pos);
  if (replaced) notify(t('Tecla sustituida.'), true);
}

async function undo() {
  $('toast').hidePopover();
  await call('undo');
}

async function test(pos) {
  await call('press', pos);
  setTimeout(() => call('release', pos), 60);
}

async function move(from, to) {
  selected = to;
  inspected = undefined; // los ajustes abiertos apuntan a la posición anterior
  await call('move', from, to);
  if (from !== to) travel(from, to);
}

// ---------- Menú de una tecla ----------

function openMenu(pos, x, y) {
  select(pos);
  const key = state.keys[pos];
  const item = (label, name, disabled, run, shortcut) => {
    const button = el('button', { role: 'menuitem', disabled, onclick: () => { $('menu').hidePopover(); run(); } }, icon(name), label);
    if (shortcut) button.append(el('kbd', { textContent: shortcut }));
    return button;
  };
  $('menu').replaceChildren(
    item(key ? t('Cambiar acción…') : t('Añadir acción…'), key ? 'refresh-cw' : 'plus', false, () => openRadial(pos)),
    item(t('Probar'), 'play', !key, () => test(pos)),
    item(t('Cambiar icono…'), 'image', !key, openGallery),
    item(t('Copiar'), 'copy', !key, () => copy(pos), 'Ctrl+C'),
    item(t('Pegar'), 'clipboard', !state.canPaste, () => paste(pos), 'Ctrl+V'),
    item(t('Vaciar'), 'trash-2', !key, () => clear(pos), t('Supr')),
  );
  $('menu').hidePopover();
  $('menu').showPopover();
  const { offsetWidth: w, offsetHeight: h } = $('menu');
  $('menu').style.left = `${Math.min(x, innerWidth - w - 8)}px`;
  $('menu').style.top = `${Math.min(y, innerHeight - h - 8)}px`;
  $('menu').querySelector('button:not(:disabled)')?.focus();
}
$('menu').onkeydown = (event) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const items = [...$('menu').querySelectorAll('button:not(:disabled)')];
  items.at((items.indexOf(document.activeElement) + step) % items.length)?.focus();
};

async function copy(pos) {
  if (!state.keys[pos]) return;
  await call('copy', pos);
  notify(t('Tecla copiada.'));
}

// ---------- Menú radial ----------

const HOLE = 92; // radio del centro
const BAND = 92; // grosor de cada anillo
const GAP = 4; // separación entre sectores y entre anillos
const MIN_ARC = 84; // ancho mínimo de un sector, para que quepa su nombre

const disc = ({ icon: src, glyph, tint, anywhere }) => {
  const node = el('span', { className: 'disc' }, src ? el('img', { src, alt: '' }) : icon(glyph || 'puzzle'));
  node.style.setProperty('--tint', src ? '#2b2e36' : tint || ''); // el logo de un programa se perdería sobre su propio color
  if (anywhere) node.append(star());
  return node;
};

// Reparte `total` opciones en los anillos justos, más en los de fuera, que son más largos.
function sectors(total) {
  const middle = (ring) => HOLE + BAND / 2 + ring * (BAND + GAP);
  const room = (ring) => Math.floor((2 * Math.PI * middle(ring)) / MIN_ARC);
  const sum = (count, of) => Array.from({ length: count }, (_, ring) => of(ring)).reduce((a, b) => a + b, 0);
  let rings = 1;
  while (sum(rings, room) < total) rings++;
  const list = [];
  for (let ring = 0; ring < rings; ring++) {
    const share = Math.round((total * middle(ring)) / sum(rings, middle));
    const count = ring === rings - 1 ? total - list.length : Math.min(share, room(ring));
    const angle = (2 * Math.PI) / count;
    for (let i = 0; i < count; i++) {
      list.push({ angle: i * angle - Math.PI / 2, width: angle, inner: middle(ring) - BAND / 2, outer: middle(ring) + BAND / 2, arc: angle * middle(ring) });
    }
  }
  return { list, radius: middle(rings - 1) + BAND / 2 };
}

// Contorno de un sector. El hueco se resta en píxeles para que las separaciones sean paralelas.
function sectorPath({ angle, width, inner, outer }) {
  const point = (radius, side) => {
    const at = angle + side * (width / 2 - GAP / 2 / radius);
    return `${Math.cos(at) * radius} ${Math.sin(at) * radius}`;
  };
  const large = width > Math.PI ? 1 : 0;
  return `M${point(outer, -1)}A${outer} ${outer} 0 ${large} 1 ${point(outer, 1)}L${point(inner, 1)}A${inner} ${inner} 0 ${large} 0 ${point(inner, -1)}Z`;
}

// Primer círculo: categorías. Segundo: acciones de la elegida. Los programas van juntos, con un círculo más.
function openRadial(pos) {
  const usable = (group) => group.actions.filter((action) => action.only !== 'step');
  const place = (action) => {
    $('radial').hidePopover();
    assign(pos, action.uuid);
  };
  const entries = (groups, back) => groups.map((group) => {
    const actions = usable(group);
    const run = actions.length === 1
      ? () => place(actions[0])
      : (from) => fillRadial(pos, group.title, actions.map((action) => ({ ...action, run: () => place(action) })), back, from);
    return { ...group, name: group.title, more: actions.length > 1, run };
  });
  const groups = state.actions.filter((group) => usable(group).length && !group.hidden);
  const programs = groups.filter((group) => group.folded);
  const openPrograms = (from) => fillRadial(pos, t('Programas'), entries(programs, () => openPrograms()), () => categories(), from);
  const categories = () => fillRadial(pos, t('Añadir acción'), [
    ...entries(groups.filter((group) => !group.folded), () => categories()),
    ...(programs.length ? [{ name: t('Programas'), glyph: 'app-window', tint: '#ff8fb1', more: true, run: openPrograms }] : []),
  ], null);
  $('radial').hidePopover();
  categories();
  $('radial').showPopover();
  $('radial').querySelector('.option').focus();
}

// `start` es el ángulo desde el que se despliegan los sectores.
function fillRadial(pos, name, items, back, start = -Math.PI / 2) {
  const menu = $('radial');
  const { list, radius } = sectors(items.length);

  const art = el('span', { className: 'art' });
  const label = el('strong');
  const center = el('button', { className: 'center', role: 'menuitem', ariaLabel: back ? t('Volver') : t('Cerrar') },
    art, label, el('small', {}, icon(back ? 'arrow-left' : 'x'), back ? t('Volver') : t('Cerrar')), el('small', { className: 'anywhere' }, star(), t('Desde cualquier app')));
  const describe = (item) => {
    art.replaceChildren(...(item ? [disc(item)] : []));
    label.textContent = item ? item.name : name;
    center.classList.toggle('describing', !!item);
    center.classList.toggle('starred', !!item?.anywhere);
  };
  describe(null);
  center.onclick = () => {
    if (!back) return menu.hidePopover();
    back();
    menu.querySelector('.option').focus();
  };
  const options = items.map((item, i) => {
    const sector = list[i];
    const { angle, outer } = sector;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const middle = (sector.inner + outer) / 2;
    const shape = sectorPath(sector);
    const content = el('span', { className: 'content' }, disc(item), el('span', { textContent: item.name }));
    content.style.left = `calc(50% + ${cos * middle}px)`;
    content.style.top = `calc(50% + ${sin * middle}px)`;
    content.style.maxWidth = `${Math.min(sector.arc - 14, 76)}px`;
    const button = el('button', { className: 'option', role: 'menuitem', ariaLabel: item.name });
    // `hit` no se mueve: si lo hiciera, el sector saltaría bajo el ratón al destacarse.
    button.innerHTML = `<svg viewBox="${-radius} ${-radius} ${2 * radius} ${2 * radius}" aria-hidden="true"><path class="hit" d="${shape}"/><g class="lift"><path class="wedge" d="${shape}"/>${
      item.more ? `<path class="more" d="M-4 -5L4 0L-4 5Z" transform="rotate(${((angle + sector.width / 2 - 17 / outer) * 180) / Math.PI}) translate(${outer - 13})"/>` : ''}</g></svg>`;
    button.append(content);
    button.style.setProperty('--dx', `${cos * 9}px`);
    button.style.setProperty('--dy', `${sin * 9}px`);
    if (item.tint) button.style.setProperty('--tint', item.tint);
    button.onclick = () => {
      item.run(angle);
      menu.querySelector('.option').focus();
    };
    button.onpointerenter = button.onfocus = () => describe(item);
    button.onpointerleave = button.onblur = () => describe(null);
    const away = Math.abs(Math.atan2(Math.sin(angle - start), Math.cos(angle - start))) / Math.PI;
    button.animate([
      { opacity: 0, ...(calm.matches ? {} : { transform: 'scale(0.8)' }) },
      { opacity: 1, transform: 'none' },
    ], { duration: 220, delay: away * 130, easing: EASE_OUT, fill: 'backwards' });
    return button;
  });
  menu.replaceChildren(center, ...options);

  // Centrado en la tecla, sin salirse de la ventana ni tapar su barra.
  const bar = $('titlebar').offsetHeight;
  const size = 2 * radius + 24;
  const zoom = Math.min(1, (Math.min(innerWidth, innerHeight - bar) - 12) / size);
  const half = (size * zoom) / 2 + 6;
  const key = cells.get(pos).button.getBoundingClientRect();
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  menu.style.width = menu.style.height = `${size}px`;
  menu.style.setProperty('--sectors', `${2 * radius}px`);
  menu.style.zoom = zoom;
  menu.style.left = `${clamp(key.x + key.width / 2, half, innerWidth - half) / zoom - size / 2}px`;
  menu.style.top = `${clamp(key.y + key.height / 2, bar + half, innerHeight - half) / zoom - size / 2}px`;
}

$('radial').onkeydown = (event) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (event.key === 'Backspace') $('radial').querySelector('.center').click();
  if (!step) return;
  event.preventDefault();
  const options = [...$('radial').querySelectorAll('.option')];
  options.at((options.indexOf(document.activeElement) + step) % options.length).focus();
};

// ---------- Galería de iconos ----------

$('icons').append(...Object.keys(ICONS).map((name) => {
  const button = el('button', { title: name, ariaLabel: name, onclick: () => restyle({ glyph: name }) }, icon(name));
  button.dataset.name = name;
  return button;
}));

function openGallery() {
  const chosen = state.keys[selected].style?.glyph;
  for (const button of $('icons').children) button.ariaPressed = String(button.dataset.name === chosen);
  $('gallery').showModal();
  ($('icons').querySelector('[aria-pressed="true"]') || $('icons').firstChild).focus();
}

function restyle(style) {
  call('edit', selected, 'glyph' in style ? { icon: undefined, style } : { style });
  $('gallery').close();
}

function renamePage() {
  const target = state.profiles.find((p) => p.id === state.current.profile).pages.find((p) => p.id === state.current.page);
  $('new-name').value = target.name;
  $('rename').returnValue = '';
  $('rename').onclose = () => {
    const name = $('new-name').value.trim();
    if ($('rename').returnValue === 'ok' && name) call('rename', 'page', name);
  };
  $('rename').showModal();
  $('new-name').select();
}

function renderEditor() {
  for (const [pos, { button }] of cells) button.classList.toggle('selected', pos === selected);
  const key = state.keys[selected];
  $('editor').hidden = !key;
  if (inspected !== (key?.id ?? null)) {
    inspected = key?.id ?? null;
    $('settings').replaceChildren();
    $('title').value = key?.title ?? '';
    if (key) buildSettings(key);
    openInspector();
  }
  if (!key) return;
  $('title-size').value = key.style?.size ?? '';
  $('title-align').value = key.style?.align ?? '';
  $('title-color').value = key.style?.color || '#ffffff';
  $('key-bg').value = key.style?.bg || '#000000';
  $('action-name').textContent = actionInfo(key.action)?.name || key.action;
  $('action-place').textContent = cells.get(selected).name;
  paintPreview();
}

// ---------- Ajustes de las acciones propias ----------

const MEDIA = [
  [179, t('Reproducir / pausa')], [176, t('Pista siguiente')], [177, t('Pista anterior')],
  [173, t('Silenciar')], [175, t('Subir volumen')], [174, t('Bajar volumen')],
];
const MODIFIERS = [[17, 'ctrlKey', 'Ctrl'], [16, 'shiftKey', t('Mayús')], [18, 'altKey', 'Alt'], [91, 'metaKey', 'Win']];
const choices = (list) => list.map(([value, textContent]) => el('option', { value, textContent }));

function buildSettings(key) {
  const pos = selected;
  const settings = structuredClone(key.settings);
  $('settings').append(...buildFields(key.action, settings, () => call('edit', pos, { settings })));
}

// Cada campo modifica `settings` y avisa con `changed`.
function buildFields(action, settings, changed) {
  return (actionInfo(action)?.fields || []).flatMap((field) => FIELDS[field.type](field, settings, changed));
}

const textField = (tag, props) => (field, settings, changed) => {
  const input = el(tag, { ...props, value: settings[field.key] ?? '', placeholder: field.placeholder || '' });
  input.onchange = () => { settings[field.key] = input.value; changed(); };
  return [el('label', {}, field.label, input)];
};

const PICKS = {
  sounds: { choose: t('Elegir sonido…'), change: t('Cambiar sonido…'), reading: t('Leyendo Soundpad…'), prompt: t('Elige un sonido'), empty: t('Soundpad no tiene sonidos') },
  scenes: { choose: t('Elegir escena…'), change: t('Cambiar escena…'), reading: t('Leyendo OBS…'), prompt: t('Elige una escena'), empty: t('OBS no tiene escenas') },
  inputs: { choose: t('Elegir fuente…'), change: t('Cambiar fuente…'), reading: t('Leyendo OBS…'), prompt: t('Elige una fuente'), empty: t('OBS no tiene fuentes de sonido') },
  obsSources: { choose: t('Elegir fuente…'), change: t('Cambiar fuente…'), reading: t('Leyendo OBS…'), prompt: t('La escena en emisión'), empty: t('OBS no tiene fuentes') },
  obsItems: { choose: t('Elegir fuente…'), change: t('Cambiar fuente…'), reading: t('Leyendo OBS…'), prompt: t('Elige una fuente'), empty: t('OBS no tiene fuentes') },
  obsFilters: { choose: t('Elegir filtro…'), change: t('Cambiar filtro…'), reading: t('Leyendo OBS…'), prompt: t('Elige un filtro'), empty: t('OBS no tiene filtros') },
  obsProfiles: { choose: t('Elegir perfil…'), change: t('Cambiar perfil…'), reading: t('Leyendo OBS…'), prompt: t('Elige un perfil'), empty: t('OBS no tiene perfiles') },
  obsCollections: { choose: t('Elegir colección…'), change: t('Cambiar colección…'), reading: t('Leyendo OBS…'), prompt: t('Elige una colección'), empty: t('OBS no tiene colecciones') },
};
let obsRead; // listas de OBS que ya están en los desplegables
function renderObs() {
  const { status } = state.obs;
  for (const node of document.querySelectorAll('.obs-status')) { // una multiacción puede tener varios
    node.textContent = { connected: t('OBS conectado'), password: state.obs.saved ? t('OBS: contraseña incorrecta') : t('OBS pide su contraseña'), closed: state.obs.saved ? t('OBS sin conectar · contraseña guardada') : t('OBS sin conectar') }[status];
    const box = node.closest('details');
    if (!node.classList.contains(status)) box.open = status !== 'connected' && !(status === 'closed' && state.obs.saved);
    node.className = `obs-status ${status}`;
    box.querySelector('input').placeholder = state.obs.saved ? t('•••••••• guardada') : '';
  }
  if (status === 'connected' && state.obs.lists !== obsRead) {
    obsRead = state.obs.lists;
    for (const button of document.querySelectorAll('[data-obs-list]')) button.onclick({ quiet: true });
  }
}

const FIELDS = {
  number: textField('input', { type: 'number', min: 0, step: 'any' }),
  textarea: textField('textarea', {}),
  app: textField('input', { type: 'text' }),
  file(field, settings, changed) {
    const input = el('input', { type: 'text', value: settings[field.key] || '', placeholder: field.placeholder });
    input.onchange = () => { settings[field.key] = input.value.trim(); changed(); };
    const browse = el('button', {
      
      onclick: async () => {
        const file = await call('pickTarget');
        if (file) { input.value = file; input.onchange(); }
      },
    }, icon('folder'), t('Buscar archivo…'));
    return [el('label', {}, field.label, input), browse];
  },
  check(field, settings, changed) {
    const input = el('input', { type: 'checkbox', checked: !!settings[field.key] });
    input.onchange = () => { settings[field.key] = input.checked; changed(); };
    return [el('label', { className: 'check' }, input, field.label)];
  },
  select(field, settings, changed) {
    const input = el('select', {}, ...choices(field.options));
    if (settings[field.key]) input.value = settings[field.key];
    input.onchange = () => { settings[field.key] = input.value; changed(); };
    return [el('label', {}, field.label, input)];
  },
  // Listas de otro programa. Se piden al pulsar, porque leerlas puede tener que abrirlo.
  pick(field, settings, changed) {
    const chosen = settings[field.key];
    const { change, choose, reading, prompt, empty } = PICKS[field.from];
    const input = el('select', { disabled: true }, el('option', { textContent: chosen?.title || t('Ninguno') }));
    const load = el('button', {}, icon('list-music'), chosen ? change : choose);
    const fromObs = field.from !== 'sounds';
    load.onclick = async ({ quiet }) => {
      load.disabled = true;
      load.lastChild.textContent = reading;
      const items = await call(field.from);
      load.disabled = false;
      load.lastChild.textContent = items ? t('Volver a leer') : t('Reintentar');
      if (!items) return;
      const own = settings[field.key];
      if (own && !items.some((s) => s.url === own.url)) items.push({ ...own, label: t('{0} (no está ahora)', own.title) });
      input.replaceChildren(...choices([['', items.length ? prompt : empty], ...items.map((s) => [s.url, s.label ?? s.title])]));
      input.value = settings[field.key]?.url ?? '';
      if (input.selectedIndex < 0) input.selectedIndex = 0;
      input.disabled = !items.length;
      input.onchange = () => {
        const { url, title } = items.find((s) => s.url === input.value) || {};
        settings[field.key] = url && { url, title };
        changed();
      };
      if (!quiet) input.focus();
    };
    // Las de OBS se leen solas en cuanto hay conexión, y otra vez si cambian allí.
    if (fromObs) {
      load.dataset.obsList = '';
      if (state.obs.status === 'connected') load.onclick({ quiet: true });
    }
    return [el('label', {}, field.label, input), load];
  },
  // La conexión es la misma para todas las teclas de OBS.
  obs() {
    const input = el('input', { type: 'password', autocomplete: 'off' });
    const save = el('button', {}, icon('link'), t('Conectar'));
    const connect = async () => {
      save.disabled = true;
      // Sin escribir nada se prueba con la que ya había.
      await (input.value || !state.obs.saved ? call('obsPassword', input.value) : call('scenes'));
      input.value = '';
      save.disabled = false;
    };
    save.onclick = connect;
    input.onkeydown = (event) => { if (event.key === 'Enter') connect(); };
    const box = el('details', { className: 'obs' },
      el('summary', {}, el('span', { className: 'obs-status' })),
      el('p', { textContent: t('En OBS: Herramientas > Ajustes del servidor WebSocket. Marca «Habilitar servidor WebSocket», deja el puerto 4455 y copia la contraseña de «Mostrar información de conexión».') }),
      el('label', {}, t('Contraseña de OBS'), input), save);
    queueMicrotask(renderObs);
    if (state.obs.status !== 'connected') call('obsConnect');
    return [box];
  },
  zone(field, settings, changed) {
    const zones = Intl.supportedValuesOf('timeZone').map((zone) => [zone, zone.replaceAll('_', ' ')]);
    return FIELDS.select({ ...field, options: [['', t('La de este PC')], ...zones] }, settings, changed);
  },
  page(field, settings, changed) {
    const input = el('select', {}, el('option', { value: '', textContent: t('Elige una página') }), ...choices(field.options),
      ...grouped(state.profiles).flatMap(([, list]) => list).map((p) => el('optgroup', { label: p.name },
        ...p.pages.map((page) => el('option', { value: `${p.id}/${page.id}`, textContent: page.name })))));
    input.value = settings.go || (settings.page ? `${settings.profile}/${settings.page}` : '');
    input.onchange = () => {
      const [profile, page] = input.value.split('/');
      for (const old of ['go', 'profile', 'page']) delete settings[old];
      Object.assign(settings, page ? { profile, page } : { go: profile });
      changed();
    };
    return [el('label', {}, field.label, input)];
  },
  // Sin `key`, el atajo se guarda directamente en los ajustes.
  hotkey(field, settings, changed) {
    const target = field.key ? (settings[field.key] ||= {}) : settings;
    const set = (keys, label) => {
      Object.assign(target, { keys, label });
      input.value = label;
      changed();
    };
    const input = el('input', { type: 'text', readOnly: true, value: target.label || '', placeholder: t('Pulsa aquí y teclea la combinación') });
    input.onkeydown = (event) => {
      event.preventDefault();
      if (event.repeat || MODIFIERS.some(([code]) => code === event.keyCode) || event.keyCode === 92) return;
      const mods = MODIFIERS.filter(([, flag]) => event[flag]);
      const name = event.key.length === 1 ? event.key.toUpperCase() : event.key;
      media.value = '';
      set([...mods.map((m) => m[0]), event.keyCode], [...mods.map((m) => m[2]), name === ' ' ? t('Espacio') : name].join(' + '));
    };
    const media = el('select', {}, ...choices([['', t('Ninguna')], ...MEDIA]));
    if (target.keys?.length === 1) media.value = MEDIA.some(([code]) => code === target.keys[0]) ? target.keys[0] : '';
    media.onchange = () => set(media.value ? [Number(media.value)] : [], media.value ? media.selectedOptions[0].textContent : '');
    return [el('label', {}, field.label, input), el('label', {}, t('O tecla multimedia'), media)];
  },
  steps(field, settings, changed) {
    const steps = (settings[field.key] ||= []);
    const list = el('div', { id: 'steps' });
    const rebuild = () => { build(); changed(); };
    const build = () => list.replaceChildren(...steps.map((step, i) => el('div', { className: 'step' },
      el('header', {}, el('strong', { textContent: `${i + 1}. ${actionInfo(step.action)?.name}` }),
        el('button', { title: t('Subir'), ariaLabel: t('Subir el paso {0}', i + 1), className: 'icon', disabled: !i, onclick: () => { steps.splice(i - 1, 0, ...steps.splice(i, 1)); rebuild(); } }, icon('arrow-up')),
        el('button', { title: t('Quitar'), ariaLabel: t('Quitar el paso {0}', i + 1), className: 'icon', onclick: () => { steps.splice(i, 1); rebuild(); } }, icon('x'))),
      ...buildFields(step.action, step.settings, changed))));
    const available = state.actions.filter((g) => !g.hidden).flatMap((g) => g.actions).filter((a) => a.step !== false && !a.uuid.includes('.'));
    const add = el('select', {}, ...choices([['', t('Añadir un paso…')], ...available.map((a) => [a.uuid, a.name])]));
    add.onchange = () => { steps.push({ action: add.value, settings: {}, state: 0 }); add.value = ''; rebuild(); };
    build();
    return [el('strong', {}, field.label), list, add];
  },
};

// ---------- Panel de ajustes del plugin ----------

async function openInspector() {
  $('plugin-settings').replaceChildren();
  const expected = inspected;
  if (!expected) return;
  const panel = await call('inspect', selected);
  if (!panel || inspected !== expected) return;
  const view = el('webview');
  view.setAttribute('src', panel.url);
  view.addEventListener('dom-ready', () => {
    view.executeJavaScript(`connectElgatoStreamDeckSocket(...${JSON.stringify(panel.args)})`)
      .catch(() => notify(t('El panel de ajustes del plugin no se pudo iniciar.')));
  }, { once: true });
  $('plugin-settings').append(view);
}

// ---------- Eventos ----------

let toastTimer;
function notify(message, undoable = false) {
  const [text, button] = $('toast').children;
  text.textContent = message;
  button.hidden = !undoable;
  button.onclick = undo;
  $('toast').showPopover();
  hideToastSoon();
}
function hideToastSoon() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidePopover(), 6000);
}
$('toast').onpointerenter = () => clearTimeout(toastTimer);
$('toast').onpointerleave = hideToastSoon;

$('profile').onchange = () => call('show', $('profile').value, null);
$('autostart').onchange = () => call('autostart', $('autostart').checked);
$('open-settings').onclick = () => $('app-settings').showModal();
for (const button of document.querySelectorAll('[data-link]')) button.onclick = () => call('link', button.dataset.link);
$('open-categories').onclick = () => {
  $('category-search').value = '';
  categoryFilter = 'all';
  renderCategories();
  $('categories').showModal();
};
$('category-search').oninput = filterCategories;
$('open-store').onclick = openStore;
for (const button of document.querySelectorAll('.view button')) button.onclick = () => setView(button.dataset.view);
setView(localStorage.view === 'list' ? 'list' : 'grid');
$('store-search').oninput = renderStore;
for (const button of $('category-filters').children) {
  button.onclick = () => {
    categoryFilter = button.dataset.filter;
    filterCategories();
  };
}
$('language').onchange = () => call('language', $('language').value);
$('screen-off').onchange = () => call('screenOff', $('screen-off').value);

$('profile-options').onclick = async () => {
  const running = (await call('runningApps')).map((name) => [name, name]);
  $('running').replaceChildren(...choices([['', t('Añadir un programa abierto…')], ...running]));
  $('templates').replaceChildren(...choices([['', t('Crear un perfil ya hecho…')], ...state.templates.map(({ id, name }) => [id, name])]));
  $('profile-dialog').showModal();
};
$('running').onchange = () => {
  $('profile-app').value = [$('profile-app').value, $('running').value].filter(Boolean).join(', ');
  $('running').value = '';
  $('profile-app').onchange();
};
$('templates').onchange = () => {
  $('profile-dialog').close();
  call('addTemplate', $('templates').value);
};
$('profile-title').onchange = () => {
  const name = $('profile-title').value.trim();
  if (name) call('rename', 'profile', name);
  else $('profile-title').value = state.profiles.find((p) => p.id === state.current.profile).name;
};
$('animate').onchange = () => call('animate', $('animate').checked);
$('follow').onchange = () => call('follow', $('follow').checked);
$('home').onchange = () => call('home', state.fixed);
$('fixed').onchange = () => call('home', $('fixed').checked);
$('profile-app').onchange = () => call('profileApp', $('profile-app').value);
for (const [id, run] of Object.entries({
  'add-profile': () => call('addProfile'),
  'duplicate-profile': () => call('duplicateProfile'),
  'remove-profile': () => call('removeProfile'),
  'import-profile': () => call('importProfile'),
  'export-profile': () => call('exportProfile'),
})) {
  $(id).onclick = () => {
    $('profile-dialog').close();
    run();
  };
}

for (const [id, name] of [['title-size', 'size'], ['title-align', 'align'], ['title-color', 'color'], ['key-bg', 'bg']]) {
  $(id).onchange = () => restyle({ [name]: $(id).value });
}

document.addEventListener('keydown', (event) => {
  if (event.target.matches('input:not([type="range"], [type="checkbox"]), textarea, select') || document.querySelector('dialog[open], :popover-open[role="menu"]')) return;
  const key = event.key.toLowerCase();
  if (event.key === 'Escape') {
    if (document.body.classList.contains('library-open')) openLibrary(false);
    else select(null);
  } else if (event.ctrlKey && key === 'z') undo();
  else if (event.ctrlKey && key === 'f') {
    openLibrary(true);
    $('search').select();
  } else if (!selected) return;
  else if (event.ctrlKey && key === 'c') copy(selected);
  else if (event.ctrlKey && key === 'v') paste(selected);
  else if (event.key === 'Delete') clear(selected);
});

// Flechas entre teclas, solo con el foco en el MSD.
$('deck').addEventListener('keydown', (event) => {
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] || [];
  const at = [...cells].find(([, { button }]) => button === event.target);
  if (dx === undefined || !at) return;
  event.preventDefault();
  const [col, row] = at[0].split(',').map(Number);
  const pos = `${col + dx},${row + dy}`;
  if (!cells.has(pos)) return;
  cells.get(pos).button.focus();
  select(pos);
});

const playing = new Set();
function sound({ url, volume, stop, alarm }) {
  if (stop) {
    playing.forEach((audio) => audio.pause());
    return playing.clear();
  }
  if (alarm) {
    const ctx = new AudioContext();
    for (let i = 0; i < 6; i++) {
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.2;
      tone.frequency.value = 880;
      tone.connect(gain).connect(ctx.destination);
      tone.start(ctx.currentTime + i * 0.4);
      tone.stop(ctx.currentTime + i * 0.4 + 0.2);
      if (i === 5) tone.onended = () => ctx.close();
    }
    return;
  }
  const audio = new Audio(url);
  audio.volume = volume;
  audio.onended = () => playing.delete(audio);
  playing.add(audio);
  audio.play().catch(() => {
    if (playing.delete(audio)) notify(t('Ese audio no se puede reproducir.'));
  });
}

for (const [id, action] of [['minimize', 'minimize'], ['maximize', 'maximize'], ['close-window', 'close']]) $(id).onclick = () => call(action);
deck.on('maximized', (maximized) => {
  $('maximize').replaceChildren(icon(maximized ? 'copy' : 'square'));
  $('maximize').title = $('maximize').ariaLabel = maximized ? t('Restaurar') : t('Maximizar');
});

// ---------- Actualizaciones ----------

function renderUpdate({ phase, version, percent }) {
  const pending = phase === 'available';
  $('update-status').textContent = {
    source: t('Esta copia se ejecuta desde el código, así que no se actualiza sola.'),
    checking: t('Buscando…'),
    latest: t('Tienes la última versión.'),
    available: t('Versión {0} disponible. La app se cerrará y se volverá a abrir.', version),
    downloading: t('Descargando la versión {0}: {1} %', version, percent),
    installing: t('Instalando la versión {0}…', version),
    error: t('No se pudo actualizar. Comprueba tu conexión y prueba otra vez.'),
  }[phase] || '';
  $('update').hidden = phase === 'source';
  $('update').disabled = ['checking', 'downloading', 'installing'].includes(phase);
  $('update').className = pending ? 'primary' : '';
  $('update').textContent = pending ? t('Actualizar a la {0}', version) : t('Buscar actualizaciones');
  $('update').onclick = () => call(pending ? 'installUpdate' : 'checkUpdate');
  $('open-settings').classList.toggle('pending', pending);
  $('open-settings').ariaLabel = $('open-settings').title = pending ? t('Ajustes: hay una versión nueva') : t('Ajustes');
}

// ---------- Móvil ----------

function renderRemote() {
  const { on, url, qr, offline, visited } = state.remote;
  $('remote-on').checked = on;
  $('remote-link').hidden = !on;
  if (!on) return;
  $('remote-qr').src = qr;
  $('remote-url').value = url;
  const phones = state.devices.filter((name) => name === t('Móvil')).length;
  $('remote-status').textContent = phones ? `${phones} ${phones === 1 ? t('móvil conectado') : t('móviles conectados')}` : offline ? t('Este PC no está conectado a ninguna red.')
    : visited ? t('Un móvil ha abierto la página, pero no ha entrado. Escanea otra vez el código.') : t('Esperando al móvil…');
}
$('open-remote').onclick = () => {
  $('remote').showModal();
  call('locateRemote');
};
$('remote-on').onchange = () => call('remote', $('remote-on').checked);
$('remote-new').onclick = () => call('newLink');
$('remote-url').onfocus = () => $('remote-url').select();

$('install').onclick = () => call('installPlugin');
$('brightness').oninput = () => {
  $('brightness-value').textContent = `${$('brightness').value}%`;
  call('brightness', Number($('brightness').value));
};
$('search').oninput = filterActions;
$('search').onkeydown = (event) => {
  if (event.key === 'Enter') $('actions').querySelector('details:not([hidden]) .action:not([hidden])')?.click();
  if (event.key !== 'Escape') return;
  if ($('search').value) event.preventDefault(); // la primera vez solo borra la búsqueda
  else openLibrary(false);
  $('search').value = '';
  filterActions();
};
$('toggle-library').onclick = () => openLibrary(!document.body.classList.contains('library-open'));
$('scrim').onclick = () => openLibrary(false);
$('undo').onclick = undo;
$('close-editor').onclick = () => select(null);
$('preview').onclick = openGallery;
$('close-gallery').onclick = () => $('gallery').close();
$('no-icon').onclick = () => restyle({ glyph: 'none' });
$('reset-look').onclick = () => {
  call('edit', selected, { icon: undefined, style: undefined });
  $('gallery').close();
};
$('title').oninput = () => call('edit', selected, { title: $('title').value || undefined });
$('clear').onclick = () => clear(selected);
$('test').onclick = () => test(selected);
$('pick-icon').onclick = () => $('icon-file').click();
function drawCover(ctx, source, width, height, top) {
  const scale = Math.max(SIZE / width, SIZE / height);
  const [w, h] = [width * scale, height * scale];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, SIZE, SIZE);
  ctx.clip();
  ctx.drawImage(source, (SIZE - w) / 2, top + (SIZE - h) / 2, w, h);
  ctx.restore();
}

// Una imagen animada se guarda como tira vertical de fotogramas ya recortados: pesa mucho menos que el GIF.
// Devuelve null si la imagen no se mueve.
const MAX_FRAMES = 40;
async function toStrip(file) {
  if (!await ImageDecoder.isTypeSupported(file.type)) return null;
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  await Promise.all([decoder.tracks.ready, decoder.completed]);
  const total = decoder.tracks.selectedTrack.frameCount;
  if (total < 2) return null;
  const step = Math.max(1, total / MAX_FRAMES);
  const count = Math.min(total, MAX_FRAMES);
  const canvas = el('canvas', { width: SIZE, height: SIZE * count });
  const ctx = canvas.getContext('2d');
  const frames = Array(count).fill(0);
  for (let i = 0; i < total; i++) {
    const slot = Math.min(count - 1, Math.floor(i / step));
    const { image } = await decoder.decode({ frameIndex: i });
    if (!frames[slot]) drawCover(ctx, image, image.displayWidth, image.displayHeight, slot * SIZE);
    frames[slot] += Math.max(20, (image.duration || 100000) / 1000); // los saltados dejan su tiempo al anterior
    image.close();
  }
  decoder.close();
  return { icon: canvas.toDataURL('image/webp', 0.85), frames };
}

$('icon-file').onchange = async () => {
  const pos = selected;
  const [file] = $('icon-file').files;
  $('gallery').close();
  $('icon-file').value = '';
  if (!file) return;
  const strip = await toStrip(file).catch(() => null);
  if (strip) return call('edit', pos, { ...strip, style: { glyph: undefined } });
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return notify(t('Esa imagen no se puede abrir.'));
  // Se guarda ya recortada al tamaño de la tecla, no la foto entera.
  const canvas = el('canvas', { width: SIZE, height: SIZE });
  drawCover(canvas.getContext('2d'), bitmap, bitmap.width, bitmap.height, 0);
  call('edit', pos, { icon: canvas.toDataURL('image/png'), style: { glyph: undefined } });
};

deck.on('state', render);
deck.on('draw', draw);
deck.on('notify', notify);
deck.on('sound', sound);
deck.on('pressed', pressed);
deck.on('visible', (on) => { onScreen = on; });
deck.on('blank', (on) => { blankScreen = on; });
call('ready');
