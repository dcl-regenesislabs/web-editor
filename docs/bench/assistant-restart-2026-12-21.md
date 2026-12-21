# Despertar del volcán · Reinicio y pruebas del asistente

21 de diciembre de 2026 · [Mediciones](assistant-restart-2026-12-21.json) · [Comparación anterior](assistant-main-all-2026-12-21.md)

**Conservaría las correcciones. La ganancia de tiempo del conjunto sigue abierta.** En las dos sesiones que mostraron el marcador completo y superaron la auditoría, el tiempo posterior al primer progreso cayó de 110,70 s con las mejoras previas a 15,16 y 14,56 s. Los totales variaron mucho. Solo C usó el módulo y mostró el 3/3. La repetición con foco perdió ese requisito y queda fuera de la ganancia.

## Del pedido a la entrega

| Versión | Total | Primer progreso | Desde el progreso hasta la respuesta | Llamadas al editor | Costo estimado |
|---|---:|---:|---:|---:|---:|
| Main, referencia anterior | 150,56 s | 105,41 s | 45,16 s | 28 | USD 0,621 |
| Mejoras previas | 194,93 s | 84,23 s | 110,70 s | 46 | USD 1,036 |
| B · Dos indicaciones sobre reinicio | 99,50 s | 84,34 s | 15,16 s | 22 | USD 0,806 |
| C · Una indicación sobre reinicio | 150,30 s | 135,74 s | 14,56 s | 21 | USD 0,735 |
| D · Con foco, incompleta | 105,66 s | 79,55 s | 26,11 s | 25 | USD 0,854 |

Cada fila corresponde a una sesión real de Claude Opus 5.5 con el mismo pedido, una escena nueva y WebGPU en NVIDIA Lovelace. El primer progreso es la primera respuesta de Play que confirma al menos una runa. Una secuencia puede informar las tres juntas. El fin es el cierre del turno. La auditoría independiente posterior queda fuera del reloj.

Las referencias anteriores usaron main `d8a5eff4` y la rama local `0469684c` con sus mejoras. Para B, C y D apliqué los cambios acumulados sobre `d8a5eff4` en una copia temporal y mantuve sus dependencias. Los modelos y el código de cada sesión se generaron de nuevo. El main anterior abrió Mobile Preview y tardó 22,38 s en capturarla. Las nuevas sesiones solo midieron el diseño dentro del editor. El resultado de una sesión incluye el trabajo de validación de esa versión. Las repeticiones controladas de abajo permiten comparar el mismo trabajo.

## Lo que pasó en cada partida

- **B**. Dos intentos de generar modelos fallaron y se corrigieron. El asistente usó una espera fija de 1,5 s pese a tener disponible LocalRestart. Otra instrucción aún lo dirigía a movePlayerTo. La comprobación de la palabra Reiniciar agotó su tiempo aunque la victoria estaba visible. El clic posterior funcionó.
- **C**. Unifiqué la indicación de reinicio. El asistente leyó el módulo, lo importó y suspendió las recogidas hasta la llegada. El juego usó el botón del kit. Compiló dos veces y el diseño pasó en el primer intento. Se completaron todos los pasos sin errores. La pestaña perdió el foco durante parte de la sesión.
- **D**. Se repitió el pedido con el cambio para mayúsculas y medición de cuadros. Usó LocalRestart, detectó el botón en 34 ms y corrigió un aviso de traslado fallido que aparecía al inicio. El diseño pasó dos veces y el clic funcionó. Al ganar, el texto de victoria sustituyó al 3/3. El asistente tampoco confirmó las chispas. El código generado conservó dos conversiones de tipo innecesarias en las opciones de UI. La prueba registró 7.884 intervalos entre cuadros durante el turno, todos con foco y con un máximo de 53,4 ms.

La auditoría posterior recorrió inicio, primera runa, regreso al inicio, repetición de la primera, segunda, tercera y reinicio. En B y C el contador dio **0 → 1 → 1 → 1 → 2 → 3 → 0**. En D dio **0 → 1 → 1 → 1 → 2 → victoria → 0**. Las tres partidas volvieron a (32, 28) y se mantuvieron en cero más de dos segundos. Ninguna abrió Mobile Preview. Se evaluó el diseño para teléfono dentro del editor, sin probar controles en un dispositivo real.

