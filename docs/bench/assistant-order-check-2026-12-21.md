# Prueba de cocina cooperativa

## Criterio previo

Comparar el mismo primer pedido de [co-op-kitchen](../ASSISTANT-BENCHMARK.md#the-prompts) en dos escenas nuevas de 16 parcelas con Opus 5.5, misma GPU y [opciones de Boedo](assistant-trio-2026-12-21.json). Un par exploratorio. A es `720e0988`. B recupera decisiones por género, la coordinación con interfaz y cámara y una comprobación de entrega con hasta una corrección. Sin vista móvil.

Por cada turno iniciado registrar tiempo total, primera imagen jugable y primer cobro comprobado en el transcript. Para acreditar el cobro deben desaparecer el pedido y aumentar las entregas y los puntos en Play. Incluir fallos, omisiones y tiempo de recuperación. Revisar instrucciones recibidas, lecturas de guías, cámara, indicación inicial, rutas de preparación, pedidos visibles, cierre de turno, edición posterior y costo estimado.

Conservar como candidato si B acredita el cobro, mantiene controles bilingües y mejora la legibilidad o la variedad sin perder las demás comprobaciones. Entre resultados equivalentes elegir el menor tiempo y, en caso de empate, menor costo. Si falla, revisar y repetir identificando cada intento. Sin dos resultados equivalentes no estimar un ahorro. Un par no justifica una conclusión general.
