package pe.pucp.paqrap.simulacion;

import org.junit.jupiter.api.Test;
import pe.pucp.paqrap.registro.CanalPedido;
import pe.pucp.paqrap.registro.LectorVentas.RegistroVenta;
import pe.pucp.paqrap.registro.TipoEntrega;
import pe.pucp.paqrap.visualizador.EstadoVisual;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Prueba del escenario «Operaciones dia a dia» (OpeDiaDia) del curso, sin reloj: tabla de envios limpia, primera
 * ronda de 16 pedidos de 90 paquetes (plazo 36 h) registrados a mano, y segunda ronda de 16 pedidos de 70 paquetes
 * (plazo 4 h) por archivo mientras las unidades de la primera ronda estan en transito. Se espera replanificacion:
 * unidades en ruta que cambian de destino hacia los pedidos urgentes.
 */
class OperacionDiaADiaTest {

    private static final FuenteDatos FUENTE = new FuenteDatos("./no-existe");
    private static final double SEG = 1.0 / 3600.0;

    private static final int[][] RONDA1 = {
            {69, 49, 9999}, {68, 49, 9998}, {67, 49, 9997}, {66, 49, 9996}, {65, 49, 9995}, {64, 49, 9994}, {63, 49, 9993}, {62, 49, 9992},
            {69, 47, 9989}, {68, 47, 9988}, {67, 47, 9987}, {66, 47, 9986}, {65, 47, 9985}, {64, 47, 9984}, {63, 47, 9983}, {62, 47, 9982}};
    private static final int[][] RONDA2 = {
            {1, 49, 9999}, {2, 49, 9998}, {3, 49, 9997}, {4, 49, 9996}, {5, 49, 9995}, {6, 49, 9994}, {7, 49, 9993}, {8, 49, 9992},
            {1, 47, 9989}, {2, 47, 9988}, {3, 47, 9987}, {4, 47, 9986}, {5, 47, 9985}, {6, 47, 9984}, {7, 47, 9983}, {8, 47, 9982}};

    @Test
    void replanificaHaciaLosPedidosUrgentesDeLaSegundaRonda() {
        EstadoVisual despues = correrPrueba(null);
        List<EstadoVisual.PedidoVisual> ronda2 = despues.pedidos().stream().filter(x -> x.id().startsWith("PL-")).toList();
        assertEquals(16, ronda2.size());
        long conUnidad = ronda2.stream().filter(x -> x.vehiculos() != null && !x.vehiculos().isBlank()).count();
        // Con las capacidades del enunciado (24/8/4) la flota disponible en ese momento mueve unos 1070 de los 1120
        // paquetes urgentes (50 motos libres + la carga en transito de los 28 autos): casi todos quedan cubiertos.
        assertTrue(conUnidad >= 12, "la mayoria de los pedidos urgentes debe tener unidad, hubo " + conUnidad);
        assertTrue(despues.kpis().reasignaciones() > 0, "unidades en ruta deben cambiar de destino hacia los urgentes");
        assertEquals(32, despues.kpis().registrados(), "solo los 32 pedidos de la prueba");
    }

    @Test
    void conAutosDeMayorCapacidadSeCubrenTodosLosUrgentes() {
        // "De ser necesario, se podria cambiar las capacidades de las unidades": autos de 90 paquetes
        EstadoVisual despues = correrPrueba(90);
        long conUnidad = despues.pedidos().stream().filter(x -> x.id().startsWith("PL-"))
                .filter(x -> x.vehiculos() != null && !x.vehiculos().isBlank()).count();
        assertEquals(16, conUnidad);
    }

    /** Ejecuta la secuencia de la prueba y devuelve el estado 15 min despues de la segunda ronda. */
    private EstadoVisual correrPrueba(Integer capacidadAuto) {
        ParametrosCorrida p = new ParametrosCorrida();
        p.setEscenario(Escenario.TIEMPO_REAL);
        p.setFechaInicio(LocalDateTime.of(2026, 12, 10, 21, 30));
        p.setGenerarAverias(false);
        if (capacidadAuto != null) p.getOperacion().setCapacidadAuto(capacidadAuto);
        MotorSimulacion m = new MotorSimulacion("prueba-opediadia", p, FUENTE.datosParaCorrida(), null);
        double t = m.getHoraInicio();

        // tabla de envios limpia: aunque existe ventas.202612.txt, en dia a dia no entra ninguna venta del archivo
        m.avanzarHasta(t += 2.0);
        assertEquals(0, m.construirEstadoVisual("EN_CURSO", 1, 0).kpis().registrados(), "no debe cargar data historica");

        // ronda 1: un registro cada 20 s
        for (int[] r : RONDA1) {
            m.registrarPedido("c" + r[2], null, r[0], r[1], 90, TipoEntrega.REGULAR_36H, CanalPedido.WEB, null);
            m.avanzarHasta(t += 20 * SEG);
        }
        // las unidades de la primera ronda salen y recorren mas de 4 km
        m.avanzarHasta(t += 0.25);
        EstadoVisual antes = m.construirEstadoVisual("EN_CURSO", 1, 0);
        assertTrue(antes.vehiculos().stream().anyMatch(v -> v.tray().length > 0 && v.kmRecorridosRuta() >= 4.0));

        // ronda 2 por archivo (hora del archivo ya pasada: se registran ahora)
        List<RegistroVenta> lote = new ArrayList<>();
        int linea = 1;
        for (int[] r : RONDA2) lote.add(new RegistroVenta(linea++, 1, 0, 0, r[0], r[1], "c" + r[2], 70, 4));
        assertEquals(16, m.cargarPedidosEnLote(lote));

        // 15 minutos despues: los pedidos urgentes ya tienen unidad y hubo cambios de destino por prioridad
        m.avanzarHasta(t += 0.25);
        EstadoVisual despues = m.construirEstadoVisual("EN_CURSO", 1, 0);
        long conUnidad = despues.pedidos().stream().filter(x -> x.id().startsWith("PL-"))
                .filter(x -> x.vehiculos() != null && !x.vehiculos().isBlank()).count();
        long r1Pendientes = despues.pedidos().stream().filter(x -> x.id().startsWith("PW-"))
                .filter(x -> x.vehiculos() == null || x.vehiculos().isBlank()).count();
        System.out.printf("OpeDiaDia (auto %s paq.): urgentes con unidad %d/16, ronda 1 sin unidad %d/16, KPIs %s%n",
                capacidadAuto == null ? "24" : capacidadAuto, conUnidad, r1Pendientes, despues.kpis());
        // seguimiento: los urgentes vencen 4 h despues de registrarse y los de la ronda 1 a las 36 h
        for (double horas : new double[]{4.5, 40.0}) {
            m.avanzarHasta(t + horas);
            System.out.printf("   +%.1f h: %s%n", horas, m.construirEstadoVisual("EN_CURSO", 1, 0).kpis());
        }
        return despues;
    }
}
