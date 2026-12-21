# Measuring assistant changes

[Session review and experiment index, December 18–21](bench/assistant-session-2026-12-21.md)

## Origen de los cambios guardados en Git

El commit `266e7886` reúne el trabajo local del 18 al 21 de diciembre de 2026 sobre
`0469684c`. Las variantes intermedias se ensayaron antes de guardar el conjunto en Git.
Cada informe identifica su propio control. El [ensayo frente a main](bench/assistant-main-all-2026-12-21.md)
fue anterior a las correcciones del volcán y al diagnóstico de foco. Los ahorros de ensayos distintos
pueden solaparse y sus porcentajes no se suman.

| Pregunta de origen | Implementación o medición en `266e7886` | Cómo se tomó la decisión |
|---|---|---|
| ¿Por qué una vista rápida puede llegar vacía? | [Inspección](../packages/service/src/ai/model-inspection.ts) y [entrega de modelos](../packages/service/src/ai/model-delivery.ts) | Los [P0](bench/assistant-p0-2026-12-18.md) mejoraron el encuadre. [Anticipar la imagen](bench/assistant-early-view-2026-12-18.md) trasladó la espera al build. Se conservó el texto de [colocación](bench/assistant-placement-2026-12-18.md). |
| ¿Qué trabajo se repite al poner objetos y construir juegos? | [Plan de prefabs](../packages/service/src/ai/prefab-plan.ts), [Collection Field](../packages/kit/prefabs/collection-field/ai.md) y [skills](../packages/service/src/adapters/skills.ts) | Las [tres sesiones emparejadas](bench/assistant-real-pairs-2026-12-20.md) llevaron a aislar la [recolección](bench/assistant-collection-field-2026-12-21.md) y la [coordinación](bench/assistant-coordination-2026-12-21.md). |
| ¿Cuándo debe arrancar otra vista? | [Detección del pedido](../packages/service/src/ai/mobile-preview-request.ts) y [manejo de Play](../packages/ui/src/ai/play-change.ts) | Primero se midieron [el solapamiento](bench/assistant-phone-overlap-2026-12-18.md) y [el cierre de Play](bench/assistant-layout-stop-2026-12-18.md). La decisión posterior fue [abrir Mobile Preview solo ante pedido explícito](bench/assistant-mobile-preview-2026-12-21.md). |
| ¿Qué demoró el juego del volcán? | [Reinicio local](../packages/kit/runtime-modules/localRestart.ts), [medición de botones](../packages/ui/src/ai/ui-measure.ts) y [cuadros del navegador](../packages/ui/src/engine/validation-delay.ts) | La [prueba de reinicio](bench/assistant-restart-2026-12-21.md) separó el resultado jugable de las esperas. La [reproducción con otra ventana](bench/assistant-window-coverage-2026-12-21.md) aisló el costo de crear hijos uno por uno. |

## Decisiones de producto

