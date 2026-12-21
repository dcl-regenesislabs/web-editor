# Main frente a las mejoras acumuladas

21 de diciembre de 2026 · 3 pedidos nuevos · 6 sesiones reales · [Datos y configuración](assistant-main-all-2026-12-21.json)

**El conjunto acumulado tardó 51,76 s más (+21,15 %) y ganó un solo par.** Los tres proyectos funcionaron en ambas versiones. Los primeros resultados visibles llegaron antes en dos casos, pero completar y validar las tareas llevó más tiempo. No se alcanzó el umbral para recomendar el conjunto por velocidad.

| Pedido | main, s | Mejoras, s | Cambio en duración | Hito útil, main → mejoras | Costo estimado, USD |
|---|---:|---:|---:|---:|---:|
| Exposición 3D | 59,90 | 53,53 | −10,64 % | 55,13 → 35,89 | 0,775 → 0,673 |
| Panel interactivo | 34,24 | 48,01 | +40,21 % | 26,33 → 29,56 | 0,191 → 0,224 |
| Juego del volcán | 150,56 | 194,93 | +29,47 % | 105,41 → 84,23 | 0,621 → 1,036 |
| **Total** | **244,70** | **296,46** | **+21,15 %** | **186,86 → 149,68** | **1,587 → 1,933** |

El hito útil se definió por tarea. Se contó el primer encuadre que mostraba los tres instrumentos, la primera medición aprobada de la interfaz del submarino y la primera respuesta del juego que confirmaba progreso. Su suma bajó un 19,90 %. En la exposición aún faltaba una revisión y en el juego faltaba verificar el reinicio. Los tiempos se sumaron en milisegundos antes del redondeo. El costo estimado subió un 21,78 %.

## Decisión y próxima prueba

**Probaría primero el reinicio y los identificadores de los botones.** El primer 3/3 del volcán llegó antes en la variante, pero hubo que esperar 110,70 s más para recibir la respuesta final. Los errores se pueden reproducir sin generar arte nuevo.

1. Comparar el reinicio actual con uno que suspenda la detección hasta confirmar el regreso al inicio. Al activar la última runa, reiniciar y esperar dos segundos, se debe mantener 0/3. Registrar también el tiempo hasta poder jugar otra vez.
2. Comprobar antes de Play que tanto el botón como su texto tienen identificador. Si falla la medición, devolver juntos los elementos que faltan y evitar el clic por texto hasta corregirlos. Medir llamadas fallidas, repeticiones y tiempo al primer reinicio válido.
3. Repetir el juego con el mismo terreno y modelos, alternando un cambio por vez sobre la misma base de main. Mantener las mismas comprobaciones en ambos grupos. Separar el tiempo hasta la victoria del tiempo hasta la entrega.

La captura móvil automática se evitó en el juego y se conservó el control de interfaz. El ensayo no permite atribuir el resultado a una mejora individual. Tampoco mide la eficacia de la grilla de prefabs ni de Collection Field, porque ninguno de los pedidos requería esas herramientas.

## Contexto que recibió el agente

| Exposición fija por sesión | main | Mejoras |
|---|---:|---:|
| Instrucciones e índice de skills, caracteres | 82.159 | 70.649 |
| Herramientas y esquemas serializados, caracteres | 41.953 | 42.943 |
| **Suma fija** | **124.112** | **113.592** |
| Contexto inicial del proyecto, caracteres | 250 | 447 |

La exposición fija bajó un 8,48 %. Las herramientas crecieron 990 caracteres. La información adicional del terreno explica los 197 caracteres de contexto dinámico. Las llamadas del coordinador pasaron de 11 a 6 en la exposición, de 7 a 9 en el panel y de 18 a 23 en el juego. El total pasó de 36 a 38. Los caracteres miden texto expuesto. El costo también depende de los tokens generados, la caché y los trabajos paralelos.

## 1. Exposición de instrumentos

> Armá una exposición al aire libre de instrumentos gigantes en el claro. Quiero tres esculturas 3D originales sobre pedestales separados: un arpa dorada con cuerdas, un tambor rojo con dos baquetas y un xilófono de barras multicolor. Acomodalas en semicírculo para ver las tres al entrar. Es una exposición estática, sin juego ni carteles.

| main | Mejoras acumuladas |
|---|---|
| ![Exposición con sendero y esculturas en main](assistant-main-all-2026-12-21-A1.jpg) | ![Primera vista de los tres instrumentos en el claro](assistant-main-all-2026-12-21-B1.jpg) |

Se pidieron tres piezas grandes en semicírculo, con pedestales separados, un arpa dorada con cuerdas, un tambor rojo con dos baquetas y un xilófono multicolor. La inspección visual y los modelos finales confirman las tres piezas en ambos casos. El juego de cámara fue distinto. En la variante el avatar tapa parte del tambor desde la entrada. [Vista final desde arriba](assistant-main-all-2026-12-21-B1-final.jpg).

