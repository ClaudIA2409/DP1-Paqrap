# Cambios del 10/12/2026

Resumen de lo que se hizo el 10/12/2026, después de lo descrito en `cambios\_8-12.md`, y lo que queda pendiente. Responde a las observaciones de la reunión del 09/12 con el profesor: horas de alimentación, mantenimiento preventivo y prueba del escenario «Operaciones día a día» (OpeDiaDia).

\---

## 1\. Cambios realizados

### 1.1 Mantenimiento preventivo

**Se corrigió el plan de mantenimiento incompleto** (pendiente 2.1.1 de `cambios\_8-12.md`). `PlanMantenimiento.java` guardaba una sola unidad por día. El archivo `mant.preventivo.09.10` programa hasta 4 unidades el mismo día, así que de sus 144 registros solo quedaba la última unidad de cada día. Por ejemplo, el 01/09 TA01, TM01 y TB01 nunca entraban a mantenimiento. Ahora entran todas.

**Próximo mantenimiento.** Se calcula desde el plan (mes actual y los dos siguientes, porque el plan se repite cada 2 meses). Antes, si el siguiente caía en otro mes, salía «Sin programar en los datos cargados». Por ejemplo, TA01 ahora muestra el 01/11/2026.

**Reporte de mantenimiento.** Es una pestaña nueva, «Mantenimiento», en el panel izquierdo de Panorama, junto a Transporte, Almacenes y Envíos:

* Una fila por unidad, con el mantenimiento más próximo primero.
* Las unidades en mantenimiento hoy aparecen resaltadas arriba.
* Muestra cuánto falta y tiene un filtro por tipo de unidad.
* Al hacer clic en una fila, el mapa se centra en la unidad.
* Solo se consulta mientras la pestaña está abierta, así que no recarga el mapa ni la barra superior.

**Mapa (revisado, sin cambios).** Las unidades en mantenimiento quedan en su almacén, atenuadas y con su color normal. El tooltip dice «Mantenimiento preventivo».

### 1.2 Horas de alimentación

* **Detalle del vehículo.** Muestra la alimentación del turno vigente (por ejemplo «16:00–17:00») con su estado: Pendiente, En curso o Terminada.
* **Historial.** Va en una lista plegable, cerrada por defecto, con todas las pausas de la corrida, la más reciente primero.
* **Tooltip del mapa.** Muestra la franja de alimentación del turno.

### 1.3 Escenario «Operaciones día a día»

**Cómo se probó.** Se ensayó la secuencia del profesor contra la aplicación real, con el reloj del servidor:

1. Se subió el bloqueo `01d01h10m-31d23h40m:23,17,28,17` para diciembre de 2026.
2. Se inició la corrida día a día.
3. Ronda 1: 16 pedidos de 90 paquetes, plazo 36 h, uno cada 20 s.
4. Se esperó a que la última unidad en salir recorriera 4 km.
5. Ronda 2 por archivo: 16 pedidos de 70 paquetes, plazo 4 h.
6. Se observó la replanificación durante 12 minutos.

**Problemas encontrados en el primer ensayo:**

1. **Entraba data histórica.** Las ventas de `ventas.202612.txt` posteriores al inicio se registraban solas a medida que avanzaba el reloj.
2. **No había replanificación.** En 12 minutos, ninguno de los 16 pedidos urgentes tuvo unidad y ninguna unidad cambió de destino. El planificador solo usaba unidades libres. La reasignación de carga en tránsito ya existía, pero solo se activaba después de una avería.
3. **Los pedidos urgentes esperaban una hora.** Se partían en lotes de 24, que solo caben en autos, y todos los autos estaban en ruta. El corte a lotes de 8 para motos recién ocurría en la planificación siguiente, una hora después.

**Correcciones (solo en día a día; 5D y colapso no cambian):**

* **Tabla de envíos limpia.** En día a día no se cargan ventas de archivo. Bloqueos y mantenimiento sí se siguen cargando.
* **Replanificación por prioridad.** Después de cada planificación, si a un pedido no lo alcanza a tiempo ninguna unidad libre ni ninguna que esté volviendo, toma la carga de una unidad en ruta que va a un pedido con más holgura. Esa unidad cambia de destino y el pedido que cede su carga se repone desde un almacén. Cada cambio queda en las alertas como «Productos en camino reasignados».
* **Segundo pase de división.** Se hace en la misma planificación, para que los lotes urgentes quepan en las motos libres.
* **Averías aleatorias desactivadas por defecto en día a día.** Ahí las averías se reportan a mano desde el mapa.
* **Hora de inicio del servidor.** La corrida día a día siempre arranca con la hora actual del servidor (Lima) al pulsar «Iniciar». En Parámetros, el campo de fecha queda desactivado en ese modo.

