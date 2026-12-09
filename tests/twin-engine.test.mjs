import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TwinEngine } from '../assets/js/twin-engine.js';

const CFG = { DEFAULT_MS: 1000, DEFAULT_MS_BY: { ENCENDER: 1000, DEMO: 1500 }, SPEED: 1, TURN_DEG_S: 90, CABIN_DEG_S: 90, BOOM_CYCLE_S: 4,
  BOOM_MIN_DEG: -8, BOOM_MAX_DEG: 45, ARENA: 6, HORN_MS: 1000 };
const CODES = { 1: 'AVANZAR', 2: 'RETROCEDER', 3: 'GIRAR_IZQUIERDA', 4: 'GIRAR_DERECHA', 5: 'SUBIR_BRAZO', 6: 'BAJAR_BRAZO',
  7: 'ABRIR_PALA', 8: 'CERRAR_PALA', 9: 'DETENER', 10: 'ENCENDER', 11: 'LUCES', 12: 'BOCINA', 13: 'DEMO' };
const mk = () => { const t = new TwinEngine(CFG, CODES); t.step(0); return t; };
const run = (t, from, to) => { for (let ms = from; ms <= to; ms += 20) t.step(ms); };

test('AVANZAR mueve hacia +z durante 1 s y se detiene solo (como el firmware)', () => {
  const t = mk();
  t.apply({ tipo: 'movimiento', comando: 'AVANZAR', codigo: 1 }, 0);
  run(t, 20, 2000);
  assert.ok(Math.abs(t.state.z - 1) < 0.05, `z=${t.state.z}`);
  assert.equal(t.state.active.length, 0);
});

test('el código manda sobre el nombre (7 = cabina, aunque se llame ABRIR_PALA)', () => {
  const t = mk();
  assert.equal(t.apply({ tipo: 'movimiento', comando: 'X', codigo: 7 }, 0), 'ABRIR_PALA');
  run(t, 20, 500);
  assert.ok(t.state.cabin > 0.6 && t.state.heading === 0);
});

test('DETENER libera todas las salidas al instante', () => {
  const t = mk();
  t.apply({ tipo: 'movimiento', codigo: 1 }, 0);
  t.apply({ tipo: 'movimiento', codigo: 5 }, 0);
  run(t, 20, 200);
  assert.deepEqual(t.state.active.sort(), ['AVANZAR', 'SUBIR_BRAZO']);
  t.apply({ tipo: 'detener', codigo: 9 }, 200);
  const z = t.state.z;
  run(t, 220, 800);
  assert.equal(t.state.z, z);
  assert.equal(t.state.active.length, 0);
});

test('demo_movimiento respeta duracion_ms', () => {
  const t = mk();
  t.apply({ tipo: 'demo_movimiento', comando: 'GIRAR_DERECHA', codigo: 4, duracion_ms: 500 }, 0);
  run(t, 20, 1500);
  assert.ok(Math.abs(t.state.heading + Math.PI / 4) < 0.05, `heading=${t.state.heading}`);
});

test('repetir la orden reinicia su tiempo', () => {
  const t = mk();
  t.apply({ tipo: 'movimiento', codigo: 2 }, 0);
  run(t, 20, 800);
  t.apply({ tipo: 'movimiento', codigo: 2 }, 800);
  run(t, 820, 3000);
  assert.ok(Math.abs(t.state.z + 1.8) < 0.05, `z=${t.state.z}`);
});

test('el brazo es cíclico: mantener BAJAR baja, llega al mínimo y vuelve a subir', () => {
  const t = mk();
  const D = Math.PI / 180;
  t.apply({ tipo: 'movimiento', codigo: 6, duracion_ms: 4000 }, 0);
  const seen = [];
  for (let ms = 20; ms <= 4000; ms += 20) { t.step(ms); seen.push(t.state.boom / D); }
  assert.ok(seen[5] < 10, 'primero baja');
  const min = Math.min(...seen);
  const max = Math.max(...seen);
  assert.ok(Math.abs(min + 8) < 0.5, `mínimo ${min}`);
  assert.ok(Math.abs(max - 45) < 0.5, `máximo ${max}`);
  assert.ok(seen.indexOf(min) < seen.indexOf(max), 'después del mínimo sube hasta el máximo');
  assert.ok(Math.abs(seen.at(-1) - 10) < 1, `al completar el ciclo vuelve a 10° (${seen.at(-1)})`);
});

test('SUBIR recorre el ciclo en sentido contrario (primero sube)', () => {
  const t = mk();
  t.apply({ tipo: 'movimiento', codigo: 5, duracion_ms: 300 }, 0);
  run(t, 20, 400);
  assert.ok(t.state.boom > (10 * Math.PI) / 180);
});

test('luces y encendido alternan; bocina es temporal; eventos ajenos se ignoran', () => {
  const t = mk();
  t.apply({ tipo: 'movimiento', codigo: 11 }, 0);
  t.apply({ tipo: 'movimiento', codigo: 10 }, 0);
  t.apply({ tipo: 'movimiento', codigo: 12 }, 0);
  t.step(100);
  assert.equal(t.state.lights, true);
  assert.equal(t.state.power, true);
  assert.equal(t.state.horn, true);
  t.step(1200);
  assert.equal(t.state.horn, false);
  t.apply({ tipo: 'movimiento', codigo: 11 }, 1200);
  assert.equal(t.state.lights, false);
  assert.equal(t.apply({ tipo: 'estado', comando: 'AVANZAR' }, 0), null);
  assert.equal(t.apply({ tipo: 'movimiento', comando: 'VOLAR' }, 0), null);
});

test('no sale de la arena', () => {
  const t = mk();
  t.apply({ tipo: 'movimiento', codigo: 1, duracion_ms: 60000 }, 0);
  run(t, 20, 20000);
  assert.equal(t.state.z, 6);
});
