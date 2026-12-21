# Cuánto se ahorra al abrir el teléfono durante la prueba de escritorio

18 de diciembre de 2026 · Editor web local · Chrome con WebGPU NVIDIA Lovelace

**Cuando el agente pidió Play y las dos vistas juntas**, la mediana de Play a Stop bajó de
27,094 a 24,639 s en la escena de prueba. Se ahorraron 2,455 s (9,1 %). La primera foto de
escritorio llegó 1,264 s más tarde. El agente necesita ambas para completar este grupo.

**Cuando Play ya había terminado**, la mediana desde el retorno de Play hasta la imagen móvil
pasó de 24,823 a 24,941 s. La variante ganó 2 de 3 pares, pero falló el criterio de la mediana.
Se conserva la apertura en serie para este caso. La carga anticipada queda habilitada por defecto
solo al iniciar Play en el mismo mensaje que el pedido móvil.

## A quién le sirve

En 14 turnos locales anteriores con vista móvil, el agente pidió Play y el teléfono en la misma
respuesta. En nueve de esos turnos también pidió una vista de escritorio entre ambas operaciones.
El primer experimento reproduce esa secuencia de tres herramientas.

En los 23 turnos de diez sesiones de `/admin` hubo 33 pedidos móviles. Ocho permitían adelantar
la apertura y los ocho correspondían al segundo recorrido. Solo cuatro de esos ocho devolvieron
una imagen en el historial. Las imágenes históricas no se calificaron por contenido. No corresponde
multiplicar el ahorro del primer experimento por la cantidad de pedidos reales.

## 1. Play y fotos en la misma respuesta

El cronómetro comienza al pedir Play y termina al recibir Stop. Los hitos de la tabla son
tiempos acumulados en milisegundos. Las dos últimas columnas son duraciones parciales.
La apertura y la señal de disponibilidad se registran en la página. Los demás hitos se miden
desde el controlador de Chrome, por lo que puede haber unos milisegundos de diferencia.

- **A** abre el teléfono al llegar a la herramienta móvil.
- **B** inicia la apertura al pedir Play. Usa el mismo código que A salvo por la indicación interna.
- **C** agrega a B la activación temporal de la vista de escritorio durante su captura.

| Ejecución | Stop | Foto escritorio | Foto móvil | Apertura | Disponible | Apertura → disponible | Disponible → foto |
|---|---:|---:|---:|---:|---:|---:|---:|
| A1 | 27094 | 3107 | 26145 | 3212 | 22096 | 18884 | 4049 |
| B1 | 26388 | 4631 | 25288 | 105 | 21249 | 21144 | 4039 |
| B2 | 27009 | 4744 | 26064 | 106 | 21443 | 21337 | 4621 |
| A2 | 27038 | 3118 | 26083 | 3222 | 22054 | 18832 | 4029 |
| A3 | 30120 | 4401 | 28992 | 4504 | 24941 | 20437 | 4051 |
| B3 | 24888 | 4851 | 23377 | 106 | 19331 | 19225 | 4046 |
| C1 | 24639 | 4056 | 23429 | 104 | 19366 | 19262 | 4063 |
| C2 | 24360 | 4382 | 23319 | 105 | 19265 | 19160 | 4054 |
| C3 | 26588 | 4794 | 25459 | 105 | 21427 | 21322 | 4032 |

| Mediana (ms) | Play → Stop | Play → escritorio | Play → móvil |
|---|---:|---:|---:|
| A | 27094 | 3118 | 26145 |
| B | 26388 | 4744 | 25288 |
| C | 24639 | 4382 | 23429 |

Se fijó como criterio para B una mediana menor, al menos dos pares ganados de tres y ninguna
captura perdida. B ganó los tres por 706, 29 y 5232 ms. El margen del segundo par es mínimo.
Para C se exigió una mediana menor que A y B sin perder capturas. Se cumplió, aunque C se
ejecutó al final y no se alternó con A y B. La duración del arranque del motor varió entre
18,8 y 21,3 s. No se puede atribuir toda la diferencia entre B y C a mantener activa la vista.
El control actual con `DCL_PHONE_OVERLAP=0` mantiene esa activación temporal. Para comparar
la apertura anticipada con el control actual hay que usar la misma versión del editor en ambos.

