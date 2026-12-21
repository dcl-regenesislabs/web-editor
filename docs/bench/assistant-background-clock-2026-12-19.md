# Validar una escena mientras el creador usa otra pestaña

19 de diciembre de 2026 · Editor local sobre `0469684c` · Chrome 159 · WebGPU NVIDIA Lovelace

**El turno completo con Claude tardó 5,49 s menos en la mediana, una reducción del
14,81 %.** Ganó los cuatro pares. Quedó por debajo del umbral del 15 % y sigue como opción
experimental, desactivada por defecto. La medición cubre una validación repetida sobre
una escena existente. No reprodujimos los vencimientos largos de las sesiones de
`/admin`. Queda abierta la causa de esos 63 minutos acumulados en el histórico.

## Qué se midió

Un turno de validación de Game Flow con la pestaña del editor oculta. Se comparó el
temporizador de la página con un Web Worker que avisa cuando se cumple una espera.
Se usó el [criterio acordado](assistant-candidates-2026-12-19.md#1-mantener-el-motor-respondiendo-durante-las-verificaciones)
de al menos 15 % menos en la mediana y tres victorias en cuatro pares, manteniendo las
comprobaciones. El resultado útil para esta tarea es la primera confirmación de movimiento
tras un build limpio. Registramos también el instante de ese build y el final del turno.

## Turnos con Claude Opus 5.5

Se alternó qué versión empezaba cada par. Cada celda doble muestra página / worker.
Los tiempos se expresan en segundos desde el pedido.

| Par | Primero | Turno completo | Primer build limpio | Movimiento confirmado | Llamadas al modelo |
|---|---|---:|---:|---:|---:|
| 1 | Worker | 36,652 / 30,950 | 1,730 / 1,706 | 15,338 / 13,315 | 6 / 6 |
| 2 | Página | 35,988 / 31,295 | 1,873 / 1,677 | 17,081 / 13,685 | 3 / 6 |
| 3 | Worker | 37,549 / 31,918 | 1,657 / 1,778 | 15,867 / 12,989 | 6 / 6 |
| 4 | Página | 38,239 / 34,687 | 1,500 / 1,853 | 17,108 / 14,262 | 7 / 7 |
| **Mediana** | | **37,1005 / 31,6065** | **1,6935 / 1,7420** | **16,474 / 13,500** | **6 / 6** |

El movimiento se confirmó 2,97 s antes (18,1 %). El primer build limpio se demoró
unos 49 ms más. Las seis herramientas juntas pasaron de 28,65 a 23,21 s de mediana.
En el segundo par el control agrupó más herramientas por mensaje. Se conservó ese
turno tal como ocurrió. Los ocho turnos completaron las seis acciones en orden,
sin errores de ejecución, reintentos, cambios de visibilidad ni validaciones pendientes.
Cada respuesta informó la distancia observada, la fase `lobby` y C2. La captura
mostró Start y los ocho cierres volvieron a edición.

La tecla de 500 ms duró 533–1.334 ms en el control y 500–502 ms con el worker.
La distancia varió de 3,25 a 9,83 m y de 1,63 a 6,54 m respectivamente. El tiempo
de pulsación es más preciso. Para pruebas que exijan llegar a una posición hay que
comprobar la posición final. Cada versión mantuvo su propio invitado y avatar.

El costo estimado mediano fue USD 0,0799 con la página y USD 0,0843 con el worker.
Los cuatro turnos sumaron USD 0,3017 y USD 0,5467 respectivamente. El primero de
toda la serie usó worker y escribió 48.131 tokens en caché frente a 2.355–2.773 en
los demás. Con esta muestra no se puede atribuir la diferencia de costo al temporizador.

## De dónde sale la demora

En una página oculta, diez esperas encadenadas de entre 50 y 500 ms tardaron entre
923 y 1.000 ms **cada una** con el reloj de la página. En el worker la primera espera
de 100 ms tardó 104 ms y las nueve siguientes dieron lo pedido al redondear a milisegundos.
En el editor, varias de estas esperas se encadenan al iniciar, mover y detener al jugador.
El motor también reduce su ritmo en segundo plano. Se mantuvieron su configuración y los
plazos de las herramientas.

En el diagnóstico con las seis herramientas directas, los tres ciclos visibles tardaron
11,53, 23,20 y 8,54 s. Los tres ocultos tardaron 35,38, 30,94 y 30,15 s. En cada grupo
el primero recargó la escena. Una ventana visible podía estar detrás de otra.
Un intento adicional de 34,78 s volvió al primer plano durante la revisión móvil.
Se excluyó por visibilidad mixta y se esperaron otros cinco minutos antes de seguir.

La mediana de la pulsación de W pasó de 501 a 1.334 ms al ocultar la pestaña.
En la revisión móvil se contaron cuatro nodos visibles en primer plano y tres en segundo.
El nodo de diferencia corresponde a `hud:modals:0`, un marcador interno de un píxel
que [las reglas visuales](../../packages/ui/src/ai/mobile-rules.ts) excluyen.
En ambos grupos ocultos se verificaron el botón Start, su texto y `hud:top:0`.
La regla C2 detectó botones táctiles que la escena no lee. Reproducir esa advertencia
en la misma escena era parte de la prueba.

## Cuánto cambia el trabajo del editor

Se aisló el efecto con las seis llamadas consecutivas, sin modelo. Con recarga,
el único par pasó de 35,38 a 28,61 s. Con la escena ya compilada se midieron
cuatro pares alternados aparte. Cada fila corresponde al mismo orden de herramientas.

| Par | Primero | Página | Worker | Duración real de W en ms, página / worker |
|---|---|---:|---:|---:|
| 1 | Página | 30,509 s | 23,055 s | 735 / 501 |
| 2 | Worker | 30,335 s | 23,547 s | 1.334 / 500 |
| 3 | Página | 30,147 s | 24,418 s | 1.335 / 500 |
| 4 | Worker | 30,386 s | 24,296 s | 1.333 / 501 |
| **Mediana** | | **30,361 s** | **23,922 s** | **1.333,5 / 500,5** |

La reducción fue del 21,2 %. Las mayores diferencias de medianas estuvieron en la
acción de movimiento (6,00 a 3,50 s) y el inicio de Play (7,30 a 5,50 s).
El build sin cambios tardó 0,57 y 0,68 s respectivamente. Las medianas de etapas
no son aditivas. La distancia mediana recorrida bajó de 9,03 a 3,28 m, frente a
4,07 m en el diagnóstico visible. Incluso con una pulsación precisa, la distancia
depende de los cuadros del motor.

En el cuarto par con worker, Play ya mostraba el botón al iniciar pero todavía faltaba
`game.state.flow.phase`. La fase fue `lobby` al mover y al consultar el estado.
Se conserva la duración y se cuentan solo **tres victorias con información completa
desde el inicio**. Los ocho ciclos dieron build limpio, movimiento, captura con C2,
cero errores de ejecución y retorno a edición. Hubo entre 105 y 114 comandos al motor
con la página y entre 108 y 111 con el worker. El worker recibió 78 o 79 pedidos de
temporización por ciclo. Faltan mediciones de CPU, batería y memoria.

## Próxima decisión

En los turnos con Claude, `mobile_check` dedicó una mediana de 7,55 s a iniciar
Play en móvil con el control, y 5,77 s con el worker. Con el worker la revisión
completa midió 9,14 s en su reloj interno. [La revisión](../../packages/ui/src/ai/mobile-check.ts)
llama a [playtest](../../packages/ui/src/ai/playtest.ts) para iniciar la escena en
móvil. Ese inicio también consulta el estado del juego, el HUD y los errores. La
revisión descarta la respuesta y vuelve a leer la interfaz. Cambiar de plataforma
requiere reiniciar y la lectura inicial puede dar tiempo a que se estabilice la escena.

Medir por separado el reinicio, la consulta al juego y la lectura del HUD. Ensayar
reutilizar la primera observación cuando siga vigente. Comparar cuatro pares con
y sin modales, incluyendo una edición antes del build. Mantener el criterio del 15 %
del turno, con al menos tres victorias, controles completos desde el inicio y la
misma detección de errores y de elementos interactivos. Los 5,77 s incluyen trabajo
obligatorio y no equivalen al ahorro posible.

## Cómo repetir la comparación

1. Generar dos versiones del editor web con el mismo resto de la configuración.
   El interruptor es de compilación. El control es el valor predeterminado.

   ```sh
   DCL_VALIDATION_WORKER=0 npm run build -w @dcl-editor/web
   # Guardar el primer dist antes de generar el segundo.
   DCL_VALIDATION_WORKER=1 npm run build -w @dcl-editor/web
   ```

2. Usar una sesión de invitado aislada por versión en el mismo host. Crear una
   escena Blank y colocar `game-flow` en (32, 0, 30). Mantener oculta la pestaña
   por al menos 300 s antes de medir. Reiniciar esa espera si cambia la visibilidad.
   Terminar cada ciclo en edición. Separar la primera recarga de los ciclos sin cambios.
3. Ejecutar primero las seis herramientas vía `__dclEditorAutomation.tool`. Medir desde
   el inicio de build hasta el final de Stop, registrar keydown y keyup de W,
   comprobar el estado, los errores y la captura. Para los turnos con Claude usar
   conversaciones nuevas y el mismo pedido, sin reutilizar respuestas del asistente.
4. Para el modelo se usaron `createConnection` y `createPiFactory` con el puente local de
   automatización, la [configuración del diagnóstico de scripts](assistant-script-timing-2026-12-19.md#reproducción)
   y el modelo Claude Opus 5.5. El tiempo de turno incluye los viajes al proveedor.
   El puente local reemplaza el transporte del chat web. La instrumentación del
   navegador midió visibilidad, eventos de teclado y uso del worker de forma independiente.
   Las versiones ensayadas tenían los mismos tiempos de espera que la opción actual.
   El indicador de compilación y el envío de [telemetría de validación](../ASSISTANT-MEASUREMENTS.md#visibilidad-durante-la-validación)
   se agregaron después de generar esas versiones.

En una comprobación funcional adicional con la compilación final habilitada, una
escena nueva completó el ciclo oculto, con 81 solicitudes al worker, 501 ms de W,
`lobby` desde el inicio, C2 con captura y vuelta a edición. Esta comprobación se
hizo sin espera previa de cinco minutos y queda fuera de las medianas. En la serie
anterior, al cerrar los entornos después de los ocho turnos, el automatismo intentó
cerrar dos pestañas auxiliares que ya no existían. Las capturas finales se tomaron
antes de esa limpieza y se comprobó el cierre de los entornos de prueba.

### Pedido idéntico para los ocho turnos

> Check the existing Game Flow scene without edits. Use these six tool calls exactly once each, in order. Run build, playtest start on desktop, playtest input W for 500 ms, playtest status, mobile_check and finally playtest stop. Use individual actions, not a steps script. No additional pictures or checks. In one sentence report the distance moved, the phase and the mobile result including any failing rule, even if the issue is preexisting.