| Fecha | Cambio | Evidencia de tiempo | Decisión |
|---|---|---|---|
| 2026-12-21 | [Entrega comprobada en cocina](bench/assistant-order-check-2026-12-21.md) | De 202,47 s sin cobro a 273,30 s con primer cobro a los 213,70 s y repetición tras corregir. Otro intento interrumpido. | Conservar como candidato de calidad. Sin ahorro comparable. El encuadre en la partida sigue pendiente. |
| 2026-12-21 | [Tres pedidos nuevos frente a main](bench/assistant-trio-2026-12-21.md) | Seis turnos de 235,36 a 181,85 s en total (−22,7 %). Dos pares verificados de 194,02 a 137,64 s (−29,1 %). | Mantener agrupación y reinicio. El juego explica 47,94 s del ahorro. Revisar animaciones en pedidos estáticos y encuadre de conjuntos. |
| 2026-12-21 | [Agrupación automática de hijos](bench/assistant-child-batches-2026-12-21.md) | 15 operaciones con inspección de 3,054 a 1,499 s al frente y de 50,012 a 12,912 s con el editor cubierto. | Conservar para hijos independientes. Una corrida por celda. Falta medir turnos completos. |
| 2026-12-21 | [Editor cubierto por otra ventana](bench/assistant-window-coverage-2026-12-21.md) | Las 15 operaciones pasaron de 2,956 a 0,608 s en primer plano y de 49,211 a 14,928 s con cobertura total al agrupar hijos. | Registrar pausas entre cuadros. Probar la agrupación dentro del editor antes de activarla. |
| 2026-12-21 | [Reinicio, botones y edición en Play](bench/assistant-restart-2026-12-21.md) | Con LocalRestart y 3/3 visible, 150,30 s frente a 194,93 s previos y 150,56 s en main. Otra sesión de 105,66 s omitió el 3/3. | Conservar las correcciones puntuales. Ganancia general pendiente. Medir foco y cuadros en las próximas pruebas. |
| 2026-12-21 | [Main frente a todas las mejoras](bench/assistant-main-all-2026-12-21.md) | Tres pares reales, 244,70 a 296,46 s (+21,15 %). Ganó uno de tres. | No recomendar el conjunto por velocidad. Aislar el reinicio y la medición de botones. |
| 2026-12-21 | [Mobile Preview por pedido](bench/assistant-mobile-preview-2026-12-21.md) | Dos turnos de 199,43 a 142,69 s en total. Primer punto de 180,42 a 124,22 s. | Conservar la apertura explícita. 0/2 aperturas automáticas. Se conserva la medición de interfaz. |
| 2026-12-21 | [Coordinación de artistas y campo de juego](bench/assistant-coordination-2026-12-21.md) | Dos pares de 205,11 a 186,10 s. Primer punto de 188,65 a 166,64 s acumulados. | Mantener opcional. El ahorro del 9,27 % quedó por debajo del 10 %. Se comprobó aparte el destino elegido en vivo. |
| 2026-12-21 | [Coordinación de skills, prefabs y artistas](bench/assistant-context-2026-12-21.md) | Cuatro turnos de 527,69 a 517,81 s. Mediana al primer build de 38,33 a 34,89 s y al primer punto de 93,12 a 99,72 s. | Mantener las opciones de parámetros y el clic por texto. Sin evidencia de aceleración general. |
| 2026-12-21 | [Recolección en rondas compartidas](bench/assistant-collection-field-2026-12-21.md) | Cuatro turnos de 705,90 a 527,69 s en total. Mediana al primer punto de 161,93 a 93,12 s. Generó 14 modelos frente a 13. | Conservar Collection Field y la corrección de walk. Sugerencia opcional con DCL_SCENE_KIT=1 y DCL_COLLECTION_FIELD=1. Falta medir otros pedidos. |
| 2026-12-20 | [Ocho ejecuciones del mismo juego](bench/assistant-coin-strategy-2026-12-20.md) | 742,46 a 687,92 s (−7,35 %). Mediana al primer build de 90,05 a 100,26 s. | Ambas versiones precolocaron monedas en 2/4 intentos. Mantener opcional y probar cómo se verifica el puntaje tras caminar. |
| 2026-12-20 | [Mismo prompt en tres sesiones reales](bench/assistant-real-pairs-2026-12-20.md) | 365,83 a 195,53 s en los tres pares completos. Los primeros hitos útiles sumaron 12,45 s más. | Repetir la prueba de reutilización de objetos. Un juego explica todo el ahorro. Hubo tres intentos adicionales interrumpidos. |
| 2026-12-19 | [Arranque de la revisión móvil](bench/assistant-fast-layout-2026-12-19.md) | Mediana del turno de 14,82 a 13,54 s (−8,65 %). Tres victorias válidas en cuatro pares. | Mantener desactivado. En una carrera la revisión aprobó el HUD con 10 de 11 elementos. |
| 2026-12-19 | [Diez tareas del asistente](bench/assistant-integral-2026-12-19.md) | Tiempo acumulado de 166,41 a 156,82 s (−5,76 %). Sin los bancos se tardó 0,92 s más. | Conservar la inspección por nombre. Mantener la grilla opcional. La muestra no acredita una mejora general del 10 %. |
| 2026-12-19 | [Validación en segundo plano](bench/assistant-background-clock-2026-12-19.md) | Turno con Claude de 37,10 a 31,61 s de mediana. Ganó 4/4 pares y el movimiento se confirmó 2,97 s antes. | Mantener opcional. El 14,81 % quedó debajo del umbral del 15 %. Faltan casos con ediciones y vencimientos largos. |
| 2026-12-19 | [Escritura de scripts](bench/assistant-script-timing-2026-12-19.md) | El archivo de interfaz tardó 24,25 y 28,25 s, con 0 ms de cola en ambos juegos. | Mantener la concurrencia. Medir la división de lógica e interfaz en una prueba propia. |
| 2026-12-19 | [Filas y grillas](bench/assistant-prefab-grid-2026-12-18.md) | 24 sillas en 18,80 s frente a 24,64 s. En 12 bancos el build fue más rápido en ambos pares y el turno ganó uno. | Mejora productiva para colocaciones regulares. Conservar como opción. Revisar frecuencia antes de activarla en todos los turnos. |

La [priorización del 19 de diciembre](bench/assistant-candidates-2026-12-19.md) distingue
el tiempo observado en diez sesiones de lo que se podría recuperar con cambios futuros.

## Comprobar una entrega de cocina

Para una cocina nueva con pedidos y puntos, el plan declara `orderService: true`. La
[guía de cocina](../packages/service/skills/game-feel/cooking-review.md) describe los campos
del servidor y los dos momentos de observación. El [verificador](../packages/service/src/ai/order-check.ts)
conserva los identificadores de pedido en memoria solo mientras compara los estados. El informe
agrega contadores, sin ingredientes, identificadores ni texto de usuario.

- `guide.cooking`, `guide.scene-ui` y `prefab.cameraRigRequested` cuentan solicitudes. Consultar el resultado y la captura para saber qué llegó a usarse.
- `kitchen.required` cuenta turnos que declararon la mecánica. Auditar también los pedidos elegibles que omitieron la declaración.
- `kitchen.baselines` cuenta grupos de observaciones con comandas activas. `kitchen.attempts` cuenta los que tuvieron entrada posterior de teclado o clic en una llamada exitosa. `kitchen.failedCalls` cuenta llamadas de prueba fallidas.
- `kitchenDelivery` divide turnos con prueba vigente por turnos que declararon la mecánica. La prueba requiere la salida del pedido identificado, una entrega más y aumento del puntaje en la misma ronda. Una modificación de comportamiento invalida la prueba anterior.
- `kitchenFirstServedMs` resume los tiempos desde el inicio hasta el primer cobro observado. Un turno sin cobro queda fuera del percentil y dentro del denominador de entregas. Si hubo correcciones, comparar además `kitchen.revised`, `kitchen.retried` y `kitchen.verified`. Haber cobrado en una versión anterior no acredita la versión entregada.

