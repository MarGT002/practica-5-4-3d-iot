# Gemelo digital 3D · Excavadora IoT

Modelo tridimensional de la excavadora hecho con **three.js**. Se mueve en tiempo real cuando la unidad recibe una orden: si se mueve la real, también se mueve la virtual.

- **Sitio propio:** https://appt1.deguel.site/3d/
- **GitHub Pages:** https://margt002.github.io/practica-5-4-3d-iot/
- **Dentro de CONTROL:** vista MONITOREO, panel «Gemelo 3D»

Autor: **Mario García Terrazas** · Instituto Tecnológico de Pachuca · 2026

## Cómo funciona

Página de **observación** del gemelo digital de la práctica 5.4. Usa el mismo modelo articulado de la excavadora 970 (`assets/models/excavadora_970.glb`) y los mismos módulos que CONTROL; su documentación completa está en el README de CONTROL, rama `practica-5-4-gemelo-digital`, sección «Práctica 5.4».

```
CONTROL / Visión / Sensores / Voz / Demo ──POST──▶ API FastAPI (EC2) ──WSS──▶ ESP8266 (vehículo real)
                                                          └──WSS──▶ esta página ─▶ twin-sync ─▶ twin-motion ─▶ twin-model (three.js)
```

- **Observar WSS (REAL)**, el modo inicial: el modelo se mueve solo con eventos WSS válidos (`movimiento`, `demo_movimiento`, `detener`) de la unidad elegida. Se ignoran duplicados, eventos obsoletos y códigos desconocidos.
- **Simular aquí (DEMO)**: los botones de la pestaña «Simular» mueven solo el modelo de esta página; el WSS deja de moverlo.
- Si se cae el WSS, el modelo se detiene y su pose se marca como **desconocida**. Al reconectar no se reproducen órdenes antiguas.
- **Esta página no envía movimientos:** no tiene ninguna función para hacerlo.

| Comando (código) | En el modelo |
|---|---|
| `AVANZAR` (1) / `RETROCEDER` (2) | Traslación; las orugas y sus ruedas giran |
| `GIRAR_IZQUIERDA` (3) / `GIRAR_DERECHA` (4) | Giro con orugas en sentidos opuestos: `v=(vR+vL)/2`, `ω=(vR−vL)/separación` |
| `SUBIR_BRAZO` (5) / `BAJAR_BRAZO` (6) | Brazo **cíclico** como el del carrito: baja hasta el punto más bajo y vuelve a subir, sin atravesar el suelo |
| `ABRIR_PALA` (7) / `CERRAR_PALA` (8) | Gira **solo la cabina** |
| `DETENER` (9) | Libera todas las salidas |
| `ENCENDER` (10) | Alterna el motor (vibración leve, representación) |
| `LUCES` (11) | Alterna el LED de la jaula |
| `BOCINA` (12) | Ondas de sonido durante 1 s |
| `DEMO` (13) | Rutina interna del carrito, según se observó en el real: avanza ~6.5 cm y regresa, gira a la izquierda y a la derecha, cabina a la izquierda y a la derecha, sube y baja el brazo. Termina en la pose original, sin luces ni bocina. Las duraciones son estimadas (`DEMO_SEQUENCE`). |

## Archivos

```
index.html
assets/
├── css/styles.css, twin.css, ecosistema*.css
├── models/excavadora_970.glb       modelo articulado (363 KB), generado desde el .scad (repo CONTROL, carpeta modelo/)
└── js/
    ├── app.js                      sesión, unidad, WSS, lecturas
    ├── twin/                       twin-config, twin-motion, twin-sync, twin-model, twin-viewer (iguales a CONTROL)
    ├── vendor/three-bundle.min.js  three.js r187 + OrbitControls + GLTFLoader (licencia MIT)
    └── api-client.js, ws-client.js, site-session.js, ui.js, theme*.js, config.js
tests/twin.test.mjs
```

## Uso

1. Inicia sesión. En el sitio propio se usa la misma sesión de CONTROL.
2. Elige la unidad. Es la misma que tengas seleccionada en CONTROL.
3. Mueve el vehículo desde cualquier aplicación (CONTROL, Visión, Sensores o Voz) o lanza una demo: el modelo replica cada orden.
4. Controles de la vista:
   - arrastrar para girar la cámara;
   - rueda o pellizco para el zoom;
   - **Seguir**: la cámara acompaña al vehículo;
   - **Restablecer vista**;
   - **Volver al origen**: solo mueve el modelo y quita la marca de pose desconocida;
   - **Pantalla completa**, cuando el navegador la permite.

## Pruebas

```bash
npm test      # node --test: cinemática (límites, signos, orugas, brazo cíclico, STOP) y sincronización (filtros, duplicados, obsoletos, DEMO aislado, desconexión)
```

Prueba funcional en local contra la API real: se enviaron órdenes por REST desde otra sesión y la página las recibió por WSS y movió el modelo (avance, cabina, brazo, luces, encendido, giro y DETENER). La página no tiene desplazamiento en 1366×768 ni en 390×780.

## Publicación

- **Sitio propio:** se publica en `/3d/` con `bash ~/excavadora-control-frontend/deploy/publicar-sitio.sh` en la EC2.
- **GitHub Pages:** Settings → Pages → Deploy from a branch → `main` / `(root)`.

## Limitaciones

- El vehículo real **no tiene sensores de posición**. El modelo muestra lo que el vehículo recibió, no lo que hizo: si una oruga patina o la batería está baja, el real y el virtual se separan. Con «Volver al origen» se alinean de nuevo a mano.
- Las velocidades del modelo son estimadas (`TWIN_CONFIG.MOTION` en `assets/js/twin/twin-config.js`) y se ajustan midiendo el carrito real; por ejemplo, `BOOM_CYCLE_S` es el tiempo que tarda el brazo en bajar y volver a subir.
- LUCES y ENCENDER alternan su estado. Si la página se abre cuando ya estaban encendidos, el modelo empieza apagado.
- Si se cae el WSS, el modelo se detiene, porque no se sabe qué hace el vehículo real.
