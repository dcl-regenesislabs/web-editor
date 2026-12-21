# Mobile Preview por pedido del creador

21 de diciembre de 2026 · [Datos por turno](assistant-mobile-preview-2026-12-21.json) · [Referencia anterior](assistant-coordination-2026-12-21.md)

Los dos turnos del juego de monedas sumaron **142,69 s frente a 199,43 s**. Son 56,74 s menos en total y 28,37 s por turno en promedio. El primer punto comprobado llegó un 31,15 % antes en conjunto. El primer build limpio mejoró un 6,26 %. La mayor diferencia se dio después de ese build.

| Medición | L1 anterior | M1 actual | L2 anterior | M2 actual |
|---|---:|---:|---:|---:|
| Tiempo hasta la respuesta final, s | 102,744 | 80,502 | 96,681 | 62,183 |
| Primer build limpio, s | 32,880 | 29,933 | 34,384 | 33,120 |
| Build y arte disponibles, s | 46,479 | 44,970 | 36,672 | 34,395 |
| Primer punto observado, s | 93,071 | 71,560 | 87,350 | 52,663 |
| Tiempo de la llamada de captura móvil, s | 22,346 | 0 | 21,740 | 0 |
| Modelos distintos | 3 | 3 | 3 | 3 |
| Revisiones entregadas | 3 | 2 | 2 | 1 |
| Errores de herramienta durante el turno | 0 | 0 | 0 | 2 |
| Costo estimado, USD | 0,780 | 0,737 | 0,538 | 0,596 |

## Qué se midió

Se usaron los dos turnos históricos L y se ejecutaron M1 y M2 en serie en proyectos vacíos, con el mismo mensaje y contexto inicial, Claude Opus 5.5, RTX 4070 y las opciones de L. El asistente recibió el estado del editor en primer plano. La configuración y la huella del prompt de cada turno figuran en el JSON. El tiempo empieza al enviar el pedido y termina con la respuesta. La entrada al editor y la auditoría posterior quedan fuera. El primer punto se mide cuando llega el resultado del paso, que puede agrupar varias acciones.

La decisión de producto exige cero aperturas sin pedido. Para considerar la mejora de velocidad se fijó un umbral del 10 % con dos turnos completos, sin reducir el número de modelos, con interfaz aprobada, captura de escritorio, puntaje y sin errores de ejecución. Se registraron costos y fallos. Las cuatro ejecuciones cumplieron sus controles respectivos. El costo agregado pasó de USD 1,318 a USD 1,332 (+1,07 %).

En L se pedían dos capturas y se podía adelantar la carga del teléfono. En M el agente recibió guías de diseño para teclado y touch y agrupó inicio, clic, caminata, comprobación de puntos y captura de escritorio en una llamada. El servicio mantuvo deshabilitada la apertura del preview en ambos turnos. No hubo intentos bloqueados ni precarga. La vista terminó cerrada. Se comprobó aparte con herramientas simuladas que un pedido explícito habilita la apertura y el permiso expira al cambiar de turno.

## Límites de la comparación

- Las dos capturas móviles anteriores ocuparon 44,086 s en llamadas. Hubo cambios en el agrupamiento de acciones y dos revisiones de arte menos. La muestra no permite atribuir los 56,74 s completos a la captura ni proyectar el porcentaje a otros juegos.
- En M2 dos scripts de modelos fallaron por puntos inválidos y por la cantidad de lados. El agente corrigió ambos dentro del tiempo medido. No quedaron builds fallidos ni pasos de juego fallidos.
- Después de cada turno nuevo, la auditoría intentó pulsar Start otra vez con la ronda ya iniciada. El botón ya no estaba disponible. Se cuenta el puntaje comprobado durante el turno. La auditoría no demuestra un segundo arranque.
- El chequeo automático midió el HUD y verificó los botones declarados. La captura de escritorio mostró la partida. Quedaron fuera la iluminación y el encuadre del runtime móvil y las pruebas táctiles reales, que requieren un pedido explícito.
