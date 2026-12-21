# Prueba local de los P0 del asistente

18 de diciembre de 2026 · Editor web de Decentraland · Control `0469684c` y versión de trabajo con los P0

**Con el tiempo como prioridad, probaría primero cómo reducir la espera.** La mediana del turno aumentó 4,2 segundos (+6,7 %). La primera vista dirigida con P0 mostró el objeto en los tres turnos completos y llegó en 28,5 s de mediana. En el control las tres vistas llegaron sin el objeto, así que falta una referencia de tiempo hasta una vista útil. La muestra cubre un solo tipo de pedido y el signo de la diferencia de costo cambia al analizar los pares originales.

El paquete cumplió el criterio original de la prueba. Con la prioridad actual, el próximo experimento sería comparar la espera bloqueante con una variante que avanza en tareas independientes mientras se genera el modelo y toma la foto apenas está listo. Mediría primero el tiempo total y el tiempo hasta la foto útil, después la calidad y por último el costo. La prueba conjunta no permite atribuir los 4,2 segundos a un cambio individual.

| Resultado por turno completo | Control | P0 |
|---|---:|---:|
| Primera vista con el objeto pedido | 0/3 | 3/3 |
| Primera imagen móvil con juego y controles visibles | 2/3 | 3/3 |
| Al menos un build limpio | 3/3 | 3/3 |
| Build limpio después de la última llamada a `buildModel` | 0/3 | 3/3 |

Incluyendo la ejecución interrumpida, la primera imagen mostró el hongo en 4 de 4 intentos P0. La captura móvil quedó demostrada en 3 de 4, con una sin medir. Los seis turnos completos tuvieron la misma huella de contexto `78d8edf9f267b86b` y todos sus llamados informaron consumo.

## Qué vio el agente

En los seis turnos completos, el modelo pidió generar las dos piezas y ver `RedCap` por nombre en el mismo mensaje. En los tres controles, la respuesta de la herramienta indicó que tanto RedCap como Moon seguían en construcción. Este fue el recorrido de los intentos 4 y 3, que formaban un par.

| Paso | Control · intento 4 | P0 · intento 3 |
|---|---|---|
| Primera respuesta visual | A los 8,1 s se ve el terreno. Falta el hongo. | El servicio espera 22,6 s por el objeto. A los 30,7 s se ven el hongo y la luna. |
| Build | A los 12,3 s compila. Todavía faltan las dos piezas. | A los 36,4 s compila con ambas piezas. |
| Vista móvil | La herramienta devuelve éxito. El cartel de carga al 100 % tapa la escena. | Se ven las dos piezas, el avatar y los controles táctiles. |
| Cierre | 66,1 s | 67,7 s |

La espera dirigida se activó en los tres turnos completos con P0 y duró 22,6 s, 18,2 s y 20,4 s, en orden de ejecución. Los tres registraron dos modelos terminados y cero comprobaciones pendientes. En el intento 6 el contador `view.standIns` marcó una vista con trabajo pendiente. El aviso nombraba solo a Moon. La imagen ya mostraba el hongo. Ese contador por sí solo no permite decidir si faltaba la entidad pedida.

Las cinco capturas móviles sin pantalla de carga mostraron las dos piezas. El intento 7 pidió `view: true` al iniciar el playtest de escritorio y recibió estado sin imagen de escritorio. Tampoco pidió otra vista de escritorio. El contador de pendientes llegó a cero incluso en ese caso. La prueba mide la inspección dirigida y la captura móvil. Queda pendiente comprobar el cumplimiento de todas las instrucciones visuales del usuario.

**Qué mediría a continuación.** Separaría el primer build limpio del primero posterior al último cambio de modelos, y registraría si cada vista solicitada entregó una imagen del destino correcto. Para el teléfono repetiría la prueba con arranques en frío, cierres y minimizaciones. Una única pantalla de carga de diferencia todavía es evidencia débil.

## Criterio original de decisión

La prueba compara el paquete de tres cambios. Para recomendarlo como candidato pedimos una mejora en la primera vista dirigida, sin perder capturas móviles útiles ni builds limpios, y hasta un 20 % de aumento en las medianas de costo y tiempo por turno. Con esta muestra, incluso una diferencia grande merece una segunda prueba antes de extrapolar a creadores reales.

- **Vista dirigida.** El primer JPEG pedido por entidad tiene que mostrar el hongo rojo reconocible. El nombre en el resultado de la herramienta o una imagen posterior no alcanzan.
- **Teléfono.** El primer JPEG del runtime móvil tiene que mostrar el juego y los controles, sin la pantalla de carga. El encuadre de las dos piezas se comprueba por separado en las imágenes disponibles.
- **Ejecución.** Se cuentan todos los intentos. El tiempo del turno va desde el pedido hasta su cierre. El costo es la estimación a tarifas de API de todos los llamados del turno. Incluye al coordinador y a los generadores. No incluye el arranque del editor ni la comprobación inicial de conectividad.
- **Reintentos en segundo plano.** Se compara el número de operaciones que llegan a ejecutarse después de un timeout. Una omisión es un error informado y la comprobación correspondiente queda pendiente.

## Sesiones con el modelo real

