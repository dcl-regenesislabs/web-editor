# Prueba de cocina cooperativa

## Criterio previo

Comparar el mismo primer pedido de [co-op-kitchen](../ASSISTANT-BENCHMARK.md#the-prompts) en dos escenas nuevas de 16 parcelas con Opus 5.5, misma GPU y [opciones de Boedo](assistant-trio-2026-12-21.json). Un par exploratorio. A es `720e0988`. B recupera decisiones por género, la coordinación con interfaz y cámara y una comprobación de entrega con hasta una corrección. Sin vista móvil.

Por cada turno iniciado registrar tiempo total, primera imagen jugable y primer cobro comprobado en el transcript. Para acreditar el cobro deben desaparecer el pedido y aumentar las entregas y los puntos en Play. Incluir fallos, omisiones y tiempo de recuperación. Revisar instrucciones recibidas, lecturas de guías, cámara, indicación inicial, rutas de preparación, pedidos visibles, cierre de turno, edición posterior y costo estimado.

Conservar como candidato si B acredita el cobro, mantiene controles bilingües y mejora la legibilidad o la variedad sin perder las demás comprobaciones. Entre resultados equivalentes elegir el menor tiempo y, en caso de empate, menor costo. Si falla, revisar y repetir identificando cada intento. Sin dos resultados equivalentes no estimar un ahorro. Un par no justifica una conclusión general.

## Resultado del 21 de diciembre

**Se verificó un primer cobro en 3 min 34 s. El agente terminó 70,84 s más tarde que el control.** El control terminó sin jugar el primer pedido. El primer cobro de B2 llegó 11,24 s después de que A terminara de responder.

| Hito desde el pedido | A · 720e0988 | B2 · 0ae8087a |
|---|---:|---:|
| Primer build limpio | 162,957 s | 164,561 s |
| Primera imagen de juego | 186,261 s | 193,708 s |
| Primera entrega con puntos | Sin comprobar | 213,704 s |
| Entrega verificada después de corregir | Sin comprobar | 265,438 s |
| Fin del turno | 202,467 s | 273,303 s |
| Modelos completados | 16/16 | 18/18 |
| Costo estimado | USD 2,67 | USD 3,35 |

[Datos por intento](assistant-order-check-2026-12-21.json). Se iniciaron tres turnos. A completó 1/1, B completó 1/2. El primer intento B en `3dd8d410` recibió SIGTERM antes del build. El último evento observado fue a los 12,402 s. Faltan la duración final y el costo de ese intento. B2 incorpora el ajuste que distingue una comanda visible de un intento de servir y evita pedir otra validación después de una corrección ya probada. Las dos ejecuciones completas usaron el texto y contexto inicial idénticos, la misma versión del editor en Chrome de trabajo y el servicio de cada revisión. WebGPU NVIDIA Lovelace. El build de validación del repositorio se ejecutó en paralelo al inicio de B2. No hubo pausas de animación de más de 500 ms en A ni B2.

La diferencia de tiempo hasta el primer build fue de 1,60 s. La primera imagen tardó 7,45 s más en B2. El control esperó casi 10 s para que su ronda empezara. La secuencia de recoger, cortar y entregar en B2 ocupó 15,01 s la primera vez y 14,95 s en la repetición. En total, el paso desde la primera imagen hasta el primer cobro costó 20,00 s contando también la respuesta del modelo.

Los hitos de imagen y cobro usan la recepción de la respuesta del editor. El contador interno del servicio marcó 213,693 s hasta el primer cobro. Los 11 ms de diferencia corresponden a puntos de medición distintos. La comparación sigue el mismo criterio para ambos brazos. La validación posterior a la corrección ocupó 26,70 s de B2. Ambas corridas recuperaron un fallo al generar un modelo. La vista móvil permaneció cerrada.

### A · Control

![Cocina con tres recetas, vista detrás del jugador y primera comanda de ensalada](assistant-order-check-2026-12-21-a.jpg)

Generó ensalada, bife y choripán. Ya había tres secuencias distintas en esta corrida. Omitió la guía de interfaz y Camera Rig. Mostró la ensalada y salió de Play con marcador cero. El control de interfaz pasó. El código admite cuatro comandas pero limita a dos las tarjetas en pantallas de teléfono.

### B2 · Plan, comprobación y corrección

![Cocina tras la corrección con una indicación para tomar tomate y la tarjeta de ensalada](assistant-order-check-2026-12-21-b.jpg)

- Consultó las guías de cocina, interfaz y Camera Rig. Implementó ensalada en la tabla, choripán en la parrilla y milanesa en tabla y freidora. Agregó ayuda en dos idiomas, indicaciones que cambian según la tarea, y resultados con estrellas, puntos, entregas y pérdidas. La cola admite tres pedidos y el HUD recorta según el espacio. Falta verificar la visibilidad de los tres con la cola llena.
- El control de interfaz detectó una tecla en la ayuda para pantalla táctil. La corrección dejó F para cortar en escritorio y el botón del cuchillo en móvil. La segunda medición pasó.
- En Play el agente tomó el tomate, lo colocó en la tabla, mantuvo F, recuperó la ensalada y la sirvió. El pedido inicial salió de la cola, el contador pasó de 0 a 1 y el puntaje de 0 a 17. Después de editar la cámara, la validación pidió nueva evidencia y el agente repitió el recorrido con el mismo resultado. Son dos pruebas de un pedido en rondas diferentes. No se observaron errores de cliente ni servidor en estas pruebas.
- Las capturas conservaron la vista en tercera persona. El agente pasó de activación por zona a activación permanente. La segunda captura confirmó que el cambio de configuración no bastó.
- La escena final superó las recomendaciones de triángulos (228.256 frente a 160.000), materiales (117 frente a 81) y texturas (122 frente a 40). Faltan una ronda entera, el uso real de la segunda lengua, los platos calientes, la cooperación entre dos personas y la interacción táctil. Se inspeccionó el código del resumen de turno.

**Decisión.** Conservar como candidato de calidad para nuevas cocinas con puntaje. Hubo orientación contextual y una entrega comprobada antes y después de editar. El tiempo total aumentó un 35,0 % y el costo estimado de la corrida completa subió un 25,5 %. No hay evidencia de aceleración general ni de una mejora en variedad frente a este control. El mecanismo se activa al declarar `orderService` en el plan. El servicio no deduce el género a partir del texto del usuario.

## Aislamiento de la cámara fuera del cronómetro

Con el mismo terreno, inicio en (32, 0, 29) y Camera Rig en (32, 0, 32), escala (16, 4, 12) y ángulo de 55°, la [escena vacía](assistant-order-check-2026-12-21-camera.jpg) sí dio vista elevada en las tres pruebas. Se probó activación por zona, permanente y permanente después de medir la disposición de interfaz.

Se reconstruyó la cocina aparte con los comandos guardados. Dos reconstrucciones se detuvieron por dependencias de revisiones de modelos. La tercera usó el último script de cada modelo como creación inicial. La [ayuda bilingüe al entrar](assistant-order-check-2026-12-21-replay.jpg) ya aparecía en tercera persona antes de iniciar el turno. Continuó así después de empezar y tras la medición de interfaz. En esa reconstrucción faltó una animación de estación y quedaron modelos provisionales. Las pruebas originales de B2 no presentaron ese error. Esta reproducción parcial no determina la causa del problema. No se cambió el prefab.
