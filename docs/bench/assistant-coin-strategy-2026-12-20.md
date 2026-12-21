# El mismo juego ocho veces

20 de diciembre de 2026 · Cuatro pares nuevos · Claude Opus 5.5

**La versión actual terminó tres de cuatro pares antes.** Los cuatro turnos
sumaron 687,92 s frente a 742,46 s del control. Ahorró 54,54 s (7,35 %).
La mediana al primer build limpio empeoró de 90,05 a 100,26 s. La primera
comprobación de puntaje también llegó más tarde en la mediana, de 141,11 a
153,90 s. El resultado inicial de casi 50 % de ahorro en un juego no se repitió.

**Las dos versiones eligieron precolocar las monedas en 2 de 4 intentos.**
La versión actual generó modelos para 14 objetos distintos y la anterior
para 13. En los ocho casos se generó arte 3D. La estrategia de las monedas se
mantuvo desde el primer build hasta la entrega. No hay evidencia suficiente
para recomendar precolocarlas siempre ni para atribuir esa elección a los cambios.

## Qué pasó en cada par

Tiempos en segundos, A anterior y B actual. La columna de orden indica qué
versión corrió primero. En cada columna de tiempos A aparece a la izquierda.

| Par | Orden | Anterior | Actual | Turno A / B | Primer build A / B | Primer punto A / B |
|---|---|---|---|---:|---:|---:|
| 1 | AB | Creación directa | Precolocadas | 127,61 / 180,16 | 68,77 / 99,56 | 81,42 / 169,60 |
| 2 | BA | Precolocadas | Prefab dinámico | 231,47 / 179,43 | 105,60 / 104,87 | 168,95 / 143,65 |
| 3 | AB | Precolocadas | Creación directa | 176,01 / 157,63 | 93,10 / 99,04 | 113,28 / 148,21 |
| 4 | BA | Creación directa | Precolocadas | 207,37 / 170,70 | 87,00 / 100,96 | 175,57 / 159,59 |

| Indicador | Anterior | Actual |
|---|---:|---:|
| Tiempo total (s) | 742,46 | 687,92 |
| Mediana por turno (s) | 191,69 | 175,06 |
| Mediana al primer build (s) | 90,05 | 100,26 |
| Mediana al primer punto (s) | 141,11 | 153,90 |
| Intentos de generar modelos | 17 | 22 |
| Modelos colocados, sin contar revisiones ni copias | 13 | 14 |
| Revisiones que reemplazaron un modelo | 4 | 6 |
| Intentos de modelo fallidos | 0 | 2 |
| Compilaciones fallidas / realizadas | 2 / 12 | 0 / 5 |
| Llamadas al coordinador | 76 | 98 |
| Pasos de juego fallidos | 4 | 2 |
| Costo estimado (USD) | 5,124 | 4,599 |

## Cuánto cambia el resultado según las pruebas que hizo el agente

El segundo par explica 52,04 de los 54,54 s de diferencia. Solo en ese par
el control esperó explícitamente el final de la ronda (41,43 s) y el siguiente
inicio (8,44 s). La versión actual hizo una comprobación más corta. Si se
excluye el par entero, A suma 510,98 s y B 508,49 s. Queda una diferencia de
2,50 s (0,49 %). Este cálculo muestra la sensibilidad de la conclusión.
El resultado principal conserva los cuatro pares.

- En los ocho turnos hubo monedas visibles, un marcador positivo devuelto por
  Play, al menos un build limpio y una revisión móvil final aprobada. El
  control corrigió dos compilaciones fallidas y problemas móviles en los pares
  2 y 3. En la versión actual fallaron dos intentos de generación 3D, uno de
  la arena y otro de una fuente. Los dos objetos llegaron en reintentos.
- En la comprobación posterior hubo puntaje positivo en 3/4 controles y 4/4
  variantes. En A4 el primer clic no inició la partida. El agente había
  conseguido iniciar con otro clic y sumar cuatro puntos durante el turno.
  Luego solo cambió el texto de inicio. La comprobación posterior repitió el
  primer clic y quedó en el lobby. La captura permite ver monedas. No se
  verificó de nuevo la recolección allí. Si además se exige puntaje positivo
  en la prueba posterior, quedan tres pares y el ahorro baja a 3,34 %.
- Las cuatro corridas con monedas precolocadas tuvieron una mediana de
  178,09 s. Las cuatro con creación dinámica, 168,53 s. El modelo eligió
  libremente el método. También variaron las escenas, el arte y los pasos
  de verificación. Esta diferencia no mide un efecto causal de la estrategia.
- El costo estimado bajó 10,26 %. Las ocho respuestas informaron consumo
  completo y mantuvieron la pestaña visible. La medición neta de espera de
  scripts solo existe en B. En A se conserva como dato ausente.

## Decisión y próxima prueba

