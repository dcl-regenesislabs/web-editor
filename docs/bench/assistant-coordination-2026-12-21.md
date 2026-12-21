# Coordinación del campo de juego, artistas y consultas de skills

21 de diciembre de 2026 · Editor web · [Datos por turno](assistant-coordination-2026-12-21.json)

## Comparación principal

**Los dos juegos con las reglas nuevas terminaron antes. El ahorro conjunto del 9,27 % quedó por debajo del 10 % fijado para activar la combinación por velocidad.** La diferencia se concentra en la validación del juego. El control J1 tuvo que caminar dos veces. J2 usó una cuenta regresiva dos segundos más larga que K2. Cada juego produjo tres modelos distintos, además de revisiones.

| Tiempo en segundos | J1 | K1 | J2 | K2 | J total | K total |
|---|---:|---:|---:|---:|---:|---:|
| Envío a respuesta final | 105,92 | 93,18 | 99,20 | 92,92 | 205,11 | 186,10 |
| Primer build limpio | 33,56 | 28,88 | 28,59 | 31,17 | 62,15 | 60,05 |
| Build y arte disponibles | 40,84 | 38,82 | 40,34 | 37,76 | 81,18 | 76,58 |
| Primer punto observado | 99,39 | 83,98 | 89,25 | 82,66 | 188,65 | 166,64 |
| Sólo la prueba del circuito jugable | 18,75 | 9,97 | 11,46 | 8,57 | 30,20 | 18,53 |

El primer punto llegó 11,66 % antes en conjunto. Los cuatro juegos tuvieron escritorio y móvil comprobados, puntaje positivo durante la partida y ningún error de ejecución. J tuvo un paso fallido y K ninguno. El costo estimado bajó de USD 1,436 a USD 1,242. Las dos esperas de vista móvil sumaron 46,35 s frente a 44,23 s. Los totales están calculados sobre milisegundos sin redondear.

### Qué siguió el agente y qué omitió

- Los cuatro juegos mantuvieron el campo y el acceso dentro del claro. Los cuatro encargos de arte elegibles en K recibieron las coordenadas relativas del disco. No hay evidencia de que la información adicional por sí sola haya causado una mejora.
- K1 leyó la ronda nueva antes de elegir destino. K2 ya había elegido destino al enviar el clic de inicio. También puntuó, pero dependía de la distribución aleatoria. La instrucción de volver a mirar se cumplió en 1 de 2 casos.
- J2 recibió una página de 16.589 caracteres ante una búsqueda sin coincidencias. En K no hubo búsquedas de skill fallidas. K2 pidió una página directamente. Los mensajes de herramientas sumaron 56.758 caracteres en J y 64.930 en K. No se atribuyen segundos ahorrados al índice de secciones.

## Segunda prueba con destino elegido al caminar

En la versión L, el coordinador puede pedir en una misma llamada que se pulse Start, se confirme la ronda, se camine con `nearest: "collectibles"` y se compruebe el cambio del tablero. [La herramienta](../../packages/ui/src/ai/playtest.ts) consulta el estado al ejecutar el paso. Exige una ronda activa, descarta objetos con posiciones inválidas o pendientes de reaparición y elige el más próximo en el plano horizontal. Usa el mismo comando de caminata del avatar. No cambia el juego ni el puntaje y no busca rutas alrededor de obstáculos.

L se midió después de los dos pares, con el mismo pedido, condiciones y contexto inicial. Es una prueba de funcionamiento separada. No se incorpora al porcentaje de J frente a K. En los datos, `freshRoundInPriorReply` indica si el agente recibió posiciones de la ronda en una llamada previa. El modo L puede usar datos frescos dentro de una misma llamada. Su contador se llama `pickupWalk.arrived`.

| Sesión | Fin | Primer punto | Desde la cola al último modelo | Caminata | Puntaje |
|---|---:|---:|---:|---:|---:|
| L1 | 102,74 s | 93,07 s | 24,07 s | 0,99 s | 2 |
| L2 | 96,68 s | 87,35 s | 23,43 s | 1,17 s | 1 |

