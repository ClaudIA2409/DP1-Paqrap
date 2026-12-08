package pe.pucp.paqrap.simulacion;

import pe.pucp.paqrap.comun.Coordenada;
import pe.pucp.paqrap.registro.Pedido;

import java.util.List;

/**
 * Rescate de la carga de una unidad averiada (P&R, pregunta 3: trasvase de 30 min): la unidad
 * rescatista va primero al lugar de la averia, trasvasa los paquetes y luego los entrega junto con
 * sus otros pedidos. Es siempre el primer tramo de la ruta del rescatista.
 *
 * @param lugar     cruce donde se encuentran (el mas cercano a la unidad averiada)
 * @param auxiliada unidad averiada a la que se le retira la carga
 * @param duracionH duracion del trasvase
 * @param limite    hora maxima para terminar el trasvase: despues la unidad averiada sigue su camino
 *                  (tipo 1) o pasa con su carga al almacen central (tipos 2 y 3)
 * @param partes    partes que se recogen (ya figuran como paradas de entrega de la ruta)
 */
record Recojo(Coordenada lugar, VehiculoSim auxiliada, double duracionH, double limite, List<Pedido> partes) {

    int cantidad() {
        int n = 0;
        for (Pedido p : partes) n += p.getCantidadUnidades();
        return n;
    }

    /** El mismo recojo, solo con las partes que siguen en la ruta. */
    Recojo conPartes(List<Pedido> nuevas) {
        return new Recojo(lugar, auxiliada, duracionH, limite, List.copyOf(nuevas));
    }
}
