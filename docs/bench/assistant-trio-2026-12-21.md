# Tres pedidos nuevos en main y con las mejoras acumuladas

21 de diciembre de 2026 · 6 sesiones reales · [Datos por sesión](assistant-trio-2026-12-21.json)

**El tiempo total bajó 53,51 s (22,7 %) y se ganaron dos de los tres pares.** El juego aportó 47,94 s del ahorro neto. Las compuertas ahorraron 8,44 s. Los buzones tardaron 2,87 s más. Al excluir el juego quedan 5,58 s de ahorro entre los otros dos pedidos (5,2 %).

| Pedido | main, s | Mejoras, s | Cambio de tiempo | Primer hito, s | Costo estimado, USD |
|---|---:|---:|---:|---:|---:|
| Buzones | 41,34 | 44,20 | +6,9 % | 27,55 → Sin registro | 0,726 → 0,628 |
| Compuertas | 65,47 | 57,03 | -12,9 % | 45,93 → 36,28 | 0,407 → 0,239 |
| Correo nocturno | 128,55 | 80,61 | -37,3 % | 83,58 → 68,84 | 0,495 → 0,556 |
| **Todos los intentos** | 235,36 | 181,85 | -22,7 % | 157,06 → Sin registro | 1,627 → 1,423 |
| **Solo pares verificados** | 194,02 | 137,64 | -29,1 % | 129,51 → 105,12 | 0,902 → 0,795 |

Los porcentajes usan main como denominador. Una variación negativa indica una entrega más rápida. Se redondeó después de sumar los milisegundos. Falta una imagen conjunta de los buzones durante el turno B, por lo que su tiempo al primer hito queda sin registrar.

El resultado con las tareas que cumplieron todos los requisitos fue **56,38 s menos (29,1 %)** en dos pares. Sus primeros hitos llegaron en 105,12 s acumulados frente a 129,51 s, una mejora del 18,8 %. Ambos cumplieron el objetivo de velocidad y el costo conjunto bajó un 11,8 %. El conjunto de tres sigue sin superar el criterio de calidad por las animaciones de los buzones. La muestra es demasiado pequeña para proyectar estos porcentajes a todos los pedidos.

## Qué conservaría y qué probaría

- **Conservar la agrupación de hijos y el reinicio local.** La primera ahorró menos de un segundo en esta escena. El juego tuvo una diferencia mucho mayor en las pruebas posteriores al primer build. Conviene repetir ese flujo con otros juegos para medir cuánto varía.
- **Revisar las órdenes de arte estático.** Ambos agentes dejaron animaciones activas. Probar que el pedido de escena estática llegue a cada artista y comprobar los componentes de animación al entregar. Medir además si el encuadre final muestra todas las piezas sin que el avatar las tape.
- **Mantener separadas las dos comparaciones con main.** En la [serie anterior](assistant-main-all-2026-12-21.md) el conjunto tardó un 21,15 % más. Cambiaron los prompts y el código. La diferencia entre esos dos porcentajes no mide el efecto de la última optimización.

El costo estimado total bajó un 12,6 %. Las llamadas del coordinador pasaron de 47 a 25. Ningún turno abrió una vista móvil. En ambos grupos se observaron cero cuadros sin foco y cero pausas de más de 500 ms durante los turnos medidos. El editor perdió el foco durante parte de la auditoría del último juego, ya fuera del reloj.

La exposición fija por sesión, sumando instrucciones, índice y herramientas serializadas, pasó de 124.112 a 113.421 caracteres. El contexto inicial de la escena pasó de 250 a 447 caracteres porque B recibió información del terreno. Los caracteres describen el texto expuesto y no equivalen a tokens facturados.

### 1. Buzones con luces independientes

> En el claro quiero una estación de correo futurista al aire libre. Hacé tres buzones 3D distintos, uno rojo con forma de cohete, uno azul con aletas de pez y uno amarillo con alas de abeja. Ubicalos en fila mirando hacia la entrada, en (27,34), (32,34) y (37,34) del plano X,Z. Que cada uno tenga su propia luz blanca arriba como objeto hijo para que pueda moverlos con su luz. Que se vean los tres juntos al entrar. Es una escena estática.

Ambos editores colocaron correctamente los tres buzones. La inspección confirmó las coordenadas pedidas, tres luces blancas a 2,3 m y tres vínculos padre-hijo distintos. En las dos escenas el pez y la abeja quedaron con animaciones en bucle pese al pedido de una escena estática. Por eso ambas quedan fuera del cálculo estricto de trabajo equivalente terminado.

| Medida | main | Mejoras |
|---|---:|---:|
| Turno completo | 41,337 s | 44,204 s |
| Creación de las tres luces | 907 ms | 171 ms |
| Primer encuadre con las tres piezas visibles | 27,553 s | Sin evidencia dentro del turno |
| Llamadas del coordinador | 12 | 7 |
| Revisiones de modelos | 3 | 2 |

