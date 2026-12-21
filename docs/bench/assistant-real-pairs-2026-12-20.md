# Tres primeros turnos reales con el mismo prompt antes y después

20 de diciembre de 2026 · Ensayo local con Claude Opus 5.5

**Los tres pares completos bajaron de 365,83 a 195,53 s.** Son 170,30 s
menos (46,55 %). Los primeros hitos útiles sumaron 103,37 y 115,82 s,
respectivamente. Llegaron 12,45 s más tarde en conjunto. En la prueba del
juego, la primera comprobación de un punto también llegó más tarde.

| Pedido | Turno anterior | Turno actual | Primer hito anterior / actual |
|---|---:|---:|---:|
| Inventario del proyecto | 11,39 s | 12,69 s | 6,68 / 7,36 s |
| Juego de recolección | 345,16 s | 174,02 s | 87,41 / 99,64 s |
| Aclaración de una mecánica | 9,28 s | 8,82 s | 9,28 / 8,82 s |

**Decisión.** Ampliar la prueba de objetos reutilizables. La variante ganó
dos pares y superó el objetivo agregado del 10 %, pero el juego explica
todo el ahorro. Los otros dos pedidos sumaron 0,84 s más. La mediana por
turno subió de 11,39 a 12,69 s. La diferencia de alcance de las pruebas
visuales y una sola repetición impiden atribuir la ganancia al código
o extrapolarla al resto de las sesiones.

Los dos inventarios coincidieron con los 22 archivos devueltos por la
herramienta. En la consulta de mecánica las dos versiones explicaron lo
que entendieron y preguntaron por el objetivo y el modo de juego sin editar
la escena. Son resultados completos para la rúbrica del primer turno.
Los seis turnos comparados terminaron con la pestaña visible.

El costo estimado de esos turnos bajó de USD 1,9930 a USD 1,4154 (28,98 %).
La caché no fue idéntica. Por ejemplo, en el pedido de aclaración la versión
anterior leyó 45.170 tokens de caché y la actual ninguno. Hubo además tres
intentos interrumpidos con al menos 234,67 s de ejecución sumados entre ambas
versiones, sin costos finales disponibles.

## En qué se fue el tiempo del juego

| Hito desde el pedido | Anterior | Actual | Diferencia de la actual |
|---|---:|---:|---:|
| Primera compilación sin errores ni bloqueos | 87,41 s | 99,64 s | +12,23 s |
| Primera partida con interfaz registrada por Play | 104,17 s | 119,61 s | +15,44 s |
| Primera comprobación de puntuación positiva | 108,96 s | 164,02 s | +55,06 s |
| Respuesta final | 345,16 s | 174,02 s | −171,14 s |

El control llegó antes al primer punto y después pasó otros 236,20 s trabajando.
En la variante transcurrieron 10 s entre el primer punto observado y la respuesta.
El momento en que el asistente verificó la puntuación depende de cuándo decidió
probarla. La mecánica podría haber estado disponible antes.

La versión anterior primero creó monedas dinámicamente, intentó corregir la ruta
del modelo, cambió la posición del original y probó otra geometría. Después de
cuatro compilaciones, creó 19 entidades adicionales y reescribió el script para
reutilizar 20 monedas. La quinta compilación mostró monedas en la captura de
la partida móvil. La actual preparó 16 posiciones de moneda desde el comienzo
y reutilizó las entidades. En dos compilaciones resolvió también dos avisos de
manejo de solicitudes rechazadas.

| Trabajo observado | Anterior | Actual |
|---|---:|---:|
| Llamadas al coordinador | 46 | 18 |
| Compilaciones correctas | 5 | 2 |
| Llamadas a Play, incluidas las de cierre | 13 | 3 |
| Revisiones móviles | 2 | 1 |
| Fase de reparación | 74,14 s | 2,87 s |
| Fase de pruebas de la mecánica | 93,30 s | 19,08 s |
| Costo estimado en USD | 1,7202 | 0,9238 |

En ambas partidas se observaron objetos en el estado del juego, movimiento,
un marcador positivo, temporizador y cierre de Play sin errores del motor.
Las dos pasaron la comprobación móvil. En el código de ambas se verificó
la reposición, el límite de 90 s y la selección por puntuación máxima. Ambas
otorgaron cinco puntos por objetos especiales. La anterior admite ganadores
empatados y la actual elige al primero con la puntuación máxima. No se observó
el final de una ronda completa ni una competencia entre dos jugadores.

**Límites de la comparación.** La variante dejó una advertencia de 169.238
triángulos frente a 160.000 recomendados. Sus dos imágenes muestran el escenario
y el inicio. La recolección se confirmó por estado y marcador, sin una captura
equivalente de las monedas durante la ronda. El control sí generó esa vista.
En ambos faltaba una miniatura. La reducción de tiempo incluye diferencias
en las verificaciones que el modelo decidió ejecutar.

**Errores recuperados.** El servicio rechazó dos solicitudes de terreno en cada
versión por faltar áreas diferenciadas. En el control también rechazó una
edición durante Play. Una espera por un nuevo cambio de puntuación venció a
los tres segundos con un punto ya registrado. El resultado llegó al editor
sin error de transporte. Por eso las cifras de errores de herramienta, los
rechazos del servicio y los pasos fallidos del juego se informan por separado.

### Medir las esperas simultáneas