## Configuración actual de Scene Kit

Con `DCL_SCENE_KIT=1`, el índice corto, la recomendación de Collection Field y la grilla quedan
activos por defecto. Para aislar cada uno, establecer respectivamente `DCL_COMPACT_SKILLS=0`,
`DCL_COLLECTION_FIELD=0` o `DCL_PREFAB_GRID=0`. El primero recupera el índice largo y mantiene los
demás cambios de instrucciones. El segundo retira la sugerencia y mantiene el prefab disponible.
No se modificó el encendido de Scene Kit. La interfaz resumida de game.ts para los escritores de
módulos se prueba sólo con `DCL_MODULE_API=1` y Scene Kit activo.

- `context.blankGround` indica que el contexto dinámico incluyó el claro del terreno inicial.
- `prefabImport.*` cuenta intentos, errores y presencia de guías u opciones al importar.
  `prefab.options` cuenta entregas de opciones al colocar, que pueden agrupar varias copias.
- `prefabGuide.*` distingue texto devuelto, lectura vacía, archivo ausente y error.
  `read_skill.projectGuide` registra una guía de proyecto pedida por la herramienta incorrecta.
  `read_skill.fallbackChars` cuenta el contenido que se adjunta a una búsqueda sin coincidencias.
  `read_file.regexHint` y `search_files.regexHint` cuentan las respuestas que sugieren usar regex.
- `scenePartial.*` separa acciones con problemas dentro de una respuesta exitosa.
  `button.*` y `xy.*` distinguen pedir, enviar y confirmar un clic con el waitFor inmediatamente siguiente.
  Para comparar controles históricos sin estos contadores, usar los eventos originales donde existan.
  Una medición ausente no equivale a cero fallos.

### Reinicio, medición de UI y edición

- `restart.importAttempt`, `restart.written` y `restart.writeFailed` cuentan escrituras del coordinador con
  un import de localRestart. Una escritura aceptada requiere luego verificar la partida y el regreso al inicio.
- `ui.checkedBuilds` cuenta compilaciones con una lista de advertencias. `ui.buildsMissingIds` cuenta
  las que señalaron identificadores ausentes. `ui.missingIdFiles` y `ui.handDrawnFiles` cuentan avisos por archivo.
  `mobile.unmeasured` cuenta verificaciones con U1. La comprobación estática se limita al TSX tocado.
- `edit.stopAttempt`, `edit.stopConfirmed`, `edit.stopFailed` y `edit.stopMs` describen la vuelta automática
  a edición reportada en la respuesta. Si falla una acción individual, el error puede llegar sin duración.
  `edit.playRefused` cuenta respuestas con el rechazo por Play. Para contar operaciones, mirar también
  `sceneFailure.*` y `sceneSuccess.*` por acción.
- `hudWait.requested`, `hudWait.passed`, `hudWait.failed` y `hudWait.unconfirmed` separan esperas de texto
  en secuencias, incluidos los pasos que no tuvieron respuesta porque falló uno anterior. `hudWait.uppercase`
  indica coincidencia con la etiqueta completa en mayúsculas. `hudWait.ms` suma las duraciones observadas.
  Los contadores usan nombres fijos y omiten textos, rutas e identificadores del proyecto.

### Coordinación y búsquedas, opciones de prueba

Con Scene Kit activo, los tres experimentos de [coordinación](bench/assistant-coordination-2026-12-21.md)
están desactivados si se omiten las variables. Se puede activar cada uno por separado.

- `DCL_FIELD_LAYOUT=1` comunica el disco que se debe mantener libre a los artistas de la misma tanda.
- `DCL_SKILL_MISS_INDEX=1` ofrece hasta 12 secciones en lugar de la página automática tras una búsqueda sin resultados.
- `DCL_LIVE_PICKUP=1` ofrece al coordinador la opción de caminar al coleccionable disponible más próximo al ejecutar el paso. Requiere la versión del editor con ese modo de caminata.

La primera y la tercera opción requieren la recomendación de Collection Field. Comparar tiempo por
turno, primer punto confirmado, intentos fallidos al caminar y controles móviles. Contar los modelos
distintos y sus revisiones por separado. Para las skills comparar también el volumen de las siguientes
lecturas y cuántas llamadas hubo hasta resolver la consulta.

## Ganancia neta en pedidos emparejados

El [ensayo de diez pedidos](bench/assistant-integral-2026-12-19.md) incluye los textos
de prueba, escenas iniciales y una evaluación por intento. Los datos se pueden volver
a sumar con Node 24.

```sh
node packages/service/scripts/bench-pairs.ts docs/bench/assistant-integral-2026-12-19.json
```

Para otra prueba usá un objeto JSON con una lista `pairs`. Cada par tiene un `id` único,
un `control` y una `variant`. Cada resultado requiere duración completa `ms`, tiempo
al primer resultado útil `usefulMs`, evaluación `verified` y costo estimado `cost`.
Usá `null` para un hito ausente o consumo desconocido. Fijá la rúbrica antes de medir.
Marcá como verificado solo un resultado completo que cumpla la rúbrica. Una tarea
de diagnóstico puede cumplirla al identificar correctamente un error preexistente.

`all` incluye el tiempo y el costo de todos los intentos, incluso los incompletos.
`matched` compara los pares verificados en ambos grupos. Si falta alguno, mostrale
al lector qué quedó afuera y por qué. El porcentaje usa el tiempo acumulado de los
controles comparables como denominador. La mediana promedia los dos valores centrales
en muestras pares. Un empate no suma una victoria. Las mediciones de un subconjunto
de tareas requieren sus propios denominadores.

