import { CONFIG } from './config.js';
import { ApiClient } from './api-client.js';
import { WsClient } from './ws-client.js';
import { TwinEngine } from './twin-engine.js';
import * as ui from './ui.js';
import { initTheme } from './theme.js';
import { integrated, goLogin, pickUnit, savePreferredUnit, onSharedLogout } from './site-session.js';

/**
 * Gemelo digital: WSS de la unidad → TwinEngine (estado) → ExcavatorView (three.js).
 * Esta página SOLO observa: no envía movimientos. Lo que se ve es lo que la API publicó por WSS,
 * venga de CONTROL, Visión, Sensores, Voz o una demo.
 */
const $ = (id) => document.getElementById(id);
const L = CONFIG.LABELS;
const MODEL = {
  AVANZAR: 'Avanza el vehículo', RETROCEDER: 'Retrocede el vehículo', GIRAR_IZQUIERDA: 'Gira todo el vehículo (orugas)',
  GIRAR_DERECHA: 'Gira todo el vehículo (orugas)', SUBIR_BRAZO: 'Sube el brazo', BAJAR_BRAZO: 'Baja el brazo',
  ABRIR_PALA: 'Gira solo la cabina a la izquierda', CERRAR_PALA: 'Gira solo la cabina a la derecha',
  DETENER: 'Libera todas las salidas', ENCENDER: 'Alterna baliza y humo del escape', LUCES: 'Alterna los faros',
  BOCINA: 'Ondas de sonido', DEMO: 'Balanceo de cabina y brazo (representación)'
};

const api = new ApiClient();
const twin = new TwinEngine(CONFIG.TWIN, CONFIG.CODES);
const ws = new WsClient({ onStatus: onWsStatus, onMessage: onWsMessage, onLog: (l, m) => ui.log(l === 'info' ? 'ws' : l, m) });
let view = null;
let unit = null;
let events = 0;
let lastUi = 0;

api.onExpired = () => { ws.disconnect(); if (integrated) { goLogin(); return; } showLogin('Tu sesión expiró. Inicia sesión de nuevo.'); };
onSharedLogout(() => { ws.disconnect(); goLogin(); });

// ---------------------------------------------------------------- arranque
initTheme();
ui.initTabs();
ui.initUserMenu();
renderLegend();
renderSim();
bindUi();
ui.log('info', `Gemelo 3D listo. API: ${CONFIG.API_BASE_URL}. Esta página solo observa (no envía movimientos).`);
await initView();
requestAnimationFrame(frame);
checkHealth();
setInterval(checkHealth, CONFIG.HEALTH_INTERVAL_MS);
if (integrated) {
  if (!api.loggedIn) goLogin();
  else api.me().then(afterLogin, (e) => { if (e.status !== 401) ui.log('error', `No se pudo validar la sesión: ${e.message}`); });
} else if (api.loggedIn) afterLogin(); else showLogin();

async function initView() {
  try {
    const { ExcavatorView } = await import('./excavator-3d.js');
    if (!ExcavatorView.supported()) throw new Error('WebGL no disponible');
    view = new ExcavatorView($('scene'));
  } catch (e) {
    $('scene-fallback').hidden = false;
    ui.log('error', `No se pudo iniciar el modelo 3D: ${e.message}`);
  }
}

// ---------------------------------------------------------------- bucle
function frame(now) {
  const s = twin.step(now);
  view?.render(s, now);
  if (now - lastUi > 150) { lastUi = now; paintReadouts(s); }
  requestAnimationFrame(frame);
}

