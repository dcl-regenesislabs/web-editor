# ¿Puede el asistente entregar una cocina legible sin editarla a mano?

## Cómo se compararon los turnos

Se tomó como control la [generación B2](assistant-order-check-2026-12-21.md). Se usó el mismo texto de [co-op-kitchen](../ASSISTANT-BENCHMARK.md#the-prompts), el mismo contexto inicial de terreno vacío, Opus 5.5, 16 parcelas, WebGPU NVIDIA Lovelace y escritorio de 1536 × 657 px. Cada generación empezó en un proyecto nuevo. El prototipo manual previo quedó fuera de la muestra. El agente pudo usar sus herramientas y corregir su propio trabajo. No hubo ediciones externas de las escenas ni indicaciones adicionales en los turnos.

- **B2 · 0ae8087a**. Control histórico con cámara de tercera persona aunque el diseño pedía un plano elevado.
- **C · 3d345c6e**. Camera Rig 1.0.3 y guía de revisión con tamaños para escritorio.
- **D · a1eb1916**. Se mantuvieron los cambios de C. Los módulos de guion reciben la escala y la indicación inicial como parte del diseño cuando el plan declara pedidos puntuados.

Antes de correr C se definió comparar tiempo total, primera imagen jugable y primer cobro por turno iniciado. Se requiere que el pedido servido desaparezca y suban entregas y puntos, que el jugador pueda ubicar el primer ingrediente y que la acción se lea a unos 16 px o más en esta vista. Se registra costo y toda comprobación fallida. Un turno por versión permite detectar fallos concretos. La variación de recetas, composición y tiempos impide atribuir toda diferencia al cambio de código.

## Tiempos en segundos desde el envío del pedido

| Hito | B2 | C | D |
|---|---:|---:|---:|
| Turno completo | 273,303 | 293,496 | 282,407 |
| Primera imagen en Play | 193,708 | 254,793 | 245,176 |
| Primera entrega con puntos | 213,704 | 277,322 | 270,206 |
| Primer build limpio | 164,561 | 223,949 | 201,773 |
| Costo estimado en USD | 3,35 | 3,78 | 3,73 |
| Modelos terminados | 18/18 | 20/20 | 20/20 |
| Control de distribución automático | Falló y pasó | Falló dos veces | Pasó |

**No se acredita una mejora de velocidad.** D terminó 11,089 s antes que C, pero 9,104 s después de B2. La primera imagen y el primer cobro de D llegaron 51,468 s y 56,502 s después de B2. Los tres turnos tuvieron una entrega verificada, con reglas de puntuación distintas. El JSON adjunto separa los fallos de herramientas, de compilación, de recorrido y de distribución. Los tiempos de entrega de esta tabla corresponden al retorno de la herramienta que acredita el cobro.

Dos intentos de iniciar una nueva sesión de invitado para D fallaron antes del prompt. Un tercer arranque se descartó al no poder confirmar el paquete del editor. Se seleccionó el marco por ventana y se usó una sesión de prueba ya conectada con un proyecto vacío. Se verificó el contexto idéntico antes de enviar el pedido. La preparación del navegador y las inspecciones posteriores quedan fuera de los tiempos. La vista móvil permaneció cerrada. Las tres corridas se hicieron localmente y sin una segunda persona jugando.

## Dónde se perdió la instrucción en C

El coordinador leyó la guía de cocina, incluida la recomendación de 30–40 unidades, y la guía de interfaz. El diseño pedía tarjetas compactas y una indicación abajo. El encargo para la interfaz decía que leyera las reglas de UI. El escritor de módulos recibe el diseño, el contrato, las tareas y las referencias de código solicitadas. No puede consultar por su cuenta las guías del coordinador. En el diseño y el encargo no figuraban los tamaños para escritorio.

![Primera imagen de la taquería generada en C](kitchen-autonomous-2026-12-21-c.jpg)

La cámara pasó de 5° a 55° de inclinación efectiva. El avatar y el área de juego se ven a la vez, pero el toldo y los banderines cruzan el campo visual. La instrucción pide agarrar una palta sin señalar el cajón. En una inspección posterior al turno, el motor midió 12 px para la acción y los nombres de platos, y 9 px para las recetas, en inglés y español. El panel seguía chico.

Se verificó la entrega de guacamole. El taco se arma después de cocinar la carne y la quesadilla se cocina después de armarla. Estas dos rutas se leyeron en las estaciones. No se jugaron. El agente corrigió una importación rota y dos errores de generación de modelos. La comprobación automática de diseño siguió marcando el botón ES como recortado en sus dos intentos. El cambio de idioma funcionó en escritorio. El juego excedió las recomendaciones de triángulos, materiales y texturas.

## Qué cambió al pasar el requisito a los módulos en D

![Primera imagen de Taquería Rush generada en D](kitchen-autonomous-2026-12-21-d.jpg)

El módulo eligió 30 unidades de lienzo para la pista y 32 para el plato. El motor midió 18 y 19 px respectivamente en el control posterior al turno. Los rótulos del puntaje y la racha quedaron en 9 px. En la primera imagen hay instrucciones en los dos idiomas, pero el cajón inicial no está señalado. Las estaciones ocupan una porción pequeña de la vista y los adornos cruzan la zona de trabajo.

El primer intento de caminar directo a la ventanilla se bloqueó a 5,96 m. El agente agregó dos destinos intermedios y entregó el guacamole. Desapareció la primera comanda, las entregas pasaron de cero a una y el puntaje de cero a 26. No despejó el camino para quien juega. Hubo un fallo en la generación de un modelo por exceso de texturas. El build final advirtió que el guacamole no se ajustaba a la mano y que la escena superaba los presupuestos de triángulos, materiales y texturas.

**Decisión.** Mantener como candidato el traspaso de las instrucciones al escritor de módulos. La diferencia de tamaño es medible en esta muestra. El juego sigue sin cumplir todo el criterio de legibilidad y orientación. El agente identificó la escala insuficiente y la obstrucción en su respuesta, y entregó la escena con ambos problemas. Para la siguiente prueba conviene medir el espacio que ocupan las estaciones en pantalla y si el trayecto directo entre ellas es transitable. Hasta ahora la comprobación de entrega acepta un desvío.

Las copias exportadas se conservan fuera de Git en `.data/bench-exports/Taqueria-autonoma-C-20261221.zip` y `.data/bench-exports/Taqueria-Rush-autonoma-D-20261221.zip`. Las capturas son las primeras imágenes de Play que recibió el asistente en cada generación.
