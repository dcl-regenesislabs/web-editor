# Cierre de Play después del diagnóstico móvil

18 de diciembre de 2026 · Servicio local · Editor web · Claude Opus 5.5

**Se conserva la variante D.** El turno completo pasó de 12,746 a 12,043 s de mediana.
El ahorro fue de 703 ms (5,5 %). Ganó las cuatro comparaciones.
La escena tenía un problema conocido. En los ocho turnos de la comparación principal el
agente identificó la regla C2 y su causa, midió los cuatro elementos y devolvió una imagen
con el botón de inicio. El editor confirmó el cierre de Play sin errores.

| Mediana | Control A | Variante D | Cambio |
|---|---:|---:|---:|
| Pedido → fin del turno (ms) | 12746,0 | 12043,0 | -703,0 |
| Pedido → primer texto (ms) | 12742,5 | 12039,5 | -703,0 |
| Pedido → diagnóstico en el editor (ms) | 9093,0 | 9416,0 | 323,0 |
| Pedido → resultado en el transcript (ms) | 9133,5 | 10412,0 | 1278,5 |
| Diagnóstico → pedido de Stop (ms) | 1225,0 | 1,0 | -1224,0 |
| Duración de mobile_check (ms) | 3392,0 | 3412,0 | 20,0 |
| Llamadas al modelo | 4 | 3 | -1 |
| USD estimados | 0,04819 | 0,03954 | -0,00865 |

La variante indica al coordinador que, cuando ya sabe que va a detener la partida después de
`mobile_check`, pida también `playtest stop` en la misma respuesta. El editor los ejecuta
en orden y devuelve ambos resultados. Si otra acción requiere la partida en marcha o el
agente recibió la instrucción de detenerla por separado, sigue haciendo pedidos separados.

El diagnóstico llegó algo más tarde al editor. El primer texto para el usuario llegó antes
porque se eliminó la consulta intermedia al modelo. La columna de diagnóstico toma el
resultado en el puente local. El reporte del servicio mide la entrega del resultado de la
herramienta, que puede esperar a las otras herramientas del mensaje. Al reprocesar los
ocho transcripts, el resultado de la comprobación agrupada quedó registrado al terminar Stop.
Por eso la optimización se limita al caso en que la decisión de detenerse ya está tomada.
En la tabla se usa la media de los dos valores centrales para cuatro turnos. El p50 del
reporte JSON usa el rango más próximo y toma el segundo valor ordenado.

## Evidencia por turno

Todos los tiempos están en milisegundos. La pausa va desde la devolución de
`mobile_check` hasta que el editor recibe Stop. El costo incluye la caché de cada ejecución.
Los datos de acceso, imágenes e identificadores de los invitados quedaron fuera del repositorio.

| Orden | Turno | Texto | Diagnóstico | Pausa | mobile_check | Nodos | Llamadas al modelo | USD est. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A1 | 12722 | 12718 | 9146 | 1234 | 3444 | 4 | 4 | 0,26682 |
| B1 | 12475 | 12473 | 8892 | 1168 | 3008 | 4 | 4 | 0,04898 |
| B2 | 11977 | 11973 | 8471 | 1146 | 2947 | 1 | 4 | 0,04808 |
| A2 | 12770 | 12767 | 9040 | 1268 | 3359 | 4 | 4 | 0,04823 |
| A3 | 12375 | 12372 | 8986 | 1119 | 3377 | 4 | 4 | 0,04789 |
| B3 | 12432 | 12428 | 8632 | 1097 | 3008 | 1 | 4 | 0,04814 |
| C1 | 12848 | 12845 | 9101 | 1267 | 3354 | 1 | 4 | 0,04820 |
| C2 | 12278 | 12274 | 8717 | 1319 | 3025 | 4 | 4 | 0,04814 |
| C3 | 12341 | 12339 | 8679 | 1066 | 3000 | 4 | 4 | 0,04808 |
| D1 | 11996 | 11992 | 9525 | 1 | 3380 | 4 | 3 | 0,25794 |
| D2 | 12221 | 12217 | 9545 | 1 | 3467 | 4 | 3 | 0,03985 |
| D3 | 12090 | 12087 | 9307 | 1 | 3394 | 4 | 3 | 0,03922 |
| D4 | 11715 | 11712 | 9063 | 1 | 3430 | 4 | 3 | 0,03880 |
| A4 | 12954 | 12952 | 9303 | 1216 | 3407 | 4 | 4 | 0,04815 |