| Orden | Variante | Primera vista del hongo | Primera foto de teléfono | Primer build limpio | Turno | USD estimados |
|---:|---|---|---|---:|---:|---:|
| 1 | Control | Ausente en 8,2 s | Juego visible | 12,5 s | 63,4 s | 0,5371 |
| 2 | P0, interrumpida | Visible en 26,3 s | Sin medir | 30,7 s¹ | — | — |
| 3 | P0 | Visible en 30,7 s | Juego visible | 36,4 s | 67,7 s | 0,2802 |
| 4 | Control | Ausente en 8,1 s | Pantalla de carga | 12,3 s | 66,1 s | 0,3175 |
| 5 | Control | Ausente en 8,3 s | Juego visible | 12,7 s | 48,9 s | 0,2442 |
| 6 | P0 | Visible en 26,3 s | Juego visible | 31,0 s | 68,0 s | 0,3111 |
| 7 | P0, reserva | Visible en 28,5 s | Juego visible | 33,1 s | 65,1 s | 0,2954 |

¹ El proceso del segundo intento recibió SIGTERM durante el playtest, después de devolver un build con `ok: true`. El tiempo viene de la traza de herramientas. Faltan el cierre del turno, el costo y la captura móvil. Se conservó el intento y se fijó una séptima corrida de reserva antes de lanzar las cinco restantes.

### Comparación de los seis turnos completos

| Mediana por turno | Control | P0 | Variación |
|---|---:|---:|---:|
| Tiempo total (s) | 63,4 | 67,7 | +6,7 % |
| Costo estimado (USD) | 0,3175 | 0,2954 | -7,0 % |
| Costo con caché inicial equivalente (USD) | 0,3175 | 0,2954 | -7,0 % |
| Tiempo hasta la primera vista dirigida (s) | 8,2 | 28,5 | +247,5 % |
| Tiempo al primer build limpio (s) | 12,5 | 33,1 | +164,8 % |
| Duración de la llamada de captura móvil (s) | 21,6 | 21,8 | +1,0 % |
| Llamadas al editor | 12 | 13 | +8,3 % |

La primera llamada del control inicial escribió 45.444 tokens de caché. Las siguientes leyeron ese prefijo. Para ver cuánto pesa, recalculamos el primer llamado como lectura en vez de escritura, con los precios registrados por el proveedor. Es una simulación de sensibilidad. El costo estimado de los seis turnos con registro completo suma USD 1,9855. La prueba de conectividad sumó un estimado de USD 0,1811. No se conoce el costo total del intento interrumpido.

Si conservamos únicamente los pares originales que terminaron en ambas versiones (intentos 3–4 y 5–6), el cambio en la mediana de tiempo es +17,9 % y el de costo es +5,3 %. Dos pares son insuficientes para atribuir diferencias de costo a la variante.

## Reintentos con la pestaña oculta

En las diez sesiones recientes descargadas de `/admin/`, ocho de 23 turnos registraron 20 timeouts con la pestaña oculta al vencer el plazo. Los nueve de build y once de playtest acumularon 63 min 06 s de duración de herramienta. No hay evidencia continua de visibilidad entre llamadas.

Reprodujimos el orden de los errores por turno con los dos manejadores de plazos, reloj simulado y ejecutores que no responden. La primera llamada conserva su plazo. Detener el juego tiene un intento independiente aunque haya fallado otra acción de playtest. Cada escenario supone que la pestaña sigue oculta durante la secuencia evaluada.

| Supuesto de visibilidad | Timeouts que se ejecutan | Reintentos omitidos | Duración histórica de las llamadas omitidas |
|---|---:|---:|---:|
| Control, sin freno | 20 | 0 | 0 |
| Se reinicia el freno ante cualquier otro resultado | 11 | 9 | 28 min 40 s |
| Se mantiene el freno durante todo el turno | 10 | 10 | 31 min 29 s |

En el escenario de errores consecutivos se omiten seis builds, dos consultas de estado y un intento de detener el juego, repartidos entre cinco turnos. Los tiempos son la suma de las duraciones históricas de esas llamadas. El ahorro real depende de cuándo vuelva el usuario a la pestaña y de cómo reaccione el modelo al error. Podría ser cero. Las pruebas con el editor visible y con la pestaña oculta sin bloqueo se describen en [la guía de medición](../ASSISTANT-MEASUREMENTS.md).

## Cómo repetir la prueba

Cada sesión arranca en una escena Blank nueva, con un invitado nuevo. Mismo servidor local del explorador `a903d8b0e`, Chrome de trabajo y GPU NVIDIA RTX 4070. Se usan las versiones correspondientes de `editor.js`, `createConnection` y `createPiFactory`. La conexión del servicio recibe el pedido y manda las herramientas al editor por el puente local de automatización y CDP. Se usa el runtime móvil embebido. Quedan fuera del alcance el chat de producción, la autenticación de la billetera, el transporte WebSocket y un teléfono físico.

El modelo es `claude-opus-5-5`. Se activaron `DCL_SCENE_KIT`, `DCL_MODEL_STUDIO`, `DCL_FAST_MODELS` y `DCL_FAST_COORDINATOR`. Se desactivaron la revisión automática y el mantenimiento activo de caché. La reutilización de la caché del proveedor puede variar. Para ambos grupos se procesaron las mismas clases de mensajes del transcript con el contador actual y se inspeccionaron las imágenes devueltas al modelo.

El pedido fue el mismo en todas las sesiones.

> Build a tiny static sculpture display right in front of the spawn, just two original props. A red mushroom with three white spots named RedCap and a short golden crescent on a blue pedestal named Moon. No game or scripts. Use one build_models call for both pieces and immediately inspect RedCap by name with view, while the models are being made. Once both are done, build the scene, start a desktop playtest, check the player view and take a real mobile preview picture (open it if closed), then stop. Please do it now, no plan or questions. Keep the final answer to one sentence.

Los registros crudos, las imágenes con nombres de los avatares y los datos de acceso quedan fuera del repositorio.