const d = (r) => `${Math.round((r * 180) / Math.PI)}°`;
function paintReadouts(s) {
  ui.readout('ro-pos', `x ${s.x.toFixed(2)} · z ${s.z.toFixed(2)} · ${d(s.heading)}`);
  ui.readout('ro-arm', `cabina ${d(s.cabin)} · brazo ${d(s.boom)}`);
  ui.readout('ro-fx', `luces ${s.lights ? 'ON' : 'off'} · motor ${s.power ? 'ON' : 'off'}`, s.lights || s.power ? 'ok' : '');
  const fx = [s.horn && 'Bocina', s.demo && 'Demo'].filter(Boolean);
  ui.readout('ro-active', s.active.length || fx.length ? [...s.active.map((n) => L[n] ?? n), ...fx].join(' + ') : 'ninguna', s.active.length ? 'ok' : '');
  const hud = $('hud');
  const want = [...s.active.map((n) => [L[n] ?? n, 'move']), ...fx.map((n) => [n, 'fx'])];
  if (hud.dataset.sig !== want.join()) {
    hud.dataset.sig = want.join();
    hud.replaceChildren(...want.map(([t, k]) => ui.el('li', { dataset: { k } }, t)));
    document.querySelectorAll('#legend tbody tr').forEach((tr) => tr.classList.toggle('is-live', s.active.includes(tr.dataset.cmd)));
  }
  const badge = $('twin-badge');
  const st = ws.status !== 'ONLINE' ? 'OFF' : s.active.length ? 'MOVING' : 'LIVE';
  if (badge.dataset.state !== st) {
    badge.dataset.state = st;
    badge.textContent = { OFF: unit ? 'Sin WSS' : 'En espera', MOVING: 'En movimiento', LIVE: 'En vivo' }[st];
  }
}

// ---------------------------------------------------------------- WSS
function onWsStatus(status, prev, reason) {
  const map = { ONLINE: ['ok', 'En línea'], CONNECTING: ['wait', 'Conectando'], RETRY: ['wait', 'Reintentando'], FAILED: ['bad', 'Falló'], OFFLINE: ['off', 'Desconectado'] };
  const [s, txt] = map[status] ?? ['off', status];
  ui.chip('chip-ws', s, txt, reason || undefined);
  if (reason) ui.log(status === 'FAILED' ? 'error' : 'warn', reason);
  if (status !== 'ONLINE' && twin.state.active.length) { twin.stopAll(); ui.log('warn', 'WSS caído: el modelo se detiene (no se sabe qué hace el vehículo real)'); }
}

function onWsMessage(m) {
  const hora = typeof m.timestamp === 'string' ? new Date(m.timestamp).toLocaleTimeString('es-MX', { hour12: false }) : '';
  switch (m.tipo) {
    case 'estado':
      setEsp(m.dispositivo_en_linea);
      ui.readout('ro-ws', `estado · último ${m.comando ?? '—'}`, '', `${hora} · estado inicial (no se reproduce)`);
      break;
    case 'dispositivo':
      setEsp(m.conectado);
      ui.log('ws', `WSS dispositivo · ESP ${m.conectado ? 'conectado' : 'desconectado'}`);
      break;
    case 'movimiento':
    case 'demo_movimiento':
    case 'detener': {
      const name = twin.apply(m, performance.now());
      events++;
      ui.chip('chip-events', 'ok', String(events));
      const src = m.tipo === 'demo_movimiento' ? `demo #${m.id_demo} paso ${m.orden}` : m.origen ? `origen ${m.origen}` : 'seguridad';
      ui.readout('ro-ws', `${m.tipo} · ${m.comando ?? name} (${m.codigo ?? '—'})`, name ? 'ok' : 'bad', `${hora} · ${src}`);
      ui.log('ws', `WSS ${m.tipo} ${m.comando ?? ''} código ${m.codigo ?? '—'} · ${src}${m.duracion_ms ? ` · ${m.duracion_ms} ms` : ''}${name ? '' : ' (ignorado: comando desconocido)'}`);
      break;
    }
    case 'demo_inicio': ui.log('ws', `Demo «${m.nombre}» iniciada (${m.total_movimientos} pasos)`); break;
    case 'demo_fin': ui.log('ws', 'Demo terminada'); break;
    case 'demo_cancelada': twin.stopAll(); ui.log('warn', 'Demo cancelada'); break;
    case 'acceso_revocado':
    case 'reserva_fin':
      twin.stopAll();
      ui.log('warn', `Acceso terminado por el backend (${m.tipo})`);
      ws.disconnect();
      break;
    default:
      ui.log('ws', `WSS ${m.tipo}`);
  }
}

