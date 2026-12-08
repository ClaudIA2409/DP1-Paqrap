# Cambios del 08/12/2026

Resumen de lo que se hizo el 08/12/2026, después de lo descrito en `cambios_2-12.md`, y lo que queda pendiente. El código del software no cambió: se probó, se midió y se actualizó la documentación.

---

## 1. Cambios realizados

### 1.1 Proyecto en GitHub

El proyecto se puso bajo control de versiones con Git, con un primer commit que incluye el rescate de averías. El repositorio es `https://github.com/ClaudIA2409/DP1-Paqrap`. `target`, `dist` y `node_modules` no se suben: se generan con `COMPILAR.bat`.

### 1.2 Rescate revisado en el navegador

Se compiló la versión con el rescate y el equipo lo revisó en la aplicación, con resultado conforme. Era un pendiente del 02/12.

### 1.3 Prueba del escenario de colapso

**El problema.** El colapso solo se había medido en el motor, sin el reloj de la aplicación, y las fechas que sí colapsan se habían medido antes del rescate.

**Cómo se probó:**

1. Se volvió a medir el motor con el rescate incluido.
2. Se levantó la aplicación real (`paqrap-app.jar`) con una base de datos temporal y se hicieron 6 corridas con su reloj, consultando el estado cada segundo, como hace el navegador.
3. Se compararon la fecha y el motivo del colapso con los del motor.

**Resultados en la aplicación:**

| Inicio | Algoritmo | Velocidad | Colapsa el | Días simulados | Pedidos | Cumplimiento | Tiempo real |
|---|---|---|---|---|---|---|---|
| 10/12/2028 | GA | ×8 | 20/12/2028 22:00 | 10.92 | 3 641 | 99.92 % | 12 min 17 s |
| 10/12/2028 | ACO | ×8 | 12/12/2028 03:00 | 2.13 | 698 | 99.57 % | 2 min 24 s |
| 01/01/2029 | GA | ×8 | 12/01/2029 11:00 | 11.46 | 3 816 | 99.87 % | 12 min 54 s |
| 01/01/2029 | ACO | ×8 | 04/01/2029 02:00 | 3.08 | 1 003 | 99.20 % | 3 min 28 s |
| 01/01/2030 | GA | ×1 | 03/01/2030 11:00 | 2.46 | 1 141 | 99.04 % | 22 min 8 s |
| 01/01/2030 | ACO | ×1 | 01/01/2030 21:00 | 0.88 | 380 | 98.42 % | 7 min 53 s |

**El escenario cumple:**

- Las 6 corridas se detuvieron solas al detectar el colapso, en la misma fecha que el motor.
- El cierre muestra la fecha, el motivo y la última planificación (G10). Queda en el historial y se exporta a CSV.
- Ninguna unidad superó su capacidad en los estados consultados.

**Tiempos medidos:**

| Medida | Resultado |
|---|---|
| Respuesta del servidor al iniciar | 0.5 a 1.1 s |
| Primera unidad en movimiento | 23 s a ×1 y 3 s a ×8 |
| Respuesta a cada consulta del mapa | 16 a 20 ms promedio, 87 ms como máximo |
| Ta promedio por ventana (motor) | GA de 5 a 12 ms y ACO de 12 a 25 ms |

**Fecha para presentar el colapso: 10/12/2028 00:00, a ×8.** Colapsa pronto y tiene bloqueos. Las corridas de 2029 y 2030 no tienen, porque los archivos de bloqueos llegan hasta diciembre de 2028.

**La fecha por defecto (01/03/2027) no sirve para presentar.** Desde ahí, el GA colapsa el 02/12/2028 y el ACO el 02/07/2028. A ×1 serían unas 96 h y 73 h reales; a ×8, unas 12 h y 9 h.

Esto corrige lo que decía `cambios_2-12.md`: el colapso no aparece recién en 2029, también ocurre en 2028.

### 1.4 Actualización del Excel de evaluación

En `c1inf54.PaqRap.Eval.Sw.sem11 (2).xlsx`:

1. **Hoja 91.EvaSw (Estado 1):** fecha de revisión 08/12/2026 y 19 notas actualizadas.
   - **Rescate:** B07, B08, B09, D10, G11 y G17.
   - **Colapso y tiempos:** A17, B14, C03, C04, G10 y G18.
   - **Despliegue (A20, A21):** una versión anterior ya se desplegó y falta volver a desplegar la final.
   - **Mantenimiento (A03, A11, G11, G18):** ahora figura como pendiente. Antes, G11 y G17 decían que se aplicaban todas las reglas de P&R, y no era correcto.
2. **Hoja «Revisión final»:** 4 hallazgos nuevos (11 a 14) y los resultados del 08/12.
3. **Hoja Guía-Respuestas:** 6 respuestas actualizadas.

Las calificaciones de la columna «Evaluación» no cambiaron.

### 1.5 Pruebas automáticas

Se volvieron a correr las pruebas del backend: 19 en total, 18 en verde y 1 omitida a propósito (la exploración de colapso).

---

## 2. Pendientes y por revisar

### 2.1 Errores encontrados, sin corregir

1. **El plan de mantenimiento se carga incompleto.** El archivo trae varias unidades por día (el 01/09 hay TA01, TM01 y TB01), pero `PlanMantenimiento.java` (línea 82) guarda una sola por día. Las demás nunca entran a mantenimiento.
2. **El mantenimiento dura 24 h y debería durar 48 h.** Lo dice la P19 desde el 03/11: «no está disponible por 48 horas».

Corregirlos deja más unidades fuera de servicio, así que después hay que volver a medir 5D, colapso y Ta, y actualizar el Excel. Las fechas de colapso de este documento pueden cambiar.

### 2.2 Excel de evaluación

- **Quedan los «csc» por completar:** nombres de los responsables por componente (A06, A09, A12, A15), quiénes vieron el video (A16) y la potencial invitación a XpoSTEM (G19).
- **Revisar las calificaciones de G11 y A11.** Siguen en «2. Conforme» aunque el mantenimiento esté pendiente. El equipo decide si las deja así.

### 2.3 Por revisar en la aplicación

- **Volver a desplegar la versión final** cuando se cierren los cambios y probar con 3 o más dispositivos a la vez.
- **Ver el colapso en el navegador.** Las 6 corridas se hicieron contra el servidor de la aplicación, sin abrir la pantalla. Conviene hacer una desde el 10/12/2028 a ×8 y revisar la pantalla de Cierre.
- **Decidir si se cambia la fecha por defecto del colapso.** Mientras siga en 01/03/2027, hay que escribir la fecha a mano en Parámetros.
- **Subir a GitHub los cambios de hoy:** el Excel y este documento.

### 2.4 Limitaciones a tener en cuenta si el profesor pregunta

- **El colapso se declara con un cumplimiento alto (98 a 99.9 %).** Se activa con 3 pedidos vencidos a la vez, no con un porcentaje. Ese umbral se puede cambiar en Parámetros avanzados.
- **El ACO colapsa antes que el GA** en todas las fechas probadas. No se investigó la causa.
- **No hay bloqueos desde 2029.** Las ventas llegan a diciembre de 2030, pero los bloqueos solo a diciembre de 2028.
- **Rescate:** siguen vigentes las limitaciones descritas en `cambios_2-12.md`, sección 2.4.