## 2. Fotos después de iniciar la partida

D y E usan el mismo código de la versión final del editor. D espera a terminar la foto de
escritorio para abrir el teléfono. E empieza la apertura al pedir esa foto. Se simula que
Play pertenece a otra respuesta excluyéndolo de la selección del servicio. Se pide la primera
foto enseguida, sin agregar tiempo de generación del modelo.

Se amplió el control inicial a tres pares antes de obtener la primera foto móvil de E.
El criterio exploratorio fue una mediana menor hasta la vista móvil, dos o más pares
ganados y todas las fotos útiles. Los tiempos están en milisegundos.

| Ejecución | Duración de Play | Desde retorno de Play hasta escritorio | Desde retorno de Play hasta móvil | Play → Stop |
|---|---:|---:|---:|---:|
| D1 | 2545 | 824 | 24148 | 27955 |
| E1 | 2491 | 590 | 23229 | 26829 |
| E2 | 2439 | 638 | 24941 | 28372 |
| D2 | 2440 | 1950 | 24823 | 28420 |
| D3 | 2500 | 1948 | 25196 | 29071 |
| E3 | 2495 | 615 | 25151 | 28762 |

## Cómo repetir y qué queda sin medir

1. Usar el flujo de `scripts/capture/capture.mjs` con una sesión de invitado nueva por ejecución,
   el editor en primer plano y el teléfono cerrado. Colocar `classic-bench` en (30, 0, 30)
   y `black-chair` en (34, 0, 30). Esperar a que termine `flush()` antes de medir.
2. Llamar a `window.__dclEditorAutomation.tool` en orden con `playtest({action:'start'})`,
   `view({target:'editor'})`, `view({target:'mobile',openIfClosed:true})` y
   `playtest({action:'stop'})`. Agregar `compareFrames: true` a ambas vistas al ejecutarlas.
   En la variante, incluir `preparePhone: true` solo en la primera operación indicada por
   `phoneLead` del servicio. En el control omitirlo. Alternar el orden entre pares.
3. Verificar que la partida arranca y se detiene, y revisar las dos fotos de cada ejecución.
   Las 30 capturas mostraron la escena con banco y silla, sin pantalla de carga. Las 15 móviles
   mostraron controles táctiles. Se conservó la espera de cuatro segundos tras la señal del motor.
   Las pruebas automatizadas cubren cierre y minimización durante la carga anticipada.
4. Para decidir sobre el asistente completo, comparar el [tiempo por turno y los resultados](../ASSISTANT-MEASUREMENTS.md)
   en sesiones equivalentes. Incluir intentos fallidos, separar los dos recorridos y distinguir
   las imágenes recibidas de las útiles. Estas pruebas usaron una sola escena y una GPU.
   No incluyeron llamadas pagas al modelo, transporte del servicio ni despliegue en producción.

## Prioridad para reducir el tiempo total

En las diez sesiones históricas, los ocho grupos compatibles acumularon 297,2 s dentro
de 16 907,6 s de turnos (1,8 %). El intervalo incluye otras herramientas de cada mensaje.
Solo se puede adelantar una parte de la carga. Aun una mejora grande en esta prueba tendría
un efecto limitado en esas sesiones.

Para decidir dónde seguir, sumé las fases de `timing.phases` de los registros de turno.
Cada fase incluye el modelo y sus herramientas hasta el siguiente pedido al coordinador.
Los porcentajes usan el tiempo de todos los turnos de la columna como denominador.

| Fase | 23 turnos, incluidos los interrumpidos | 16 turnos completados |
|---|---:|---:|
| Construcción hasta el primer build limpio | 49,2 % | 45,0 % |
| Recuperación de validaciones pendientes | 21,4 % | 23,3 % |
| Otras comprobaciones | 15,2 % | 16,9 % |
| Pruebas con acciones de juego | 7,0 % | 9,3 % |
| Reparaciones después del primer build limpio | 5,7 % | 3,8 % |

Las primeras dos fases suman el 68,3 % del tiempo de los turnos completados. La primera
incluye planificación, generación y trabajo en el editor. No equivale a tiempo de compilador.
Conviene separar esos gastos antes de probar el siguiente cambio y mantener como criterio
principal el tiempo total, con comprobaciones equivalentes.
