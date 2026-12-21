# Kitchen Rush · Qué cambió en las decisiones del agente

[Sesión de Boedo](assistant-kitchen-2026-12-21.md) · [Mediciones por sesión](assistant-kitchen-decisions-2026-12-21.json) · [Pedido original](../ASSISTANT-BENCHMARK.md#the-prompts)

**Boedo llegó a Play en 3 min 19 s y terminó en 3 min 49 s. Falta saber cuánto tardaría en producir una cocina con el primer pedido entregado y cobrado.** Las seis sesiones del 5 de noviembre alcanzaron ese hito en una mediana de 11 min 25 s y terminaron en 15 min 55 s. En Boedo, la prueba del agente terminó con carne cruda en la tabla. El tiempo hasta el primer plato queda sin medir.

La diferencia más visible se decidió temprano. Boedo eligió una especialidad local, diseñó el lugar y armó dos variantes de una receta. Las anteriores organizaron la cocina para que se pudiera leer de un vistazo, enseñaron a jugar y dieron motivos para cambiar de tarea. Al probarlas, los seis agentes volvieron a editar algo.

## Lo que ve el jugador

**H2, primera imagen de Play.** Presenta tres acciones, permite elegir idioma y ubica los ingredientes a la izquierda. Tiene un defecto visible. El reloj ya corre mientras se leen las instrucciones.

![H2 con la cocina completa desde arriba y la bienvenida bilingüe](assistant-kitchen-decisions-2026-12-21-intro.jpg)

**Boedo, primera imagen de Play.** Se reconocen los hornos de ladrillo, las luces y la mesada. La tarjeta explica la receta. Desde el inicio cuesta distinguir qué cajón contiene carne y cuál es la primera mesa que hay que usar. Falta una indicación en el mundo que conecte la tarjeta con el primer paso.

![Boedo en tercera persona. Hay un pedido y ningún indicador sobre el cajón inicial](assistant-kitchen-decisions-2026-12-21-start.jpg)

**H4, cierre de turno.** Se ven 29 puntos, dos pedidos entregados, tres perdidos, el récord y la escala de estrellas. Boedo conserva el récord y la racha durante la partida, pero deja el cierre a la pausa estándar de Game Flow.

![H4 resume los aciertos y errores al terminar el turno](assistant-kitchen-decisions-2026-12-21-results.jpg)

## Las decisiones que cambiaron la experiencia

| Momento | Seis sesiones de noviembre | Boedo | Consecuencia |
|---|---|---|---|
| Elegir las piezas | Las seis buscaron cámara, importaron Camera Rig y usaron una vista elevada fija. | La búsqueda agrupó objetos, estaciones, rondas, pedidos y entrega. Camera Rig quedó fuera de los 12 resultados. El plan eligió tercera persona. | Es más difícil observar simultáneamente a un compañero, el horno y el mostrador al desplazarse. |
| Diseñar el primer minuto | Las seis leyeron la guía de interfaz antes de escribirla. Incluyeron bienvenida o ayuda. H1 además indicó el siguiente paso con una flecha. | Leyó las guías de juego y cocina y consultó el código de componentes, tema y distribución. Omitió la guía de interfaz. Empezó con una tarjeta de receta y avisos de proximidad. | Descubrir dónde empezar queda a cargo del jugador mientras vence el pedido. |
| Repartir tareas | Cinco hicieron sopa, ensalada y hamburguesa. H3 hizo dos sopas y ensalada. Hay dos o tres secuencias de preparación distintas. | Carne y cebolla siguen el mismo recorrido de cortar, combinar con masa, hornear y entregar. Hay dos tablas, dos mesadas de armado y dos hornos. | Se puede trabajar en paralelo. Cambiar de pedido rara vez cambia la decisión sobre qué estación usar. |
| Aumentar la dificultad | Las seis programaron estrellas. H6 llegó a evitar pedidos consecutivos del mismo plato. | A mitad del turno los pedidos pasan de cada 18 s a cada 12 s. Hay propinas, racha, penalización y récord. | Sube la presión sobre la misma secuencia de tareas. |
| Probar y revisar | Las seis registraron una entrega con puntos. Tres llegaron a dos. Todas hicieron cambios y recompilaron después de la primera imagen. | Una captura. Tomó carne, la puso en la tabla y salió. El estado devolvió `Beef` en `board 1` con `work: 0`. Sin cambios posteriores del agente. | La prueba deja sin comprobar el corte, la combinación, la cocción y la recompensa. |

Las siete usaron **Pickup Item, Work Station y Game Flow**. Preservaría la identidad de Boedo, la capacidad de cocinar en paralelo, el cambio de idioma y la racha. Una tercera empanada con otro relleno mantendría el mismo problema de variedad.

## Tres puntos donde el plan y el resultado se separaron

1. **Alcance inicial.** El [criterio de ubicación](../../packages/service/src/ai/prefab-plan.ts#L122) pide una primera interacción al alcance. El plan anunciaba el cajón de carne como primera acción. La posición inicial medida en Play fue (32, 25) y el cajón quedó en (26, 30), a 7,81 m en el plano. El [alcance predeterminado](../../packages/kit/prefabs/pickup-item/ai.md#L36) es 2 m y se mantuvo. Al empezar faltaban casi 6 m para activar la indicación.
2. **Visibilidad de los pedidos.** En el archivo generado `src/scripts/Kitchen.tsx`, la línea 35 fija `MAX_ORDERS = 4` y la 157 dibuja `k.orders.slice(0, 3)`. En una prueba posterior, con 48 s restantes, el servidor tenía tres pedidos de cebolla y uno de carne. El de carne quedaba fuera de pantalla mientras ya corría su plazo. El control automático de disposición había pasado.
3. **Validación de la mecánica.** El código suma puntos al servir un plato válido. El agente nunca ejercitó esa rama. En la verificación posterior, fuera del tiempo del agente, se confirmó la ronda compartida entre dos clientes, el corte y el armado de una empanada cruda. Quedó pendiente cobrar un pedido y comprobar una entrega coordinada por dos jugadores. Esto deja abierta la pregunta de si el recorrido completo funciona.

## De dónde viene el cambio

- **Orientación por género.** Las seis sesiones recibieron la misma versión de `game-feel`. Recomendaba explícitamente para cocina cooperativa una cámara fija, un pedido fácil, señalar el próximo paso y cerrar con estrellas. El cambio `56f94dae` (#178) generalizó la elección de cámara. La [guía actual](../../packages/service/skills/game-feel/SKILL.md#L64) sigue recomendando cámara fija para un juego que necesita verse entero. La [guía de cocina](../../packages/service/skills/game-feel/cooking-review.md#L15) prioriza una especialidad local y también pide señalar la siguiente acción. Boedo cumplió la primera parte y dejó incompleta la segunda.
- **Coordinación.** El agente eligió los tres prefabs antes de registrar el plan. Marcó `singleView: true`, que [pide mantener visible el espacio de juego](../../packages/service/src/ai/game-plan.ts#L166), y eligió tercera persona. El plan fue aceptado. La [instrucción de leer scene-ui](../../packages/contract/src/assistant-prompt.ts#L234) estaba presente en las siete sesiones. La omisión en Boedo muestra que incluirla en el contexto no garantiza que se use.
- **Cuándo terminar.** En noviembre se pedía jugar una vez el recorrido central. El cambio `76eac69a` (#162) retiró esa regla general. Tanto el control de diciembre `origin/main d8a5eff4` como [la rama evaluada](../../packages/contract/src/assistant-prompt.ts#L352) reservan la prueba de reinicio para partidas que pueden repetirse de forma independiente. Una ronda compartida puede aprobar sin entregar un plato. El [registro de validación](../../packages/service/src/ai/game-review.ts#L125) tampoco mide el cobro de un pedido.

Ambos cambios históricos ya estaban incorporados a `origin/main d8a5eff4`. Las optimizaciones posteriores cambiaron, entre otras cosas, la revisión visual automática a una captura de escritorio. Las elecciones de cámara y recetas de Boedo ya estaban tomadas antes de esa captura. Con una sesión actual y sin una ejecución contemporánea de control para este pedido, no se puede atribuir la diferencia a una optimización específica.

## Registro de los primeros turnos

Los tiempos en minutos y segundos se redondean desde el inicio del pedido. La primera imagen y el primer cobro se toman del momento de recepción de la respuesta de `playtest` en el transcript. El [informe inicial](assistant-kitchen-2026-12-21.md) usa el fin de la llamada del editor, 35 ms antes para la imagen de Boedo.

| Sesión | Primera imagen | Primer cobro observado | Fin del agente | Máximo servido observado | Cambio posterior a la primera imagen |
|---|---:|---:|---:|---:|---|
| H1 | 8:59 | 10:01 | 12:12 | 1 | Modificó superficies de trabajo. |
| H2 | 9:20 | 10:04 | 13:33 | 2 | Cerró la bienvenida al abrir los resultados. |
| H3 | 12:05 | 13:52 | 15:48 | 1 | Amplió los intervalos iniciales y el plazo de los pedidos. |
| H4 | 12:20 | 12:45 | 16:02 | 2 | Retocó los modelos de hamburguesa y carne cocida. |
| H5 | 12:38 | 16:19 | 17:46 | 1 | Ajustó el tamaño de las ventanas de interfaz. |
| H6 | 7:18 | 8:17 | 19:55 | 2 | Ajustó estaciones, ventanas y repetición de platos. |
| Boedo | 3:19 | Sin verificar | 3:49 | 0 | Ninguno. |

**Método y límites.** Se incluyeron los seis primeros turnos históricos con texto idéntico y el de Boedo. Se excluyeron los pedidos posteriores del creador. Las etiquetas H1–H6 siguen el tiempo total de menor a mayor. El cobro exige un estado de juego con `served > 0` y puntuación positiva del equipo. Se cuenta la primera observación en cualquier compilación de ese turno. Algunas sesiones editaron el juego después y no volvieron a comprobar el cobro. La variedad se clasificó por las operaciones requeridas, ignorando cambios de ingrediente que mantienen los mismos pasos.

El modelo fue Opus 5.5. Noviembre usó cuatro parcelas, con revisión móvil bloqueada y reintentos incluidos en el tiempo. Se desconoce la revisión exacta del servicio histórico. Boedo usó 16 parcelas en `d593dcf2`, con [esta configuración](assistant-trio-2026-12-21.json), control de interfaz y sin abrir la vista móvil. El costo estimado fue USD 4,80 de mediana histórica y USD 3,14 para Boedo. Las diferencias de versión, trabajo y validación impiden estimar un ahorro equivalente.

## Qué probaría primero

Mediría **tiempo desde el pedido hasta el primer plato cobrado** y tiempo total en pares con el mismo pedido, modelo, terreno y configuración. Mantendría la estética libre y la vista móvil cerrada. Usaría el mismo evaluador de escritorio en ambos grupos, con una entrega real y registro de fracasos sobre todos los intentos.

1. Comparar el agente actual con una variante que, al planificar cocina, revise encuadre, primer objetivo alcanzable o señalado, al menos dos recorridos de preparación, pedidos visibles y resultado de turno. Comprobar que consulta la guía de interfaz antes de escribirla.
2. Medir por separado el costo de permitirle probar una entrega y corregir una vez. Alcanzaría con verificar el pedido retirado y el incremento de puntos. No hace falta esperar tres minutos ni reiniciarles el turno a los demás.
3. Decidir por el menor tiempo entre variantes que mantengan la tasa de cobros verificados y mejoren la legibilidad y la variedad. Reportar los fallos y tiempos sin cobro aparte. Usar costo como último criterio y repetir si la muestra no distingue los resultados.
