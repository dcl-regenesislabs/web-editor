# Qué sabe el asistente y cómo reparte el trabajo

21 de diciembre de 2026 · Editor web · Scene Kit · [Datos de las sesiones](assistant-context-2026-12-21.json)

## Decisión y tiempos

**Mantener las opciones de parámetros y el clic por texto. La reducción de tiempo de la combinación completa es inconclusa.** El total bajó 9,87 segundos en cuatro turnos. Si se quita el turno más lento de cada grupo, F demora 4,12 segundos más. La mediana del primer punto empeoró y se generaron dos modelos menos. Se cumplieron los mínimos del ensayo, pero falta evidencia para atribuir una mejora general de velocidad al contexto corto.

| Medida | Anterior D | Revisado F |
|---|---:|---:|
| Tiempo acumulado | 527,69 s | 517,81 s |
| Mediana de respuesta final | 107,55 s | 108,99 s |
| Mediana al primer build limpio | 38,33 s | 34,89 s |
| Mediana hasta tener build y arte | 40,03 s | 42,72 s |
| Mediana al primer punto confirmado | 93,12 s | 99,72 s |
| Mediana hasta poner en cola el arte | 16,82 s | 14,28 s |
| Mediana de la espera en la vista móvil | 23,57 s | 20,84 s |
| Juegos completos con puntaje y control móvil aprobado | 4/4 | 4/4 |
| Modelos a medida distintos | 14 | 12 |
| Pasos de juego fallidos, con recuperación | 4 | 4 |
| Llamadas de navegador fallidas | 4 | 2 |
| Operaciones setParams con problemas | 3/8 | 0/9 |
| Lecturas de ai.md con contenido | 7/9 | 6/10 |
| Lecturas de guías del proyecto vía read_skill, herramienta incorrecta | 1 | 1 |
| Caracteres de respuestas de herramientas, acumulados | 110.766 | 131.738 |
| De los anteriores, consultas de archivos, skills y catálogo mediante asset_request | 38.429 | 49.817 |
| Costo estimado | USD 2,947 | USD 2,924 |

La mejora acumulada frente a B, anterior a Collection Field, es del 26,6 % sobre 705,90 segundos. Incluye el trabajo previo. Cada comparación usa sus tiempos totales, sin sumar porcentajes ni contabilizar el ensayo de clics otra vez.

| Turno | Arte en cola | Primer build | Último modelo | Primer punto | Fin |
|---|---:|---:|---:|---:|---:|
| F1 | 24,83 s | 41,38 s | 53,33 s | 107,98 s | 117,45 s |
| F2 | 12,49 s | 27,70 s | 45,38 s | 91,46 s | 100,54 s |
| F3 | 15,73 s | 35,41 s | 40,06 s | 90,10 s | 98,86 s |
| F4 | 12,83 s | 34,38 s | 35,51 s | 191,10 s | 200,97 s |

En F el botón inició la primera ronda al primer intento en 4/4. Sumando las reparaciones se solicitaron siete clics por texto, se enviaron seis y los seis confirmaron el estado esperado. El restante falló después de reiniciar Play cuando todavía no se veía el botón. La auditoría posterior a cada turno encontró la ronda ya activa en las cuatro F. El intento de repetir Start se rechazó en cada caso. Había puntaje positivo, que pudo persistir. Esas observaciones no demuestran cuatro rondas nuevas.

### F4 paso por paso

| Segundo | Evidencia observable |
|---:|---|
| 12,8 | El arte ya estaba en cola. Se planeó la arena alrededor de (16,16), con entrada en X = 16, Z = 2,5. |
| 34,4 | Primer build limpio. Todavía no se había recorrido la entrada. |
| 88,5 y 95,9 | El avatar se detuvo cerca de Z = 6,45 en dos intentos, con cero puntos. |
| 106,5 | Después de frenar Play, cambió las máscaras de colisión del GltfContainer de la arena. |
| 125,9 | La caminata volvió a detenerse cerca de Z = 6,59. Esto debilita la hipótesis de que bastaba con quitar la colisión de la arena. |
| 150,7 | Leyó el script del terreno. Hay un claro de radio 13 metros en X = 32, Z = 32 sobre un terreno de 64 × 64 metros. |
| 163,7 | Desplazó la arena, el campo y otros elementos 16 metros en ambos ejes. Ajustó colisiones y movió el inicio a X = 32, Z = 21. |
| 171,5 y 191,1 | Nuevo build limpio y primer punto confirmado. |
| 201,0 | Respuesta final. |

La corrección cambió varias cosas juntas. No aísla qué obstáculo bloqueó el paso. F2 también eligió (16,16) y necesitó otro recorrido. F1 y F3 eligieron (32,32) y llegaron sin fallos de caminata. La muestra justifica probar contexto espacial temprano.