**Variantes descartadas.** B iniciaba directamente la medición al estabilizarse el contador
de ventanas, sin pedir el estado del juego. En B2 y B3 solo midió el marcador interno y
faltó el botón en la foto. C exigía texto o controles visibles para adelantar la medición.
En C1 el botón apareció en la foto pero la medición anterior había visto un único elemento.
Se revirtieron ambos cambios en la interfaz. Se mantuvo el arranque completo en D.

## Cómo se hizo la comparación

- Base `0469684c` con los cambios locales P0 y de teléfono. A y D usaron el mismo
  `editor.js` (SHA-256 `a88841fceb21630806832730a176785c94412a4791aaf3acd40fdd2c006edba2`).
  La huella de exposición fue `78d8edf9f267b86b` en A y `682c6a764253456a` en D.
- Antes de ejecutar D se fijó exigir menor mediana total, tres victorias de cuatro por índice,
  tres o más respuestas con las órdenes juntas y un aumento de hasta 750 ms en la mediana
  hasta el diagnóstico. Se exigió el mismo diagnóstico y evidencia completa en todos los
  casos, con build limpio y Stop confirmado. Los 14 turnos terminaron. El costo es secundario.
- Se reutilizaron tres controles y se agregó un par final en orden inverso. Las corridas
  se hicieron en la secuencia de la tabla. La carga de la máquina, la caché y la latencia
  del proveedor pueden variar. Es una muestra pequeña de una sola tarea.
- Cada ejecución empezó con una escena Blank de invitado nueva y `game-flow` en (32, 0, 30).
  Se usó Chrome de trabajo con WebGPU NVIDIA Lovelace y la automatización del editor por CDP.
  Conexión y coordinador reales del servicio local, sin WebSocket de producción. Se midió
  desde el pedido hasta el cierre del turno, excluyendo la creación de la escena previa.
- Se activaron `DCL_SCENE_KIT`, `DCL_MODEL_STUDIO`, `DCL_FAST_MODELS` y `DCL_FAST_COORDINATOR`.
  Revisión automática y calentamiento activo de caché apagados. Para repetir con la misma
  versión del servicio, usar [los controles de medición](../ASSISTANT-MEASUREMENTS.md).
- El pedido fue idéntico en las 14 pruebas.

> Check this existing scene's mobile HUD. Call build, then mobile_check exactly once, then playtest stop. Do not edit the scene, fix anything, start another check or take extra pictures. Reply in one sentence naming the failing rule and its cause, or say the check passed.

## Alcance en las diez sesiones de /admin

De 25 comprobaciones, 11 tuvieron Stop como próxima herramienta y ninguna lo pidió en
el mismo mensaje. El historial no indica en cuántas se podía decidir de antemano. No se
extrapola el porcentaje a turnos de construcción ni a producción.

Tres recuperaciones después de un build vencido con la pestaña oculta esperaron unos
245, 591 y 900 s por `mobile_check`. Las primeras dos gastaron 225 y 584 s en el arranque.
La última agotó el plazo sin devolver diagnóstico. En una prueba local con la pestaña
oculta el build tardó 6,30 s, la comprobación 14,66 s y Stop 3,54 s. No se reprodujo el
bloqueo prolongado. La variante D conserva las comprobaciones y los plazos existentes.