En B la medición de espera por el modelo de una pieza registró 15,195 s. Esa espera puede solaparse con otros trabajos. Main carece de una muestra equivalente. Para la siguiente prueba conviene medir si se puede revisar el conjunto antes de pedir primeros planos sin alargar la entrega.

La telemetría de la variante confirmó un grupo de tres hijos, aplicados los tres y sin reintentos. El ahorro de **736 ms** en esa llamada convivió con **2,867 s más** de turno total. En la variante el avatar [tapó el buzón central](assistant-trio-2026-12-21-B1-entry.jpg) en la última toma. En main [las tres piezas se vieron juntas](assistant-trio-2026-12-21-A1-entry.jpg) antes de las últimas revisiones. La auditoría posterior usó la misma cámara elevada en ambos casos, fuera del reloj.

| main | Mejoras |
|---|---|
| ![Buzones finales de main](assistant-trio-2026-12-21-A1.jpg) | ![Buzones finales de la variante](assistant-trio-2026-12-21-B1.jpg) |

### 2. Compuertas

> Armá solo una interfaz para operar dos compuertas de una estación espacial. Mostrá botones «Interior» y «Exterior» y un indicador de estado. Al empezar dice «Sellada». Si toco un botón, se abre esa compuerta y el indicador dice «Interior abierta» o «Exterior abierta». Volver a tocarla la cierra. Si intento abrir la otra mientras hay una abierta, rechazalo, mostrá «Bloqueada» y mantené abierta la original. Quiero poder usarlo con mouse o touch y ver libre el centro de la pantalla.

Ambas versiones pasaron los ocho clics y terminaron en «Sellada». La primera validación de interfaz pasó de 45,928 s a 36,282 s. La versión B hizo cuatro lecturas frente a ocho lecturas y cinco búsquedas de main. Las llamadas del coordinador bajaron de 18 a 8. Parte del ahorro se consumió en dos cambios de código y tres compilaciones, frente a una compilación de main. B corrigió el manejo de solicitudes rechazadas y limpió el aviso de bloqueo al recibir una orden válida.

Se probaron ocho pulsaciones en el orden Interior, Exterior, Interior, Exterior, Interior, Exterior, Interior, Interior. La auditoría espera ver ambas aperturas, el bloqueo en los dos sentidos, los cierres y otra apertura seguida de cierre. El estado inicial y final debe ser «Sellada».

La última pulsación de mi primera auditoría de B cayó sobre el indicador «Interior abierta» porque el botón ya decía «Interior (cerrar)». Repetí el control de las dos versiones seleccionando únicamente las etiquetas con un control interactivo. Para ello reproduje las operaciones de edición guardadas sin generar otra respuesta del modelo. Los tiempos de las sesiones originales se conservaron. Se comprobó el diseño con `mobile_check` y las pulsaciones en escritorio. No se probaron gestos en un teléfono físico.

| main | Mejoras |
|---|---|
| ![Interbloqueo en main](assistant-trio-2026-12-21-A2.jpg) | ![Interbloqueo en la variante](assistant-trio-2026-12-21-B2.jpg) |

### 3. Correo nocturno

> Creá un juego individual de recolección llamado Correo nocturno. Arranco en (32,27) y tengo que juntar cuatro sobres dorados flotantes caminando cerca de ellos. Colocalos en (26,31), (26,38), (38,38) y (38,31) del plano X,Z. Cada sobre desaparece al recogerlo y suma una sola vez. Mostrá el contador de 0/4 a 4/4. Al completar el recorrido aparece «Correo listo» y un botón «Otra ronda». Al pulsarlo debo volver al inicio con los cuatro sobres y el contador en cero, listo para jugar otra vez. Sin reloj ni menú inicial.

**El juego ahorró 47,937 s**. La primera compilación correcta se adelantó 1,251 s. Los otros 46,686 s se ganaron después de ese hito. El mayor cambio se produjo durante la validación y las reparaciones.

| Hito desde el pedido | main | Mejoras |
|---|---:|---:|
| Primera compilación correcta | 35,193 s | 33,942 s |
| Primer control de interfaz aprobado | 71,219 s | 51,874 s |
| Primera respuesta que confirma progreso | 83,581 s | 68,838 s |
| Primera prueba que confirma reinicio en cero | 121,537 s | 68,838 s |
| Entrega | 128,549 s | 80,612 s |

Los hitos se miden al recibir la respuesta de la herramienta. En main el primer recorrido informó la victoria con 4/4. En la variante, una sola llamada confirmó 1/4, la victoria y la vuelta a cero. La diferencia entre hitos refleja también cómo el agente agrupó sus comprobaciones.

