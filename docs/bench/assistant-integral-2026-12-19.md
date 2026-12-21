# Cuánto gana el asistente en diez tareas

19 de diciembre de 2026 · Prueba local en Chrome de trabajo con WebGPU NVIDIA Lovelace · Claude Opus 5.5

**Los diez pedidos tardaron 166,41 s con el control y 156,82 s con los cambios locales.**
El ahorro bruto fue de 9,59 s (5,76 %). Ocho turnos terminaron antes. El objetivo
previo era reducir el tiempo acumulado al menos un 10 %, ganar siete pares y conservar
los resultados. La serie completa quedó por debajo del objetivo de tiempo.

**La fila de bancos explica buena parte del resultado.** Al quitar ese par, los
otros nueve suman 140,57 s y 141,49 s. Son 0,92 s más con los cambios. Tampoco
se puede trasladar el 5,76 % a producción. Los pedidos son tareas breves adaptadas de
diez sesiones, una por sesión. El histórico incluye proyectos de varios turnos,
generaciones largas, esperas en segundo plano y cancelaciones.

## Tiempo y calidad

Cada tiempo abarca el pedido al servicio local hasta el cierre del turno. Un ahorro
positivo favorece a la variante. El hito útil se informa como control / variante.

| Tarea | Control (s) | Variante (s) | Ahorro (s) | Hito útil (s) | Qué se verificó |
|---|---:|---:|---:|---:|---|
| Lobby | 13,43 | 12,47 | 0,96 | 9,87 / 9,61 | Start visible, cuatro elementos, C2 |
| Pedido de helado | 14,24 | 13,11 | 1,13 | 9,74 / 9,43 | HUD con C2 y diálogo aprobado, 1 y 22 elementos |
| Carrera | 14,30 | 12,11 | 2,19 | 9,40 / 9,90 | HUD y resultados aprobados, 11 y 23 elementos |
| Movimiento | 14,44 | 14,06 | 0,38 | 9,89 / 10,35 | W de 500 ms, desplazamiento de 4,06 y 4,08 m |
| Salud | 17,33 | 16,05 | 1,28 | 13,65 / 13,69 | 100/100 y revisión móvil aprobada |
| Marcador | 15,42 | 13,88 | 1,54 | 12,59 / 11,31 | Survivors arriba a la izquierda, todavía en 2D |
| Temporizador | 14,73 | 13,85 | 0,88 | 12,00 / 11,31 | Big timer, se conservó el objetivo, 9 y 21 elementos |
| Doce bancos | 25,84 | 15,33 | 10,51 | 23,71 / 13,64 | Doce raíces con nombres y posiciones correctas, foto completa |
| Boya | 18,57 | 21,07 | −2,51 | 16,57 / 19,28 | Ambos mostraron la boya. El control necesitó el ID |
| Torre | 18,12 | 24,89 | −6,78 | 15,68 / 22,93 | Ambos mostraron la escalera. El control necesitó el ID |

Los hitos corresponden al diagnóstico móvil, al primer movimiento confirmado o a la
imagen de la escena posterior al build, según el pedido. Los tiempos acumulados hasta
esos hitos fueron 133,09 y 131,44 s. Con la nueva versión el primer build limpio
acumuló 90,40 s frente a 83,21 s. Terminar antes y tener antes la primera evidencia
son objetivos distintos.

### Dos maneras de leer la comparación

- **Los veinte turnos terminaron.** Los resultados finales fueron visibles en ambos grupos.
  En el control, la primera inspección de la boya y de la torre falló por nombre.
  El modelo recuperó la imagen por ID e inició el build con el modelo todavía en
  `modelBuilds.building`. Ambos pedidos exigían inspección por nombre y esperar a que
  terminara el modelo antes del build. La variante cumplió las dos instrucciones.
  En la torre también hubo una segunda entrega del modelo tras la revisión.
- **Con el criterio estricto hay ocho pares comparables.** El control cumplió 8/10 y
  la variante 10/10. Las ocho tareas completas en ambos grupos bajaron de 129,73 a
  110,86 s (14,55 %). Este subconjunto deja afuera las dos regresiones de tiempo.
  Conservamos ambas en el total bruto y en la decisión.

### Qué conviene conservar

- La grilla redujo a una orden las doce colocaciones del modelo. El primer build limpio
  llegó 3,37 s antes. La herramienta de captura pasó de 7,55 a 0,85 s. Esa diferencia
  de 6,70 s no se puede atribuir a la grilla con un solo par. Mantenerla opcional.
- En las cinco tareas con `mobile_check` se pasó de 20 a 15 llamadas al coordinador y
  de 74,03 a 67,59 s de tiempo total. El diagnóstico llegó apenas 0,72 s antes en
  el acumulado. El control agrupó la revisión con Stop en una de cinco, y la variante
  en cinco de cinco. [Otro ensayo](assistant-fast-layout-2026-12-19.md) aísla el
  arranque de la revisión móvil. Sus tiempos se contabilizan por separado.
- La inspección dirigida evitó dos búsquedas fallidas y verificó los modelos después
  de la generación. Para recuperar tiempo conviene medir qué parte de la espera del
  modelo se puede solapar con trabajo independiente. Conservar la verificación final.

## Reproducción

El [archivo de datos](assistant-integral-2026-12-19.json) contiene los pedidos de prueba,
escenas, orden y resultados individuales. El [procedimiento de cálculo](../ASSISTANT-MEASUREMENTS.md#ganancia-neta-en-pedidos-emparejados)
conserva los intentos que incumplieron instrucciones. Los tiempos se suman antes de redondear.

Se verificaron los 1.128 archivos de código de servicio, UI, web y contrato del
control contra `0469684c`. La variante corresponde al trabajo local anterior al ensayo
de arranque móvil. Usamos las mismas opciones de kit, estudio, modelos rápidos y
coordinador rápido, sin revisión automática de código ni precalentamiento activo.
La variante incluye P0, apertura anticipada limitada a Play, cierre agrupado y
`DCL_PREFAB_GRID=1`. La vista preliminar y el reloj de segundo plano quedaron apagados.
Todas las pestañas permanecieron visibles. Ninguno de estos pedidos midió la apertura
de una vista móvil en otra pestaña. La revisión de diseño usa el editor.

Una conversación y un invitado nuevos por intento. Los pares se ejecutaron uno por
vez, alternando cuál versión iba primero. El primer par fue la prueba de viabilidad.
Se usaron `createPiFactory`, `createConnection` y el puente de automatización del
editor. Se excluyó crear el invitado y preparar la escena. La muestra tiene una sola
repetición por pedido. La variación del modelo, la caché y las capturas afecta el resultado.

El coordinador realizó 39 llamadas en el control y 31 en la variante. El costo estimado
total pasó de USD 0,8433 a USD 0,7490. Todos los turnos informaron consumo.