### Prueba adicional del contexto espacial

El pedido histórico traía una descripción de proyecto vacío. En la escena Blank actual existe un terreno aunque esa descripción no lo mencione. Ahora [el resumen de escena](../../packages/ui/src/ai/roster.ts) señala el centro y el radio del claro cuando identifica el modelo exacto del terreno inicial como única entidad con nombre y su transformación mundial es la original. Usa el snapshot disponible. No analiza scripts del usuario, no agrega llamadas y no proyecta ese claro sobre mapas personalizados. Si cambia el modelo inicial, un test obliga a revisar las coordenadas.

En H1 se mantuvo el pedido, se reemplazó sólo la sección de escena del contexto histórico por la calculada en el editor y se verificó la exposición. El contexto dinámico pasó de 163 a 447 caracteres. El campo arrancó centrado en (32,32) con radio 10 y la entrada quedó en X = 32, Z = 22,5. No hubo que trasladar el conjunto. A los 31,48 s llegó el primer build y a los 34,28 s el último modelo. El primer recorrido llegó al destino pero no sumó puntos. Tras esperar 5,1 s y elegir otro objeto se confirmó el punto a los 107,68 s. La respuesta terminó a los 117,85 s y el costo estimado fue USD 0,55. Pasaron las comprobaciones móviles y de escritorio.

**Prueba funcional de una sola sesión.** H1 generó dos modelos distintos frente a tres por sesión F, con un intento de modelo fallido y recuperación. El tiempo final superó la mediana de F. No se acredita una ganancia con H1. Hace falta medir cuántas veces se pierde el acceso, qué modelos se omitieron y si los objetivos seleccionados siguen disponibles al terminar la cuenta regresiva.

Después de F también se agregaron dos ayudas. La herramienta de skills deriva las rutas de guías de prefabs a `read_file`. Una búsqueda literal vacía con `|` sugiere activar regex sin modificar los resultados. Se vieron dos búsquedas de ese tipo en D y siete en F. En la prueba de navegador, las dos herramientas dieron cero coincidencias literales y devolvieron dos líneas al reintentar con regex en Game Flow. El tiempo que puede ahorrar la indicación por sí sola queda sin medir.


## Recorrido de una tarea

```mermaid
flowchart TD
  A[Pedido y estado del editor] --> B[Coordinador]
  S[Reglas, herramientas e índice de 28 skills] --> B
  B -->|Criterio de diseño o SDK| C[read_skill]
  B -->|Encontrar piezas| D[search_prefabs o plan_game.parts]
  D --> E[Reusar copia o import_prefab]
  E -->|Ruta del proyecto| G[read_file de ai.md y código local]
  E -->|Valores permitidos| H[placePrefab y setParams]
  C --> B
  G --> B
  B --> P[plan_game]
  P -->|Brief visual por pieza| M[Artistas en paralelo]
  P -->|Reglas sin dueño| W[Escritores de módulos]
  P -->|Piezas listas| H
  W -->|Archivos y exports| I[Adjuntar scripts]
  H --> J[Build y validación]
  M --> J
  I --> J
  J --> K[Mobile check, vistas y prueba de juego]
  K -->|Falla observada| B
  K -->|Resultado comprobado| L[Stop y respuesta]
```

Las ramas indican dependencias. Se puede empezar el arte al confirmar el terreno, mientras se resuelven las reglas. Un build temprano puede ocurrir con arte pendiente. Para cerrar hay que revisar el resultado final.

| Quién | Qué recibe | Qué tiene que pedir o transmitir |
|---|---|---|
| Coordinador, en cada turno | Reglas comunes de Studio, reglas web, reglas activas del kit y del estudio de modelos, índice de skills y contratos de herramientas. También tiene el historial disponible de la conversación. | La skill completa llega por `read_skill`. El índice conserva las rutas. El servicio carga los documentos en memoria sin mandarlos todos al modelo. |
| Coordinador, según el proyecto | Resumen de escena y archivos, vista, entidades seleccionadas con componentes abreviados, archivo abierto, selección de código, prefabs clonables, Game Config e índice de guías cuando existen. | `inspect` para el estado preciso, `read_file` para código o guías del proyecto. El contexto inicial no se reescribe después de cada importación. |
| Coordinador, al elegir un prefab | Buscar devuelve candidatos. Importar devuelve la carpeta y la ruta de guía si existe. Colocar puede devolver la ruta y las opciones de parámetros. | Usar el código instalado si difiere de la guía. Un catálogo describe una pieza disponible. La copia del proyecto decide cómo configurarla. |
| Artista de cada modelo | Instrucciones de modelado, encargo, estilo, aspecto y cámara del diseño, datos de colocación y las imágenes elegidas para esa pieza. Para una revisión puede recibir el script previo y referencias visuales. | Incluir medidas, cara visible, pivotes, puntos de interacción y nombres de clips. El artista no recibe la conversación completa ni las lecturas del coordinador. |
| Escritor de cada módulo | Instrucciones de código, diseño, contrato común, lista de archivos, su trabajo y referencias de runtime pedidas para ese archivo. | Pasar eventos, firmas y restricciones pertinentes en el contrato. Leer una guía en el coordinador no se la entrega al escritor. |
| Coordinador al validar | Informes del trabajo en segundo plano, build, capturas, estado del juego y resultados de pasos. | Comprobar el cambio de estado. Una llamada marcada `ok` puede incluir problemas de parámetros. Un clic enviado puede no iniciar la ronda. |