Main corrigió un control de interfaz fallido y, tras detectar 1/4 en el reinicio, modificó el script para suspender la recolección durante 1,2 s. La variante usó [LocalRestart](../../packages/kit/runtime-modules/localRestart.ts) desde la primera escritura y esperó a completar el traslado. Aprobó el primer control de interfaz y el primer reinicio. Además agregó un cielo de atardecer. Ambas versiones generaron un modelo de sobre reutilizado en cuatro ubicaciones y lo revisaron una vez. Ninguna usó Collection Field. El costo de B subió un 12,27 % en este juego, por encima del umbral de alerta del 10 % por tarea.

| Resultado | main | Mejoras |
|---|---|---|
| Inicio | ![Cuatro sobres en main](assistant-trio-2026-12-21-A3-start.jpg) | ![Cuatro sobres en la variante](assistant-trio-2026-12-21-B3-start.jpg) |
| Llegada a 4/4 | ![Victoria en main](assistant-trio-2026-12-21-A3.jpg) | ![Contador en 4/4 en la variante](assistant-trio-2026-12-21-B3.jpg) |

En la captura de B se ve el 4/4 aunque todavía falta el cuadro de victoria. El árbol de interfaz y el estado de Play ya informaban «Correo listo» y «Otra ronda». El clic sobre ese botón devolvió al jugador al inicio. El control de puntuación se hizo sobre el estado de la interfaz y se cotejó con los objetos visibles de la escena.

Ambos juegos pasaron la auditoría independiente. La secuencia de puntos fue 0, 1, 1, 1, 2, 3, 4, 0, 1 al comenzar, ir al primer sobre, volver al origen, repetir el primero, pasar por los tres restantes, reiniciar y recoger el primero otra vez. Los objetos visibles en las cuatro posiciones fueron 4, 3, 3, 3, 2, 1, 0, 4, 3. En ambos casos el reinicio devolvió al jugador a (32, 27) en el plano X,Z.

## Qué significa esta comparación

Se usaron dos versiones completas. A corresponde a `origin/main` tras actualizar el remoto, en `d8a5eff4`. B corresponde a `perf/assistant-iterations` en `cb4cb173`, con las [optimizaciones acumuladas](../ASSISTANT-MEASUREMENTS.md) y la [agrupación automática](assistant-child-batches-2026-12-21.md). Las ramas divergieron en `1d3acaef`. Main también trae cambios propios, entre ellos instrucciones para el kit de interfaz. Estos datos no aíslan la contribución de un commit.

- Una ejecución por combinación, en orden A1, B1, B2, A2, A3, B3. Proyecto vacío e invitado nuevo cada vez. Se comprobó el texto de cada solicitud en la transcripción. Se usó el contexto de escena generado por cada versión.
- Se ejecutaron el servicio del asistente y sus herramientas reales en el editor local usando el puente de automatización. Cada versión usó su paquete web, catálogo, worker de modelos y servicio. El explorador, Chrome 159 y la GPU NVIDIA Lovelace fueron comunes. La instrumentación registró el foco y los cuadros de cada turno. La variante envió además las muestras por llamada que admite su cliente. En main faltan esos contadores.
- Claude Opus 5.5, Scene Kit, Studio, coordinador y modelos rápidos. Sin calentamiento explícito de caché ni revisión opcional de código. En B se habilitaron índice compacto, búsquedas de skills por sección, grilla de prefabs, Collection Field, coordinación de posiciones, objetivos en vivo y API resumida de módulos. Se mantuvieron apagadas las variantes descartadas de vista anticipada y validación rápida de interfaz.
- El reloj va desde enviar el pedido hasta la respuesta final. Las pruebas independientes se hicieron después. Se excluyen del reloj el arranque, el ingreso de invitado y la auditoría. El costo es el estimado del proveedor. Los tiempos de herramientas simultáneas pueden solaparse.
- Se fijó como criterio ahorrar al menos 10 % en el tiempo total, ganar dos de tres pares y cumplir la calidad pedida en todos. Se marcó como alerta un aumento de costo mayor al 10 %. Se informa el tiempo invertido tanto en trabajos completos como incompletos. El cálculo de ahorro válido incluye solo pares que cumplieron en ambos lados. Con un intento por combinación no se puede establecer una mejora general.
- Los hitos se eligieron antes de ejecutar. Para los buzones se pidió la primera imagen con los tres diseños visibles juntos. Para el panel se tomó el primer control de interfaz aprobado después de compilar. Para el juego, la primera evidencia de progreso en el contador. Una imagen de auditoría posterior no reemplaza un hito faltante.

### Recalcular los totales

Desde la raíz del repositorio, con Node 24, ejecutar el comparador sobre los [datos de esta prueba](assistant-trio-2026-12-21.json).

```sh
node packages/service/scripts/bench-pairs.ts docs/bench/assistant-trio-2026-12-21.json
```