**La variante tardó 6,37 s menos.** El coordinador hizo 6 llamadas al modelo frente a 11. Con el contexto del terreno ya disponible, usó el claro y fijó el punto de entrada. En main generó también un sendero y vegetación. Hay una diferencia de alcance artístico aunque estén las tres piezas pedidas.

El primer encuadre completo llegó a los 55,13 s en main y 35,89 s en la variante. En la variante faltaba ajustar la base del xilófono. El agente revisó la pieza en primer plano y no repitió la toma general. La captura aérea final se obtuvo fuera del turno. Si se usa el último modelo entregado como hito, la diferencia cae a **0,96 s** (45,56 frente a 44,60 s).

Ambas versiones entregaron dos revisiones. La variante tuvo además un intento rechazado por exceder el límite de materiales y texturas. Los tres modelos finales sumaron 28.960 triángulos en main y 37.552 con las mejoras (+29,7 %), excluyendo el paisaje. No se midieron FPS. El agente de la variante describió el xilófono de la toma general como provisional aunque el registro y la imagen ya muestran el primer modelo. Conviene actualizar el estado de la revisión visual cuando llega cada archivo.

## 2. Instrumentos del submarino

> Para mi simulador de submarino, agregá solamente un panel de instrumentos en pantalla. Que muestre la profundidad en metros y dos botones, «Bajar» y «Subir». Arranca en 0 m, cambia de a 25 m por toque y tiene límites en 0 y 100 m. Al llegar a 100 m debe aparecer «Presión alta» y desaparecer cuando subo. Tiene que funcionar con mouse y touch sin tapar el centro de la pantalla.

| main a 100 m | Mejoras acumuladas a 100 m |
|---|---|
| ![Alerta del panel original](assistant-main-all-2026-12-21-A2.jpg) | ![Alerta del panel de la variante](assistant-main-all-2026-12-21-B2.jpg) |

**La variante tardó 13,77 s más.** Main terminó al pasar la medición del panel y parar Play. La variante hizo otra prueba con un inicio, cuatro clics en Bajar, una espera del aviso, un clic en Subir y la salida. Esa llamada llevó 7,43 s. La fase completa, incluida la respuesta del modelo, llevó 9,97 s. El primer chequeo de interfaz aprobado ya había llegado 3,23 s más tarde.

Tras cada turno se inició una partida de escritorio y se pulsó el centro de cada etiqueta a partir de las coordenadas medidas del HUD. Se comprobó la pantalla inicial y la que siguió a cada uno de los once clics. En ambos casos la profundidad siguió esta secuencia en metros.

`0 → 0 → 25 → 50 → 75 → 100 → 100 → 75 → 50 → 25 → 0 → 0`

«Presión alta» apareció en ambas lecturas a 100 m y desapareció al subir. Ambos paneles dejaron libre el centro, usaron DclButton y pasaron el chequeo de layout de teléfono. La prueba independiente verifica clics de escritorio. No se ejecutaron gestos en un teléfono físico. El aviso de main tiene una banda roja de fondo y el de la variante se superpone al paisaje con menos contraste.

Una prueba posterior útil sería medir una comprobación de botones integrada al primer Play, con el mismo recorrido en las dos ramas. Eso permitiría distinguir el tiempo de construcción del tiempo adicional de prueba.

## 3. Despertar del volcán

> Creá un minijuego solitario llamado Despertar del volcán. Al entrar ya puedo jugar. Tengo que pisar tres runas distintas para encender un volcán de cristal. Poné las runas a ras del suelo en (28,32), (32,36) y (36,32) del plano X,Z, y el inicio en (32,28). Cada una se ilumina al pisarla y cuenta una sola vez. Mostrá el progreso de 0/3 a 3/3. Al completar las tres, que el volcán haga erupción con chispas, aparezca «¡Despertó!» y un botón «Reiniciar» para volver a jugar. Sin temporizador.

| main al completar las runas | Mejoras acumuladas al completar las runas |
|---|---|
| ![Volcán y victoria de main](assistant-main-all-2026-12-21-A3.jpg) | ![Chispas y victoria de la variante](assistant-main-all-2026-12-21-B3.jpg) |

El juego concentra **44,37 s de los 51,76 s adicionales**. En las dos versiones se verificó por separado la secuencia de progreso `0 → 1 → 1 → 1 → 2 → 3 → 0`. Se volvió al inicio después de la primera runa, se pisó la misma otra vez, se activaron las dos restantes y se pulsó Reiniciar. Se comprobó el mensaje de victoria, la luz de las runas, el contador, el regreso a (32, 28) y el 0/3 después de esperar. Ninguna de las dos repeticiones independientes tuvo errores del motor.

| Hito o duración en segundos | main | Mejoras |
|---|---:|---:|
| Primer build limpio | 48,14 | 64,26 |
| Primera medición de interfaz aprobada | 57,54 | 170,14 |
| Primera respuesta de Play que muestra progreso, ya en 3/3 | 105,41 | 84,23 |
| Tiempo restante hasta la respuesta final | 45,16 | 110,70 |
| Total del turno | 150,56 | 194,93 |

