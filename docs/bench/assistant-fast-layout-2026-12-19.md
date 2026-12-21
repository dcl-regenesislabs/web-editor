# ¿Cuánto se gana al iniciar Play solo para medir la interfaz móvil?

19 de diciembre de 2026 · Chrome local con WebGPU NVIDIA Lovelace · Claude Opus 5.5

**Mantener `DCL_FAST_LAYOUT` apagado.** La mediana de los turnos bajó de 14,82 a
13,54 s (8,65 %), por debajo del 15 % buscado. La variante fue más rápida en los
cuatro pares, pero cumplió todos los controles en tres. En la última carrera aprobó
la pantalla con un elemento menos en el HUD. El control cumplió en los cuatro.

## Dónde se ahorró tiempo

- Desde que arranca la herramienta hasta que el HUD está listo, la mediana cayó
  de 2,62 a 1,15 s (56,18 %). La herramienta completa pasó de 4,00 a 3,01 s.
- Desde el pedido hasta el diagnóstico en el editor, la mediana pasó de 11,86 a
  10,84 s. Hasta que el agente recibió el resultado, pasó de 12,90 a 11,82 s.
- El total de los cuatro turnos fue de 60,180 frente a 54,719 s. Si se exigen
  resultados completos de ambos lados, los tres pares válidos sumaron 45,807
  frente a 41,912 s. Son **3,895 s recuperados (8,50 %)** en esos tres pares.
- Hubo 15 llamadas al coordinador por grupo. El costo estimado para los cuatro
  turnos pasó de USD 0,1955 a USD 0,2000 (+2,30 %).

Son segundos en orden control / variante. Este ensayo es independiente de la
[prueba de diez tareas](assistant-integral-2026-12-19.md). Los ahorros no se suman.

| Par | Primero | Turno completo | Hasta el diagnóstico | Arranque y espera del HUD | Herramienta móvil |
|---|---|---:|---:|---:|---:|
| Pedidos 1 | Control | 16,165 / 14,998 | 12,905 / 11,616 | 2,675 / 1,178 | 5,149 / 3,584 |
| Pedidos 2 | Variante | 15,207 / 14,270 | 11,882 / 11,287 | 2,696 / 1,133 | 4,135 / 3,573 |
| Carrera 3 | Variante | 14,435 / 12,644 | 11,844 / 10,045 | 2,567 / 1,138 | 3,869 / 2,440 |
| Carrera 4 | Control | 14,373 / 12,807 | 11,784 / 10,391 | 2,536 / 1,159 | 3,838 / 2,428 |

## Qué vio el agente

En los dos pares de pedidos de helado, ambas versiones midieron un elemento en el
HUD y 22 en la ventana. Detectaron C2 por botones táctiles visibles sin uso, adjuntaron
la imagen y aprobaron la ventana. Reproducir el aviso existente era parte del control.

En el tercer par, ambas midieron 11 elementos del HUD y 23 de resultados. En el cuarto
midieron 11 y 23 en el control, 10 y 23 en la variante. Ambas informaron éxito y el
mismo texto del HUD al detener Play. El conteo independiente detectó la diferencia
y marcó el turno rápido como incompleto. El resultado original solo guardó cantidades,
así que no permite identificar qué elemento faltó. Los ocho turnos aplicaron el cambio,
compilaron y volvieron a edición sin errores de ejecución.

## Cómo se probó

Se comparó el mismo código en ambos grupos. La única diferencia de configuración fue
`DCL_FAST_LAYOUT=0` frente a `DCL_FAST_LAYOUT=1` en el servicio. La instrucción para agrupar
Stop estuvo habilitada en ambos. En cada una de las dos escenas de invitado se mantuvo el
mismo editor local y se usaron conversaciones nuevas. Antes de cada turno se restauró
el color de Palette a `#E8461E`, se compiló y se comprobó que la escena estuviera en
edición. El pedido cambia ese color a `#3D7BF2` y exige build, diagnóstico móvil y Stop.
Se verificó la edición al final de cada turno. La preparación previa se excluyó del reloj.

Se alternó el orden dentro de cada escena. En la escena de pedidos, primero control
y variante, después variante y control. En la de carrera se invirtió el orden. La meta
previa fue 15 % menos de mediana del turno, tres victorias en cuatro pares y todos los
controles completos tras editar. Se mide por asignación. Los tiempos del diagnóstico
en el editor se leen al terminar la herramienta. El modelo puede recibirlo más tarde
porque el servicio espera a que vuelva Stop si los pidió juntos.

Solo se evaluaron pestañas visibles, con un diálogo por escena. El cambio se limita al
inicio de Play que requiere la revisión móvil cuando el modelo ya pidió Stop justo
después en el mismo mensaje, como últimas dos herramientas. La prueba no estima el
beneficio en juegos con diálogos de registro tardío, en segundo plano ni para otras
acciones de Play. En los históricos, 11 de 25 revisiones tenían Stop a continuación,
pero ninguna de ellas lo pedía en el mismo mensaje.

El [detalle de la instrumentación](../ASSISTANT-MEASUREMENTS.md#comprobación-del-hud-y-cierre-de-play)
explica las condiciones de activación. Los [datos de cada par](assistant-fast-layout-2026-12-19.json)
incluyen la consigna y las escenas. La referencia de base es el ancestro del trabajo
local. Ambos brazos usaron la misma compilación local con el experimento disponible.
Para recalcular los totales desde la raíz del repositorio con Node 24, ejecutá

```sh
node packages/service/scripts/bench-pairs.ts docs/bench/assistant-fast-layout-2026-12-19.json
```

## Intento de reproducir la diferencia

Se instrumentó una copia temporal del editor para registrar los identificadores
visibles en cada medición. En una nueva escena de carrera se editó y compiló una
vez. Se ejecutaron seis pares alternados de revisión y Stop directamente en el
editor, sin modelo. Las doce repeticiones midieron los mismos 11 identificadores
en el HUD y 23 en resultados. Todas volvieron a edición. La sección `diagnostic`
del archivo de datos conserva los identificadores y el orden.

La diferencia no se reprodujo en esta serie. Cambió la frecuencia de compilación
y se eliminó la espera del modelo. La causa sigue abierta. Para volver a evaluar
la opción conviene registrar los identificadores en cada turno completo tras editar
y compilar, conservando el criterio de cobertura del primer ensayo.
