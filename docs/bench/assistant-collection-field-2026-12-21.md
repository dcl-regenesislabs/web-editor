# Recolección en rondas compartidas

21 de diciembre de 2026 · Un pedido de Coin Rush · Doce turnos en el editor real

**Decisión. Conservar la mecánica en el kit y la recomendación al agente como opción.** La versión final D ahorró 178,21 s sobre cuatro controles B. Ganó tres de cuatro comparaciones, un 25,25 % menos de tiempo acumulado. Al quitar cualquier par completo, el ahorro queda entre 15,90 % y 42,39 %. El resultado supera el criterio de producto para este pedido. Cuatro repeticiones de un solo juego no permiten generalizar el ahorro ni afirmar significación estadística.

| Medida | Control B | Final D |
|---|---:|---:|
| Tiempo total de cuatro turnos | 705,90 s | 527,69 s |
| Mediana del turno | 178,79 s | 107,55 s |
| Mediana hasta el primer build limpio | 81,05 s | 38,33 s |
| Mediana hasta disponer de build y arte | 81,05 s | 40,03 s |
| Mediana hasta el primer punto observado | 161,93 s | 93,12 s |
| Turnos con puntaje y control móvil aprobado | 4/4 | 4/4 |
| Modelos 3D distintos entregados | 13 | 14 |
| Intentos de modelo fallidos / totales | 2/19 | 1/20 |
| Llamadas del coordinador | 85 | 72 |
| Caracteres enviados por write_file | 42.999 | 0 |
| Pasos de juego fallidos | 4 | 4 |
| Llamadas de herramienta con error | 2 | 4 |
| Costo estimado de cuatro turnos | USD 4,886 | USD 2,947 |

El agente dejó de programar desde cero cómo aparecen los objetos y cómo se puntúa. En D tampoco escribió scripts de controles móviles. El código instalado con el kit sigue ejecutándose. Se mantuvieron el arte a medida y las pruebas en Play, escritorio y móvil. Los cuatro juegos D aprobaron la primera revisión móvil y volvieron a dar puntos después del turno.

## Qué se vio en el editor

| Control B4 | Versión final D4 |
|---|---|
| ![Arena de monedas del control](assistant-collection-field-2026-12-21-b4.jpg) | ![Arena con monedas y torre de la versión final](assistant-collection-field-2026-12-21-d4.jpg) |

El juego D1 llegó a la pausa con dos puntos. El anuncio identificó correctamente al primer puesto. Después de diez segundos empezó la segunda ronda con 90 segundos y el marcador vacío. Había dos clientes conectados y solo uno recogía. La disputa de un mismo objeto se probó con dos jugadores simulados. En la [captura de D1](assistant-collection-field-2026-12-21-d1.jpg) todavía asoma terreno por un borde del piso. No se realizó una evaluación artística a ciegas.

**La mayor demora pendiente es acertar en Inicio.** D3 tardó 214,96 s frente a 163,05 s de B3. Dos clics erraron el botón y agotaron esperas de 20,1 y 15,1 s. El tercero entró, y la siguiente caminata con puntaje se confirmó en 100 ms. Una prueba futura puede comparar apuntar por coordenadas con seleccionar el control visible por su etiqueta. La recuperación de D3 tras fallar el terreno también cuenta en el resultado.

D1 y D3 intentaron mover un objeto mientras se jugaba. El editor rechazó ambos pedidos. El agente detuvo Play y completó los cambios. En D4 falló una búsqueda por expresión regular. Las llamadas a vistas sumaron 133,19 s en D frente a 107,22 s en B. La ventaja de D ocurrió pese a dedicar más tiempo a las vistas.

## Resultados en segundos

| Serie | Turno | Primer build limpio | Build y arte disponibles | Primer punto | Modelos | Costo estimado USD |
|---|---:|---:|---:|---:|---:|---:|
| B1 | 150,16 | 84,06 | 84,06 | 139,22 | 5 | 1,280 |
| B2 | 198,16 | 85,54 | 85,54 | 189,43 | 2 | 1,048 |
| B3 | 163,05 | 69,67 | 69,67 | 86,13 | 3 | 1,327 |
| B4 | 194,52 | 78,04 | 78,04 | 184,64 | 3 | 1,231 |
| C1 | 111,59 | 45,37 | 46,79 | 101,45 | 2 | 0,826 |
| C2 | 124,70 | 43,79 | 63,70 | — | 2 | 0,808 |
| C3 | 102,09 | 37,92 | 37,92 | 92,62 | 2 | 0,571 |
| C4 | 136,36 | 33,46 | 49,85 | 116,07 | 2 | 0,753 |
| D1 | 114,11 | 38,21 | 39,30 | 95,34 | 3 | 0,792 |
| D2 | 100,98 | 38,45 | 40,77 | 90,90 | 3 | 0,602 |
| D3 | 214,96 | 48,23 | 58,90 | 195,39 | 5 | 0,971 |
| D4 | 97,63 | 35,91 | 38,23 | 87,57 | 3 | 0,582 |