C tardó 44,63 s menos que las mejoras anteriores (−22,90 %) y 0,26 s menos que main (−0,18 %). Frente a main, el primer progreso tardó 30,33 s más y el costo subió un 18,35 %. B fue más rápida y recurrió a un temporizador. Un pedido con generaciones independientes no alcanza para estimar un efecto general ni para sumar porcentajes a mejoras anteriores.

![Victoria y botón de reinicio en C](assistant-restart-2026-12-21-win.jpg)

## Pruebas con la misma escena

Una reproducción por condición, con los scripts, posiciones y modelos de las sesiones originales. Se usó la misma secuencia de movimientos en cada comparación. Estas pruebas no llamaron al modelo. Los tiempos parciales se solapan y no se suman como ahorro.

| Prueba | Antes | Después | Decisión |
|---|---|---|---|
| Reiniciar tras la última runa, esperar más de 2 s y recoger otra | Queda en 1/3 y pasa a 2/3 | Queda en 0/3 y pasa a 1/3 | Conservar el bloqueo hasta observar al jugador en el inicio |
| Segundo reinicio hasta confirmar una runa válida | 2.367 ms con la pausa fija de 1,5 s | 2.278 ms con LocalRestart | 89 ms en una muestra. La ventaja demostrada es de corrección |
| Desde iniciar la compilación hasta localizar el problema de medición | 9.831 ms hasta U1. La compilación solo advertía sobre el uso del kit | 4.033 ms hasta las cuatro ubicaciones | Conservar el aviso temprano. La verificación de diseño sigue siendo necesaria |
| Editar tres transformaciones durante la prueba | 0/3 aceptadas al inicio. Detener y reenviar llevó el total a 1.068 ms | 3/3 al primer envío en 1.000 ms, incluidos 802 ms al detener Play | Evita repetir la solicitud. El ensayo envía el reintento de inmediato, sin tiempo de modelo |
| Esperar la etiqueta Reiniciar que el kit presenta como REINICIAR | Falló a los 4.068 ms | Se confirmó en 34 ms y el clic volvió a 0/3 | Admitir la etiqueta completa en mayúsculas. Se mantiene la coincidencia literal de fragmentos |

| Antes del cambio | Con LocalRestart |
|---|---|
| ![Queda una runa encendida y el contador marca uno](assistant-restart-2026-12-21-before.jpg) | ![Se apagan todas las runas y el contador vuelve a cero](assistant-restart-2026-12-21-after.jpg) |

El verificador encontró tres etiquetas y el área de pulsación del archivo original. Tras darles identificadores y corregir los paneles desapareció el aviso de IDs y pasó el control de diseño en ambos casos. Persistió la recomendación de usar el kit en ese ejemplo con UI manual. El análisis omite expresiones dinámicas que podrían aportar el identificador. El aviso orienta al agente antes de Play. La herramienta sigue verificando el botón en la interfaz real antes de pulsar.

Se conserva Play manual. La transición automática solo se habilita para la prueba que inició el asistente y se desarma al volver a edición o terminar el turno. Una edición cancelada o una parada fallida no da permiso para escribir en la partida activa. Si el motor rechaza el traslado o no observa llegada en cinco segundos, el módulo mantiene la protección y expone `failed` para permitir volver a intentar o caminar al inicio. La prueba real cubrió el traslado exitoso. La negativa del motor, la cancelación y el tiempo agotado se probaron en tests.

## El foco cambió el tiempo de edición

La pestaña de C informó `visible` durante todo el turno. Dos lotes de 11 y 4 operaciones tardaron 35,259 y 16,337 s. Cerca de esos lotes, con la ventana sin foco, se midieron tres intervalos consecutivos de unos 1.001 ms entre cuadros. Al recuperar el foco bajaron a 13,35 ms. La repetición de los dos lotes en una escena nueva con foco tardó 2,251 y 0,801 s. Se aceptaron las 15 operaciones.

Los 48,54 s de diferencia justifican registrar la cadencia de cuadros junto con la visibilidad en las próximas comparaciones. No se descontaron del turno ni se modificó el producto para traer ventanas al frente. El reloj de la segunda reproducción empezó con la escena lista. Un primer arranque de la prueba de interfaz requirió reintentar la carga del compilador mientras se reconstruía el editor. Se solucionó antes de enviar las operaciones medidas.