Fuentes de código · [Contexto del editor](../../packages/ui/src/ai/context.ts) · [Reglas comunes](../../packages/contract/src/assistant-prompt.ts) · [Reglas web](../../packages/service/src/ai/coordinator-prompt.ts) · [Enrutamiento de skills](../../packages/service/src/adapters/skills.ts) · [Plan](../../packages/service/src/ai/prefab-plan.ts) · [Modelos](../../packages/service/src/ai/model-builds.ts) · [Módulos](../../packages/service/src/ai/module-writer.ts) · [Orquestación](../../packages/service/src/ai/pi.ts)

### Ejemplo concreto de granularidad

`MeshCollider` aparece **cinco veces** en el contexto fijo de ambas configuraciones. Se explican operaciones como crear una caja o retirar una colisión, ejemplos de primitivas y qué pasa al reemplazar un modelo. El esquema de `scene_request` permite propiedades adicionales. No carga todos los tipos del SDK para cada componente. Seleccionar una entidad puede sumar su valor real abreviado. Inspeccionar, consultar una skill y leer código amplían ese contexto por separado. Contar menciones mide exposición textual, no comprensión ni uso.

### Qué fallaba en el camino anterior

- En los cuatro controles, el recibo del plan sugería iniciar `write_modules` incluso cuando los prefabs cubrían todas las reglas. Los cuatro resolvieron el juego sin escribir módulos. Ahora el plan reserva los módulos para lo que falte y avisa si ya arrancaron.
- De nueve lecturas de guías, siete dieron contenido. En D2 se leyó una ruta antes de tener la copia. En D4 falló una expresión con `(?i)`. Las dos sesiones probaron valores inválidos de pantalla. Tres de ocho operaciones `setParams` informaron problemas dentro de respuestas exitosas. En D3 se intentó abrir una guía de proyecto con la herramienta de skills.
- Para la opción de pantalla, Game Flow acepta `3D text` y `2D UI`. Leaderboard acepta `3D panel` y `2D UI`. Ahora la importación y la colocación informan las opciones de la copia instalada. Se omiten campos ambiguos y opciones que no caben completas en el presupuesto de 512 caracteres. En una tanda se anuncian una vez por referencia. El buscador admite el prefijo redundante `(?i)` en modo regex.
- Los escritores de scripts pueden recibir `game.ts` completo aunque necesiten sólo su interfaz. En 19 entregas de referencias de las cuatro sesiones B, sustituir únicamente la versión conocida de ese archivo por su API redujo el material de runtime de 395.561 a 251.905 caracteres (−36,3 %). Es una simulación sobre las referencias, sin medición de latencia ni calidad de código generado. `DCL_MODULE_API=1` queda experimental. Ante una copia distinta se conserva el archivo completo.

## Contexto fijo medido

| Caracteres | D, anterior | F, revisado |
|---|---:|---:|
| Instrucciones e índice | 82.973 | 69.872 |
| De los anteriores, índice de 28 skills | 11.840 | 2.029 |
| Herramientas con descripción y esquema | 42.539 | 42.662 |
| Total sin duplicar el índice | 125.512 | 112.534 |

La reducción fija fue del 10,34 %. Se cuentan caracteres de las cadenas y del JSON de herramientas. No incluye datos de la escena, historial, imágenes, tokens de transporte ni respuestas posteriores. Sólo `plan_game`, `playtest` y `build_models` suman 29.677 caracteres de los 42.662 de herramientas. Acortar el índice conserva el acceso a las 28 skills completas. No asegura un ahorro neto si después se leen más documentos.

## Cómo se hizo la comparación

Cuatro turnos F consecutivos frente a las [cuatro sesiones D ya registradas](assistant-collection-field-2026-12-21.md). Es el mismo pedido de recolección de 90 segundos y el mismo contexto inicial. Se verificó el mensaje recibido en cada caso. Proyectos vacíos, editor real, Chrome en primer plano y WebGPU NVIDIA Lovelace. Base local `0469684c`, Claude Opus 5.5, Scene Kit, Studio, coordinador y modelos rápidos, grilla, Collection Field, revisión móvil emparejada con Stop y apertura móvil en modo `playtest`. Revisión de código y precalentamiento de caché desactivados. El JSON guarda las configuraciones y las huellas de los paquetes web y del contexto fijo.

