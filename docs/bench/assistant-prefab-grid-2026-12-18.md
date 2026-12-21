# Cuánto tarda el agente en colocar filas de objetos

18 de diciembre de 2026 · Editor local · Claude Opus 5.5 · Base de trabajo `0469684c`

**La grilla ahorró 5,84 segundos por turno en las 24 sillas (23,7 %).** En la fila de
12 bancos adelantó el build limpio en ambas pruebas. El tiempo total de los bancos
dependió también de la captura. La variante ganó una comparación y perdió la otra.

Se conserva como experimento opcional del servicio. Suma 347 caracteres a la definición
de `scene_request` en cada turno habilitado. En los 23 turnos de diez sesiones de
`/admin`, ninguna de las ocho llamadas con `placePrefab` pidió tres o más raíces del
mismo tipo en un solo pedido. Esa cuenta excluye modelos generados, código y pedidos
repartidos entre llamadas. Falta evidencia de beneficio para la creación habitual de juegos.

## Qué cambió

Para las sillas el control generó 24 órdenes con sus nombres y posiciones. La variante
generó una sola. El servicio calculó los nombres y las coordenadas, con las columnas
primero. El editor recibió las mismas 24 colocaciones. En ambas comparaciones de
sillas se mantuvieron tres llamadas al modelo, un lote, un build y una captura.

```json
{
  "type": "placePrefab",
  "slug": "builtin:black-chair",
  "name": "Seat",
  "at": [27, 0, 30],
  "grid": { "columns": 6, "rows": 4, "dx": 2, "dz": 2 }
}
```

| Mediana para las sillas | Control | Grilla |
|---|---:|---:|
| Pedido hasta el envío al editor | 7,917 s | 1,882 s |
| Ejecución del lote dentro del editor | 8,762 s | 9,060 s |
| Pedido hasta las 24 piezas confirmadas | 16,679 s | 10,942 s |
| Pedido hasta el build limpio | 21,706 s | 16,202 s |
| Pedido hasta el cierre del turno | 24,639 s | 18,803 s |
| Caracteres de las órdenes de colocación | 1983 | 124 |

El tiempo se redujo antes de mandar la orden. En el editor la ejecución del lote
tardó 298 ms más en la variante. La mediana de dos valores es su promedio.

## Ocho turnos en orden de ejecución

Todos los tiempos se expresan en milisegundos desde el pedido, salvo la duración de
la captura. La columna de piezas marca cuándo el editor confirmó el conjunto completo.
La respuesta final está incluida en el total.

| Prueba | Piezas | Build limpio | Duración de captura | Total | Tokens de salida del coordinador | USD estimados |
|---|---:|---:|---:|---:|---:|---:|
| A1 · sillas | 16930 | 21959 | 1173 | 24975 | 1397 | 0,2900 |
| B1 · sillas | 11168 | 16360 | 1008 | 18758 | 403 | 0,2652 |
| B2 · sillas | 10716 | 16044 | 874 | 18848 | 430 | 0,0465 |
| A2 · sillas | 16427 | 21453 | 1175 | 24303 | 1330 | 0,0700 |
| A3 · bancos | 11948 | 15766 | 7566 | 24862 | 773 | 0,0699 |
| B3 · bancos | 7158 | 12282 | 1077 | 15416 | 407 | 0,0451 |
| B4 · bancos | 7451 | 12736 | 7546 | 21776 | 390 | 0,0408 |
| A4 · bancos | 11395 | 16016 | 885 | 18591 | 755 | 0,0779 |

Antes de correr los tres primeros pares fijamos un mínimo de 10 % de reducción
en la mediana del turno, dos victorias en tres pares y todas las escenas correctas.
La mediana bajó de 24,862 a 18,758 s (24,6 %). Las reducciones por par fueron
24,9 %, 22,4 % y 38,0 %. El tercer par tuvo una diferencia de 6,489 s solo en la captura.

Agregamos el cuarto par en orden inverso para investigar esa diferencia. Se invirtió
el resultado total y la grilla tardó 3,185 s más (17,1 %). En ambos controles de
bancos el agente usó `copies`, omitió el primer banco, revisó el listado y lo agregó.
Las dos grillas entregaron los 12 de una vez. El build limpio se adelantó 3,484 y
3,280 s. La muestra es pequeña y los pedidos describen distribuciones regulares exactas.

## Controles y reproducción

- El servicio local usó `createConnection` y `createPiFactory`, Chrome de trabajo
  con WebGPU NVIDIA Lovelace y un proyecto Blank nuevo por turno. El mismo editor
  atendió ambos grupos. Un primer arranque agotó 180 segundos antes de enviar
  el pedido y se repitió. Se incluyeron los ocho turnos iniciados.
- Activamos `DCL_SCENE_KIT`, `DCL_MODEL_STUDIO`, `DCL_FAST_MODELS` y
  `DCL_FAST_COORDINATOR`. Usamos `DCL_PREFAB_GRID=0` para A y `DCL_PREFAB_GRID=1`
  para B. No se pidió al modelo que usara la grilla. La instrucción en la definición
  de la herramienta fue la única diferencia de contexto intencional.
- Los ocho builds pasaron. Se revisaron las ocho imágenes y el estado final del editor.
  Se verificaron 144 raíces únicas dentro de sus respectivas escenas, cada una con
  el nombre, la posición exacta, la rotación, la escala y el modelo cargado esperados.
  Cada silla tenía un hijo con `MeshCollider` y `PointerEvents`, y cada banco tenía dos.
  Se comprobó su presencia, sin ejecutar una interacción en cada asiento.
- Se reprocesaron los ocho transcripts con los [contadores por instancia](../ASSISTANT-MEASUREMENTS.md#filas-y-grillas-de-prefabs).
  Los cuatro pedidos con grilla devolvieron confirmación de todas sus piezas.
- Los cuatro controles sumaron USD 0,5078 estimados y las cuatro variantes USD 0,3976.
  El primer turno de cada grupo escribió más de 47.000 tokens de caché. Los costos dependen de ese estado.

### Pedido de sillas

> Build an outdoor audience seating area. Place exactly 24 builtin:black-chair prefabs in four rows of six on level ground. The first chair goes at [27,0,30], with columns 2 metres apart along +X and rows 2 metres apart along +Z. Keep the prefab default rotation and size. Name the chairs Seat 1 through Seat 24 in row order. No other changes. Run build and take one overview with view from [32,12,21] looking at [32,0,33] so I can verify the rows. Summarize in one sentence.

### Pedido de bancos

> Place a straight row of 12 builtin:classic-bench prefabs for a park promenade. Start at [10,0,34], then advance 4 metres along +X for each next bench. Keep default size and rotation. Name them Bench 1 to Bench 12 in order. No other changes. Run build, then take one overview with view from [32,24,6] looking at [32,0,34] to show the whole row. Summarize in one sentence.