**Resultados del ensayo con la aplicación real (capacidades del enunciado 24/8/4):**

|Paso|Antes|Después|
|-|-|-|
|Ventas históricas en la corrida|Entraban (PV2612-…)|0|
|Bloqueo de diciembre|Vigente desde el inicio|Vigente desde el inicio|
|Última unidad de la ronda 1 con 4 km|Minuto 6.5|Minuto 8|
|Urgentes de la ronda 2 con unidad|0 de 16 en 12 min|14 de 16 a los 30 s|
|Unidades que cambiaron de destino|0|28 autos (70 reasignaciones)|

**Resultado al final de la operación (prueba automática que simula 40 h):**

|Capacidad del auto|Urgentes con unidad a los 15 min|Entregados a tiempo|Reasignaciones|
|-|-|-|-|
|24 (enunciado)|13 de 16|28 de 32 (87.5 %)|62|
|90|16 de 16|32 de 32 (100 %)|4|

Con 24/8/4, los 4 pedidos que llegan tarde son urgentes y la causa es capacidad: la ronda 2 suma 1 120 paquetes y la flota disponible en ese momento mueve como máximo unos 1 070. Los 16 de la ronda 1 se entregan todos a tiempo.

**Configuración para presentar: capacidades del enunciado.** La replanificación se ve mucho más, con 28 autos cambiando de destino. Si el profesor pregunta por los atrasos, se puede subir la capacidad del auto en Parámetros, que es el ajuste que él mencionó.

### 1.4 Pruebas automáticas

Se agregaron pruebas para la alimentación del turno vigente, el historial, varias unidades en mantenimiento el mismo día, el reporte de mantenimiento, la prueba OpeDiaDia completa (`OperacionDiaADiaTest`) y la hora de inicio del servidor. El backend queda con 25 pruebas: 24 en verde y 1 omitida a propósito (la exploración de colapso). El chequeo de tipos del frontend pasa.

### 1.5 Visualizador compilado

Se regeneró la copia del visualizador que publica el backend (`backend/src/main/resources/static`), para que los cambios se vean también al usar solo `paqrap-app.jar`.

\---

## 2\. Pendientes y por revisar

### 2.1 Errores encontrados, sin corregir

1. **El mantenimiento dura 24 h y debería durar 48 h** (pendiente 2.1.2 de `cambios\_8-12.md`). Lo dice la P19: «no está disponible por 48 horas». Sigue igual.

### 2.2 Volver a medir

La corrección del plan de mantenimiento deja más unidades fuera de servicio. Hay que volver a medir 5D, colapso y Ta, y actualizar el Excel de evaluación. Las fechas de colapso de `cambios\_8-12.md` pueden cambiar. Lo mismo vale si se corrige la duración a 48 h.

### 2.3 Por revisar en la aplicación

* **Revisar en el navegador** la pestaña «Mantenimiento», el detalle de alimentación y el tooltip del mapa. Se probaron con la API y con pruebas automáticas, pero la pantalla no se revisó a mano.
* **Hacer la prueba interna con el equipo,** con 4 personas registrando a la vez desde distintos dispositivos, y luego avisar al profesor para agendar la revisión.
* **Volver a desplegar la versión final.**
* **Subir a GitHub los cambios de hoy.**

### 2.4 Limitaciones a tener en cuenta si el profesor pregunta

* **Con las capacidades del enunciado, 4 de los 16 urgentes llegan tarde.** No hay flota suficiente: se explica arriba, en 1.3.
* **La reasignación por prioridad solo actúa en día a día.** En 5D y colapso solo se reasigna carga después de una avería, como antes.
* **Los pedidos regulares que ceden su carga se entregan más tarde,** aunque dentro de su plazo de 36 h. En el ensayo, todos llegaron a tiempo.
* **Una unidad puede ceder carga a varios pedidos urgentes.** Por eso hay más reasignaciones (70) que autos desviados (28).
