package pe.pucp.paqrap.simulacion;

import org.junit.jupiter.api.Test;
import pe.pucp.paqrap.visualizador.DetalleVisual;
import pe.pucp.paqrap.visualizador.EstadoVisual;

import java.time.LocalDateTime;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Corre el escenario de 5 dias de punta a punta, sin reloj (lo mas rapido
 * posible), con los datos reales de setiembre de 2026 y cada algoritmo.
 */
class MotorSimulacionTest {

    private static final FuenteDatos FUENTE = new FuenteDatos("./no-existe");

    private MotorSimulacion correr5d(String algoritmo) {
        ParametrosCorrida p = new ParametrosCorrida();
        p.setEscenario(Escenario.SIMULACION_5D);
        p.setAlgoritmo(algoritmo);
        p.setFechaInicio(LocalDateTime.of(2026, 9, 1, 0, 0));
        MotorSimulacion m = new MotorSimulacion("prueba-" + algoritmo, p, FUENTE.datosParaCorrida(), null);
        long inicio = System.currentTimeMillis();
        m.avanzarHasta(m.getHoraFin());
        long ms = System.currentTimeMillis() - inicio;
        Map<String, Double> ind = m.indicadores();
        System.out.printf("[%s] 5D en %d ms -> %s%n", algoritmo, ms, ind);
        return m;
    }

    @Test
    void simulacionDelPeriodoConGenetico() {
        MotorSimulacion m = correr5d("GA");
        assertTrue(m.estaFinalizado());
        assertEquals("FIN_PERIODO", m.getMotivoFin());
        Map<String, Double> ind = m.indicadores();
        assertTrue(ind.get("pedidos") > 250, "debe haber pedidos en 5 dias de setiembre");
        assertTrue(ind.get("cumplimiento") > 95.0, "el GA debe cumplir los plazos en setiembre");

        CierreCorrida cierre = m.generarCierre("FINALIZADA", 0, 1000);
        assertNotNull(cierre.resumen());
        assertFalse(cierre.cumplimientoPorDia().isEmpty());
        System.out.println("Cierre GA: " + cierre.resumen());
        System.out.println("Por dia: " + cierre.cumplimientoPorDia());
        System.out.println("Km por tipo: " + cierre.kmPorTipo());
        System.out.println("Incidencias: " + cierre.incidencias());
        System.out.println("Verificacion: " + cierre.verificacion());

        EstadoVisual ev = m.construirEstadoVisual("FINALIZADA", 0, 0);
        assertEquals(144, ev.vehiculos().size());
        assertEquals(3, ev.almacenes().size());
    }

    @Test
    void simulacionDelPeriodoConColoniaDeHormigas() {
        MotorSimulacion m = correr5d("ACO");
        assertTrue(m.estaFinalizado());
        Map<String, Double> ind = m.indicadores();
        assertTrue(ind.get("cumplimiento") > 90.0, "el ACO debe cumplir la gran mayoria de plazos en setiembre");
        System.out.println("Cierre ACO: " + m.generarCierre("FINALIZADA", 0, 1000).resumen());
    }

    /** El cambio de velocidad por tipo aplica en la siguiente ventana, tambien a las unidades en ruta. */
    @Test
    void cambioDeVelocidadEnCalienteRecalculaLasRutasEnCurso() {
        ParametrosCorrida p = new ParametrosCorrida();
        p.setEscenario(Escenario.SIMULACION_5D);
        p.setFechaInicio(LocalDateTime.of(2026, 9, 1, 0, 0));
        MotorSimulacion m = new MotorSimulacion("prueba-velocidad", p, FUENTE.datosParaCorrida(), null);
        m.avanzarHasta(m.getHoraInicio() + 6.5);
        long autosEnRuta = m.construirEstadoVisual("EN_CURSO", 160, 0).vehiculos().stream()
                .filter(v -> v.tipo().equals("AUTO") && v.tray().length > 0).count();
        m.actualizarVelocidades(20.0, null, null);
        m.avanzarHasta(m.getHoraInicio() + 7.0 + 1e-6); // ventana de las 07:00
        assertEquals(20.0, m.detalleVehiculo("TA01").velocidad());
        assertEquals(25.0, m.detalleVehiculo("TM01").velocidad(), "solo cambia el tipo indicado");
        long recalculadas = m.construirEstadoVisual("EN_CURSO", 160, 0).vehiculos().stream()
                .filter(v -> v.tray().length > 0)
                .map(v -> m.detalleVehiculo(v.id()).ruta())
                .filter(r -> r != null && r.causa().equals("Recálculo por cambio de velocidad"))
                .count();
        System.out.printf("Autos en ruta antes del cambio: %d; rutas recalculadas por la nueva velocidad: %d%n", autosEnRuta, recalculadas);
        if (autosEnRuta > 0) assertTrue(recalculadas > 0, "las unidades en ruta deben recalcular su recorrido");
    }