**Mantener la configuración de prueba y descartar el 49,6 % como estimación
general.** Fallaron el objetivo de 10 % acumulado y el de conservar el tiempo
al primer build. No se desplegó ningún cambio.

En cuatro turnos (A2, A4, B1 y B2) una caminata ya había cambiado el puntaje
o el ranking y el paso siguiente esperó otro cambio del mismo dato hasta
vencer. Los pasos consumieron 10,20 s en A y 15,20 s en B en conjunto.
El [ejecutor de pasos](../../packages/ui/src/ai/playtest.ts) conserva el estado
previo a un clic o a una tecla al evaluar el siguiente paso. Una caminata
puede actualizar la referencia antes de la espera. Conviene ensayar un
chequeo que compare con el puntaje anterior a caminar y que preserve las
esperas legítimas por un segundo evento. Estos 25,40 s son tiempo observado
en ocho turnos. El ahorro real requiere medir la alternativa.

## Diseño previo

Usamos el primer pedido y el contexto original de una sesión de recolección de
monedas del archivo privado de `/admin/`. El [par que motivó la hipótesis](assistant-real-pairs-2026-12-20.md)
queda fuera de los cómputos. Hicimos cuatro pares nuevos de a uno, alternando
AB, BA, AB y BA. Se comprobó el texto que recibió el modelo contra la grabación,
incluidos contexto y espacios. Cada intento arrancó en un invitado nuevo con una
escena Blank vacía, sin historial ni archivos adjuntos.

- **A** usa el servicio y el editor de `0469684c`. **B** usa el trabajo local
  del 20 de diciembre con P0, grillas, apertura anticipada del teléfono para Play,
  agrupación de revisión móvil con Stop y la medición de esperas simultáneas.
  Vista temprana, reloj en segundo plano y revisión móvil rápida apagados.
- Ambos usan Claude Opus 5.5, kit, estudio de modelos, modelos rápidos y
  coordinador rápido. Sin revisión automática de código ni precalentamiento
  activo. La caché del proveedor puede variar. Se usaron los paquetes del
  editor con su propio `three/worker.js`, Chrome de trabajo, WebGPU NVIDIA
  Lovelace y el explorador `b8d6e3d35`. El servicio se invocó con
  `createPiFactory` y `createConnection` contra el editor real.
- El **tiempo de turno** empieza al entregar el pedido al servicio y termina
  al cerrar la respuesta. El primer resultado útil es la primera compilación
  con contenido, sin errores de ejecución ni bloqueos. El primer punto es el
  momento en que una herramienta devolvió un estado con puntuación positiva.
  Depende de cuándo el agente decidió jugar. La preparación del invitado y
  las pruebas adicionales posteriores se excluyen del reloj.
- Clasificamos el primer script y las operaciones previas al primer build.
  **Precolocadas** significa que el script recupera entidades ya presentes y
  las mueve u oculta. **Dinámicas** significa que crea las entidades durante
  la partida, directamente o con un prefab. En particular,
  [`pool` con modo `seeded`](../../packages/kit/runtime-modules/spawner.ts)
  destruye las copias locales al liberarlas y vuelve a crearlas.
- Para ampliar el ensayo se exigieron al menos 10 % de reducción del tiempo
  acumulado en pares verificados, tres victorias, igual cobertura, mediana
  al primer build sin regresión y hasta 10 % de aumento del costo. Para
  considerar una preferencia sistemática de B por precolocar, se exigieron
  al menos dos casos más que en A. El efecto individual de una instrucción
  requiere otro ensayo que cambie solo esa instrucción.
- Verificación adicional fuera del turno con Play, captura de la arena desde
  la misma cámara, recorrido hacia monedas y Stop. Se inspeccionaron las
  capturas, el estado de la partida, la lógica de reposición, el temporizador
  de 90 s y el criterio de ganador en código o configuración. Se registraron
  también los fallos de compilación, de herramientas, de pasos de juego y los
  chequeos móviles. No se exigió ver el final completo en todas las rondas
  ni se probó una competición controlada entre dos usuarios.

## Datos

Los [resultados por turno](assistant-coin-strategy-2026-12-20.json) incluyen
tiempos, intentos, fallos, revisiones y costos sin conversaciones, imágenes
ni identificadores de usuarios. Se cuenta una generación por solicitud
`buildModel`, incluso dentro de lotes. Se agrupan las entregas exitosas por
entidad destino dentro de cada turno. Una segunda entrega al mismo destino
es una revisión. Las copias adicionales de una misma entrega se contabilizan
aparte. El original y el revisado pueden tener geometrías diferentes.

Para reproducir la suma de los pares con Node 24 desde la raíz del repositorio,
ejecutá

```sh
node packages/service/scripts/bench-pairs.ts docs/bench/assistant-coin-strategy-2026-12-20.json
```
