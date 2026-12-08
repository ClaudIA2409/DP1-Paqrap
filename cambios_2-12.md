# Cambios del 02/12/2026

Resumen de lo que se hizo el 02/12/2026 sobre la versión final del software y lo que queda pendiente.

---

## 1. Cambios realizados

### 1.1 Revisión de la versión nueva contra la sem11

Se comparó esta versión con la versión sem11 (base de la autoevaluación del 28/10/2026). Cambios encontrados en el código:

| Cambio | Ítems del Excel |
|---|---|
| Nuevo juego de datos de ventas: ene-2026 a dic-2030 (60 meses). Los bloqueos no cambian (ene-2026 a dic-2028). | B13, B15 |
| Flota por defecto de 144 unidades: 28 autos, 52 motos y 64 bicicletas (antes 10/15/12 = 37), según la P17 del 26/11. Nuevo plan de mantenimiento para las 144. | B04 |
| Pausa y velocidad ×¼ a ×8 de la corrida en 5D y colapso (no en día a día). | A19, C16, G14 |
| Rutas anteriores de unidades y pedidos, con sus escalas, que se pueden dibujar en el mapa. | F02, F04 |
| Filtro por almacén en el panel, que también se aplica al mapa. | F17 |
| En día a día ya no se muestran los 4 tiempos, como pide la rúbrica. | C12-C15 |
| Envíos: las X horas son un campo numérico de 1 a 24. | E32, E33 |
| Pantallas de Parámetros, filtros, leyenda e información reordenadas. Nuevo script `scripts/windows/iniciar.ps1`. | G12, G13, A20, A21 |

### 1.2 Nuevas mediciones con los datos y la flota nuevos

Como cambiaron los datos y la flota, las cifras del Excel ya no servían y se volvieron a medir:

- **5D:** 299 pedidos desde 01/09/2026, 358 desde 30/09/2026 12:00 y 548 desde 10/03/2027 06:00. Cumplimiento entre 99.67 % y 100 % con GA y ACO.
- **Ta:** GA de 2 a 11 ms promedio por ventana y ACO de 25 a 44 ms.
- **El colapso ya no ocurre en 2027.** Desde 01/03/2027 no colapsa en 120 días, ni desde 01/01/2028 en 45 días. Recién colapsa desde 01/01/2029: el GA el 12/01/2029 14:00 y el ACO el 04/01/2029 02:00. **Para presentar el escenario de colapso hay que usar fechas de 2029 o 2030.**

### 1.3 Actualización del Excel de evaluación

En `c1inf54.PaqRap.Eval.Sw.sem11 (2).xlsx` (se guardó un respaldo del original):

1. **Hoja 91.EvaSw (Estado 1):**
   - Fecha de revisión 02/12/2026 y notas actualizadas en unos 30 ítems.
   - F02, F04 y F17 pasan a «2. Conforme» (antes Parcial, Parcial y Nada/Poco).
2. **Hoja nueva «Revisión final»:** lista los hallazgos, la verificación y los resultados medidos.
3. **Hoja Guía-Respuestas:** 8 respuestas actualizadas.

### 1.4 Pruebas automáticas actualizadas

Dos pruebas fallaban porque esperaban los datos y la flota antiguos, no por un error del software:

- `ApiIntegracionTest.flujoCompleto` y `MotorSimulacionTest.simulacionDelPeriodoConGenetico` ahora esperan 144 unidades (antes 37).
- `MotorSimulacionTest` ahora pide más de 250 pedidos en la 5D de septiembre (antes 500; hay 299).
- `ExploracionColapsoTest` ahora también prueba desde el 01/01/2029 y el 01/01/2030, que es cuando ya hay colapso. Solo corre con `-Dpaqrap.explorar=true`.

### 1.5 Rescate de la carga de una unidad averiada (pedido del profesor)

**El problema.** En la presentación, al registrar una avería tipo 3:

- El pedido desaparecía del panel del vehículo sin decir qué pasó.
- El pedido se volvía a despachar desde un almacén con paquetes nuevos y la carga del averiado no se aprovechaba.

El profesor indicó que lo óptimo es que otra unidad vaya al rescate y entregue esa carga. La pregunta 3 de P&R habla de trasvase y fija el tiempo de trasvase en **30 min**.

**Cómo funciona ahora** (archivo principal: `MotorSimulacion.java`):

1. Una unidad se avería con carga a bordo.
2. El motor busca un rescatista que llegue al cruce más cercano al averiado, termine el trasvase de 30 min mientras el averiado sigue inmovilizado y entregue todo dentro del plazo. Si hay varios, elige el que agregue menos km.
   - **Tipos 2 y 3:** el trasvase debe terminar dentro de las 4 h que el averiado queda en el lugar.
   - **Tipo 1:** solo se rescata si alguna entrega va a quedar fuera de plazo por las 2 h de espera. Si no, la unidad sigue sola con su carga, como antes.
3. El rescatista puede ser:
   - **Una unidad en ruta con espacio libre:** se desvía, recoge y sigue con sus propias entregas más las rescatadas. Ninguna de sus entregas a tiempo puede quedar fuera de plazo por el desvío.
   - **Una unidad libre en un almacén:** sale hacia el averiado y lleva además hasta 6 pedidos pendientes que le queden cerca del camino (a menos de 8 km de desvío), sin atrasar ninguna entrega.
