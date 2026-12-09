/**
 * Configuración central (sin secretos). Todo lo ajustable del gemelo digital 3D vive aquí.
 * Las credenciales NUNCA se escriben en el código: el usuario inicia sesión y el token vive en sessionStorage.
 */
const API_HOST = 'appt1.deguel.site';

// Para pruebas locales contra otra API: ?api=http://127.0.0.1:8000 (solo se acepta localhost/127.0.0.1).
const override = (() => {
  try {
    const v = new URLSearchParams(location.search).get('api');
    if (!v) return null;
    const u = new URL(v);
    return ['localhost', '127.0.0.1'].includes(u.hostname) ? u.origin : null;
  } catch { return null; }
})();

export const CONFIG = Object.freeze({
  APP: 'Gemelo 3D · Excavadora IoT',
  AUTHOR: 'Mario García Terrazas',

  API_BASE_URL: override ?? `https://${API_HOST}`,
  WS_BASE_URL: override ? override.replace(/^http/, 'ws') : `wss://${API_HOST}`,
  SWAGGER_URL: `https://${API_HOST}/docs`,

  // Contratos reales del backend (los mismos 21 endpoints de la práctica 4). No se inventan rutas.
  ENDPOINTS: Object.freeze({
    HEALTH: '/health',
    HEALTH_DB: '/health/db',
    LOGIN: '/auth/login',
    LOGOUT: '/auth/logout',
    ME: '/auth/me',
    RESERVA: '/invitado/reserva',
    UNIDADES_ADMIN: '/admin/unidades',
    MIS_VEHICULOS: '/mis-vehiculos',
    VEHICULO: '/vehiculos/{id}',
    COMANDOS: '/vehiculos/{id}/comandos',
    WS_VEHICULO: '/ws/vehiculos/{id}'                   // ?token=… ; eventos JSON con "tipo"
  }),

  ORIGEN: 'WEB_3D',              // esta página solo observa: nunca envía movimientos
  TOKEN_KEY: 'iot54.sesion',
  TIMEOUT_MS: 6000,
  HEALTH_INTERVAL_MS: 20000,
  EVENT_WAIT_MS: 3000,


  WS: Object.freeze({ BACKOFF_MS: [1000, 2000, 4000, 8000, 16000], MAX_ATTEMPTS: 5 }),

  /**
   * Comportamiento del gemelo. Replica el firmware (excavadora_completo.ino): cada orden enciende su salida
   * durante duracion_ms (1000 ms si el evento no la trae) o hasta DETENER; varias salidas pueden estar activas a la vez.
   * Las velocidades son aproximadas (no hay sensores en el vehículo real): solo sirven para visualizar.
   */
  TWIN: Object.freeze({
    DEFAULT_MS: 1000,
    DEFAULT_MS_BY: Object.freeze({ ENCENDER: 1000, DEMO: 1500 }),
    SPEED: 0.6,                  // unidades de escena por segundo (avance/retroceso)
    TURN_DEG_S: 45,              // giro de orugas
    CABIN_DEG_S: 60,             // giro de cabina
    BOOM_CYCLE_S: 4,             // brazo cíclico: segundos para bajar y volver a subir (ajustable midiendo el carrito)
    BOOM_MIN_DEG: -8,            // punto más bajo: el cucharón queda justo sobre el suelo
    BOOM_MAX_DEG: 45,            // punto más alto
    ARENA: 6,                    // el vehículo no sale de un cuadrado de ±6 unidades
    HORN_MS: 1000
  }),

  // Códigos del catálogo -> nombre (el firmware decide por "codigo"; el nombre es respaldo)
  CODES: Object.freeze({
    1: 'AVANZAR', 2: 'RETROCEDER', 3: 'GIRAR_IZQUIERDA', 4: 'GIRAR_DERECHA', 5: 'SUBIR_BRAZO', 6: 'BAJAR_BRAZO',
    7: 'ABRIR_PALA', 8: 'CERRAR_PALA', 9: 'DETENER', 10: 'ENCENDER', 11: 'LUCES', 12: 'BOCINA', 13: 'DEMO'
  }),
  LABELS: Object.freeze({
    AVANZAR: 'Avanzar', RETROCEDER: 'Retroceder', GIRAR_IZQUIERDA: 'Girar a la izquierda', GIRAR_DERECHA: 'Girar a la derecha',
    SUBIR_BRAZO: 'Subir brazo', BAJAR_BRAZO: 'Bajar brazo', ABRIR_PALA: 'Cabina izquierda', CERRAR_PALA: 'Cabina derecha',
    DETENER: 'Detener', ENCENDER: 'Encender / apagar', LUCES: 'Luces', BOCINA: 'Bocina', DEMO: 'Demo'
  })
});

export const route = (key, params = {}) =>
  CONFIG.ENDPOINTS[key].replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(String(params[k])));