## Antes de probar

Priorizá primero el tiempo, después la calidad del resultado y por último el costo.
Compará la duración total del turno y el tiempo hasta el primer resultado útil para el pedido.
Definí de antemano qué cuenta como útil. Si falta, registrá el intento sin resultado y reportá
cuántos fueron sobre el total. Una tarea omitida o cancelada no cuenta como una mejora de tiempo.

Para elegir qué optimizar, mirá `phaseMs.all` y `phaseMs.completed` en el reporte JSON. Cada
fase indica los turnos en que apareció, su distribución en milisegundos y el porcentaje del tiempo
acumulado de los turnos con datos de fases. Se excluyen los turnos sin esos datos. La fase
`build` agrupa el trabajo inicial hasta el primer build limpio, incluido el modelo. `recovery`
abarca el trabajo posterior a un pedido del servicio para completar validaciones pendientes.

Anotá qué decisión hay que tomar, el control, la variante, la métrica principal con su denominador,
qué regresiones serían inaceptables y cuándo vas a parar. Fijá la muestra y el criterio de decisión
antes de ver los resultados. Usá los mismos pedidos, estado inicial, modelo y dispositivos para ambos
grupos. Guardá también los turnos fallidos y las cancelaciones. Una respuesta entregada puede dejar
validaciones pendientes. Revisá la calidad de la escena con la rúbrica del [benchmark](ASSISTANT-BENCHMARK.md).

Para probar la vista móvil, medí cuánto tarda el turno y cuándo llega la primera captura
que muestra el juego sin la pantalla de carga. Indicá cuántos pedidos recibieron esa captura
sobre todos los que la requerían. Revisá después el encuadre, los errores y las validaciones
pendientes. Compará el costo al final.

### Creación de entidades hijas

En los lotes de `scene_request` con hijos, `children.requested` cuenta los pedidos con un padre explícito distinto de la raíz, incluso si el lote se corta. `children.grouped` cuenta los hijos enviados al motor en `children.groups` grupos. La cobertura es `grouped / requested`. Un pedido fuera del grupo puede haberse procesado de forma individual o haber quedado pendiente.

`children.applied` cuenta hijos creados en grupo con todos los componentes solicitados presentes. `children.retry` cuenta los que necesitaron la vía individual porque faltó la asignación. La diferencia `grouped - applied - retry` incluye componentes faltantes o trabajo interrumpido. Consultar también las fallas y operaciones sin respuesta. Los contadores viajan con la telemetría de la llamada y se omiten cuando falta la muestra de cuadros. Tratar ausencias como datos faltantes.

### Visibilidad durante la validación

El [ensayo con el editor cubierto](bench/assistant-window-coverage-2026-12-21.md) mostró que una
pestaña puede informar `visible` mientras los cuadros llegan con un segundo de separación.
En clientes actualizados, `scene_request`, `build`, `playtest` y `mobile_check` también
registran `steps[].validation.render` cuando el navegador admite observar cuadros.
`focus` distingue `focused`, `unfocused` y `mixed`. `elapsedMs` mide desde el navegador,
`frames` cuenta callbacks de animación y `maxGapMs` incluye las esperas al comienzo y al
final de la operación, incluso si no llegó ningún cuadro. La falta de muestra se deja
como dato ausente. Para `scene_request`, `clock: none` indica que medir la llamada
no activa el reloj de las pruebas.

En `render.<herramienta>.<visibilidad>.<foco>` se acumulan `calls`, `ms`, `frames` y
`errors`. Para calcular la proporción de pausas largas, dividir `gap500` por `eligible`
si el denominador es positivo. Se cuentan llamadas de al menos 500 ms y, entre ellas,
las que tuvieron algún intervalo de 500 ms o más. Las llamadas simultáneas cuentan por
separado. Estas duraciones no se suman al tiempo total del turno.

El [ensayo en segundo plano](bench/assistant-background-clock-2026-12-19.md) compara
el control `DCL_VALIDATION_WORKER=0` con la variante `DCL_VALIDATION_WORKER=1`.
Definí la variable al compilar el editor web. Usá etiquetas de servicio distintas
para cada grupo y conservá los intentos sin respuesta.

En `steps[].validation`, una respuesta de `build`, `playtest` o `mobile_check` de un cliente
instrumentado incluye dos campos de valores fijos. `visibility` vale `visible`, `hidden` o
`mixed` si la pestaña cambió de estado durante la operación, incluso si volvió al inicial.
La visibilidad de la pestaña no garantiza que la ventana tenga el foco.

El campo `clock` distingue el control (`control`) de las tres posibilidades de la variante.
`page` indica que ninguna espera se resolvió con el worker, `worker` que al menos una
se resolvió con él y `fallback` que se detectó un error del worker.
Una operación sin esperas o un navegador sin soporte pueden indicar `page`.
Los clientes viejos y los pedidos sin respuesta pueden carecer de muestra. Mantenelos
aparte, junto con los intentos omitidos y los cambios de visibilidad.

En el informe JSON, `totals` suma llamadas, milisegundos del servicio y errores de herramienta
en `browser.<herramienta>.<visibilidad>.<temporizador>.{calls,ms,errors}`. Revisá el resultado
del build o el diagnóstico aparte. Una herramienta puede responder sin error y encontrar
un problema de juego. Usá las etiquetas y versiones de cada variante para comparar todos
los intentos asignados sin descartar los fallos del worker.

