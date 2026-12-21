# Cuando otra ventana tapa el editor

21 de diciembre de 2026 · [Datos de las pruebas](assistant-window-coverage-2026-12-21.json) · [Caso original](assistant-restart-2026-12-21.md)

**La demora se reprodujo cuando otra ventana cubría por completo el editor.** Al perder el foco con parte de la escena todavía visible, cuatro entidades hijas demoraron 791 ms. Al tapar toda la ventana demoraron 20.001 ms. Chrome informó `visible` en los dos casos.

## Qué se midió

Chrome 159.0.8154.58 en Fedora con XWayland, GPU NVIDIA RTX 4070 y WebGPU. Editor local sobre `0469684c` con las mejoras acumuladas y explorador `b8d6e3d35`. Se usó una escena temporal, sin abrir Mobile Preview. No hubo llamadas al modelo. Los tiempos corresponden al trabajo del editor y la comprobación del resultado, sin tiempo de generación.

La prueba controlada usó cuatro padres existentes y cuatro hijos nuevos en cada lote. El reloj empezó antes de enviar las operaciones y terminó al inspeccionar los cuatro resultados. Se comprobó la asociación de cada hijo con su padre y su transformación local. Se alternó el orden de las dos formas de crear los hijos. El criterio era conservar la propuesta para implementación si mejoraba más de 20 % sin perder resultados.

| Ventana del editor | Camino habitual, ms | Creación agrupada, ms | Ahorro medio |
|---|---:|---:|---:|
| En primer plano | 782 y 791 | 134 y 127 | 83,4 % |
| Parcialmente cubierta, sin foco | 784 y 798 | 136 y 115 | 84,1 % |
| Totalmente cubierta, sin foco | 20.963 y 19.038 | 3.041 y 2.923 | 85,1 % |

Los 48 hijos de estos doce lotes pasaron la inspección. Dos observaciones por combinación permiten reproducir la diferencia en esta computadora. La información queda abierta para otros navegadores y sistemas operativos.

## Cómo se aisló el problema

1. Una ventana pequeña delante del editor quitó el foco. Las dos páginas, la principal y el marco del editor, siguieron recibiendo unas 75 llamadas por segundo a `requestAnimationFrame`. Al maximizar la ventana de prueba aparecieron pausas de hasta un segundo. Los temporizadores de 50 ms siguieron funcionando a su ritmo habitual.
2. Con la ventana aún cubierta, emular foco mediante DevTools hizo que `document.hasFocus()` devolviera verdadero. Las pausas de hasta 1.001 ms continuaron.
3. Se repitió en la misma ventana de Chrome con una página vacía y luego con una animación simple de canvas 2D, ambas sin el editor. En 4,4 s bajo cobertura completa la página estática recibió 330 callbacks y la animada, cinco. Al destaparla, la animada volvió a 331. Mientras tanto, el editor en una pestaña realmente oculta informó `hidden`, con cero callbacks y temporizadores cercanos a un segundo.
4. El explorador comunica el foco al motor en `deploy/web/engine/engine.js`. Su `src/web.rs` iguala el modo de actualización de winit con y sin foco. El experimento independiente demuestra que el problema también se presenta fuera de ese código. La prueba no distingue qué parte del límite impone Chrome, XWayland o el compositor.

La carrera anterior del volcán registró intervalos de un segundo. Es compatible con esta explicación. No se registró la cobertura física en ese turno y no corresponde restarle tiempo a posteriori.

## Por qué se multiplican los tiempos

El asistente puede enviar una sola lista de acciones y aun así ejecutar muchas escrituras en serie. En [batch-runs.ts](../../packages/ui/src/ai/batch-runs.ts), `createsInOnePass` admite creaciones con posición y sin un padre explícito en la solicitud. Si aparece `request.parent`, [scene.ts](../../packages/ui/src/ai/scene.ts) resuelve la referencia, espera la creación de cada hijo y después espera la escritura de cada componente. Cuando cada vuelta al motor tarda, las esperas se acumulan.

En el ensayo agrupado, el controlador resolvió los padres reales y puso el identificador numérico en `Transform.parent`. Así se llegó al camino ya existente de [createEntitiesTogether](../../packages/scene/src/inspector/entities.ts), que agrupa las asignaciones y las escrituras. El tiempo de consulta de los padres se incluyó en el ensayo de cuatro hijos.

## Las 15 operaciones del volcán

Se repitieron las dos listas de la sesión C del volcán, con prefijos distintos para separar las entidades de cada prueba. El control envió los dos lotes originales de 11 y 4 operaciones. En la variante, el controlador envió primero las cuatro raíces y usó sus identificadores para agrupar los hijos. En total, tres lotes de 4, 7 y 4. Se conservó el orden de las 15 acciones.

| Estado | Control | Agrupado | Diferencia |
|---|---:|---:|---:|
| Primer plano | 2,956 s | 0,608 s | −79,4 % |
| Totalmente cubierta | 49,211 s | 14,928 s | −69,7 % |

Cada celda corresponde a una ejecución, incluida la inspección final. El orden fue control y variante en primer plano, luego variante y control bajo cobertura completa. Se aceptaron las 15 operaciones en las cuatro ejecuciones. Tras normalizar nombres y referencias, coincidieron los componentes inspeccionados de las once entidades, incluidos sus padres, posiciones locales, mallas y materiales. Se reprodujeron también los vínculos originales que apuntaban varias piezas a la primera runa. Las otras cuatro acciones fueron la configuración de escena y tres sonidos. Se comprobó su aceptación, sin comparar los archivos de audio. Se reutilizó el proyecto, por lo que alguna carga pudo aprovechar la caché.

El editor inicialmente mostraba el terreno y el avatar. La captura final mostró la jerarquía con las piezas y los discos sobre el terreno. La diferencia de 34,283 s en la condición cubierta mide el tramo de edición. No permite deducir el ahorro de un turno completo.

**Recomendación de implementación.** Resolver los padres en el editor para que el agente pueda seguir mandando nombres en su solicitud habitual. Agrupar únicamente hijos independientes con padres conocidos y estables. Separar el lote cuando una acción depende del resultado anterior. Probar nombres ambiguos, cambios de jerarquía, cancelaciones, fallos parciales, deshacer y recargar desde disco antes de activarlo. El ensayo comprobó el estado en el editor. No cambió el camino predeterminado de creación.

## Qué quedó instrumentado

El asistente registra visibilidad, foco, cuadros y pausa máxima por llamada de escena y validación. La medición del navegador se comprobó en el editor con cuatro lotes adicionales de cuatro hijos, todos aceptados. En primer plano registró 778 y 789 ms. Bajo cobertura parcial midió 882 ms. Bajo cobertura total midió 20.369 ms, con 21 cuadros y una pausa máxima de 1.039 ms. La medición termina al concluir la herramienta. No mantiene una animación activa en reposo ni cambia el foco de la ventana.

Para comparar versiones, reportar todos los intentos y separar los que tuvieron pausas largas. No asumir que cualquier pausa prueba que otra ventana cubría el editor. El trabajo del hilo principal también puede demorar cuadros. [Campos y denominadores](../ASSISTANT-MEASUREMENTS.md#visibilidad-durante-la-validación).