[Datos por ejecución](assistant-collection-field-2026-12-21.json)

## Qué se cambió

El kit trae `builtin:collection-field` para carreras a pie sobre terreno plano. El servidor comprueba la cercanía de cada jugador, adjudica cada objeto una sola vez, repone otro en el sector y escribe el ranking. Game Flow lleva el reloj y Leaderboard muestra los puntos. El modelo 3D hijo se usa para todas las copias. La arena, la apariencia del objeto y la decoración se siguen generando para cada juego. Un medallón incluido sirve de respaldo si el creador no agrega su propio modelo.

La sugerencia al agente se activa con `DCL_SCENE_KIT=1 DCL_COLLECTION_FIELD=1`. El prefab figura en el catálogo aun con la sugerencia apagada. El control B usó el catálogo anterior. Apagar la sugerencia en la versión nueva no reproduce por sí solo ese control.

Play también usa la observación anterior a caminar al comprobar un cambio inmediatamente después de `walk`. Antes, si el punto ya había llegado durante la caminata, el agente esperaba otro punto. Una lectura intermedia permite fijar una referencia nueva. En B4 se agotaron 4,1 s después de un cambio ya registrado. Los tests con reloj simulado cubren los casos inmediato, tardío y sin cambio. La comparación completa incluye ambas modificaciones y no permite separar su aporte causal.

## Cómo se midió

- Un pedido real de /admin, doce ejecuciones del mismo texto y contexto sobre proyectos vacíos. Se comprobó la igualdad del mensaje recibido por el modelo y que la ventana siguiera visible. Chrome de trabajo en NVIDIA Lovelace, editor local y servicio local. Cada intento tuvo su propio contexto de navegador. Se cerró antes del siguiente.
- Base 0469684c con los cambios locales previos. Claude Opus 5.5, Studio, Scene Kit, modelos y coordinador rápidos, grilla y validación móvil emparejada activos. Apertura móvil en modo `playtest`. Fast Layout, Early Model View, calentamiento y revisión adicional apagados. El JSON conserva las huellas del contexto y del editor, sin prompts ni identificadores personales.
- B fue el control. C incorporó la recolección y la corrección al caminar. Se alternaron C1 B1 B2 C2 C3 B3 B4 C4. Con C, el agente generó dos modelos por turno y escribió un script de controles en los cuatro. En C2 y C4 corrigió un primer rechazo móvil. C2 llegó al lobby sin jugar. En una prueba aparte sumó tres puntos y terminó la ronda. El reloj de esa verificación no se mezcló con el del asistente. Entre los tres pares con puntaje en ambos brazos, C tardó 350,03 s frente a 507,73 s, un ahorro del 31,1 %. La falta de una comprobación impidió aceptar C.
- D declaró el salto en el kit. La instrucción pide un elemento distintivo en el perímetro y distingue la prueba de puntaje del reinicio en partidas compartidas. D1 a D4 se ejecutaron después y se comparan por orden contra los mismos cuatro B. Son doce turnos en total. La carga del proveedor, las decisiones del modelo y el orden pueden influir. La cantidad de modelos no mide por sí sola la calidad artística.
- El tiempo del turno va desde el envío hasta la respuesta final, incluidas correcciones. Excluye abrir el proyecto y las pruebas independientes posteriores. El primer build limpio no tiene bloqueos, errores de ejecución ni fallo de carga. La columna de arte toma el mayor tiempo entre ese build y el último modelo entregado. No exige una recompilación posterior a ese modelo. El primer punto es el momento en que Play devolvió un estado con puntaje positivo. Puede llegar más tarde que el contacto.
- Criterio previo de aceptación para cuatro turnos completos, con puntaje, arte nuevo y control móvil aprobado en todos. Ahorrar al menos 15 % del tiempo acumulado, ganar al menos tres pares, adelantar la mediana del primer build limpio y del primer punto, y limitar el aumento de costo al 10 %. Un turno omitido o incompleto no cuenta como mejora.
- Los contadores de `field.*` distinguen intentos, colocaciones confirmadas, fallos y resultados sin confirmar. Los de `walkCheck.*` distinguen pedidos, éxitos, fallos, comprobaciones sin resultado y tiempo observado. Para aplicar la misma definición a las tres versiones, se reconstruyeron las colocaciones y esperas desde las operaciones del navegador. El informe cuenta destinos distintos de modelos entregados sin sumar revisiones ni copias. Los caracteres de scripts miden el contenido de `write_file`, sin incluir parches de `edit_file`.
