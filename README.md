# Gemelo digital 3D · Excavadora IoT

Modelo tridimensional de la excavadora hecho con **three.js**. Se mueve en tiempo real cuando la unidad recibe una orden: si se mueve la real, también se mueve la virtual.

- **Sitio propio:** https://appt1.deguel.site/3d/
- **GitHub Pages:** https://margt002.github.io/practica-5-4-3d-iot/
- **Dentro de CONTROL:** vista MONITOREO, panel «Gemelo 3D»

Autor: **Mario García Terrazas** · Instituto Tecnológico de Pachuca · 2026

## Cómo funciona

```
CONTROL / Visión / Sensores / Voz / Demo ──POST──▶ API FastAPI (EC2) ──WSS──▶ ESP8266 (vehículo real)
                                                          │
                                                          └──WSS──▶ esta página ─▶ TwinEngine ─▶ ExcavatorView (three.js)
```

La página se suscribe al mismo canal WSS de la unidad (`/ws/vehiculos/{id}`) que usa CONTROL. Aplica los eventos `movimiento`, `demo_movimiento` y `detener` igual que el firmware (`excavadora_completo.ino`):

- Cada orden activa su salida durante `duracion_ms`. Si el evento no la trae, dura 1000 ms (ENCENDER 1000 ms, DEMO 1500 ms).
- Repetir la orden reinicia su tiempo, y varias salidas pueden estar activas a la vez (por ejemplo, avanzar y subir el brazo).
- **DETENER** libera todo al instante.
- El comando se identifica primero por **código** (como el firmware) y después por nombre.

**Esta página solo observa:** no tiene ninguna función para enviar movimientos. La pestaña «Simular» mueve únicamente el modelo de esta página, sin llamar a la API.

| Comando (código) | En el modelo |
|---|---|
| `AVANZAR` (1) / `RETROCEDER` (2) | Traslada el vehículo hacia adelante o atrás; los rodillos giran |
| `GIRAR_IZQUIERDA` (3) / `GIRAR_DERECHA` (4) | Gira todo el vehículo (orugas en sentidos opuestos) |
| `SUBIR_BRAZO` (5) / `BAJAR_BRAZO` (6) | El brazo es **cíclico**, como el del carrito: si se mantiene BAJAR, baja hasta el punto más bajo (el cucharón queda sobre el suelo) y vuelve a subir, sin fin; SUBIR recorre el ciclo al revés. Un ciclo dura 4 s (`BOOM_CYCLE_S`) |
| `ABRIR_PALA` (7) / `CERRAR_PALA` (8) | Gira **solo la cabina** a la izquierda o a la derecha (así está cableado el carrito) |
| `DETENER` (9) | Libera todas las salidas |
| `ENCENDER` (10) | Alterna la baliza naranja y el humo del escape |
| `LUCES` (11) | Alterna los faros (luz sobre el piso) |
| `BOCINA` (12) | Ondas de sonido durante 1 s |
| `DEMO` (13) | Balanceo de cabina y brazo durante 4 s; es una **representación**, porque la demo es interna del carrito |

## Archivos

```
index.html
assets/
├── css/styles.css                  disposición propia (+ ecosistema*.css = estilo de CONTROL)
├── img/favicon.svg
├── vendor/three-bundle.min.js      three.js r187 (solo las clases usadas + OrbitControls), licencia MIT
└── js/
    ├── app.js                      sesión, unidad, WSS, lecturas, bucle de animación
    ├── twin-engine.js              eventos WSS → estado del modelo (sin DOM ni three.js; con pruebas)
    ├── excavator-3d.js             escena three.js y modelo procedural (orugas, cabina, brazo, balancín, cucharón)
    ├── config.js                   rutas, velocidades del modelo, códigos
    └── api-client.js, ws-client.js, site-session.js, ui.js, theme*.js
tests/twin-engine.test.mjs
```

- `twin-engine.js` y `excavator-3d.js` son los mismos archivos que usa CONTROL (`assets/js/twin/`).
- three.js está empaquetado localmente con esbuild y no se carga de un CDN: así funciona con la política CSP `script-src 'self'`.
- El modelo se construye con primitivas, sin descargar archivos 3D.

## Uso

1. Inicia sesión. En el sitio propio se usa la misma sesión de CONTROL.
2. Elige la unidad. Es la misma que tengas seleccionada en CONTROL.
3. Mueve el vehículo desde cualquier aplicación (CONTROL, Visión, Sensores o Voz) o lanza una demo: el modelo replica cada orden.
4. Controles de la vista:
   - arrastrar para girar la cámara;
   - rueda o pellizco para el zoom;
   - **Seguir**: la cámara acompaña al vehículo;
   - **Centrar cámara**;
   - **Volver al origen**: solo mueve el modelo;
   - **Borrar rastro**.

## Pruebas

```bash
npm test      # node --test: duración de pulsos, prioridad del código, DETENER, duracion_ms de demo, brazo cíclico, luces/encendido/bocina
```

Prueba funcional en local contra la API real: se enviaron órdenes por REST desde otra sesión y la página las recibió por WSS y movió el modelo (avance, cabina, brazo, luces, encendido, giro y DETENER). La página no tiene desplazamiento en 1366×768 ni en 390×780.

## Publicación

- **Sitio propio:** se publica en `/3d/` con `bash ~/excavadora-control-frontend/deploy/publicar-sitio.sh` en la EC2.
- **GitHub Pages:** Settings → Pages → Deploy from a branch → `main` / `(root)`.

## Limitaciones

- El vehículo real **no tiene sensores de posición**. El modelo muestra lo que el vehículo recibió, no lo que hizo: si una oruga patina o la batería está baja, el real y el virtual se separan. Con «Volver al origen» se alinean de nuevo a mano.
- Las velocidades del modelo son aproximadas (`CONFIG.TWIN`) y se ajustan midiendo el carrito real; por ejemplo, `BOOM_CYCLE_S` es el tiempo que tarda el brazo en bajar y volver a subir.
- LUCES y ENCENDER alternan su estado. Si la página se abre cuando ya estaban encendidos, el modelo empieza apagado.
- Si se cae el WSS, el modelo se detiene, porque no se sabe qué hace el vehículo real.