El primer avance es el momento en que el agente recibió el resultado de un lote de acciones. La primera runa se encendió antes. Los tiempos de cada fila no son sumables salvo la primera observación de progreso y el tiempo restante.

**Qué agregó tiempo**

- Main hizo un volcán de cristal y usó discos lisos para las runas. La variante encargó además un modelo de runa con grabados que usó tres veces. [Vista inicial de main](assistant-main-all-2026-12-21-A3-start.jpg) y [vista inicial de la variante](assistant-main-all-2026-12-21-B3-start.jpg).
- Main pagó 22,38 s por una captura móvil. La variante llegó a 3/3 unos 21,17 s antes y terminó 44,37 s después. Los 65,54 s adicionales posteriores a la primera victoria explican el cambio de signo.
- Las dos versiones reactivaron la última runa durante el regreso al inicio. Ambas agregaron una pausa y verificaron el reinicio. Main usó 1,5 s y la variante 1 s.
- En la variante faltaban identificadores de los controles y sus textos. La primera reparación identificó los contenedores, pero quedaron etiquetas sin medir. El clic por texto falló dos veces. La tercera medición pasó después de identificar las etiquetas. Se registraron 14 ediciones de archivo frente a 3, y 11 llamadas a Play frente a 6. Estas operaciones se superponen con los tiempos de la tabla.
- Una tanda de tres cambios de la variante falló porque Play seguía activo. Se repitió al detenerlo. Otro pedido intentó colocar el prefab inexistente `builtin:none`. Se cuentan como cuatro problemas internos en tandas aunque la herramienta exterior haya respondido correctamente.

En la variante se ven chispas en la captura de victoria. La cámara del recorrido original de main recortó la parte alta del volcán. Para comprobar el efecto se reprodujeron las operaciones guardadas en un proyecto nuevo, sin volver a llamar al modelo ni alterar el tiempo del ensayo. El sistema de partículas de main estaba activo a 3,8 m y [la cámara lateral confirmó las chispas](assistant-main-all-2026-12-21-A3-sparks.jpg).

## Cómo se hizo

Se escribieron tres pedidos en español y se contrastaron con los ensayos y transcripciones locales disponibles. Cada uno se envió **una vez a cada versión** en un proyecto nuevo, con el mismo texto, modelo y estado inicial. Orden de ejecución A1, B1, B2, A2, A3 y B3. Se cerró cada pestaña antes de comenzar la siguiente sesión.

- **A** usó `origin/main` en `d8a5eff4`, obtenido con fetch y compilado en una copia separada con su propio lockfile.
- **B** usó el trabajo local sobre `0469684c` con las mejoras acumuladas en contratos, servicio, editor, herramientas, skills y prefabs. Se activaron el índice compacto, la grilla, Collection Field, la coordinación de posiciones, la búsqueda por secciones, la selección de objetivos al caminar y la interfaz resumida del módulo de juego. La apertura de Mobile Preview quedó reservada a un pedido explícito.
- Ambas usaron Claude Opus 5.5, Scene Kit, Studio, modelos y coordinador rápidos, sin precalentar caché ni revisión de código opcional. Cada versión recibió su propio contexto de la escena, paquete del editor, catálogo, worker de modelos y servicio del asistente. La variante recibió información del terreno que falta en main. El host y el motor WebGPU de la RTX 4070 fueron comunes. Las sesiones se ejecutaron en primer plano.
- Se excluyeron dos variantes descartadas en ensayos anteriores. La inspección anticipada de arte alargó el turno y el chequeo acelerado del HUD perdió un elemento. El reloj de pestañas ocultas quedó inactivo. Tener una herramienta disponible no implica que se haya usado.

El tiempo va desde enviar la solicitud hasta cerrar el turno. La carga del editor, el inicio de sesión y las pruebas independientes posteriores quedan fuera del reloj. Un intento previo de abrir el primer proyecto se interrumpió antes de enviar el pedido porque el escenario vacío incluía la entidad Terrain. Se corrigió la comprobación inicial. No hubo consumo del modelo en ese intento.

Se fijó un umbral de decisión del 10 % en tiempo total, al menos dos pares más rápidos y calidad comparable. Una tarea incompleta no suma ahorro. Se registran los tres intentos por brazo y se separan los pares verificados. La muestra permite detectar regresiones concretas. Hay un solo intento por combinación, diferencias en el alcance artístico, variación de caché y diferencias de código entre ramas, incluida la actualización de Pi y del kit de interfaz en main. Los resultados describen el conjunto de versiones y pedidos, no el aporte aislado de cada optimización.

## Recalcular los totales

Desde la raíz del repositorio, con Node 24, el siguiente comando suma los tiempos y costos del JSON y separa los pares verificados. Las capturas y las mediciones de los controles se evaluaron fuera del turno. Los textos citados son pedidos sintéticos de prueba.

```sh
node packages/service/scripts/bench-pairs.ts docs/bench/assistant-main-all-2026-12-21.json
```