4. Si ninguna unidad puede llevar toda la carga, se intenta pedido por pedido.
5. Lo que no se puede rescatar se resuelve como antes: se despacha desde un almacén o lo cubre la carga en tránsito de otra unidad.
6. Si el rescatista se retrasa en el camino (por un bloqueo, otra avería o un cambio de velocidad) y ya no llega a tiempo, esos pedidos se vuelven a planificar.

**Qué se ve en el visualizador:**

- **Panel de la unidad averiada:** sección «Pedidos afectados por la avería». Cada pedido figura como «Rescatado por TA01 (trasvase hasta 11:00)» o «Replanificado», con lo que pasa ahora: «TA01 va a recogerlo; entrega estimada 11:22» y luego «Entregado 11:22 (a tiempo)».
- **Panel del rescatista:** recuadro «Rescate en curso». En su ruta, las paradas rescatadas aparecen como «Por recoger de TB01». Mientras trasvasa, su estado es «Trasvasando carga».
- **Mapa:** marcador verde ⇄ en el punto de encuentro, con «Rescate: TA01 ← TB01 · llega 10:30». También hay un aviso emergente «Rescate de carga», el conteo de rescates en la métrica «Rutas recalculadas» y una entrada en la leyenda.

**Archivos modificados:**

- **Backend:** `Recojo.java` (nuevo), `MotorSimulacion.java`, `ConstructorRecorridos.java`, `RutaEnCurso.java`, `VehiculoSim.java`, `EstadoUnidad.java`, `EstadoVisual.java` y `DetalleVisual.java`.
- **Frontend:** `tipos.ts`, `formato.ts`, `ModalDetalle.tsx`, `MapaOperacion.tsx`, `PantallaPanorama.tsx`, `Toasts.tsx` y `globals.css`.

**Verificación:**

- **Prueba nueva `averiaTipo3EsRescatadaPorOtraUnidad`.** TA04 se avería a las 10:15 y TA01 la rescata: el trasvase termina a las 11:00 y la entrega es a las 11:22, a tiempo. Ninguna unidad supera su capacidad.
- **Pruebas del backend:** 19 en total, 18 en verde y 1 omitida a propósito (la exploración de colapso).
- **Visualizador:** compila sin errores de tipos.
- **Resultados después del cambio:**

| Corrida | Antes | Ahora |
|---|---|---|
| 5D desde 01/09/2026, GA | 99.67 % (1 fuera de plazo) | 100 % (1 rescate) |
| Otras 5 corridas 5D (GA y ACO) | 100 % | 100 % (1 rescate en total) |
| Colapso, 120 días desde 01/03/2027, GA | 9 fuera de plazo | 5 fuera de plazo (41 rescates) |
| Colapso, 120 días desde 01/03/2027, ACO | 1 fuera de plazo | 2 fuera de plazo (46 rescates) |

---

## 2. Pendientes y por revisar

### 2.1 Errores encontrados, sin corregir

1. **El plan de mantenimiento se carga incompleto.** El archivo nuevo trae varias unidades por día (el 01/09 hay TA01, TM01 y TB01), pero `PlanMantenimiento.java` (línea 82) guarda una sola unidad por día. De los 144 mantenimientos solo se aplica uno por cada día del plan.
2. **El mantenimiento dura 24 h y debería durar 48 h.** Lo dice la P19 desde el 03/11: «no está disponible por 48 horas».

Corregir los dos deja más unidades fuera de servicio, así que después hay que volver a medir los resultados (5D, colapso y Ta).

### 2.2 Excel de evaluación

- **Falta el rescate.** El Excel no lo incluye todavía. Hay que actualizar B07-B09 (averías), G11, G17 y G18, la hoja «Revisión final» y las cifras (GA 01/09/2026 ahora 100 %).
- **Faltan las cifras definitivas.** Si se corrige el mantenimiento, hay que volver a medir y actualizar el Excel con esos resultados.
- **Quedan los «csc» por completar:** nombres de los responsables por componente (A06, A09, A12, A15), quiénes vieron el video (A16) y la potencial invitación a XpoSTEM (G19).

### 2.3 Por revisar en la aplicación

- **Probar el rescate en el navegador**, antes de la próxima presentación. Revisar el panel de pedidos afectados, el marcador del mapa y el estado «Trasvasando carga». Solo se verificó con pruebas automáticas y con la compilación.
- **Confirmar el despliegue en la VM del laboratorio** (A20, A21) y probar con 3 o más dispositivos a la vez.
- **Preparar fechas de colapso de 2029 o 2030** para la presentación.

### 2.4 Limitaciones del rescate (a tener en cuenta si el profesor pregunta)

- **El encuentro es en el cruce más cercano.** Si la avería ocurre a mitad de una calle, el rescatista va al cruce más cercano al averiado, a 0.5 km como máximo.
- **El recojo va primero.** El rescatista hace el trasvase antes de cualquier otra entrega, aunque tenga un cliente más cerca en el camino.
- **Un rescate a la vez.** Cada unidad atiende un solo rescate pendiente.
- **Valores fijos.** Los 30 min de trasvase, los 8 km de desvío y los 6 pedidos extra no se pueden cambiar desde Parámetros.
- **Pedidos extra solo desde almacén.** Solo el rescatista que sale de un almacén suma pedidos pendientes; el que ya va en ruta sigue con los que llevaba.
- **ACO en colapso.** Con el rescate, el ACO de colapso terminó con 2 pedidos fuera de plazo en vez de 1. La diferencia es mínima, pero no se investigó.
