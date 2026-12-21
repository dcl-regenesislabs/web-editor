# Qué retrasa la entrega de los scripts de un juego

19 de diciembre de 2026 · Base local `0469684c` · Claude Opus 5.5

**En ambos juegos el agente esperó por el archivo que implementaba la interfaz.**
Ese escritor obtuvo lugar de inmediato. Los dos pedidos especificaban dos archivos
y excluían arte nuevo. Los juegos con muchos modelos en paralelo pueden tener otra distribución.

| Medida | Juego de precisión | Juego de memoria |
|---|---:|---:|
| Pedido hasta el final del turno | 148,49 s | 305,10 s, con límite |
| Pedido hasta el primer build limpio | 41,93 s | 71,75 s |
| Pedido hasta el inicio de los scripts | 12,37 s | 14,66 s |
| Duración del lote de dos scripts | 24,27 s | 28,26 s |
| Espera para adjuntar el script | 22,66 s | 26,67 s |
| Diferencia entre ambas entregas | 18,28 s | 21,94 s |
| Espera por lugar del último escritor | 0 ms | 0 ms |
| Tiempo del último escritor | 24,25 s | 28,25 s |
| Builds limpios | 2 | 4 |
| Revisiones móviles hasta aprobar | 2 | 4 |
| Validaciones pendientes al cierre | 0 | 1 |
| Costo estimado del turno | USD 0,6058 | USD 0,5527 |

La diferencia entre entregas, el tiempo de escritura y el de espera del agente se
solapan. Sumarlos inflaría la oportunidad. El indicador `lastSlotMs` corresponde
al último archivo entregado. La escritura incluye la ida y vuelta al proveedor.

## Comprobaciones

- En el primero se vio la barra, la franja de acierto y el botón. El juego respondió
  a la pulsación con MISS. El asistente corrigió C1 y aprobó la segunda revisión móvil.
- En el segundo se vio la transición de START al turno del jugador. Se detectaron L2
  y U1 y luego L4 en dos intentos. La cuarta revisión aprobó. El límite del turno
  impidió ejecutar el último Stop pedido por el modelo. La limpieza del entorno se
  hizo aparte. El servicio registró `completed` con `limit: time`. Se clasifica como incompleto.
- Ninguna prueba jugó todas las rondas hasta ganar. Coincidieron con otros editores
  locales abiertos durante el diagnóstico de segundo plano. Cambió el foco de las
  ventanas. Los tiempos totales describen cada ejecución individual.

## Decisión

Mantener el límite de concurrencia. El siguiente ensayo consistiría en separar
la vista de la clase que controla el juego cuando el módulo de interfaz concentra
el trabajo. La coordinación y las correcciones pueden consumir la ventaja. Comparar
el turno completo con el [criterio de cuatro pares](assistant-candidates-2026-12-19.md#2-adelantar-la-entrega-de-los-scripts-del-juego).
Estos dos turnos de diagnóstico quedan fuera de esa comparación.

## Reproducción

Un invitado y una escena Blank por pedido. Se usaron `createConnection` y
`createPiFactory` locales con el editor en Chrome de trabajo y WebGPU NVIDIA Lovelace.
Se activaron `DCL_SCENE_KIT`, `DCL_MODEL_STUDIO`, `DCL_FAST_MODELS`,
`DCL_FAST_COORDINATOR` y `DCL_PAIR_LAYOUT_STOP`. Se desactivaron la grilla,
la vista preliminar, el calentamiento de caché y la revisión automática de código.
Los contadores están en [la guía de medición](../ASSISTANT-MEASUREMENTS.md#generación-de-scripts-en-paralelo).
Los pedidos corresponden a `modules-timer/a` y `modules-sequence/a`.

> Build a small playable single-player timing game inside this blank scene. Use a screen UI with one target moving left and right on a bar, a highlighted scoring band, and a TAP button. A hit scores one point and speeds up the target. A miss resets the score. Win at five points and offer a restart. No custom models, environment edits, sounds or new assets. Keep it local to the client. Use plan_game with modules, starting two new script files together via the background writers, one for the pure game rules and one for the attached entry class with the HUD. Attach the game to a new entity. Build and verify the running HUD and an interaction and mobile layout. Do not publish. Summarize in one sentence.

> Build a small playable single-player memory game inside this blank scene. Use a screen UI with three colored pads, a START button and a sequence display. Show two pads in succession then let the player repeat the order. Increase the number of steps after each success, win at four, and offer retry on error. No custom models, environment edits, sounds or new assets. Keep it local to the client. Use plan_game with modules, starting two new script files together via the background writers, one for the pure game rules and one for the attached entry class with the HUD. Attach the game to a new entity. Build and verify the running HUD and an interaction and mobile layout. Do not publish. Summarize in one sentence.
