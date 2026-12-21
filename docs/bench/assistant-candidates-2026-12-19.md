# Dónde buscar minutos de ahorro en el asistente

19 de diciembre de 2026 · Base de trabajo `0469684c` · Servicio local

El [ensayo de segundo plano](assistant-background-clock-2026-12-19.md) y el
[diagnóstico de generación de scripts](assistant-script-timing-2026-12-19.md) ya tienen
resultados. A continuación se conserva el análisis previo y el criterio de decisión.

## Qué vimos en las diez sesiones

Se reprocesaron las mismas diez grabaciones de `/admin` del estudio P0, con 23 turnos
y 16 respuestas completadas. El modelo registrado fue Claude Opus 5.5. Se usaron los
tiempos de herramientas y de espera del servicio. No hay datos de configuración
completos para reconstruir las variantes que usó cada sesión. Una respuesta completada
puede tener verificaciones pendientes.

| Problema observado | Sesiones | Turnos | Entre los 16 completados | Tiempo acumulado en 23 turnos |
|---|---:|---:|---:|---:|
| Build o playtest vencido con la pestaña oculta al final | 4/10 | 8/23 | 6/16 | 63 min 06 s de llamadas vencidas |
| Herramienta esperando scripts en curso | 7/10 | 7/23 | 3/16 | 12 min 32 s de esperas |

Estas duraciones miden trabajo expuesto al problema. Una parte puede coincidir con
otras tareas. Tampoco sabemos cuánto tardaría la misma validación en condiciones ideales.
Los totales no se deben sumar ni presentar como ahorro.

## 1. Mantener el motor respondiendo durante las verificaciones

Nueve builds y once playtests agotaron el plazo con la pestaña oculta. Una sola sesión
concentró 15 de los 20 vencimientos. Dieciséis ocurrieron en turnos que terminaron.
El [control P0](assistant-p0-2026-12-18.md#reintentos-con-la-pestaña-oculta) ya limita
reintentos. En la simulación de errores consecutivos, nueve llamadas omitidas representaban
28 min 40 s. Los otros 34 min 26 s siguen incluyendo trabajo de validación necesario.

**Decisión.** Determinar si vale la pena cambiar la ejecución de las comprobaciones al
perder visibilidad. El editor consulta la visibilidad al vencer el plazo en
`packages/web/src/ai/deadline.ts`. Falta saber cuándo perdió progreso. Las pruebas
locales cortas anteriores con la pestaña oculta sí respondieron.

**Prueba de diagnóstico propuesta.** Repetir tres pares alternados con una copia del
mismo juego en el editor real. En A dejar la pestaña visible, en B mantenerla oculta
durante cinco minutos antes del pedido y durante la prueba. Excluir del reloj ese período
previo en ambos grupos. Usar los mismos pedidos de build, inicio, interacción, estado,
comprobación móvil y cierre. Registrar los cambios de visibilidad, avance del motor,
inicio y fin de cada operación y de cada fase de carga. Verificar en qué punto se detiene
la ejecución antes de decidir si intervenir en el motor, la compilación o el puente.
Si los tres pares responden de forma comparable, dejar el diagnóstico abierto.

**Criterio para probar una solución.** Si se reproduce el atasco, comparar P0 y la
corrección en la misma condición oculta con cuatro pares alternados. Exigir una mediana
del turno al menos 15 % menor y tres victorias. Mantener las comprobaciones, su resultado,
el estado final y el cierre de Play. Comparar el tiempo a la primera validación útil.
Un timeout, una omisión o una ejecución incompleta no cuenta como victoria. Registrar
costo y uso de recursos por separado.

## 2. Adelantar la entrega de los scripts del juego

El servicio ya escribe hasta cuatro archivos en paralelo. Se puede comprobar en
`packages/service/src/ai/module-writer.ts`. Para operaciones como adjuntar un script
o compilar, espera al grupo. Los modelos 3D y los scripts comparten los lugares de ejecución.
Subir la concurrencia sin medir no permite distinguir un problema de cola de uno de escritura.

| Muestra con espera por scripts | Turnos | Espera total | Mediana por turno afectado |
|---|---:|---:|---:|
| Todos | 7 | 752,19 s | 110,13 s |
| Completados | 3 | 269,02 s | 110,13 s |
| Cancelados, desconectados o vencidos | 4 | 483,17 s | 101,60 s |

En los tres completados las esperas sumaron 269 s sobre 2.430 s de turno (11,1 %).
Para reducir el tiempo agregado un 10 % solo con este cambio habría que recuperar unos
243 s, el 90 % del tiempo de espera, sin trasladar trabajo a otra etapa. Es exigente.
En los otros cuatro hubo dos cancelaciones, una desconexión y un vencimiento.

**Prueba propuesta.** Usar las [mediciones del servicio](../ASSISTANT-MEASUREMENTS.md#generación-de-scripts-en-paralelo).
Si domina la generación de un único archivo, dividir su trabajo en lógica y presentación
con una interfaz acordada desde el plan, conservando el límite de cuatro archivos.
Si domina la cola, probar reservar un lugar para el script al lanzar arte y código juntos.
Evaluar una variante a la vez. Si el escritor tarda mientras el agente sigue ocupado y
la espera de herramientas es mínima, elegir otra tarea.

Comparar cuatro pares alternados sobre dos juegos, con la misma versión, modelo, estado
inicial y pedido en cada par. Exigir 10 % menos de mediana del turno, tres victorias,
primer build limpio más rápido, los mismos controles y el mismo objetivo jugable.
Contar reparaciones y fallos. Cerrar con el costo de los escritores y el coordinador.
Los tiempos del último archivo requieren grabaciones nuevas. En estos históricos quedan
sin datos.

## Cómo repetir el análisis

Usar Node 24 y el directorio que contiene los diez pares de archivos
`.turns` y `.jsonl`. Conservar los datos privados fuera del repositorio.

```sh
node packages/service/scripts/measurements.ts "$RECORDINGS" > report.json
```

Revisar `groups[].modules`, `groups[].ratios.backgroundBuildTimeouts` y
`groups[].ratios.backgroundPlayTimeouts`. Para contar sesiones distintas, ejecutar
el análisis por grabación y contar las que tienen al menos un evento. El reporte
agrupado evita guardar identificadores. Ver el estudio P0 para las duraciones de
las llamadas vencidas y los supuestos de la simulación.
