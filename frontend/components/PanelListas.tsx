'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { EstadoVisual, FilaMantenimiento, VehiculoVisual } from '@/lib/tipos';
import { api } from '@/lib/api';
import {
  BORDE_VACIO, claseOcupacion, COLOR_AVERIA, COLOR_OCUPACION, ETIQUETA_OCUPACION, ETIQUETA_SEMAFORO, fechaHoraCorta, numero,
  semaforo, type SemaforoOcupacion,
} from '@/lib/formato';
import { kmEnTrayectoria, posicionEnTrayectoria } from '@/lib/useEstadoSimulacion';
import {
  almacenPasaFiltro, type Filtros, ocupacionAlmacen, ocupacionVehiculo, RANGOS_KM, type RangoKm, type Seleccion, vehiculoPasaFiltro,
} from './MapaOperacion';
import { IconoMini } from './Iconos';

export type PestanaPanel = 'transporte' | 'almacenes' | 'envios' | 'mantenimiento';

interface Props {
  estado: EstadoVisual;
  minutoAhora: () => number;
  seleccion: Seleccion | null;
  onAbrir: (s: Seleccion) => void;
  enfocar: (x: number, y: number) => void;
  filtros: Filtros;
  setFiltros: (f: Filtros) => void;
  pestana: PestanaPanel;
  setPestana: (p: PestanaPanel) => void;
  onCerrar: () => void;
}

const COLORES: SemaforoOcupacion[] = ['vacio', 'verde', 'ambar', 'rojo'];

/** Casillas de los 4 colores de ocupacion; el mismo estado filtra la lista y el mapa. */
export function FiltroSemaforo({ valor, onCambio, titulo }: {
  valor: Record<SemaforoOcupacion, boolean>; onCambio: (v: Record<SemaforoOcupacion, boolean>) => void; titulo: string;
}) {
  return (
    <div className="filtro-semaforo">
      <span className="hint">{titulo}:</span>
      {COLORES.map((c) => (
        <label key={c} className="filtro-color" title={ETIQUETA_OCUPACION[c]}>
          <input type="checkbox" checked={valor[c]} onChange={(e) => onCambio({ ...valor, [c]: e.target.checked })} />
          <span className="punto-color" style={{ background: COLOR_OCUPACION[c], borderColor: c === 'vacio' ? BORDE_VACIO : COLOR_OCUPACION[c] }} />
          {ETIQUETA_OCUPACION[c]}
        </label>
      ))}
    </div>
  );
}

type ClaveOrden = 'id' | 'ocupacion' | 'salida' | 'llegada' | 'kmFalta' | 'kmHecho';

const ETIQUETA_ORDEN: Record<ClaveOrden, string> = {
  id: 'Código de unidad', ocupacion: 'Nivel de ocupación', salida: 'Hora de salida', llegada: 'Hora de llegada',
  kmFalta: 'Distancia por recorrer (km)', kmHecho: 'Distancia recorrida (km)',
};

/** Busqueda de unidades por tiempo (min) o distancia (km) al destino o desde el origen. */
type ModoBusqueda = 'llega' | 'salio' | 'kmDestino' | 'kmOrigen';
const MODOS_BUSQUEDA: [ModoBusqueda, string, string][] = [
  ['llega', 'Llega a destino en ≤', 'min'],
  ['salio', 'Salió del origen hace ≤', 'min'],
  ['kmDestino', 'Le faltan al destino ≤', 'km'],
  ['kmOrigen', 'Recorrió desde el origen ≤', 'km'],
];

/** Encabezado que ordena al pulsarlo (ascendente / descendente). */
function Th({ clave, orden, setOrden, children, num }: {
  clave: ClaveOrden; orden: { clave: ClaveOrden; asc: boolean }; setOrden: (o: { clave: ClaveOrden; asc: boolean }) => void;
  children: React.ReactNode; num?: boolean;
}) {
  const activo = orden.clave === clave;
  return (
    <th className={'th-orden' + (num ? ' num' : '') + (activo ? ' activo' : '')}
      onClick={() => setOrden({ clave, asc: activo ? !orden.asc : true })}
      title="Ordenar (pulse de nuevo para invertir)">
      {children} {activo ? (orden.asc ? '▲' : '▼') : '↕'}
    </th>
  );
}

