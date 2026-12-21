# Inspección del modelo durante la revisión visual

18 de diciembre de 2026 · Servicio del editor · Prueba local en Chrome de trabajo con RTX 4070

**Dejar la variante desactivada.** El turno completo tardó 2,9 s más de mediana (+4,5 %). La primera imagen del hongo llegó 12,9 s antes (−45,1 %), pero en las dos pruebas la revisión después modificó el hongo. El agente pudo ver el avance antes de que terminara la revisión y luego esperó en el build. No hay evidencia de una mejora en el tiempo total.

**Próximo experimento sugerido.** En tres de los cuatro turnos el agente incluyó `nearSpawn` en un pedido de dos piezas. La orden fue rechazada y la vista falló al no existir la entidad. Probaría aclarar en la descripción del parámetro que se omite en todas las piezas de un lote. Compararía cuánto tarda el turno, cuándo empieza el primer pedido aceptado y cuántos lotes se rechazan sobre todos los intentados. Verificaría también la posición respecto al jugador y los pedidos de una sola pieza. La prueba actual no cuantifica el ahorro de ese cambio.

## Comparación

| Turno | Total (s) | Primer JPEG dirigido (s) | Espera de la vista (s) | Espera del build por arte (s) | Primer build limpio (s) | Build tras última exportación | USD estimados |
|---|---:|---:|---:|---:|---:|---|---:|
| A1 · P0 | 64,0 | 26,1 | 14,9 | 0,0 | 30,6 | No | 0,5369 |
| B1 · Preliminar | 69,6 | 17,4 | 6,6 | 15,7 | 37,7 | Sí | 0,3114 |
| B2 · Preliminar | 66,2 | 14,1 | 6,2 | 8,2 | 27,1 | Sí | 0,2797 |
| A2 · P0 | 66,0 | 31,15 | 20,4 | 0,0 | 35,5 | Sí | 0,2993 |

| Mediana | P0 | Preliminar | Variación |
|---|---:|---:|---:|
| Turno (s) | 65,0 | 67,9 | +4,5 % |
| Primer JPEG dirigido (s) | 28,6 | 15,7 | -45,1 % |
| Espera de la vista (s) | 17,7 | 6,4 | -63,7 % |
| Espera del build por arte (s) | 0,0 | 12,0 | — |
| Primer build limpio (s) | 33,1 | 32,4 | -2,0 % |
| Costo estimado (USD) | 0,4181 | 0,2956 | -29,3 % |

Los tiempos están referidos al inicio del pedido, salvo las dos columnas de espera, que miden duración acumulada. Para los dos valores por grupo se usó la media de los valores centrales como mediana. El informe JSON del servicio usa el percentil por rango más próximo, que con dos valores devuelve el menor. El reloj de la traza del navegador empieza unos milisegundos antes que el del agente.

## Qué pasó en cada par

**Primer par, A1 y B1.** En ambos turnos el agente intentó colocar dos modelos con `nearSpawn`, que admite uno. La primera vista falló porque todavía no existía la entidad. En los dos casos el agente leyó los archivos de la escena, corrigió la orden y volvió a pedir la vista. Se incluyen los intentos fallidos y el tiempo de recuperación.

- En A1 el hongo se veía a los 26,1 s. El build pasó a los 30,6 s y la última exportación de la luna terminó a los 34,1 s. No hubo otro build.
- En B1 el hongo se veía a los 17,4 s. La luna aún no estaba y se distinguía una sola mancha blanca. La revisión corrigió las dos piezas. El build esperó 15,7 s a que terminara el pedido y arrancó a los 34,2 s. El turno se alargó 5,6 s.

**Segundo par, B2 y A2.** En B2 la foto a los 14,1 s ya mostraba las dos piezas. La revisión volvió a cambiar la ubicación de las manchas del hongo y el apoyo de la luna. El build esperó 8,2 s y terminó a los 27,1 s. En A2 volvió a fallar el uso de `nearSpawn` con un lote. La primera imagen útil llegó a los 31,15 s y el build terminó a los 35,5 s. B2 terminó el turno 0,2 s después de A2. La captura móvil de B2 demoró 24,1 s frente a 21,7 s en A2. B2 también pidió la foto de escritorio después de recibir la móvil, en una llamada posterior del modelo.

**Calidad.** En cada grupo terminaron los dos turnos y los cuatro modelos. En los cuatro turnos se vieron el hongo en la primera imagen dirigida que llegó y las dos piezas en la vista móvil, sin pantalla de carga. Hubo una imagen de escritorio durante cada playtest. En algunas, el avatar tapó parte del hongo. No se verificó que las tres manchas se distinguieran desde todos los ángulos. El contador de validaciones pendientes fue cero incluso en A1, cuyo build precedió a la última exportación.

**Costo.** La estimación total de los cuatro turnos fue USD 1,4273, sin huecos de consumo. En A1 la primera llamada escribió 45.448 tokens de caché. Las otras tres leyeron el prefijo. Al simular una lectura también en A1, la mediana de P0 baja a USD 0,3090 y la diferencia pasa de −29,3 % a −4,3 %. Esta muestra no permite concluir que haya un ahorro.

## Método y límites

Usamos el [mismo pedido, entorno y modelo de la prueba anterior](assistant-p0-2026-12-18.md#cómo-repetir-la-prueba). Ejecutamos la versión local de trabajo en ambos grupos, con etiquetas de versión `0469684c-p0` y `0469684c-early`. La huella de contexto fue `78d8edf9f267b86b` en los cuatro turnos. A conserva el comportamiento P0 y B activa `DCL_EARLY_MODEL_VIEW=1`. Cada turno empieza en una escena vacía. El servicio y el editor son reales y se comunican por automatización local. Se usó la vista móvil embebida. No se desplegó en producción.

Antes de probar fijamos dos pares en orden ABBA sin repetir intentos. Para recomendar la variante debían bajar las medianas de tiempo total y de tiempo hasta una vista dirigida con el hongo reconocible. También debían mantenerse los turnos completos, los builds posteriores a la última exportación, las imágenes útiles de escritorio y teléfono y las dos piezas finales. El costo queda último. Medimos cada build por el momento de envío al editor y comparamos con el final de la última llamada a `buildModel`.

Una foto dirigida puede contener geometría que después cambie. La inspección visual de cada JPEG complementa las [métricas del servicio](../ASSISTANT-MEASUREMENTS.md#vista-de-un-modelo-durante-su-revisión). Este pedido estático deja pocas tareas independientes entre la foto y el build. Las generaciones y correcciones varían entre sesiones. Dos pares no permiten estimar el efecto en proyectos con scripts o juegos completos.