La decisión era conservar la combinación si bajaba el tiempo acumulado, la mediana al primer build no empeoraba, se reducía el contexto fijo y los cuatro juegos tenían arte, puntaje, control móvil y capturas. Se controló el costo agregado. El reloj va del envío al cierre de la respuesta y excluye abrir el editor y la auditoría posterior. El primer punto se fecha cuando vuelve la primera observación con puntaje positivo. El hito de build y arte es el más tardío entre el primer build limpio y el último modelo entregado, incluidas revisiones. No garantiza que ese primer build contenga el arte final.

Los grupos son históricos y consecutivos. El generador eligió cantidades de modelos y tiempos de cuenta regresiva distintos. Cambiaron varias cosas juntas. Cuatro repeticiones de un pedido sirven para decidir qué seguir probando, con incertidumbre sobre el efecto de cada cambio y sobre otros géneros.

### Un clic seguido de una comprobación

![En la imagen izquierda se ve Start arriba y en la derecha la ronda con los objetos ya disponibles](assistant-context-2026-12-21-start.jpg)

En una prueba independiente se reconstruyó el lobby con los prefabs reales, sin generar arte. Se reprodujeron las coordenadas y esperas de D frente a un clic sobre el texto visible. El reloj incluye los reintentos hasta confirmar `flow.phase = round`. Cuatro arranques por método. El clic por texto usa la posición medida del control, rechaza coincidencias ambiguas o tapadas y sigue el camino normal del puntero.

| Caso | Coordenadas | Texto visible |
|---|---:|---:|
| 1 | 3,811 s | 3,892 s |
| 2 | 5,854 s | 5,855 s |
| 3 | 44,290 s | 5,926 s |
| 4 | 3,865 s | 3,885 s |
| Suma | 57,820 s | 19,558 s |

Se acertó al primer intento en 3/4 frente a 4/4. El ahorro se concentra en el caso 3, con dos esperas fallidas por coordenadas. No se suma a los tiempos de los turnos.

## Qué conservar y qué probar después

1. **Mantener el contrato de cada pieza cerca de su uso.** El índice da orientación. La guía local explica la integración y las opciones de la copia resuelven los valores exactos. El cambio no elimina la lectura de guías para escribir código. Las lecturas independientes deben ir en una respuesta con una llamada por ruta. La instrucción común todavía habla de una sola llamada y `read_file` admite una sola ruta.
2. **Separar el inicio del arte de la investigación.** F1 esperó a importar cinco piezas y leer cuatro guías. F3 lanzó el arte antes de consultar guías. Probar que sólo se bloqueen las piezas con dependencias reales. Medir tiempo al primer modelo en cola, al último entregado, reintentos y clips o dimensiones incorrectos. Para una mecánica nueva, exigir un dueño explícito y revisar que los eventos de ese prefab lleguen al contrato del escritor.
3. **Revisar las búsquedas vacías.** En F1 una consulta literal sin resultados en `game-feel` agregó 16.000 caracteres de una página automáticamente. Probar un índice de secciones con acceso al documento completo. Medir lecturas extra, tiempo y omisiones de reglas. Evitar borrar skills sólo por su poca frecuencia en este juego.
4. **Revisar las reglas permanentes de diseño de distritos.** Ocupan 4.333 caracteres en el kit incluso en esta arena. Evaluar su carga al pedir un lugar o barrio. Controlar que la dirección visual y el terreno se definan antes de que arranquen los artistas. Probarlo también en pedidos de ciudades.
5. **Medir la apertura móvil aparte.** Hay que conservar la captura y verificar que se vea el HUD completo. Las vistas y la comprobación del layout son pruebas distintas. Sólo solapar trabajo que no cambie el estado a capturar.


## English summary

The coordinator sees the fixed prompt, tool contracts, skill index and current scene summary. Prefab guides come from project files. Model artists receive individual briefs, while module writers receive the design, shared contract and selected runtime files. Neither inherits the coordinator's full reading history. Pass interaction dimensions and animation names to artists, and event signatures to writers.

Across four historical controls and four new runs, total time fell 1.9% and median time to first score rose from 93.12 to 99.72 seconds. Fixed text fell 10.34%, while tool replies grew. Partial parameter failures fell from 3/8 to 0/9. All eight games scored and passed mobile checks. The largest remaining delay came from moving a blocked arena. An extra session used the starter terrain's actual clearing immediately, but generated only two models and took 117.85 seconds. Broader speed and quality gains remain unproven.