### Generación de scripts en paralelo

El [diagnóstico de dos juegos](bench/assistant-script-timing-2026-12-19.md) muestra cómo
separar la espera por un recurso de la duración de la generación y las correcciones.

El informe incluye `modules.all` y `modules.completed`. Cada uno presenta `waiting`
sobre turnos con datos de espera, y `waitMs` sobre los que tuvieron esperas positivas
con sufijo `:modules`. Incluye las esperas por scripts antes de ejecutar herramientas.
Excluye `reply`, donde la espera por arte y código se registra junta. Si dos herramientas
del mismo mensaje esperan en paralelo, sus tiempos pueden solaparse.

Desde el 20 de diciembre, `moduleWaitWallMs` registra por turno el tiempo con al
menos una herramienta esperando scripts. `modules.all.waitWallMs` y
`modules.completed.waitWallMs` resumen esos intervalos sin contar dos veces
las esperas que coinciden. El denominador `n` incluye turnos con cero medido
y excluye registros anteriores sin la métrica. Una espera todavía abierta al
cerrar el turno cuenta hasta ese instante. La suma histórica por herramienta
`waitMs` conserva su definición. Ninguna de las dos indica cuánto tiempo se
podría recuperar si hubiera otro trabajo en paralelo.

Para esos turnos, `affectedTurnMs` mide la duración total y `affectedFirstCleanBuildMs`
el tiempo al primer build limpio si lo hubo. Compará también el número de turnos de
cada distribución. Un build ausente queda fuera de su distribución.

Los contadores nuevos solo se pueden medir en vivo. `firstStartMs` mide desde el inicio
del turno hasta el primer lote de scripts, incluidas las instrucciones iniciales del agente.
En cada lote de varios archivos con todas las escrituras confirmadas se mide la diferencia
entre la última y la penúltima confirmación (`lastGapMs`), la espera por un lugar disponible
para generar el último archivo (`lastSlotMs`) y la duración de esa generación (`lastWriterMs`).
El reporte suma cada valor por turno. Pueden incluir trabajo simultáneo con otras tareas.
Revisá `files.batches`, `files.finishedBatches`, `files.multiComplete` y `files.failed`
antes de sacar conclusiones. Un lote interrumpido puede quedar sin cierre.

### Filas y grillas de prefabs

Con `DCL_SCENE_KIT=1`, usá `DCL_PREFAB_GRID=0` como control y `DCL_PREFAB_GRID=1` como variante.
La variante agrega un ejemplo a la descripción de `scene_request`. El servicio convierte la grilla
en colocaciones normales antes de llamar al editor. La cohorte guarda `prefabGrid`.
El [ensayo local](bench/assistant-prefab-grid-2026-12-18.md) incluye los pedidos y los tiempos.

Compará `ms`, `firstCleanBuildMs` y los siguientes campos de `ratios`.

- `firstPrefabConfirmedMs` mide hasta la primera respuesta con al menos una colocación exitosa.
  Puede incluir la espera por otras herramientas agrupadas. Verificá aparte cuándo se completó el conjunto.
- `repeatedPrefabs` cuenta llamadas que piden tres o más raíces del mismo slug sobre las llamadas
  con algún `placePrefab`. Incluye copias y grillas. Las posiciones pueden ser irregulares.
- `prefabGridUse` usa el mismo denominador y cuenta llamadas con grilla. `prefabGridConfirmed`
  exige una respuesta completa y la confirmación de todos los prefabs de esa llamada, incluidos los hijos.
- `prefabConfirmed` compara resultados exitosos con las instancias pedidas. El conteo expande
  grillas, copias e hijos hasta el límite de 200. Revisá `scene.truncated` y `scene.unreported`.
  Los registros anteriores a estos contadores pueden contar solo la primera instancia por orden.
- `prefabOrderChars` suma por turno los caracteres del JSON de las órdenes de colocación.
  Excluye el envoltorio del lote. Para medir el texto fijo usá `exposure.schemaChars.scene_request`.

### Pedidos de modelos cerca del punto de aparición

Compará primero la duración del turno (`ms`), el tiempo hasta que el primer modelo entra
en la cola de generación (`firstModelQueuedMs`) y el tiempo hasta la primera imagen dirigida
(`firstEntityPictureMs`). La entrada en cola puede preceder al inicio efectivo del generador.
Los pedidos rechazados antes de colocar las piezas no inician ese reloj. El tiempo transcurrido
desde el inicio del turno hasta que se acepta un modelo incluye los reintentos previos.

Para analizar `build_models` leé estas razones en `ratios` del JSON. Un lote es una llamada
directa con dos o más entradas en `models`. Las copias en `also` y los planes en `plan_game`
no agregan entradas a ese denominador.

- `batchNearSpawn` cuenta lotes con al menos un `nearSpawn: true` sobre todos los lotes.
- `batchRejected` cuenta lotes con error sobre todos los lotes. `batchRejectedNearSpawn` cuenta
  los que devolvieron el error específico de colocación individual, con el mismo denominador.
- `batchTurnsRejectedNearSpawn` cuenta turnos con ese rechazo sobre turnos con lotes.
  Un segundo intento exitoso aumenta la cantidad de llamadas sin agregar otro turno.
- `singleNearSpawn` cuenta los pedidos de una entrada que usan el parámetro sobre todos los de
  una entrada. Revisá la imagen y la posición final para comprobar que se haya colocado bien.