const minTexto = (m: number | null) => (m == null ? '—' : `${numero(Math.max(0, Math.round(m)))} min`);
const kmTexto = (k: number | null) => (k == null ? '—' : `${numero(Math.max(0, k), 1)} km`);

/** Posicion actual (interpolada) de una unidad. */
export function posicionActual(v: VehiculoVisual, minuto: number): [number, number] {
  return (v.tray.length ? posicionEnTrayectoria(v.tray, minuto) : null) ?? [v.x, v.y];
}

function ListaTransporte({ estado, minutoAhora, seleccion, onAbrir, enfocar, filtros, setFiltros }: Props) {
  const [orden, setOrden] = useState<{ clave: ClaveOrden; asc: boolean }>({ clave: 'id', asc: true });
  const [busqueda, setBusqueda] = useState<{ modo: ModoBusqueda; n: string }>({ modo: 'llega', n: '' });
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const filaSel = useRef<HTMLTableRowElement>(null);
  const ahora = minutoAhora();
  const { umbralVerde: verde, umbralAmbar: ambar } = estado;
  const idSel = seleccion?.tipo === 'vehiculo' ? seleccion.id : null;
  const origenes = useMemo(() => estado.almacenes.map((a) => a.nombre), [estado.almacenes]);

  const filas = useMemo(() => {
    const limite = busqueda.n.trim() === '' ? null : Number(busqueda.n);
    const lista = estado.vehiculos
      .filter((v) => vehiculoPasaFiltro(v, filtros, verde, ambar))
      .map((v) => {
        const o = ocupacionVehiculo(v, verde, ambar);
        const enRuta = v.tray.length > 0;
        const llegaEn = v.llegadaProximaMin != null ? v.llegadaProximaMin - ahora : null;
        const salioHace = v.salidaMin != null ? ahora - v.salidaMin : null;
        // km sobre el recorrido que falta: hasta el siguiente destino y hasta terminar la ruta
        const kmDestino = enRuta && v.llegadaProximaMin != null ? kmEnTrayectoria(v.tray, ahora, v.llegadaProximaMin) : null;
        const kmFalta = enRuta ? kmEnTrayectoria(v.tray, ahora, Infinity) : null;
        const kmHecho = enRuta ? v.kmRecorridosRuta : null;
        return { v, o, llegaEn, salioHace, kmDestino, kmFalta, kmHecho };
      })
      .filter((f) => {
        // Filtro permanente por rango de km al proximo destino; las unidades sin ruta no tienen distancia
        const rango = RANGOS_KM.find((r) => r[0] === filtros.rangoKm);
        return !rango || (f.kmDestino != null && f.kmDestino >= rango[1] && f.kmDestino < rango[2]);
      })
      .filter((f) => {
        if (limite == null || Number.isNaN(limite)) return true;
        const val = busqueda.modo === 'llega' ? f.llegaEn : busqueda.modo === 'salio' ? f.salioHace
          : busqueda.modo === 'kmDestino' ? f.kmDestino : f.kmHecho;
        return val != null && val <= limite;
      });
    const valor = (f: (typeof lista)[number]): number | string | null => {
      switch (orden.clave) {
        case 'ocupacion': return f.o.pct;
        case 'salida': return f.v.salidaMin;
        case 'llegada': return f.v.llegadaProximaMin;
        case 'kmFalta': return f.kmFalta;
        case 'kmHecho': return f.kmHecho;
        default: return f.v.id;
      }
    };
    return lista.sort((a, b) => {
      const va = valor(a);
      const vb = valor(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1; // sin dato, siempre al final
      if (vb == null) return -1;
      const c = typeof va === 'string' ? va.localeCompare(String(vb)) : va - (vb as number);
      return orden.asc ? c : -c;
    });
  }, [estado.vehiculos, filtros, verde, ambar, ahora, busqueda, orden]);

  // Al seleccionar la unidad en el mapa, su fila se resalta y se desplaza a la vista
  useEffect(() => {
    filaSel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [idSel]);

  const alternar = (id: string) => setAbiertos((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const unidadBusqueda = MODOS_BUSQUEDA.find((m) => m[0] === busqueda.modo)?.[2] ?? 'min';
  return (
    <>
      <FiltroSemaforo titulo="Ocupación" valor={filtros.semaforoUT} onCambio={(v) => setFiltros({ ...filtros, semaforoUT: v })} />
      {/* Tipo y origen, compartidos con el mapa */}
      <div className="panel-fila">
        <span className="hint">Tipo:</span>
        {(['AUTO', 'MOTO', 'BICICLETA'] as const).map((t) => (
          <label key={t}><input type="checkbox" checked={filtros.tipos[t]}
            onChange={(e) => setFiltros({ ...filtros, tipos: { ...filtros.tipos, [t]: e.target.checked } })} />
            {t === 'AUTO' ? 'Autos' : t === 'MOTO' ? 'Motos' : 'Bicicletas'}</label>
        ))}
        <span className="hint">Origen:</span>
        <select value={filtros.origen} onChange={(e) => setFiltros({ ...filtros, origen: e.target.value })}>
          <option value="">Todos los almacenes</option>
          {origenes.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>
      {/* Filtro permanente por distancia al proximo destino; se combina con la busqueda y el orden */}
      <div className="panel-fila">
        <span className="hint">Distancia al destino:</span>
        <select value={filtros.rangoKm} onChange={(e) => setFiltros({ ...filtros, rangoKm: e.target.value as RangoKm })}>
          <option value="">Todas</option>
          {RANGOS_KM.map(([id, , , texto]) => <option key={id} value={id}>{texto}</option>)}
        </select>
        {filtros.rangoKm && <span className="chip-filtro">Filtro activo</span>}
      </div>
      {/* Por tiempo o distancia al destino / desde el origen */}
      <div className="busqueda-tiempo">
        <select value={busqueda.modo} onChange={(e) => setBusqueda({ ...busqueda, modo: e.target.value as ModoBusqueda })}>
          {MODOS_BUSQUEDA.map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}
        </select>
        <input type="number" min={0} placeholder="N" value={busqueda.n} onChange={(e) => setBusqueda({ ...busqueda, n: e.target.value })} />
        <span className="hint">{unidadBusqueda}</span>
        {busqueda.n && <button className="btn btn-sm btn-ghost" onClick={() => setBusqueda({ ...busqueda, n: '' })}>Limpiar</button>}
      </div>
      {/* Orden ascendente o descendente (tambien con un clic en los encabezados) */}
      <div className="panel-fila" style={{ marginTop: 6 }}>
        <span className="hint">Ordenar por:</span>
        <select value={orden.clave} onChange={(e) => setOrden({ clave: e.target.value as ClaveOrden, asc: orden.asc })}>
          {(Object.keys(ETIQUETA_ORDEN) as ClaveOrden[]).map((k) => <option key={k} value={k}>{ETIQUETA_ORDEN[k]}</option>)}
        </select>
        <button className="btn btn-sm btn-ghost" onClick={() => setOrden({ ...orden, asc: !orden.asc })}>
          {orden.asc ? '▲ Ascendente' : '▼ Descendente'}
        </button>
      </div>
      <p className="hint" style={{ margin: '4px 0 6px' }}>{filas.length} de {estado.vehiculos.length} unidades · clic en una fila para ubicarla en el mapa</p>
      <div className="tabla-panel">
        <table className="daily-table tabla-compacta">
          <thead>
            <tr>
              <Th clave="id" orden={orden} setOrden={setOrden}>Unidad</Th>
              <Th clave="ocupacion" orden={orden} setOrden={setOrden}>Ocupación</Th>
              <th>Estado</th>
              <Th clave="llegada" orden={orden} setOrden={setOrden} num>Llega a destino en</Th>
              <Th clave="salida" orden={orden} setOrden={setOrden} num>Salió del origen hace</Th>
              <Th clave="kmFalta" orden={orden} setOrden={setOrden} num>Km por recorrer</Th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ v, o, llegaEn, salioHace, kmDestino, kmFalta, kmHecho }) => {
              const sel = v.id === idSel;
              const abierto = abiertos.has(v.id);
              return (
                <Fragment key={v.id}>
                  <tr className={'fila-click' + (sel ? ' fila-sel' : '')} onClick={() => {
                    const [x, y] = posicionActual(v, minutoAhora());
                    enfocar(x, y);
                    onAbrir({ tipo: 'vehiculo', id: v.id });
                  }} ref={sel ? filaSel : undefined}>
                    <td>
                      <span className="celda-ut">
                        <IconoMini tipo="vehiculo" forma={v.tipo} color={COLOR_OCUPACION[o.sem]} borde={o.sem === 'vacio' ? BORDE_VACIO : undefined} />
                        <b>{v.id}</b>
                        {v.pedidosCarga.length > 0 && (
                          <button className="btn-desplegar" title="Ver pedidos a bordo" onClick={(e) => { e.stopPropagation(); alternar(v.id); }}>
                            {abierto ? '▾' : '▸'} {v.pedidosCarga.length}
                          </button>
                        )}
                      </span>
                    </td>
                    <td className="num-tab">
                      {v.carga}/{v.capacidad} ({Math.round(o.pct)} %)<br />
                      <span className={claseOcupacion(o.sem)}>{ETIQUETA_OCUPACION[o.sem]}</span>
                    </td>
                    <td>
                      {v.estadoEtiqueta}
                      {v.tipoAveria != null && <span className="chip-averia" style={{ background: COLOR_AVERIA[v.tipoAveria] }}>Tipo {v.tipoAveria}</span>}
                      {v.destino && <div className="hint">{v.destino}</div>}
                    </td>
                    <td className="num">{minTexto(llegaEn)}{kmDestino != null && <div className="hint">{kmTexto(kmDestino)}</div>}</td>
                    <td className="num">{minTexto(salioHace)}{kmHecho != null && <div className="hint">{kmTexto(kmHecho)} recorr.</div>}</td>
                    <td className="num">{kmTexto(kmFalta)}</td>
                  </tr>
                  {abierto && (
                    <tr className="fila-detalle">
                      <td colSpan={6}>
                        {v.pedidosCarga.map((p) => (
                          <button key={p.id} className="chip-pedido" onClick={() => onAbrir({ tipo: 'pedido', id: p.id })}>
                            {p.id} · {p.cantidad} paq.
                          </button>
                        ))}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!filas.length && <tr><td colSpan={6} className="empty-hint">Ninguna unidad cumple los filtros.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Lista de almacenes. */
function ListaAlmacenes({ estado, minutoAhora, seleccion, onAbrir, enfocar, filtros, setFiltros }: Props) {
  const [horas, setHoras] = useState(4);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const filaSel = useRef<HTMLTableRowElement>(null);
  const ahora = minutoAhora();
  const { umbralVerde: verde, umbralAmbar: ambar } = estado;
  const idSel = seleccion?.tipo === 'almacen' ? seleccion.id : null;
  const hora = (m: number) => fechaHoraCorta(estado.inicioMs + m * 60000);

  useEffect(() => {
    filaSel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [idSel]);

  const filas = estado.almacenes.filter((a) => almacenPasaFiltro(a, filtros, verde, ambar));
  return (
    <>
      {/* Filtro por almacen (central o intermedios), compartido con el mapa */}
      <div className="filtro-semaforo">
        <span className="hint">Almacenes:</span>
        {estado.almacenes.map((a) => (
          <label key={a.id} className="filtro-color" title={a.central ? 'Almacén central' : 'Almacén intermedio'}>
            <input type="checkbox" checked={!filtros.almacenesOcultos.includes(a.id)}
              onChange={(e) => setFiltros({
                ...filtros,
                almacenesOcultos: e.target.checked
                  ? filtros.almacenesOcultos.filter((x) => x !== a.id)
                  : [...filtros.almacenesOcultos, a.id],
              })} />
            {(() => { const n = a.nombre.replace(/^(Almacén|Intermedio)\s+/i, ''); return n.charAt(0).toUpperCase() + n.slice(1); })()}
          </label>
        ))}
        {filtros.almacenesOcultos.length > 0 && <span className="chip-filtro">Filtro activo</span>}
      </div>
      <FiltroSemaforo titulo="Ocupación" valor={filtros.semaforoAlmacen} onCambio={(v) => setFiltros({ ...filtros, semaforoAlmacen: v })} />
      <div className="busqueda-tiempo">
        <span className="hint">Ventana de tiempo:</span>
        <select value={horas} onChange={(e) => setHoras(Number(e.target.value))}>
          {[1, 2, 4, 8].map((h) => <option key={h} value={h}>{h} h</option>)}
        </select>
      </div>
      <p className="hint" style={{ margin: '4px 0 6px' }}>Clic en una fila para ubicar el almacén en el mapa y ver su detalle.</p>
      <div className="tabla-panel">
        <table className="daily-table tabla-compacta">
          <thead>
            <tr>
              <th>Almacén</th><th>Ocupación</th><th className="num">En tránsito</th>
              <th className="num">Por salir (próx. {horas} h)</th><th className="num">Entregados (últ. {horas} h)</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((a) => {
              const o = ocupacionAlmacen(a, verde, ambar);
              const porSalir = a.porSalir.filter((p) => p.minuto >= ahora && p.minuto <= ahora + horas * 60);
              const entregados = a.entregados.filter((p) => p.minuto >= ahora - horas * 60 && p.minuto <= ahora);
              // Pedidos (y paquetes) a bordo de unidades que ya salieron de este almacen en su ruta actual
              const enTransito = estado.vehiculos
                .filter((v) => v.origen === a.nombre && v.salidaMin != null && v.salidaMin <= ahora && v.pedidosCarga.length > 0)
                .flatMap((v) => v.pedidosCarga.map((p) => ({ ...p, vehiculo: v.id })));
              const sel = a.id === idSel;
              const abierto = abiertos.has(a.id);
              return (
                <Fragment key={a.id}>
                  <tr ref={sel ? filaSel : undefined} className={'fila-click' + (sel ? ' fila-sel' : '')}
                    onClick={() => { enfocar(a.x, a.y); onAbrir({ tipo: 'almacen', id: a.id }); }}>
                    <td>
                      <span className="celda-ut">
                        <IconoMini tipo="almacen" color={o ? COLOR_OCUPACION[o.sem] : '#0f3d5c'} borde={o?.sem === 'vacio' ? BORDE_VACIO : undefined} />
                        <b>{a.nombre}</b>
                        {(enTransito.length > 0 || porSalir.length > 0 || entregados.length > 0) && (
                          <button className="btn-desplegar" title="Ver pedidos" onClick={(e) => {
                            e.stopPropagation();
                            setAbiertos((s) => { const n = new Set(s); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; });
                          }}>{abierto ? '▾' : '▸'}</button>
                        )}
                      </span>
                    </td>
                    <td className="num-tab">
                      {o == null ? <>Sin límite<div className="hint">almacén central</div></> : (
                        <>{numero(a.stock ?? 0)}/{numero(a.capacidad ?? 0)} ({Math.round(o.pct)} %)<br />
                          <span className={claseOcupacion(o.sem)}>{ETIQUETA_OCUPACION[o.sem]}</span></>
                      )}
                    </td>
                    <td className="num">{enTransito.length}</td>
                    <td className="num">{porSalir.length}</td>
                    <td className="num">{entregados.length}</td>
                  </tr>
                  {abierto && (
                    <tr className="fila-detalle">
                      <td colSpan={5}>
                        {enTransito.length > 0 && <div><span className="hint">En tránsito: </span>
                          {enTransito.map((p, i) => (
                            <button key={'t' + i} className="chip-pedido" onClick={() => onAbrir({ tipo: 'pedido', id: p.id })}>{p.id} · {p.cantidad} paq. · {p.vehiculo}</button>
                          ))}</div>}
                        {porSalir.length > 0 && <div><span className="hint">Por salir: </span>
                          {porSalir.map((p, i) => (
                            <button key={'s' + i} className="chip-pedido" onClick={() => onAbrir({ tipo: 'pedido', id: p.pedido })}>{p.pedido} · sale {hora(p.minuto)}</button>
                          ))}</div>}
                        {entregados.length > 0 && <div><span className="hint">Entregados: </span>
                          {entregados.map((p, i) => (
                            <button key={'e' + i} className="chip-pedido" onClick={() => onAbrir({ tipo: 'pedido', id: p.pedido })}>{p.pedido} · {hora(p.minuto)}</button>
                          ))}</div>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!filas.length && <tr><td colSpan={5} className="empty-hint">Ningún almacén cumple los filtros.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Lista de envios: una fila por pedido activo que se expande en una fila por parte. */
function ListaEnvios({ estado, minutoAhora, seleccion, onAbrir, enfocar }: Props) {
  const [texto, setTexto] = useState('');
  // Todos los activos, los que se entregan en las siguientes X horas o los entregados en las ultimas X horas
  const [vista, setVista] = useState<'activos' | 'proximos' | 'entregados'>('activos');
  const [horas, setHoras] = useState(4);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const filaSel = useRef<HTMLTableRowElement>(null);
  const ahora = minutoAhora();
  const idSel = seleccion?.tipo === 'pedido' ? seleccion.id : null;
  const hora = (m: number | null) => (m == null ? '—' : fechaHoraCorta(estado.inicioMs + m * 60000));

  useEffect(() => {
    if (idSel) setAbiertos((s) => (s.has(idSel) ? s : new Set(s).add(idSel)));
    filaSel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [idSel]);

  const q = texto.trim().toLowerCase();
  const filas = estado.pedidos
    .filter((p) => !q || p.id.toLowerCase().includes(q) || p.cliente.toLowerCase().includes(q) || p.vehiculos.toLowerCase().includes(q))
    .filter((p) => vista !== 'proximos'
      || p.partes.some((x) => x.llegadaMin != null && x.llegadaMin >= ahora && x.llegadaMin <= ahora + horas * 60))
    .sort((a, b) => a.limiteMin - b.limiteMin);
  const visibles = filas.slice(0, 300);

  // entregas recientes de todos los almacenes (el backend guarda las ultimas 24 h simuladas), una fila por pedido
  const entregados = useMemo(() => {
    const m = new Map<string, { pedido: string; minuto: number; almacen: string }>();
    for (const a of estado.almacenes) {
      for (const e of a.entregados) {
        if (e.minuto < ahora - horas * 60 || e.minuto > ahora) continue;
        if (q && !e.pedido.toLowerCase().includes(q)) continue;
        const previo = m.get(e.pedido);
        if (!previo || e.minuto > previo.minuto) m.set(e.pedido, { pedido: e.pedido, minuto: e.minuto, almacen: a.nombre });
      }
    }
    return [...m.values()].sort((a, b) => b.minuto - a.minuto);
  }, [estado.almacenes, ahora, horas, q]);

  const selector = (
    <div className="panel-fila">
      <span className="hint">Mostrar:</span>
      <select value={vista} onChange={(e) => setVista(e.target.value as typeof vista)}>
        <option value="activos">Pedidos activos (todos)</option>
        <option value="proximos">A entregar en las próximas…</option>
        <option value="entregados">Entregados en las últimas…</option>
      </select>
      {/* X libre (horas enteras de 1 a 24; el backend guarda las entregas de las ultimas 24 h simuladas) */}
      {vista !== 'activos' && (
        <label className="campo-horas" title="X horas (1 a 24)">
          <input type="number" min={1} max={24} step={1} value={horas}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              if (Number.isFinite(n)) setHoras(Math.max(1, Math.min(24, n)));
            }} />
          h
        </label>
      )}
    </div>
  );

  if (vista === 'entregados') {
    return (
      <>
        {selector}
        <div className="busqueda-tiempo">
          <input style={{ width: 220 }} placeholder="Buscar por pedido" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </div>
        <p className="hint" style={{ margin: '4px 0 6px' }}>{entregados.length} pedidos con entregas en las últimas {horas} h · clic para ver su detalle</p>
        <div className="tabla-panel">
          <table className="daily-table tabla-compacta">
            <thead><tr><th>Pedido</th><th>Última entrega</th><th>Salió de</th></tr></thead>
            <tbody>
              {entregados.map((e) => (
                <tr key={e.pedido} className="fila-click" onClick={() => onAbrir({ tipo: 'pedido', id: e.pedido })}>
                  <td><b>{e.pedido}</b></td><td>{hora(e.minuto)}</td><td>{e.almacen}</td>
                </tr>
              ))}
              {!entregados.length && <tr><td colSpan={3} className="empty-hint">No hubo entregas en ese periodo.</td></tr>}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  /** Enfoca la unidad que lleva el pedido o, si aun no sale, su destino. */
  const enfocarPedido = (id: string, x: number, y: number, vehiculo: string | null) => {
    const v = vehiculo ? estado.vehiculos.find((u) => u.id === vehiculo) : null;
    if (v) {
      const [vx, vy] = posicionActual(v, minutoAhora());
      enfocar(vx, vy);
    } else {
      enfocar(x, y);
    }
    onAbrir({ tipo: 'pedido', id });
  };

  return (
    <>
      {selector}
      <div className="busqueda-tiempo">
        <input style={{ width: 220 }} placeholder="Buscar por pedido, cliente o unidad" value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <p className="hint" style={{ margin: '4px 0 6px' }}>
        {filas.length} pedidos activos{vista === 'proximos' ? ` con entregas previstas en las próximas ${horas} h` : ''}
        {filas.length > visibles.length ? ` (se muestran ${visibles.length}; use la búsqueda)` : ''} · ordenados por hora límite
      </p>
      <div className="tabla-panel">
        <table className="daily-table tabla-compacta">
          <thead>
            <tr><th>Pedido</th><th>Destino</th><th className="num">Paq.</th><th>Estado</th><th>Unidad</th></tr>
          </thead>
          <tbody>
            {visibles.map((p) => {
              const h = ((p.limiteMin - ahora) / (p.plazo * 60)) * 100;
              const sem = semaforo(h, estado.umbralVerde, estado.umbralAmbar);
              const sel = p.id === idSel;
              const abierto = abiertos.has(p.id);
              const primera = p.partes.find((x) => x.vehiculo)?.vehiculo ?? null;
              return (
                <Fragment key={p.id}>
                  <tr ref={sel ? filaSel : undefined} className={'fila-click' + (sel ? ' fila-sel' : '')}
                    onClick={() => enfocarPedido(p.id, p.x, p.y, primera)}>
                    <td>
                      <span className="celda-ut">
                        <button className="btn-desplegar" title="Ver partes y rutas" onClick={(e) => {
                          e.stopPropagation();
                          setAbiertos((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; });
                        }}>{abierto ? '▾' : '▸'} {p.partes.length}</button>
                        <b>{p.id}</b>
                      </span>
                    </td>
                    <td className="num-tab">({p.x}, {p.y})</td>
                    <td className="num">{p.cantidad}</td>
                    <td>
                      <span className={'semaforo-pill semaforo-' + (p.reprogramado ? 'rojo' : sem)}>{p.reprogramado ? 'Reprogramado' : ETIQUETA_SEMAFORO[sem]}</span>
                      <div className="hint">{p.estado}</div>
                    </td>
                    <td>{p.vehiculos || <span className="hint">Pendiente</span>}</td>
                  </tr>
                  {abierto && p.partes.map((x) => (
                    <tr key={x.id} className="fila-detalle fila-click" onClick={() => enfocarPedido(p.id, p.x, p.y, x.vehiculo)}>
                      <td colSpan={5}>
                        <b>{x.id}</b> · {x.cantidad} paq. · {x.vehiculo
                          ? <>unidad <b>{x.vehiculo}</b> · ruta {x.ruta}: {x.almacen} → ({p.x}, {p.y}) · sale {hora(x.salidaMin)} · llega {hora(x.llegadaMin)} · {x.estado.toLowerCase()}</>
                          : <span className="hint">sin unidad asignada ({x.estado.toLowerCase()})</span>}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
            {!visibles.length && <tr><td colSpan={5} className="empty-hint">No hay pedidos activos que mostrar.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Tiempo que falta (en dias, horas o minutos) hasta un instante del reloj de la corrida. */
function faltaTexto(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min >= 24 * 60) {
    const d = Math.floor(min / (24 * 60));
    return `en ${d} día${d === 1 ? '' : 's'}`;
  }
  if (min >= 60) return `en ${Math.floor(min / 60)} h`;
  return `en ${min} min`;
}

/**
 * Reporte de mantenimiento preventivo: proximo mantenimiento de cada unidad, el mas cercano primero, con las que
 * estan hoy en mantenimiento resaltadas arriba. Se consulta al backend solo mientras la pestana esta abierta.
 */
function ListaMantenimiento({ estado, minutoAhora, seleccion, onAbrir, enfocar }: Props) {
  const [filas, setFilas] = useState<FilaMantenimiento[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tipo, setTipo] = useState<'' | 'Auto' | 'Moto' | 'Bicicleta'>('');
  const filaSel = useRef<HTMLTableRowElement>(null);
  const idSel = seleccion?.tipo === 'vehiculo' ? seleccion.id : null;
  // se vuelve a consultar al cambiar el dia de la corrida (el mantenimiento dura un dia completo)
  const diaCorrida = Math.floor((estado.inicioMs + minutoAhora() * 60000) / 86_400_000);

  useEffect(() => {
    let vigente = true;
    api.mantenimientos()
      .then((f) => { if (vigente) { setFilas(f); setError(null); } })
      .catch((e) => { if (vigente) setError(e instanceof Error ? e.message : 'No se pudo cargar el reporte'); });
    return () => { vigente = false; };
  }, [diaCorrida, estado.inicioMs]);

  useEffect(() => {
    filaSel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [idSel]);

  if (error && !filas) return <p className="error-texto">{error}</p>;
  if (!filas) return <p className="empty-hint">Cargando reporte…</p>;

  const ahoraMs = estado.inicioMs + minutoAhora() * 60000;
  const visibles = filas.filter((f) => !tipo || f.tipo === tipo);
  const hoy = filas.filter((f) => f.enMantenimiento).length;
  return (
    <>
      <p className="hint" style={{ margin: '0 0 6px' }}>
        {hoy === 0 ? 'Ninguna unidad está hoy en mantenimiento.' : `${hoy} unidad${hoy === 1 ? '' : 'es'} hoy en mantenimiento (resaltadas).`}{' '}
        El mantenimiento dura el día completo (00:00–23:59) en el almacén base.
      </p>
      <div className="panel-fila">
        <span className="hint">Tipo:</span>
        <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
          <option value="">Todos</option>
          <option value="Auto">Autos</option>
          <option value="Moto">Motos</option>
          <option value="Bicicleta">Bicicletas</option>
        </select>
        <span className="hint">· clic en una fila para ubicar la unidad</span>
      </div>
      <div className="tabla-panel">
        <table className="daily-table tabla-compacta">
          <thead>
            <tr><th>Unidad</th><th>Próximo mantenimiento</th><th className="num">Falta</th><th>Almacén base</th></tr>
          </thead>
          <tbody>
            {visibles.map((f) => {
              const sel = f.unidad === idSel;
              const v = estado.vehiculos.find((x) => x.id === f.unidad);
              return (
                <tr key={f.unidad} ref={sel ? filaSel : undefined}
                  className={'fila-click' + (sel ? ' fila-sel' : '') + (f.enMantenimiento ? ' fila-mant-hoy' : '')}
                  onClick={() => {
                    if (v) { const [x, y] = posicionActual(v, minutoAhora()); enfocar(x, y); }
                    onAbrir({ tipo: 'vehiculo', id: f.unidad });
                  }}>
                  <td><b>{f.unidad}</b><div className="hint">{f.tipo}</div></td>
                  <td className="num-tab">
                    {f.enMantenimiento ? <b>En mantenimiento hasta {f.fin?.slice(-5)}</b> : f.inicio ?? 'Sin programar'}
                    {f.enMantenimiento && f.estado !== 'Mantenimiento preventivo' && <div className="hint">{f.estado}</div>}
                  </td>
                  <td className="num">{f.enMantenimiento ? 'Hoy' : f.inicioMs != null ? faltaTexto(f.inicioMs - ahoraMs) : '—'}</td>
                  <td>{f.almacenBase}</td>
                </tr>
              );
            })}
            {!visibles.length && <tr><td colSpan={4} className="empty-hint">Ninguna unidad de este tipo.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/**
 * Panel izquierdo plegable de Panorama: listas de Transporte, Almacenes, Envios y el reporte de Mantenimiento,
 * vinculadas con el mapa en ambos sentidos y con los filtros de semaforo compartidos.
 */
export default function PanelListas(props: Props) {
  const { pestana, setPestana, onCerrar } = props;
  return (
    <aside className="panel-listas" onPointerDown={(e) => e.stopPropagation()} aria-label="Listas de la operación">
      <div className="panel-listas-cab">
        <nav className="panel-tabs">
          {([['transporte', 'Transporte'], ['almacenes', 'Almacenes'], ['envios', 'Envíos'], ['mantenimiento', 'Mantenimiento']] as const).map(([id, t]) => (
            <button key={id} className={'panel-tab' + (pestana === id ? ' activo' : '')} onClick={() => setPestana(id)}>{t}</button>
          ))}
        </nav>
        <button className="modal-close" type="button" aria-label="Recoger panel" onClick={onCerrar}>×</button>
      </div>
      <div className="panel-listas-cuerpo">
        {pestana === 'transporte' && <ListaTransporte {...props} />}
        {pestana === 'almacenes' && <ListaAlmacenes {...props} />}
        {pestana === 'envios' && <ListaEnvios {...props} />}
        {pestana === 'mantenimiento' && <ListaMantenimiento {...props} />}
      </div>
    </aside>
  );
}
