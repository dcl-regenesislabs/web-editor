# Cocina Boedo en Play

[Comparación de decisiones con seis sesiones anteriores](assistant-kitchen-decisions-2026-12-21.md)

Una sesión con el primer pedido de [co-op-kitchen](../ASSISTANT-BENCHMARK.md#the-prompts) en `d593dcf2`, con las opciones del [ensayo anterior](assistant-trio-2026-12-21.md). Opus 5.5, escena vacía de 16 parcelas y WebGPU NVIDIA Lovelace. El objetivo fue dejar una partida jugable para evaluar en persona. No se pidió el segundo turno de clientes y baile.

| Hito desde el pedido | Tiempo |
|---|---:|
| Primera compilación correcta | 177,406 s |
| Control de interfaz aprobado | 181,901 s |
| Primera respuesta de Play con pedidos activos | 198,616 s |
| Entrega del agente | 228,535 s |

[Datos y configuración](assistant-kitchen-2026-12-21.json). El costo estimado fue de USD 3,136. Hubo 63 llamadas al editor y dos fallos al generar modelos, ambos recuperados. Se observaron 21 intervalos de más de 500 ms entre cuadros. Se conserva el tiempo íntegro. Seis primeros turnos del mismo prompt del 5 de noviembre tuvieron una mediana de 954,872 s, con otra versión y cuatro parcelas. Falta un control contemporáneo con la misma evaluación para estimar el ahorro.

![Partida en Play esperando al usuario](assistant-kitchen-2026-12-21.jpg)

## Verificación posterior

- El servidor registró dos jugadores en la misma ronda. Ambos vieron el reloj y los pedidos. Se cerró la ventana del invitado.
- Se comprobó la recogida, el corte con F y la combinación de carne picada y masa. La primera prueba de horno terminó con la comida quemada. El recorrido automático de cebolla se detuvo antes de llegar al objetivo. Quedan pendientes una entrega con puntos y la coordinación de ambos cocineros para un mismo pedido.
- El proyecto superó tres recomendaciones de recursos. La escena usa 236.078 triángulos frente a 160.000 recomendados, 112 materiales frente a 81 y 92 texturas frente a 40. No se midió el rendimiento en un teléfono.
- Stop de la herramienta y Stop de la interfaz tienen efectos distintos. El [primero](../../packages/ui/src/ai/playtest.ts) conservó la ronda en curso al reabrir. El [segundo](../../packages/ui/src/actions/playback.ts) reinició el servidor. Se verificó el regreso al lobby en Play, con marcador cero y el reloj esperando el botón de inicio.