Los tiempos de cola requieren instrumentación en vivo. Para comparar registros históricos
sin estos contadores, reconstruí los pedidos desde los mensajes originales. Los tiempos
ausentes quedan sin medir.

En la [prueba local de colocación](bench/assistant-placement-2026-12-18.md) los cuatro lotes
entraron al primer intento y la variante tardó 2,02 s más de mediana. Se conservó el texto original.

### Mobile Preview por pedido explícito

El asistente usa el mensaje actual del creador para decidir si puede abrir la vista o enviar
toques. El filtro reconoce pedidos directos en español e inglés como «abrí la vista móvil»
y «test it on a phone». Pedir compatibilidad móvil, diseñar controles táctiles o recibir un error de
layout no requiere abrir otro runtime. Los casos ambiguos pueden requerir reformular el pedido.
La validación habitual mantiene `mobile_check` dentro del editor y la captura de escritorio.
El chequeo mide interfaz y controles declarados. No verifica el render móvil ni gestos reales.

En turnos en vivo, `ratios.previewRequested` cuenta los pedidos reconocidos sobre los turnos
con la política registrada. `previewBlockedTurns` cuenta los turnos con al menos un intento
bloqueado sobre aquellos sin pedido. `previewDeliveredTurns` cuenta los turnos con captura
sobre aquellos con pedido reconocido. En los tres casos se excluyen registros sin la política.
Las métricas guardan contadores, sin texto del usuario. Revisá los falsos positivos y negativos
con las pruebas de `mobile-preview-request.test.ts`.

### Carga del teléfono durante una comprobación de escritorio

Solo con un pedido explícito del creador, el servicio busca la primera vista móvil de cada respuesta del agente. Si permite abrir
el teléfono con `openIfClosed: true`, puede adelantar la carga al inicio del playtest de escritorio,
incluso si entre ambos pedidos hay una vista explícita de escritorio. Las capturas
mantienen su orden. La indicación no cruza una edición, una vista implícita ni otra respuesta del
modelo. En una pestaña oculta, con el teléfono ya abierto o tras una interrupción registrada, el
editor no adelanta la apertura.

Para repetir la [prueba de carga anticipada](bench/assistant-phone-overlap-2026-12-18.md),
usá `DCL_PHONE_OVERLAP=0` en el control y `DCL_PHONE_OVERLAP=1` para adelantar solo al
inicio de Play (predeterminado). El valor experimental `all` permite empezar también al
pedir una vista de escritorio sin Play en el mismo mensaje. Reiniciá el servicio al cambiar
el valor. El reporte separa los grupos por `cohort.phoneOverlap`.
Compará primero `ms` y el tiempo de las comprobaciones. En el JSON de `ratios` se distinguen
las siguientes mediciones.

- `mobileOverlapEligible` cuenta las secuencias compatibles sobre todos los pedidos de vista móvil.
- `mobileOverlapRequested` cuenta las indicaciones de carga anticipada del servicio sobre las
  secuencias compatibles. Una indicación no garantiza que la versión del editor la haya ejecutado.
- `mobileGroupMs` mide desde el fin del mensaje del modelo hasta el resultado de la vista móvil,
  incluidos los fallos. Se suma por turno. Las herramientas del mismo mensaje pueden entregar
  sus resultados juntas, por lo que la cifra puede incluir otras operaciones. En registros
  históricos usa las fechas de las entradas. Un resultado ausente no aporta un tiempo.
- `mobileGroupPictures` cuenta los resultados con imagen sobre las secuencias compatibles.
  Hay que confirmar visualmente que el juego esté visible y la carga haya terminado.
- `mobileByLead` separa los grupos que comienzan con Play (`playtest`) de los que comienzan con
  una captura de escritorio (`editor`). Cada uno informa imágenes, tiempo del grupo y duración
  completa de los turnos que contienen ese recorrido. Un turno con ambos aparece en los dos.

### Comprobación del HUD y cierre de Play

Para repetir la [prueba de validación móvil](bench/assistant-layout-stop-2026-12-18.md)
usá `DCL_PAIR_LAYOUT_STOP=0` en el control y `DCL_PAIR_LAYOUT_STOP=1` en la variante.
Reiniciá el servicio al cambiar de grupo. `cohort.pairLayoutStop` registra si se ofreció
la instrucción de pedir ambas acciones en el mismo mensaje. Depende de que Stop sea la
siguiente acción segura, sin otra prueba pendiente en la partida ni indicación de detenerla
por separado. El editor sigue ejecutando las dos operaciones en serie.

La prueba opcional `DCL_FAST_LAYOUT=1` en el servicio conserva esa instrucción. Si
las dos últimas herramientas de la misma respuesta son `mobile_check` y `playtest stop`,
el servicio marca ese chequeo con `layoutOnly`. El editor actualizado usa el aviso al
iniciar Play en móvil. Espera el canvas, el registro de diálogos y mediciones de la
interfaz, sin consultar el estado inicial del juego que se descartaría al detenerlo.
Conserva la espera de estabilización y las comprobaciones de cada diálogo. Si el
teléfono ya está jugando, reutiliza esa sesión. El control es `DCL_FAST_LAYOUT=0`.
La asignación queda en `cohort.fastLayout`. Los marcadores internos no amplían el
esquema de herramientas del modelo.

Compará primero `ms` y `firstTextMs`. En `ratios` del reporte JSON, revisá también estas métricas.