function setEsp(online) {
  if (typeof online !== 'boolean') return;
  ui.chip('chip-esp', online ? 'ok' : 'off', online ? 'En línea' : 'Desconectado',
    online ? 'El microcontrolador está conectado: el modelo replica las mismas órdenes que recibe' : 'Sin hardware: el modelo replica las órdenes publicadas');
}

// ---------------------------------------------------------------- salud
async function checkHealth() {
  let ok = false;
  try { await api.health(); ok = true; ui.chip('chip-api', 'ok', 'En línea'); } catch (e) { ui.chip('chip-api', 'bad', 'Caída', e.message); }
  try { await api.healthDb(); ui.chip('chip-rds', 'ok', 'Disponible'); } catch (e) {
    if (e.status === 404) ui.chip('chip-rds', 'off', 'Sin verificar');
    else ui.chip('chip-rds', ok ? 'bad' : 'off', ok ? 'No disponible' : 'Sin verificar', e.message);
  }
}

// ---------------------------------------------------------------- sesión y unidad
function showLogin(msg) {
  $('login-form').hidden = false;
  $('session-box').hidden = true;
  unit = null;
  if (msg) { $('login-error').textContent = msg; $('login-error').hidden = false; }
  ui.chip('chip-ws', 'off', 'Desconectado');
}

async function login(e) {
  e.preventDefault();
  const user = $('login-user').value.trim();
  const pass = $('login-pass').value;
  $('login-error').hidden = true;
  if (!user || !pass) { $('login-error').textContent = 'Escribe usuario y contraseña.'; $('login-error').hidden = false; return; }
  $('login-submit').disabled = true;
  try {
    await api.login(user, pass);
    $('login-pass').value = '';
    ui.log('ok', `Sesión iniciada como ${api.user.nombre} (${api.user.tipo})`);
    await afterLogin();
  } catch (err) {
    $('login-error').textContent = err.status === 401 ? 'Usuario o contraseña incorrectos.' : err.message;
    $('login-error').hidden = false;
  } finally {
    $('login-submit').disabled = false;
  }
}

async function afterLogin() {
  $('login-form').hidden = true;
  $('session-box').hidden = false;
  ui.setUser(api.user);
  try {
    let list;
    if (api.user?.tipo === 'INVITADO') {
      if (!integrated) { showLogin('Usa una cuenta de Administrador o Usuario.'); return; }
      let r = null;
      try { r = await api.reserva(); } catch (e) { if (e.status !== 404) throw e; }
      if (!r?.id) { ui.setText('unit-note', 'No tienes una unidad reservada.'); $('unit-note').dataset.s = 'bad'; return; }
      list = [{ id: r.id, codigo: 'Exhibición', nombre: 'Unidad reservada', modelo: '', estado: 'EXHIBICION', dispositivo: false }];
    } else {
      list = await api.unidades();
    }
    const sel = $('unit-select');
    sel.replaceChildren(...list.map((u) => ui.el('option', { value: u.id },
      `${u.dispositivo ? '● ' : ''}${u.codigo} · ${u.modelo || u.nombre}${u.estado ? ` · ${u.estado}` : ''}`)));
    sel.disabled = list.length < 2;
    if (!list.length) { ui.setText('unit-note', 'Esta cuenta no tiene unidades.'); return; }
    const pick = pickUnit(list);
    sel.value = String(pick.id);
    await selectUnit(pick.id);
  } catch (err) {
    ui.log('error', `No se pudieron cargar las unidades: ${err.message}`);
  }
}

