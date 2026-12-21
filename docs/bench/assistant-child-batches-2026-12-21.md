# Creación automática de hijos en el editor

El editor procesó las 15 acciones del volcán y confirmó el resultado en **1,499 s en primer plano** y **12,912 s con la ventana cubierta**. El ahorro fue de 1,555 s y 37,100 s respectivamente. Una ejecución por celda. Se conserva la agrupación para hijos independientes. La ganancia de un turno completo sigue pendiente de medición.

## De dónde viene

En la [sesión C del volcán](assistant-restart-2026-12-21.md), siete piezas tenían padres. Las raíces ya se podían crear juntas. Cada hijo esperaba por separado al motor, y una [ventana completamente cubierta](assistant-window-coverage-2026-12-21.md) llegó a pasar cerca de un segundo entre cuadros. El ensayo exploratorio cambió las peticiones desde fuera del editor. Esta vez el controlador reprodujo las dos listas originales del agente, con referencias por nombre en ambas versiones.

Se fijó antes del ensayo un umbral de ahorro superior al 20 % en las dos condiciones, con todas las acciones aceptadas y equivalencia de componentes y padres. El cambio también debía conservar deshacer, rehacer y persistencia. El presupuesto era de cero llamadas adicionales al modelo.

## Tiempo desde el envío del primer lote

| Estado y versión | Primer resultado, 11 acciones | Segundo lote, 4 acciones adicionales | Fin de los dos lotes | Fin con inspección | Ahorro con inspección |
|---|---:|---:|---:|---:|---:|
| Al frente, control | 2,254 s | 0,799 s | 3,053 s | 3,054 s | — |
| Al frente, agrupado | 1,362 s | 0,135 s | 1,497 s | 1,499 s | 50,9 % |
| Cubierta, control | 29,984 s | 20,024 s | 50,008 s | 50,012 s | — |
| Cubierta, agrupado | 9,931 s | 2,979 s | 12,910 s | 12,912 s | 74,2 % |

[Datos por ejecución](assistant-child-batches-2026-12-21.json). El primer hito es la respuesta a las 11 acciones. El segundo lote se mide por separado. La inspección final comprueba el estado de la escena. El tiempo hasta que una persona ve la imagen queda fuera de la medición.

## Reproducción y límites

- Control en `266e7886`. El siguiente commit `1385110b` solo indexa ensayos. La variante corresponde al código guardado con este informe. Chrome 159.0.8154.58 en Linux, WebGPU NVIDIA Lovelace. Una sesión de invitado nueva con escena vacía por versión. Control primero.
- Ejecutar en primer plano y luego maximizar otra ventana sobre la primera. Esperar cinco segundos y repetir con nombres diferenciados en el mismo proyecto. Chrome indicó que la pestaña seguía visible, sin foco. La pausa máxima entre cuadros del editor cubierto fue de 1.014 y 1.001 ms. La segunda ejecución de cada versión pudo aprovechar la caché.
- Primer lote de cuatro raíces, tres hijos con malla cilíndrica y material, una configuración de escena y tres sonidos. Segundo lote de cuatro hijos con posición local. Tres piezas referencian la primera runa, tal como en la sesión original. Se compararon once entidades por ejecución tras normalizar los identificadores de los padres.
- Las cuatro ejecuciones completaron 15/15 acciones, sin omisiones ni errores informados. Las once entidades coincidieron en cada caso. Se comprobó la aceptación de los sonidos y la configuración, sin comparar los archivos de audio. El controlador usó las herramientas del editor directamente. Se excluyen la generación de modelos, el tiempo del LLM y el costo de un turno completo.
- En la variante, deshacer eliminó solo la última pieza y rehacer recuperó su padre. Tras guardar, se verificaron ambas jerarquías, las posiciones locales y la presencia de componentes en `assets/scene/main.composite` del proyecto de prueba. La herramienta `read_file` excluye ese archivo. La comprobación se hizo sobre el almacenamiento local del proyecto. Tras iniciar y detener Play coincidieron de nuevo las 22 entidades con sus componentes.

## Qué cambia en el código

[El planificador](../../packages/ui/src/ai/batch-runs.ts) separa las raíces de los hijos, resuelve los padres por identificador o nombre único y vuelve a verificarlos después de leer los esquemas. Se interrumpe la agrupación si aparece una dependencia dentro del lote. Las referencias ambiguas, la falta de posición y los padres en conflicto siguen el procesamiento individual. Se reintentan individualmente las asignaciones fallidas y se informa si falta un componente.

[Las pruebas](../../packages/ui/src/ai/scene.test.ts) cubren varios niveles, cambios de padre antes de escribir, cancelación, referencias ambiguas, padres reservados y fallos parciales. Los [contadores](../ASSISTANT-MEASUREMENTS.md#creación-de-entidades-hijas) permiten medir la frecuencia en turnos reales sin ampliar la respuesta del agente.