    /**
     * Averia tipo 3 de una unidad cargada: otra unidad va al lugar, trasvasa la carga (30 min, antes de que la averiada
     * pase al taller) y la entrega a tiempo; la averiada informa que pedidos llevaba y quien los rescato.
     */
    @Test
    void averiaTipo3EsRescatadaPorOtraUnidad() {
        ParametrosCorrida p = new ParametrosCorrida();
        p.setEscenario(Escenario.SIMULACION_5D);
        p.setFechaInicio(LocalDateTime.of(2026, 9, 1, 0, 0));
        p.setGenerarAverias(false);
        MotorSimulacion m = new MotorSimulacion("prueba-rescate", p, FUENTE.datosParaCorrida(), null);

        String averiada = null;
        DetalleVisual.AfectadoAveria rescatado = null;
        for (double h = 10.25; h < 60 && rescatado == null; h += 2.0) {
            m.avanzarHasta(m.getHoraInicio() + h);
            EstadoVisual.VehiculoVisual cargada = m.construirEstadoVisual("EN_CURSO", 160, 0).vehiculos().stream()
                    .filter(v -> v.estado().equals("EN_RUTA") && v.carga() > 0 && v.recojo() == null).findFirst().orElse(null);
            if (cargada == null) continue;
            m.registrarAveria(cargada.id(), pe.pucp.paqrap.flota.TipoAveria.TIPO_3, "prueba");
            DetalleVisual.Vehiculo d = m.detalleVehiculo(cargada.id());
            assertTrue(d.ruta() == null, "la unidad averiada tipo 3 deja su ruta");
            assertEquals(cargada.pedidos().size(), d.afectadosAveria().stream().map(DetalleVisual.AfectadoAveria::pedido).distinct().count(),
                    "la averiada informa todos los pedidos que llevaba");
            rescatado = d.afectadosAveria().stream().filter(a -> a.rescatista() != null).findFirst().orElse(null);
            averiada = cargada.id();
        }
        assertNotNull(rescatado, "alguna averia debe resolverse con un rescate");
        String rescatista = rescatado.rescatista();
        String pedidoRescatado = rescatado.pedido();
        EstadoVisual ev = m.construirEstadoVisual("EN_CURSO", 160, 0);
        EstadoVisual.VehiculoVisual vr = ev.vehiculos().stream().filter(v -> v.id().equals(rescatista)).findFirst().orElseThrow();
        assertNotNull(vr.recojo(), "el rescatista publica su recojo para el mapa");
        assertEquals(averiada, vr.recojo().averiada());
        assertNotNull(m.detalleVehiculo(rescatista).rescate());
        System.out.printf("Rescate: %s -> %s | %s | %s%n", averiada, rescatista, rescatado.resolucion(), rescatado.situacion());

        // durante el rescate nadie supera su capacidad y el trasvase termina antes de que la averiada deje el lugar
        double inicio = m.getHoraActual();
        for (double h = inicio; h < inicio + 4.0; h += 0.1) {
            m.avanzarHasta(h);
            for (EstadoVisual.VehiculoVisual v : m.construirEstadoVisual("EN_CURSO", 160, 0).vehiculos()) {
                assertTrue(v.carga() <= v.capacidad(), v.id() + " supera su capacidad");
            }
        }
        m.avanzarHasta(m.getHoraFin());
        DetalleVisual.AfectadoAveria fin = m.detalleVehiculo(averiada).afectadosAveria().stream()
                .filter(a -> a.pedido().equals(pedidoRescatado)).findFirst().orElseThrow();
        System.out.println("Al final: " + fin.situacion());
        assertTrue(fin.entregado(), "el pedido rescatado se entrega");
        assertTrue(fin.situacion().contains("a tiempo"), "el pedido rescatado se entrega a tiempo");
        assertTrue(m.indicadores().get("rescates") >= 1);
    }

    @Test
    void estadoVisualDuranteLaCorrida() {
        ParametrosCorrida p = new ParametrosCorrida();
        p.setEscenario(Escenario.SIMULACION_5D);
        p.setFechaInicio(LocalDateTime.of(2026, 9, 1, 0, 0));
        MotorSimulacion m = new MotorSimulacion("prueba-visual", p, FUENTE.datosParaCorrida(), null);
        m.avanzarHasta(m.getHoraInicio() + 30.5);
        EstadoVisual ev = m.construirEstadoVisual("EN_CURSO", 160, 10);
        assertFalse(ev.pedidos().isEmpty() && ev.kpis().entregados() == 0);
        long enRuta = ev.vehiculos().stream().filter(v -> v.tray().length > 0).count();
        System.out.printf("A las 30.5 h: %d pedidos activos, %d unidades con ruta, %d bloqueos vigentes, KPIs %s%n",
                ev.pedidos().size(), enRuta, ev.bloqueos().size(), ev.kpis());
        // un bloqueo manual y un pedido no permitido fuera de dia a dia
        boolean bloqueado = m.alternarBloqueoTramo(20, 20, 21, 20);
        assertTrue(bloqueado);
        assertFalse(m.alternarBloqueoTramo(20, 20, 21, 20));
        assertNotNull(m.detalleVehiculo("TA01"));
        assertNotNull(m.detalleAlmacen("CENTRAL"));
    }

