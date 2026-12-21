# Legibilidad de Cocina de Boedo en Play

## Qué se evaluó

Se retomó [la cocina B2](assistant-order-check-2026-12-21.md) después de que el jugador señaló que todo se veía demasiado chico. Se repitieron las acciones guardadas en proyectos aislados con 16 parcelas, WebGPU NVIDIA Lovelace y una vista de escritorio de 1536 × 657. Se reutilizaron modelos y recetas. La reconstrucción produjo otro nombre de archivo para el modelo de milanesa, que no interviene en la primera receta.

El objetivo era ver al cocinero, el tomate, la tabla y el lugar de entrega en el mismo plano y leer el pedido sin acercarse. La comprobación funcional sigue siendo retirar la primera comanda y aumentar entregas y puntaje con los controles normales. Se registra el tiempo por recorrido y se separa de la generación. La edición manual no mide latencia ni costo de un nuevo turno del asistente.

## Qué fallaba

El avatar aparecía en tercera persona aunque el rig estaba configurado como permanente. En ejecución había una cámara virtual posicionada y ninguna enlazada a la cámara principal. Al restaurar el enlace apareció el plano general. El diagnóstico no identifica quién borró el enlace. Camera Rig 1.0.3 vuelve a solicitar la vista si la pierde mientras sigue activo. Una cámara ajena que ya está activa conserva el control.

![Inicio anterior en tercera persona con ayuda pequeña](kitchen-scale-2026-12-21-before.jpg)

El encuadre automático dejaba mucho espacio alrededor. La interfaz original usaba 16–18 unidades para el texto, que en esta vista se reducen a 10–11 px CSS. Es una estimación del tamaño nominal de fuente a escala 657/1080.

![Plano general recuperado con la interfaz original y encuadre de prueba](kitchen-scale-2026-12-21-overview.jpg)

## Variante manual

- Cámara fija a 8,85 m con inclinación de 49°. La vista automática calculaba unos 13,53 m a 55°. Se desplazó la mesada para despejar la aparición. Los cajones se ensancharon un 34 %, las tablas un 32 %, la parrilla y la freidora un 25 % y la entrega un 38 %.
- El panel inicial pasó de 560 a 1020 unidades de ancho. El título usa 73 unidades, la siguiente acción 34 y cada plato 39. Las dos últimas corresponden a unos 21 y 24 px CSS respectivamente. El español es el idioma inicial de esta copia.
- La flecha consulta lo que lleva el jugador y lo que ya está en las estaciones. Al dejar el tomate en la tabla se indica mantener F, al terminar se pide retirar la ensalada y al levantarla se señala la entrega. Las posiciones están ajustadas a esta cocina.

![Menú nuevo con los controles separados](kitchen-scale-2026-12-21-menu.jpg)

![Cocina al empezar con el primer ingrediente señalado](kitchen-scale-2026-12-21-shift.jpg)

![Tres pedidos simultáneos en el prototipo de escritorio](kitchen-scale-2026-12-21-queue.jpg)

## Recorrido instrumentado

La primera prueba con la tabla desplazada tardó 25,003 s desde Play hasta la captura del cobro, con menú visible a los 5,790 s. En la repetición completa de la variante con el kit de `9d34f4b7`, desde Play hasta la captura del primer cobro transcurrieron **25,058 s**. La captura del menú estuvo disponible a los 5,806 s. La llamada de recorrido duró 15,277 s. Estas cifras incluyen las esperas del guion y las capturas, y excluyen reconstrucción y build.

| Escena | Suma de los tiempos de los 13 pasos | Entregas | Puntos |
| --- | ---: | ---: | ---: |
| B2 original, primera prueba | 13,775 s | 1 | 17 |
| B2 original, repetición | 13,808 s | 1 | 17 |
| Prototipo ampliado | 14,573 s | 1 | 17 |
| Camera Rig 1.0.3 y segunda tabla desplazada, primera prueba | 13,402 s | 1 | 17 |
| Camera Rig 1.0.3 y segunda tabla desplazada, segunda prueba | 13,408 s | 1 | 17 |

El guion camina hasta el tomate y lo toma, lo deja en la tabla, mantiene F cuatro segundos, retira la ensalada y la entrega. Los pasos se comparan sin la captura final. En una repetición previa el jugador chocó con la segunda tabla a 3,84 m de la entrega. Se movió esa tabla 0,95 m hacia la izquierda y se ajustó la flecha. En la variante corregida el primer pedido desapareció, el contador llegó a uno y el puntaje a 17. Otra prueba con 1.0.3 perdió el registro al interrumpirse el proceso de control. El servidor conservó el cobro, pero falta la duración y se excluyó esa prueba de la tabla. Un intento anterior de cargar el prefab de prueba se detuvo antes de Play por una discrepancia de versión del catálogo.

**Decisión.** Conservar la recuperación del enlace en el kit y las pautas de escala en la guía de cocina. La legibilidad se revisó en las capturas. Dos recorridos por versión no permiten atribuir una mejora de tiempo. Falta una generación autónoma con esa guía, otra persona en la cocina y una ronda completa. El aviso contextual inferior del kit sigue siendo pequeño. La escena conserva las advertencias de geometría, materiales y texturas de B2. No se abrió una vista móvil.

La copia jugable se exportó localmente en `.data/bench-exports/Cocina-de-Boedo-visible-20261221.zip`. El ZIP queda fuera de Git.