Ambos agentes pidieron el destino en vivo, llegaron y puntuaron con una sola caminata. Las dos sesiones sumaron 199,43 s y USD 1,318 estimados. L1 tuvo tres revisiones de modelos y L2 tuvo dos. Las esperas de inicio de ronda fueron de 4,77 y 9,77 s. No hay evidencia suficiente para atribuir una ganancia adicional de velocidad a L. La ventaja funcional es que el destino ya no depende de predecir las posiciones de la ronda.

![Las dos sesiones con objetivo en vivo, con escritorio a la izquierda y móvil a la derecha](assistant-coordination-2026-12-21-play.jpg)

La validación posterior encontró una ronda activa en los seis juegos. Volver a pulsar Start no era posible. El puntaje posterior pudo persistir y no acredita una ronda nueva. Durante los seis turnos sí se observó un puntaje positivo, un build limpio, tres modelos, control móvil aprobado y ambas vistas.

## Decisión

Las tres opciones quedan implementadas y desactivadas por defecto. J llevó 112.534 caracteres fijos, K 113.137 y L 113.387. El costo de las reglas extra sólo aplica al habilitarlas. Para la siguiente prueba conviene aislar cada variable y fijar el tiempo de cuenta regresiva. La apertura móvil anticipada se solicitó en los seis casos. Aun así, la vista móvil consumió entre 21,65 y 23,32 s por turno, un candidato para la siguiente medición.
## Qué se coordinó

En este juego hay dos momentos distintos para decidir posiciones.

| Momento | Responsable | Dato disponible | Decisión |
|---|---|---|---|
| Al preparar el proyecto | Editor | Transformación y modelo del terreno inicial | Si coincide con la plantilla, informar el claro real al coordinador. Es común a ambos grupos. |
| Antes de encargar el arte | Coordinador | Centro, radio y lugar de aparición | Reservar una superficie transitable dentro del claro. Encargar por separado el coleccionable, el suelo decorado y un hito en el perímetro. |
| Al preparar los encargos | Servicio | Posiciones de las piezas de la misma tanda con colocación confirmada | Convertir el centro del disco al sistema de coordenadas de cada artista. El origen del prefab define el disco aunque el modelo de la moneda tenga un desplazamiento. Mantener transitables el suelo y el acceso. |
| Cuando empieza la ronda | Servidor de la escena | Nuevas posiciones aleatorias en `game.state.collectibles` | Generar las posiciones reales. No se pueden anticipar mirando el lobby. |
| Al probar el juego | Coordinador | Estado de la ronda y posición del jugador | Confirmar la ronda, leer el resultado y caminar al objeto disponible más cercano. Comprobar el puntaje. |

La regla de distribución espacial se limita a un campo de recolección sin padre identificado en el mismo lote. Sólo se envía a encargos de otras piezas en coordenadas del mundo. Se omiten encargos sin colocar, hijos en otro sistema de coordenadas y lotes con varios campos. El texto orienta al artista. No impide que genere un obstáculo ni mueve los objetos por su cuenta.

[Instrucciones del coordinador](../../packages/service/src/ai/coordinator-prompt.ts) · [Posiciones relativas](../../packages/service/src/ai/prefab-plan.ts) · [Entrega a artistas](../../packages/service/src/ai/model-builds.ts) · [Generación de objetos en la ronda](../../packages/kit/prefabs/collection-field/scripts/collection-field.ts)

## Búsquedas de skills

El cambio de `read_skill` se activa sólo cuando una búsqueda literal válida no encuentra líneas. Devuelve hasta 12 títulos de secciones y sus posiciones. El agente puede leer desde una posición, probar otro término o abrir el documento desde el comienzo. La lectura directa sigue paginada. Las consultas con coincidencias conservan su formato.

| Prueba independiente del juego | Página automática | Índice de secciones |
|---|---:|---:|
| Respuestas a una consulta fallida por cada una de las 28 skills | 405.196 caracteres | 22.559 caracteres |
| Reproducción de la única consulta fallida anterior | 16.589 caracteres | 705 caracteres |

