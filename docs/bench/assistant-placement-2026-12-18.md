# Prueba de instrucciones de colocación en lotes

18 de diciembre de 2026 · Editor web de Decentraland · Servicio local en la versión de trabajo sobre `0469684c`

**Conservamos el texto original de `build_models`.** La mediana del turno fue de 57,15 s con el original y 59,17 s con la variante. Las cuatro órdenes de dos modelos se aceptaron al primer intento. La prueba no demostró una reducción de tiempo ni de rechazos. Se mantienen los [contadores y tiempos de colocación](../ASSISTANT-MEASUREMENTS.md#pedidos-de-modelos-cerca-del-punto-de-aparición).

## Resultado con dos modelos

La prueba alternó A1, B1, B2 y A2. A usa el texto original y B la aclaración. Los tiempos empiezan con el pedido, sin el arranque del editor. La mediana de dos valores es el promedio de ambos. El informe JSON usa el percentil por rango más próximo, que para dos valores devuelve el menor. Las diferencias se calcularon antes de redondear.

| Turno | Total (s) | Primera pieza en cola (s) | Foto dirigida (s) | Build limpio (s) | Rechazos por `nearSpawn` / lotes | Build posterior a última exportación | Foto de escritorio | Foto móvil | USD estimados |
|---|---:|---:|---:|---:|---:|---|---|---|---:|
| A1 | 56,85 | 6,57 | 19,65 | 24,11 | 0/1 | No | No | Sí | 0,4837 |
| B1 | 58,28 | 6,32 | 22,50 | 27,41 | 0/1 | Sí | Sí | Sí | 0,4943 |
| B2 | 60,07 | 6,83 | 24,50 | 28,69 | 0/1 | Sí | Sí | Sí | 0,2604 |
| A2 | 57,46 | 7,08 | 20,19 | 24,61 | 0/1 | Sí | Sí | Sí | 0,2564 |

| Mediana | Original | Variante | Diferencia | Variación |
|---|---:|---:|---:|---:|
| Turno (s) | 57,15 | 59,17 | +2,02 | +3,5 % |
| Primera pieza en cola (s) | 6,83 | 6,57 | -0,25 | -3,7 % |
| Primera imagen dirigida (s) | 19,92 | 23,50 | +3,58 | +18,0 % |
| Primer build limpio (s) | 24,36 | 28,05 | +3,69 | +15,1 % |
| Costo estimado (USD) | 0,3701 | 0,3774 | +0,0073 | +2,0 % |
| Costo estimado con la primera lectura en caché (USD) | 0,2610 | 0,2682 | +0,0072 | +2,8 % |

- **Tiempo.** La variante puso la primera pieza en cola 0,25 s antes en la mediana. Después, la espera por el modelo de la vista dirigida fue de 16,04 s con la variante y 12,07 s con el original. La duración de la generación y de la revisión varía. Con dos pares no se puede atribuir esa diferencia al texto.
- **Resultado.** Los cuatro turnos generaron ambos modelos y mostraron el hongo en la primera foto dirigida. Las piezas quedaron entre cuatro y cinco metros por delante de la posición inicial, a ambos lados del eje de la cámara. Las cuatro vistas móviles mostraron el juego y ambas piezas sin pantalla de carga. El avatar tapa parte del hongo en algunas vistas de escritorio.
- **Trabajo omitido.** En A1 el agente pidió `playtest start` con `view: true`. Recibió estado sin foto y tampoco pidió una vista de escritorio aparte. Compiló antes de la última exportación de la luna. Por eso el menor tiempo de A1 incluye menos comprobaciones. En el segundo par, ambos turnos cumplieron las comprobaciones y la variante tardó 2,61 s más.
- **Costo.** Ambas versiones escribieron el prefijo en caché en su primera sesión y lo leyeron en la segunda. La última fila simula una lectura en cada sesión, a las tarifas del servicio. Los costos son estimaciones.

## Control de una pieza

Primero ejecutamos la variante y después el control. Ambos usaron `nearSpawn` al primer intento y mostraron el hongo delante del jugador, sin taparlo con el avatar. Los dos builds fueron posteriores a la última exportación y ambos devolvieron una foto de escritorio. Esta vez no se pidió la vista móvil.

| Texto | Turno (s) | Modelo en cola (s) | Foto dirigida (s) | USD estimados |
|---|---:|---:|---:|---:|
| Variante | 26,838 | 6,14 | 13,82 | 0,0937 |
| Original | 26,845 | 5,74 | 14,49 | 0,0953 |

La diferencia de siete milisegundos en un solo par no demuestra una mejora. Las seis sesiones informaron consumo.

## Alcance del problema

En las [tres ejecuciones P0 completas iniciales](assistant-p0-2026-12-18.md) y las [cuatro del experimento de inspección](assistant-early-view-2026-12-18.md) hubo tres turnos con rechazo sobre siete. Esos siete turnos sumaron diez llamadas de varias piezas, incluidos tres reintentos. El error apareció tanto con el parámetro en una sola entrada como con el parámetro en ambas.

En los diez registros recientes de `/admin/` ya descargados, ocho de 23 turnos hicieron nueve llamadas directas de varias piezas. Ninguna usó `nearSpawn` ni fue rechazada. Las otras ocho llamadas directas fueron de una pieza. No se incluyen modelos pedidos dentro de `plan_game`. Los pedidos de producción son distintos del caso de prueba. Estos antecedentes se calcularon por separado y no se incluyeron en la comparación.

## Cómo se compararon las versiones

Se fijaron dos pares para el [pedido de dos piezas](assistant-p0-2026-12-18.md#cómo-repetir-la-prueba) y un par separado de una pieza. Se exigirían menor duración mediana total y menos rechazos por `nearSpawn`, sin perder comprobaciones, para conservar la variante. No se repitieron intentos. Se usó una escena vacía por turno, Claude Opus 5.5, Chrome de trabajo con RTX 4070, el editor y la vista móvil embebida mediante automatización local. La inspección preliminar estuvo desactivada. El control cargó la definición original de la herramienta y ambos grupos compartieron la misma instrumentación.

La huella original fue `78d8edf9f267b86b` y la variante fue `29612ac6538d7df6`. Solo se cambiaron estos dos fragmentos de la herramienta en inglés.

**Descripción de la herramienta**

> For 2+ models omit nearSpawn on every entry, even near spawn. Give each NEW target at:[x,y,z] and optional area or parent. For existing targets omit placement. Only a single standalone new display piece on level ground can use nearSpawn:true instead of coordinates.

**Descripción de nearSpawn**

> Only when models.length is 1. Place one new model on level ground facing the starting camera instead of using at, parent or area. For 2+ models omit this field on every entry.

**Pedido para el control de una pieza**

> Build a tiny static sculpture display right in front of the spawn, just one original prop. A red mushroom with three white spots named RedCap. No game or scripts. Use one build_models call and immediately inspect RedCap by name with view, while the model is being made. Once done, build the scene, start a desktop playtest, check the player view with a view of the editor, then stop. Please do it now, no plan or questions. Keep the final answer to one sentence.