async function selectUnit(id) {
  ws.disconnect();
  twin.reset();
  view?.clearTrail();
  view?.resetCamera();
  events = 0;
  ui.chip('chip-events', 'off', '0');
  try {
    const v = await api.vehiculo(id);
    unit = { id: v.id, codigo: v.codigo, nombre: v.nombre };
    savePreferredUnit(v.id);
    ui.chip('chip-unit', 'ok', v.codigo || `#${v.id}`, v.nombre);
    setEsp(v.dispositivo);
    ui.setText('unit-note', 'Observando: cualquier orden a esta unidad se verá aquí');
    $('unit-note').dataset.s = 'ok';
    ui.log('info', `Observando la unidad ${v.id} ${v.codigo} (${v.nombre})`);
    ws.connect(v.id, api.token);
  } catch (err) {
    ui.setText('unit-note', err.message);
    $('unit-note').dataset.s = 'bad';
    ui.log('error', `Unidad ${id}: ${err.message}`);
  }
}

async function logout() {
  ws.disconnect();
  await api.logout();
  ui.log('info', 'Sesión cerrada');
  if (integrated) { goLogin(); return; }
  showLogin();
}

// ---------------------------------------------------------------- interfaz
function renderLegend() {
  const rows = Object.values(CONFIG.CODES).map((n) =>
    ui.el('tr', { dataset: { cmd: n } }, ui.el('td', {}, ui.el('code', {}, n), L[n] !== n ? ui.el('small', {}, L[n]) : null), ui.el('td', {}, MODEL[n])));
  $('legend').tBodies[0].replaceChildren(...rows);
}

function renderSim() {
  const ICON = { AVANZAR: 'arrow-up', RETROCEDER: 'arrow-down', GIRAR_IZQUIERDA: 'arrow-left', GIRAR_DERECHA: 'arrow-right',
    SUBIR_BRAZO: 'chevron-double-up', BAJAR_BRAZO: 'chevron-double-down', ABRIR_PALA: 'arrow-counterclockwise', CERRAR_PALA: 'arrow-clockwise',
    LUCES: 'lightbulb', BOCINA: 'megaphone', ENCENDER: 'power', DEMO: 'play-circle' };
  const btns = Object.entries(CONFIG.CODES).filter(([, n]) => n !== 'DETENER').map(([code, n]) =>
    ui.el('button', { type: 'button', class: 'btn-aux', dataset: { code } }, ui.el('i', { class: `bi bi-${ICON[n]}`, 'aria-hidden': 'true' }), ui.el('span', {}, L[n])));
  btns.push(ui.el('button', { type: 'button', class: 'btn-aux sim-stop', dataset: { code: '9' } }, ui.el('i', { class: 'bi bi-stop-circle', 'aria-hidden': 'true' }), ui.el('span', {}, 'Detener')));
  $('sim-grid').replaceChildren(...btns);
}

function bindUi() {
  $('btn-follow').addEventListener('click', (e) => {
    const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
    e.currentTarget.setAttribute('aria-pressed', String(on));
    if (view) view.follow = on;
  });
  $('btn-center').addEventListener('click', () => view?.resetCamera());
  $('btn-reset').addEventListener('click', () => { twin.reset(); view?.clearTrail(); view?.resetCamera(); ui.log('info', 'Modelo devuelto al origen (el vehículo real no cambia)'); });
  $('btn-trail').addEventListener('click', () => view?.clearTrail());
  $('btn-log-clear').addEventListener('click', ui.clearLog);
  $('login-form').addEventListener('submit', login);
  $('btn-logout').addEventListener('click', logout);
  $('unit-select').addEventListener('change', (e) => selectUnit(Number(e.target.value)));
  $('sim-grid').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-code]');
    if (!b) return;
    const codigo = Number(b.dataset.code);
    twin.apply({ tipo: 'movimiento', codigo, comando: CONFIG.CODES[codigo] }, performance.now());
    ui.log('sim', `SIMULADO (solo en esta página) ${CONFIG.CODES[codigo]}`);
  });
}