Se comprobaron las 296 posiciones devueltas, la lectura directa y una búsqueda con coincidencias en cada skill. El máximo de las 28 respuestas cortas fue de 1.169 caracteres. Los siete resultados de búsquedas válidas con texto en 31 sesiones históricas coincidieron con el comportamiento original. Una de esas siete búsquedas no tenía coincidencias. La reducción del 94,4 % corresponde al texto de la respuesta ante un fallo inducido en cada skill. No mide una reducción del tiempo de los turnos, ni incluye páginas que el agente pueda pedir después.

[Adaptador y límites](../../packages/service/src/adapters/skills.ts) · [Pruebas del catálogo](../../packages/service/src/adapters/skills.test.ts)

## Método y límites

- Base local `0469684c` con los cambios del [ensayo de contexto anterior](assistant-context-2026-12-21.md). Cuatro proyectos Blank independientes, Chrome visible en GPU NVIDIA Lovelace, Claude Opus 5.5. Mismo pedido y mismo contexto inicial verificados en las cuatro transcripciones. El resumen del terreno viene del editor. Se conserva el resto del contexto del pedido histórico.
- Orden J1, K1, K2, J2. J usa las reglas anteriores y página automática al fallar una consulta. K cambia la coordinación y activa el índice ante fallos. Ambos usan Scene Kit, Collection Field, Studio, grilla, coordinador y modelos rápidos, superposición móvil al empezar Play y control móvil seguido de Stop. Sin revisión de código ni precalentamiento de caché.
- Medida principal desde el envío hasta la respuesta final. Incluye reintentos y excluye abrir el proyecto y la auditoría posterior. El primer punto se mide al recibir el primer resultado que acredita puntaje positivo. Puede incluir el tiempo de otros pasos agrupados en esa llamada.
- Criterio previo de adopción por velocidad de al menos 10 % menos de tiempo total, sin aumentar el tiempo al primer punto ni sacrificar arte y comprobaciones. Se verifican ronda de 90 segundos, tres modelos distintos como mínimo, build limpio, puntaje, capturas de escritorio y móvil, control móvil aprobado y ausencia de errores de ejecución. Se informa el costo como criterio secundario.
- J1 corrió antes de añadir los contadores de encargos y queda con valores ausentes para ellos. La auditoría posterior puede encontrar una ronda ya activa y puntaje persistente. Sólo se cuenta el puntaje medido dentro del turno. No se suman ahorros de ensayos previos.
- Son dos pares de un único pedido y el modelo decide varios detalles de cada juego. Los resultados sirven para detectar errores repetibles y decidir una prueba más amplia. No separan el efecto causal de cada instrucción.

Para recalcular los tiempos sobre las ejecuciones verificadas con Node 24

```sh
node packages/service/scripts/bench-pairs.ts docs/bench/assistant-coordination-2026-12-21.json
```
## Cómo aislar cada prueba

Los controles se leen en el servicio al crear el asistente. Usar `DCL_SCENE_KIT=1`. Para los cambios de campo se necesita también la recomendación de Collection Field activa y una versión de la UI que entienda la acción elegida.

| Variable | Efecto con 1 | Medidas observables |
|---|---|---|
| `DCL_FIELD_LAYOUT` | Coordinar el área despejada antes de crear el arte y compartirla con encargos elegibles | `field.briefEligible`, `field.briefSent`, `fieldBriefCoverage` |
| `DCL_SKILL_MISS_INDEX` | Devolver secciones ante una búsqueda literal vacía | `read_skill.miss`, `read_skill.missIndex`, `read_skill.missReplyChars`, siguientes lecturas |
| `DCL_LIVE_PICKUP` | Ofrecer `walk` con `nearest: "collectibles"` al coordinador del kit | `pickupWalk.requested`, `pickupWalk.arrived`, `pickupWalk.failed`, `pickupWalk.unconfirmed`, `pickupWalk.ms` |

`walkCheck.passed` sólo indica que cambió el estado esperado. Para contar un éxito también verificamos que el tablero muestre puntuación positiva en la respuesta de la partida. El reloj de caminata incluye elegir el objetivo, desplazarse y observar el resultado.