| Métrica | Qué mide |
|---|---|
| `firstMobileVerdictMs` | Tiempo desde el inicio del turno hasta el primer resultado con `passed` booleano, incluidos los diagnósticos negativos. En vivo se usa el evento de resultado del modelo y en historiales la fecha de la entrada. |
| `mobileTimed` | Resultados con tiempos de arranque y espera de la interfaz sobre todos los pedidos de `mobile_check`. |
| `mobileHudReadyMs` | Suma de `start + ready` por turno para esos resultados. Puede incluir varios intentos. |
| `mobileStopNext` | Pedidos de `mobile_check` seguidos inmediatamente por Stop en la secuencia de herramientas del turno, sobre el total de esos pedidos. |
| `mobileStopPaired` | Pares pedidos en el mismo mensaje sobre los casos con Stop como próxima herramienta. |
| `mobileStopConfirmed` | Stops agrupados que devuelven `playing: false` sin error sobre los pares pedidos. Un resultado ausente queda en el denominador. |
| `mobileLayoutOnlyRequested` | Chequeos marcados por el servicio sobre todos los pedidos de `mobile_check` en vivo. |
| `mobileLayoutOnly` | Respuestas con arranque abreviado confirmado sobre los chequeos marcados. Un cliente anterior, una partida ya abierta o una respuesta ausente pueden bajar esta proporción. |

Confirmá por separado el diagnóstico, la imagen y los elementos medidos. Un resultado
`passed: false` puede ser la respuesta correcta para una escena con un problema conocido.
La frecuencia histórica con que le siguió Stop no indica si se podía decidir antes del diagnóstico.

### Vista de un modelo durante su revisión

Para comparar la espera completa con una inspección en paralelo, usá el mismo código del servicio
en ambos grupos. Mantené `DCL_MODEL_STUDIO=1`. En el control dejá `DCL_EARLY_MODEL_VIEW=0`, su
valor predeterminado. En la variante usá `DCL_EARLY_MODEL_VIEW=1`. Reiniciá el servicio al cambiar
de grupo y asigná etiquetas distintas de experimento. La configuración queda en `cohort.earlyModelView`.

El cambio aplica a la vista dirigida del modelo principal una vez que el editor confirmó su
exportación estática y comenzó la revisión visual. Las animaciones, los refinamientos por
archivo, las copias y las piezas de exhibición con `nearSpawn` conservan la espera completa.
La imagen preliminar permite avanzar en tareas independientes. Un build solicitado después de
esa inspección espera los modelos pendientes del mismo pedido. Los controles finales siguen
requiriendo la escena revisada.

Leé en el JSON del informe la distribución de `ms` y después `firstEntityPictureMs`. Esta última
mide desde el inicio del agente hasta la primera imagen de una vista dirigida en la escena.
Excluye las imágenes del estudio adjuntas al resultado. Revisá el contenido visual y contá
también los turnos sin imagen. Un JPEG puede mostrar una pieza incorrecta o que luego cambie.

- `ratios.preliminaryPictures` cuenta imágenes recibidas sobre inspecciones preliminares intentadas.
- `ratios.targetWaitMs` suma por turno la espera de las vistas dirigidas.
- `ratios.buildAfterEarlyViewMs` mide por turno cuánto esperó el build por la revisión pendiente.
  Si baja la espera de la vista y sube la del build, compará el tiempo total antes de decidir.

En la [prueba local de inspección en paralelo](bench/assistant-early-view-2026-12-18.md),
la mediana del turno aumentó 2,9 s aunque la primera imagen llegó 12,9 s antes.
La variante quedó desactivada.

## Run and compare

Set the service process environment before starting each arm. Use a separate service run for each
configuration. The label records an assignment you made. It does not route traffic or enable a feature.

```sh
export SERVICE_VERSION="$(git rev-parse --short HEAD)"
export ASSISTANT_EXPERIMENT=phone-preview/control
# Start the service with the control configuration and run the benchmark.
# For the next run, use the variant's revision and configuration.
export ASSISTANT_EXPERIMENT=phone-preview/wait
```

Each part of the label accepts 1–48 lowercase ASCII letters, digits, underscores or hyphens. The
default is `baseline`. Never put a creator, wallet or prompt in a label. Supply a distinct version
for uncommitted builds. Changing an environment variable requires a service restart.

Each instrumented turn produces an info line beginning with `assistant measurements ` followed by
one JSON object. Save the plain text lines locally. The measurements omit conversation IDs, prompts,
images, paths, queries, tool arguments and returned text. The service's other debug lines and raw
recordings may contain sensitive data. Keep those private. No external analytics setup is needed.

When recording is already enabled, the same counters are in `timing.measurements` in the turn records
available through `/admin/`. Recording plaintext conversations is optional and stays off by default.
The report accepts service recording directories, admin downloads paired as `turns.json` and
`session.jsonl` per directory, or matching `NAME.turns` and `NAME.jsonl` files. Node 24 runs it
from the repository root.

```sh
node packages/service/scripts/measurements.ts --table ./control ./variant
node packages/service/scripts/measurements.ts ./control ./variant > comparison.json
node packages/service/scripts/measurements.ts --table control.log variant.log
```

Pass logs or recording directories in one run. The reader skips duplicate recordings by conversation,
turn ID and start time, keeping the first copy. Supply disjoint log windows because the metric lines
carry no turn identifiers. A folder with a recording or paired downloads is a single input set.
Subdirectories are visited only when the parent holds neither. The table is a quick check. Use JSON
for the full configuration, per-tool counters, sample sizes, denominators and coverage.

## How to read the report