En la versión actual, a los 48,71 s el coordinador solicitó una edición y una
compilación juntas. Ambas esperaron 46,383 s por el mismo script. La suma por
herramientas fue 92,766 s. El intervalo compartido duró aproximadamente 46,38 s.
La versión anterior registró 38,281 s en una sola espera. La estimación para
la variante surge de los eventos y las duraciones. La métrica nueva aún no
existía al correr esta prueba. Mientras esperan las herramientas puede haber
otro trabajo en curso.

## Próxima prueba propuesta

La [repetición con cuatro pares nuevos](assistant-coin-strategy-2026-12-20.md)
midió la frecuencia de cada estrategia con el mismo pedido. Queda por aislar el
efecto de una instrucción explícita.

Comparar el asistente actual con una instrucción acotada para objetos repetidos
que aparecen y desaparecen. Preparar las entidades necesarias al principio
y reutilizarlas durante la ronda. Fijar la misma cámara para ambas versiones y
capturar durante la partida, con objetos visibles. Medir el turno completo,
el primer punto, el tiempo de reparaciones, los errores y el presupuesto de
triángulos. La estrategia también apareció en el control después de varios
intentos, así que todavía falta aislar el efecto de elegirla desde el inicio.

## Ejecuciones interrumpidas

Además de los pares completos hay tres intentos del juego que no llegaron al final.
Conservo el tiempo hasta el último evento de cada uno como mínimo consumido. No
hay registro final del proveedor para esos tres intentos. Los costos que se comparan
corresponden únicamente a los turnos que informaron consumo.

| Versión | Último evento desde el pedido | Motivo |
|---|---:|---|
| Actual | 92,403 s | Terminó el proceso de la prueba |
| Actual | 96,311 s | Se cerró el navegador y se detuvo la ejecución |
| Anterior | 45,952 s | El editor rechazó el archivo de generación 3D de otra compilación |

Los tres consumieron al menos 234,666 s adicionales de prueba. No aportaron un
juego comprobado y se excluyen del cálculo emparejado. En otro arranque se abortó
antes del pedido porque no se pudo confirmar la versión del editor. Para la comparación
se verificó la versión antes de enviar el prompt y se usó el archivo de generación
que corresponde a cada compilación. Las interrupciones pueden haber afectado la caché.

## Qué se repitió

Elegí tres sesiones del archivo privado de `/admin/` de octubre y noviembre de
2026. En cada una tomé el primer pedido completo. Las tres grabaciones indicaban
escena vacía, sin recursos importados ni imágenes adjuntas y teléfono cerrado.
Verifiqué el texto y el contexto de cada mensaje contra la entrada que recibió
el modelo. Los seis intentos partieron de una escena Blank nueva con un invitado
nuevo. No se reutilizó el proyecto ni la conversación entre ejecuciones.

Es una repetición del primer turno de cada sesión, sin los seguimientos de los
creadores. Se excluyen del reloj el arranque de Chrome, el ingreso y la creación
de la escena. No se compara el tráfico histórico con el local. Se ejecutaron ambas
versiones en el mismo equipo, una por vez. El orden fue anterior / actual para la
consulta de archivos, actual / anterior para el juego y anterior / actual para la
consulta de mecánica.

## Configuración y criterio previo

- Servicio y editor anterior en `0469684c`. La variante local incluye P0,
  `DCL_PREFAB_GRID=1`, `DCL_PAIR_LAYOUT_STOP=1` y la apertura anticipada del
  teléfono para Play. La vista anticipada del modelo, el reloj de segundo plano
  y el arranque rápido de revisión móvil permanecieron apagados.
- Claude Opus 5.5 en ambos grupos. Kit, estudio de modelos, modelos rápidos y
  coordinador rápido habilitados. Revisión automática y calentamiento de caché
  apagados. El proveedor puede reutilizar contexto entre llamadas.
- Se usó el servicio mediante `createPiFactory` y `createConnection` con el
  puente de herramientas del editor real, Chrome de trabajo con WebGPU NVIDIA
  Lovelace y explorador `b8d6e3d35`. No se midió el transporte de producción.
- Para ampliar la prueba se exigieron al menos dos victorias, 10 % de ahorro
  acumulado con resultados equivalentes y completos, y como máximo 10 % de
  aumento del costo. Un intento fallido suma tiempo consumido. Un par con
  tareas de alcance distinto queda fuera de la estimación de ahorro comparable.
- El primer hito útil es el inventario disponible para el agente, el primer
  build limpio con contenido del juego o la respuesta completa de aclaración.
  Para el usuario la lista de archivos llega en la respuesta. Se informa el
  tiempo de esa respuesta aparte del tiempo interno de la herramienta.

Los datos del ensayo omiten mensajes, nombres de proyectos, identificadores de
usuarios y capturas. Hay una observación por versión y tarea. La variación del
modelo y de la caché puede ser mayor que el efecto del cambio.

## Recalcular

El [JSON de resultados](assistant-real-pairs-2026-12-20.json) contiene los pares
y el registro separado de interrupciones. La [guía de medición](../ASSISTANT-MEASUREMENTS.md)
describe los denominadores. Para recalcular el resumen de los pares completos
desde la raíz con Node 24, ejecutá

```sh
node packages/service/scripts/bench-pairs.ts docs/bench/assistant-real-pairs-2026-12-20.json
```