    @Test
    void elMantenimientoDe48HorasQueCruzaDeMesSigueVigenteAlIniciar() {
        // 20260930:TM30 dura 48 h (P19): hasta el 01/10 23:59, aunque la corrida empiece el 01/10
        ParametrosCorrida p = new ParametrosCorrida();
        p.setEscenario(Escenario.SIMULACION_5D);
        p.setFechaInicio(LocalDateTime.of(2026, 10, 1, 0, 0));
        MotorSimulacion m = new MotorSimulacion("prueba-mant-mes", p, FUENTE.datosParaCorrida(), null);
        m.avanzarHasta(m.getHoraInicio() + 10.0);
        DetalleVisual.Vehiculo tm30 = m.detalleVehiculo("TM30");
        assertEquals("Mantenimiento preventivo", tm30.estado());
        assertEquals("En mantenimiento hasta 01/10/2026 23:59", tm30.proximoMantenimiento());
    }

    @Test
    void alimentacionDelTurnoVigenteYReporteDeMantenimiento() {
        ParametrosCorrida p = new ParametrosCorrida();
        p.setEscenario(Escenario.SIMULACION_5D);
        p.setFechaInicio(LocalDateTime.of(2026, 9, 1, 0, 0));
        MotorSimulacion m = new MotorSimulacion("prueba-mant", p, FUENTE.datosParaCorrida(), null);

        // 01/09 10:30: TA01 tiene su mantenimiento ese dia (plan publicado, 20260901:TA01): 48 h, hasta el 02/09 23:59
        m.avanzarHasta(m.getHoraInicio() + 10.5);
        DetalleVisual.Vehiculo ta01 = m.detalleVehiculo("TA01");
        assertEquals("Mantenimiento preventivo", ta01.estado());
        assertEquals("En mantenimiento hasta 02/09/2026 23:59", ta01.proximoMantenimiento());
        // alimentacion del turno 07-15: TA01 come de 08:00 a 09:00 (ya termino); el historial no la repite
        assertEquals("08:00–09:00", ta01.alimentacionTurno());
        assertEquals("Terminada", ta01.alimentacionEstado());
        assertTrue(ta01.horasAlimentacion().stream().noneMatch(h -> h.startsWith("01/09/2026 08:00")));
        // TA06 come 13:00-14:00: aun pendiente
        assertEquals("13:00–14:00", m.detalleVehiculo("TA06").alimentacionTurno());
        assertEquals("Pendiente", m.detalleVehiculo("TA06").alimentacionEstado());
        // el estado visual lleva la franja vigente para el tooltip del mapa
        EstadoVisual ev = m.construirEstadoVisual("EN_CURSO", 160, 10);
        assertEquals("08:00–09:00", ev.vehiculos().stream().filter(v -> v.id().equals("TA01")).findFirst().orElseThrow().alimentacion());

        // reporte: una fila por unidad; van primero las 4 unidades del 01/09 (TA01, TM01, TB01, TB62) y TB61, cuyo
        // mantenimiento de 48 h empezo el 31/08 (el plan de agosto repite el de octubre: 20261031:TB61)
        var reporte = m.reporteMantenimiento();
        assertEquals(ev.vehiculos().size(), reporte.size());
        assertEquals(java.util.List.of("TB61", "TA01", "TB01", "TB62", "TM01"), reporte.subList(0, 5).stream().map(DetalleVisual.Mantenimiento::unidad).toList());
        assertEquals(5, reporte.stream().filter(DetalleVisual.Mantenimiento::enMantenimiento).count());
        for (String id : java.util.List.of("TM01", "TB01", "TB62", "TB61")) {
            assertEquals("Mantenimiento preventivo", m.detalleVehiculo(id).estado(), id + " tambien esta en mantenimiento");
        }
        // en el mapa estan en su almacen (sin trayectoria)
        assertTrue(ev.vehiculos().stream().filter(v -> v.estado().equals("MANTENIMIENTO")).allMatch(v -> v.tray().length == 0));
        assertEquals(5, ev.vehiculos().stream().filter(v -> v.estado().equals("MANTENIMIENTO")).count());
        for (int i = 1; i < reporte.size(); i++) {
            Long a = reporte.get(i - 1).inicioMs(), b = reporte.get(i).inicioMs();
            assertTrue(b == null || (a != null && a <= b), "ordenado por fecha");
        }

        // 03/09 10:30 (ya termino el de 48 h): el siguiente mantenimiento de TA01 cae en noviembre (el plan se repite cada dos meses),
        // aunque la corrida todavia no cargo ese mes
        m.avanzarHasta(m.getHoraInicio() + 58.5);
        assertEquals("01/11/2026 00:00", m.detalleVehiculo("TA01").proximoMantenimiento());
        var fila = m.reporteMantenimiento().stream().filter(f -> f.unidad().equals("TA01")).findFirst().orElseThrow();
        assertFalse(fila.enMantenimiento());
        assertEquals("02/11/2026 23:59", fila.fin());
    }
}