- Each group holds one source, measurement schema, experiment label, version, feature configuration,
  fixed-context fingerprint, selected model and reported model. Compare matched workloads within a
  group of settings. A model or context switch is a potential confounder.
- `live` uses counters captured inside the service. `replay` reconstructs observable calls and
  replies from older transcripts by timestamp. `missing` keeps outcomes for turns without usable
  assistant messages. A capped transcript can contain part of a turn. Check pending calls,
  unmatched results, unreadable entries and coverage before drawing conclusions.
- `totals` counts events and amounts. `turnsWith` counts turns with a positive value. Rates report
  the numerator and denominator. A zero denominator gives a null percentage. Distributions show
  observed sample count, total and nearest-rank p50 and p95. Missing values do not become zeros.
  Report sample sizes alongside percentiles. Turns from one conversation are correlated.
- Cost is the service's API-rate estimate. Usage gaps include missing cost or an unreported call.
  Treat those estimates as incomplete. Cost and latency include stopped turns. First clean build
  latency includes only turns that reached it. Parallel waits can overlap.

| Decision | Evidence | Check before acting |
|---|---|---|
| Reduce fixed context | Preamble, skill index, tool schema sizes, component mentions, prompt and editor context size, tokens and cache reads | The catalog is already in the preamble. String lengths use UTF-16 units. A text mention does not prove attention. |
| Split guides | Guide reads, query misses, repeats within a turn, pagination, returned text share, component queries and mentions | A miss can return a full fallback page. A repeated file can have changed. Read share covers tool text, including attached reports. |
| Change scene or asset tools | Expanded batch operations, component add/set/remove, failed components, prefab source, catalog actions and scene results | A partial failure can sit inside a successful batch. Missing confirmations stay unknown. The coordinator's scene calls exclude internal writer calls. |
| Change plan constraints | Attempts, accepted plans, schema/scope/score rejection, footprint, single view, creator scope, requested models and files | Orders include rejected attempts. Worker jobs queued, completed, failed and attempts are separate live counters. A queued job may be cancelled. |
| Reduce waits | Views showing stand-ins, playtest and build timeouts, unavailable phone views, mobile checks, clean builds, wait times | Stand-ins can be intentional. Timeouts and phone availability use known response wording. Compare successful captures and finished work too. |
| Change validation | First game trigger, inherited status, required checks, recovery requests, unavailable and outstanding checks | Completed and checked requires a completed turn with validation required and nothing outstanding. Use the benchmark rubric for playability and aesthetics. |

Live-only worker results and validation state cannot be inferred reliably from older transcripts.
A difference between historical groups is descriptive. If workloads, measurement coverage or quality
checks differ, leave the decision open and repeat the controlled run.

## First controlled checks

Use the original tool sequence as the control. Compare the same operations under the new policy.
Keep each change only if the following checks pass. Use fresh turns, the same service model,
and the same project state. Compare p50 and p95 turn time, cost, valid pictures and clean builds
on matching benchmark runs before rollout.

| Case | Primary metric and acceptance condition | Guardrail |
|---|---|---|
| Phone capture | Zero automatic reopens after a close or minimize during a capture, per interrupted turn | An uninterrupted capture still returns a real phone image. A missing picture remains outstanding. |
| Hidden editor | Zero repeat executions of a stalled build or playtest while the tab remains hidden, per timed-out turn | First attempt keeps its deadline. A visible tab can resume. Skips count separately from timeouts. |
| Model inspection | Zero pictures of a still-pending named target per direct target inspection | Free camera views still work. A picture must not wait for unrelated models. Measure target wait time. |

The ten recent recordings have 23 turns. The editor reported the tab in the background at 9 of
9 build timeouts (63 calls) and 11 of 13 playtest timeouts (135 calls). This identifies the state
at the deadline only. In 33 phone requests, 19 returned a picture and 14 hit an availability issue.
An image can still show a loading screen. Inspect the returned image when grading a run.

In the new report the call denominators include skipped requests. Read the skip ratios alongside
timeouts and unavailable pictures. A skipped retry is an error and never a successful check.
A stop is allowed after a stalled playtest to let the editor clean up. The next visible tool call
clears the background restrictions. Target wait time is summed per affected turn. Other stand-ins
may still be visible in a requested model's picture.

### Local results on 2026-12-18

- A blank project on an NVIDIA RTX 4070 returned a phone JPEG with the 100% loading overlay
  after 20.953 s. A second run with the original two-second fade allowance also showed the
  overlay. With four seconds the JPEG showed the scene and touch controls after 20.808 s.
  One clean run does not establish a latency or success-rate improvement.
- Closing a loading preview and requesting another capture in the same turn reopened it in
  the control. The new run left it closed and returned a skip. A simulated game turn reported
  the outstanding phone picture without prompting for it again.
- Two real playtest status calls with the tab hidden succeeded in 821 ms and 1000 ms. The call
  after returning to the tab took 461 ms. A timeout did not occur in that run. In timer-controlled
  tests, two retries after each of three hidden timeouts (build, status and stop) produced zero
  additional executions. A visible attempt ran in all three cases.
- A simulated two-model turn produced the free view first, then the stove, then the requested
  stove picture, then the sink. The targeted wait was recorded once. No paid model ran.

The [local comparison with Claude](bench/assistant-p0-2026-12-18.md) covers six complete turns,
one interrupted run and a replay of 20 historical background timeouts. The first targeted image
showed the requested model in three of three complete P0 runs and zero of three controls.
Production quality, cost and timing remain open.
