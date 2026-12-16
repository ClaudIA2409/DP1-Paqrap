'use client';

import { useEffect, useRef, useState } from 'react';
import type { Configuracion, ParametrosCorrida, ResumenArchivo } from '@/lib/tipos';

interface Props {
  config: Configuracion;
  /** Modo de la barra lateral: la simulacion lista 5D y colapso; la operacion dia a dia es tiempo real. */
  modo: 'simulacion' | 'diaria';
  form: ParametrosCorrida;
  setForm: (f: ParametrosCorrida) => void;
  archivos: ResumenArchivo[] | null;
  errorArchivos: string | null;
  bloqueado: boolean;
  ocupado: boolean;
  puedeIniciar: boolean;
  onIniciar: () => void;
  onSubir: (tipo: string, archivos: File[]) => void;
  onQuitar: (tipo: string) => void;
  onUmbralesEnVivo: (verde: number, ambar: number) => void;
  /** Cambio de velocidad por tipo de unidad con la corrida en marcha (en caliente). */
  onVelocidadesEnVivo: (auto: number, moto: number, bicicleta: number) => void;
}

/** Flota por tipo: [tipo, letra, campo de cantidad, capacidad, velocidad, costo por km]. */
const FLOTA = [
  ['Auto', 'A', 'cantidadAutos', 'capacidadAuto', 'velocidadAuto', 'costoKmAuto'],
  ['Moto', 'M', 'cantidadMotos', 'capacidadMoto', 'velocidadMoto', 'costoKmMoto'],
  ['Bicicleta', 'B', 'cantidadBicicletas', 'capacidadBicicleta', 'velocidadBicicleta', 'costoKmBicicleta'],
] as const;

const PLAZOS = [
  ['plazoRegularH', 'Regular'], ['plazoPriorizada4H', 'Priorizada 4 h'], ['plazoPriorizada8H', 'Priorizada 8 h'],
  ['plazoPriorizada12H', 'Priorizada 12 h'], ['plazoPriorizada18H', 'Priorizada 18 h'],
] as const;

/** Nombre legible y ayuda de cada parametro de los algoritmos (GA y ACO). */
const PARAM_ALGORITMO: Record<string, [string, string]> = {
  poblacion: ['Tamaño de la población', 'Individuos por generación'],
  generaciones: ['Generaciones', 'Iteraciones del GA por ventana'],
  tasaCruce: ['Tasa de cruce', 'Probabilidad de cruce OX (0–1)'],
  tasaMutacion: ['Tasa de mutación', 'Probabilidad de mutación swap (0–1)'],
  torneo: ['Tamaño del torneo', 'Individuos por selección'],
  hormigas: ['Hormigas', 'Soluciones por iteración'],
  iteraciones: ['Iteraciones', 'Iteraciones del ACO por ventana'],
  alfa: ['α · peso de la feromona', 'Exponente de la feromona'],
  beta: ['β · peso de la heurística', 'Exponente de la cercanía/urgencia'],
  evaporacion: ['Tasa de evaporación', 'Fracción que se evapora (0–1)'],
  q0: ['q0 · explotación', 'Prob. de elegir el mejor (0–1)'],
};

function sonHoras(texto: string, horas: number[]): boolean {
  const t = texto.split(',').map((x) => x.trim()).filter((x) => x !== '').map(Number);
  return t.length === horas.length && t.every((x, i) => x === horas[i]);
}

function formatoFactor(f: number): string {
  return Number.isFinite(f) ? (f >= 10 ? Math.round(f).toString() : f.toFixed(1)) : '—';
}

/** Campo del formulario avanzado: etiqueta arriba (una linea), control con su unidad a la derecha y ayuda debajo. */
function Campo({ etiqueta, unidad, ayuda, error, children }: {
  etiqueta: string; unidad?: string; ayuda?: string; error?: boolean; children: React.ReactNode;
}) {
  return (
    <label className={'av-campo' + (error ? ' av-error' : '')}>
      <span className="av-etiqueta" title={etiqueta}>{etiqueta}</span>
      <span className="av-control">
        {children}
        {unidad && <span className="av-unidad">{unidad}</span>}
      </span>
      {ayuda && <span className="av-ayuda">{ayuda}</span>}
    </label>
  );
}

const NOMBRE_TIPO: Record<string, string> = {
  ventas: 'Pedidos (ventas)',
  bloqueos: 'Bloqueos de calles',
  mantenimiento: 'Mantenimiento preventivo',
  averias: 'Averías programadas',
};

/**
 * Preparacion del escenario de colapso para el video: fecha de inicio medida (16/12/2026, mantenimiento de 48 h) para que
 * el colapso caiga en el dia 5. Solo vale con GA, la semilla fija y los parametros por defecto, por eso el boton los repone.
 */
const COLAPSO_VIDEO = {
  fechaInicio: '2029-03-01T00:00',
  semilla: 20260902,
  resultado: 'colapsa el 05/03/2029 a las 04:00 (día 5)',
};

function duracionTexto(f: ParametrosCorrida): string {
  if (f.escenario === 'SIMULACION_5D') {
    return `${f.diasSimulacion} días simulados en ${f.duracionObjetivoMin} min reales`;
  }
  if (f.escenario === 'TIEMPO_REAL') return 'Tiempo real (1:1), hasta «Detener corrida»';
  const minPorDia = (24 * 60) / f.factorAceleracionColapso;
  return `Hasta detectar el colapso · 1 día simulado ≈ ${minPorDia.toFixed(1)} min reales`;
}

/** Parametros de la corrida: todo lo que determina el resultado, para que sea reproducible y auditable. */
export default function PantallaParametros(props: Props) {
  const { config, form, setForm, archivos, bloqueado } = props;
  const entradas = useRef<Record<string, HTMLInputElement | null>>({});
  const op = form.operacion;
  const set = <K extends keyof ParametrosCorrida>(k: K, v: ParametrosCorrida[K]) => setForm({ ...form, [k]: v });
  const setOp = (k: string, v: number) => setForm({ ...form, operacion: { ...op, [k]: v } });
  const setAlg = (k: string, v: number) => setForm({ ...form, parametrosAlgoritmo: { ...form.parametrosAlgoritmo, [k]: v } });
  const algoritmo = config.algoritmos.find((a) => a.id === form.algoritmo);
  const archivosValidos = !!archivos && archivos.every((a) => a.valido);

  // Cambios de turno: texto libre que solo se guarda cuando hay 3 horas validas
  const [textoTurnos, setTextoTurnos] = useState(op.horasCambioTurno.join(', '));
  const [turnoValido, setTurnoValido] = useState(true);
  useEffect(() => {
    setTextoTurnos((t) => (sonHoras(t, op.horasCambioTurno) ? t : op.horasCambioTurno.join(', ')));
  }, [op.horasCambioTurno]);
  const cambiarTurnos = (texto: string) => {
    setTextoTurnos(texto);
    const horas = texto.split(',').map((x) => x.trim()).filter((x) => x !== '').map(Number);
    const ok = horas.length === 3 && horas.every((x) => Number.isInteger(x) && x >= 0 && x < 24);
    setTurnoValido(ok);
    if (ok) setForm({ ...form, operacion: { ...op, horasCambioTurno: horas } });
  };

  // Colapso en el 4.o o 5.o dia: escenario, fecha medida y los parametros con los que se midio
  const prepararColapso = () => {
    const p = config.parametrosPorDefecto;
    const ga = config.algoritmos.find((a) => a.id === 'GA');
    setForm({
      ...form,
      escenario: 'COLAPSO_LOGISTICO',
      fechaInicio: COLAPSO_VIDEO.fechaInicio,
      algoritmo: 'GA',
      semilla: COLAPSO_VIDEO.semilla,
      factorAceleracionColapso: p.factorAceleracionColapso,
      ventanaPlanificacionMin: p.ventanaPlanificacionMin,
      umbralColapsoVencidos: p.umbralColapsoVencidos,
      umbralColapsoBacklog: p.umbralColapsoBacklog,
      averiasPorDia: p.averiasPorDia,
      generarAverias: p.generarAverias,
      parametrosAlgoritmo: { ...(ga?.parametros ?? {}) },
      operacion: { ...config.operacionPorDefecto },
    });
  };
  const colapsoListo = form.escenario === 'COLAPSO_LOGISTICO' && form.fechaInicio === COLAPSO_VIDEO.fechaInicio;

  const cambiarUmbral = (verde: number, ambar: number) => {
    const v = Math.max(0, Math.min(100, verde));
    const a = Math.max(0, Math.min(v, ambar));
    setForm({ ...form, umbrales: { verde: v, ambar: a } });
    if (bloqueado) props.onUmbralesEnVivo(v, a);
  };

  return (
    <section>
      <h2>{props.modo === 'diaria' ? 'Parámetros de la operación día a día' : 'Parámetros de la simulación'}</h2>
      <p className="note">
        {props.modo === 'diaria' ? 'La operación día a día corre en tiempo real desde la fecha de inicio.' : 'Elige la simulación (periodo de 5 días o colapso logístico) y la fecha de inicio.'} El planificador
        es el Algoritmo Genético (GA) y la semilla es fija, así que misma fecha + mismos archivos = misma corrida. El escenario queda
        fijo una vez iniciada la corrida; los umbrales del semáforo se pueden ajustar en cualquier momento.
      </p>
      {props.modo === 'diaria' && (
        <div className="banner banner-info">
          <b>Operación día a día · tiempo real.</b> No es una simulación: el reloj avanza 1:1 desde la hora de hoy y los pedidos llegan
          del archivo de ventas y del registro manual. Se cierra con «Detener corrida».
        </div>
      )}
      {bloqueado && (
        <div className="banner banner-info">
          Hay una corrida en curso: los parámetros quedan fijos hasta detenerla, excepto los umbrales del semáforo y las velocidades
          por tipo de unidad, que se cambian en caliente en «Parámetros avanzados».
        </div>
      )}

      <div className="grid-2col">
        <div className="card">
          <h3>Archivos de entrada</h3>
          {props.errorArchivos && <p className="error-texto">{props.errorArchivos}</p>}
          {!archivos && !props.errorArchivos && <p className="empty-hint">Validando archivos…</p>}
          {archivos && (
            <ul className="files-list">
              {archivos.map((a) => (
                <li className="file-row" key={a.tipo}>
                  <div style={{ minWidth: 0 }}>
                    <div className="file-name">{NOMBRE_TIPO[a.tipo] ?? a.tipo}: {a.nombre}</div>
                    <div className="file-meta">
                      {a.descripcion}{a.errores > 0 ? ` · ${a.errores} línea(s) con formato inválido omitidas` : ''}
                    </div>
                    {a.advertencia && <div className="file-meta" style={{ color: 'var(--amber)', fontWeight: 600 }}>⚠ {a.advertencia}</div>}
                  </div>
                  <div className="file-actions">
                    <span className={'badge ' + (a.valido ? 'badge-ok' : 'badge-error')}>
                      <span className="badge-dot" />{a.valido ? (a.personalizado ? 'Personalizado' : 'Validado') : 'No válido'}
                    </span>
                    <input type="file" accept=".txt,.csv,text/plain" style={{ display: 'none' }}
                      multiple={a.tipo === 'ventas' || a.tipo === 'bloqueos'}
                      ref={(el) => { entradas.current[a.tipo] = el; }}
                      onChange={(e) => {
                        const fs = Array.from(e.target.files ?? []);
                        if (fs.length) props.onSubir(a.tipo, fs);
                        e.target.value = '';
                      }} />
                    <button className="btn btn-sm btn-ghost" disabled={bloqueado}
                      title={a.tipo === 'ventas' || a.tipo === 'bloqueos' ? 'Reemplazar por archivos propios (puede elegir 2 a la vez)' : 'Reemplazar por un archivo propio'}
                      onClick={() => entradas.current[a.tipo]?.click()}>{a.tipo === 'ventas' || a.tipo === 'bloqueos' ? 'Subir (1 o 2)' : 'Subir'}</button>
                    {a.personalizado && (
                      <button className="btn btn-sm btn-ghost" disabled={bloqueado} onClick={() => props.onQuitar(a.tipo)}>Quitar</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="hint" style={{ marginTop: 10 }}>
            Datos publicados disponibles: {config.datosDisponibles.primerMes} a {config.datosDisponibles.ultimoMes}.
          </p>
          <details className="ayuda-plegable">
            <summary>Formatos de archivo y periodos que cruzan de mes</summary>
            <dl className="formatos">
              <dt>Pedidos (ventas)</dt><dd><code>##d##h##m:x,y,cliente,cantidad,plazo</code></dd>
              <dt>Bloqueos</dt><dd><code>##d##h##m-##d##h##m:x1,y1,…</code></dd>
              <dt>Mantenimiento</dt><dd><code>aaaammdd:TTNN</code></dd>
              <dt>Averías</dt><dd><code>##d##h##m:TTNN:tipo</code></dd>
            </dl>
            <p className="hint">
              Si el periodo cruza de mes (p. ej. desde el 30 de septiembre), en Pedidos y Bloqueos se suben 2 archivos a la vez, uno por
              mes (<code>ventas.202609.txt</code> y <code>ventas.202610.txt</code>). Si el nombre no indica el mes, el primero en orden
              alfabético se usa para el mes de inicio y el segundo para el siguiente.
            </p>
          </details>
        </div>

        <div className="card">
          <h3>Configuración de la corrida</h3>
          <label>Escenario de la corrida
            <select value={form.escenario} disabled={bloqueado} onChange={(e) => {
              const esc = e.target.value as ParametrosCorrida['escenario'];
              const def = config.escenarios.find((x) => x.id === esc);
              setForm({ ...form, escenario: esc, fechaInicio: def ? def.fechaInicioPorDefecto.slice(0, 16) : form.fechaInicio });
            }}>
              {config.escenarios
                .filter((e) => (props.modo === 'diaria' ? e.id === 'TIEMPO_REAL' : e.id !== 'TIEMPO_REAL'))
                .map((e) => <option key={e.id} value={e.id}>{e.etiqueta}</option>)}
            </select>
          </label>
          <label>Fecha/hora de inicio {form.escenario === 'TIEMPO_REAL' && <span className="hint">(hora del servidor al pulsar «Iniciar»)</span>}
            <input type="datetime-local" value={form.fechaInicio ?? ''} disabled={bloqueado || form.escenario === 'TIEMPO_REAL'}
              onChange={(e) => set('fechaInicio', e.target.value)} />
          </label>
          {props.modo === 'simulacion' && (
            <div className="preparar-colapso">
              <button type="button" className="btn btn-sm btn-primary" disabled={bloqueado} onClick={prepararColapso}>
                Preparar colapso (4–5 días)
              </button>
              <span className="hint">
                {colapsoListo ? `Listo: desde el 01/03/2029 00:00 ${COLAPSO_VIDEO.resultado}. Pulse «Iniciar corrida».`
                  : 'Cambia a «Simulación hasta el colapso logístico», inicio 01/03/2029 00:00 y repone GA, la semilla y los parámetros por defecto, con los que el colapso cae en el día 5. Usa los archivos publicados.'}
              </span>
            </div>
          )}
          <label>Duración de la corrida
            <input type="text" value={duracionTexto(form)} disabled readOnly />
          </label>
          <label>Tipos de entrega incluidos
            <div className="tipos-entrega">
              {config.tiposEntrega.map((t) => (
                <span className="tag" key={t.id}>{/\d\s*h\b/.test(t.etiqueta) ? t.etiqueta : `${t.etiqueta} · ${t.plazoHoras} h`}</span>
              ))}
              <span className="tag">Archivo de ventas · plazo del registro</span>
            </div>
          </label>
        </div>

        <div className="card">
          <h3>Umbrales del semáforo</h3>
          <p className="hint" style={{ margin: '-6px 0 10px' }}>
            Sobre el % de holgura de plazo restante de cada pedido (y el % de stock en los almacenes intermedios).
            {bloqueado ? ' Se pueden ajustar con la corrida en curso.' : ''}
          </p>
          <div className="umbrales">
            <div className="umbral-fila">
              <span className="umbral-color" style={{ background: 'var(--green)' }} />
              <span className="umbral-nombre">Verde<small>A tiempo</small></span>
              <span className="umbral-regla">holgura ≥</span>
              <span className="av-control umbral-valor">
                <input type="number" min={0} max={100} value={form.umbrales.verde} aria-label="Umbral verde (%)"
                  onChange={(e) => cambiarUmbral(Number(e.target.value), form.umbrales.ambar)} />
                <span className="av-unidad">%</span>
              </span>
            </div>
            <div className="umbral-fila">
              <span className="umbral-color" style={{ background: 'var(--amber)' }} />
              <span className="umbral-nombre">Ámbar<small>En riesgo</small></span>
              <span className="umbral-regla">holgura ≥</span>
              <span className="av-control umbral-valor">
                <input type="number" min={0} max={100} value={form.umbrales.ambar} aria-label="Umbral ámbar (%)"
                  onChange={(e) => cambiarUmbral(form.umbrales.verde, Number(e.target.value))} />
                <span className="av-unidad">%</span>
              </span>
            </div>
            <div className="umbral-fila">
              <span className="umbral-color" style={{ background: 'var(--red)' }} />
              <span className="umbral-nombre">Rojo<small>Vencido o crítico</small></span>
              <span className="umbral-regla">holgura &lt;</span>
              <span className="umbral-fijo">{form.umbrales.ambar} %<small>límite del ámbar</small></span>
            </div>
          </div>
        </div>

        <div className="card">
          <h3>Flota disponible <span className="hint">(códigos TTNN)</span></h3>
          <table className="table-readonly">
            <thead><tr><th>Tipo</th><th>Unidades</th><th>Capacidad</th><th>Costo</th><th>Velocidad</th></tr></thead>
            <tbody>
              <tr><td><span className="fleet-letter">A</span>Auto</td><td>{op.cantidadAutos} (TA01–TA{String(op.cantidadAutos).padStart(2, '0')})</td><td>{op.capacidadAuto} paquetes</td><td>S/ {op.costoKmAuto.toFixed(2)} / km</td><td>{op.velocidadAuto} km/h</td></tr>
              <tr><td><span className="fleet-letter">M</span>Moto</td><td>{op.cantidadMotos} (TM01–TM{String(op.cantidadMotos).padStart(2, '0')})</td><td>{op.capacidadMoto} paquetes</td><td>S/ {op.costoKmMoto.toFixed(2)} / km</td><td>{op.velocidadMoto} km/h</td></tr>
              <tr><td><span className="fleet-letter">B</span>Bicicleta</td><td>{op.cantidadBicicletas} (TB01–TB{String(op.cantidadBicicletas).padStart(2, '0')})</td><td>{op.capacidadBicicleta} paquetes</td><td>S/ {op.costoKmBicicleta.toFixed(2)} / km</td><td>{op.velocidadBicicleta} km/h</td></tr>
            </tbody>
          </table>
          <p className="hint" style={{ marginTop: 8 }}>Todas las unidades salen del almacén central al inicio de cualquier escenario. Se editan en «Parámetros avanzados».</p>
        </div>

        <div className="card">
          <h3>Almacenes <span className="hint">(solo lectura)</span></h3>
          <table className="table-readonly">
            <thead><tr><th>Almacén</th><th>Ubicación</th><th>Capacidad</th><th>Recarga</th></tr></thead>
            <tbody>
              {config.almacenes.map((a) => (
                <tr key={a.id}><td><b>{a.nombre}</b><br /><span className="hint">{a.rol}</span></td><td>({a.x}, {a.y})</td>
                  <td>{a.id === 'CENTRAL' ? a.capacidad : `${op.capacidadAlmacenIntermedio} unid.`}</td><td>{a.recarga}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h3>Turnos de trabajo</h3>
          <ul className="turnos-list">
            {config.turnos.map((t) => <li key={t.rango}><b>{t.rango}</b> · alimentación {t.alimentacion}</li>)}
          </ul>
          <p className="hint" style={{ marginTop: 8 }}>{config.reglaAlimentacion} En el cambio de turno solo cambia el conductor; la unidad sigue operando.</p>
        </div>

        <div className="card span2">
          <details className="avanzado">
            <summary>Parámetros avanzados</summary>
            <p className="hint av-intro">
              Valores por defecto según el enunciado y Preguntas y Respuestas. Quedan fijos al iniciar la corrida, salvo las
              velocidades por tipo de unidad, que se pueden cambiar en caliente.
            </p>
            <div className="av-grid">
              {/* 1. Ritmo y planificacion */}
              <fieldset className="av-bloque">
                <legend>Ritmo de la simulación y planificación</legend>
                <div className="av-campos">
                  <Campo etiqueta="Duración del periodo de 5 días" unidad="min reales" ayuda={`30 a 60 min · ×1 = ${formatoFactor(form.diasSimulacion * 24 / (form.duracionObjetivoMin / 60))} h simuladas por h real`}>
                    <input type="number" min={30} max={60} value={form.duracionObjetivoMin} disabled={bloqueado} onChange={(e) => set('duracionObjetivoMin', Number(e.target.value))} />
                  </Campo>
                  <Campo etiqueta="Días del periodo" unidad="días" ayuda="El enunciado fija 5 días">
                    <input type="number" min={1} max={30} value={form.diasSimulacion} disabled={bloqueado} onChange={(e) => set('diasSimulacion', Number(e.target.value))} />
                  </Campo>
                  <Campo etiqueta="Aceleración del colapso" unidad="h sim. / h real" ayuda={`1 a 20 000 · 1 día simulado ≈ ${((24 * 60) / Math.max(1, form.factorAceleracionColapso)).toFixed(1)} min reales`}>
                    <input type="number" min={1} max={20000} value={form.factorAceleracionColapso} disabled={bloqueado} onChange={(e) => set('factorAceleracionColapso', Number(e.target.value))} />
                  </Campo>
                  <Campo etiqueta="Ventana de planificación (Sa)" unidad="min" ayuda="5 a 240 min simulados">
                    <input type="number" min={5} max={240} value={form.ventanaPlanificacionMin} disabled={bloqueado} onChange={(e) => set('ventanaPlanificacionMin', Number(e.target.value))} />
                  </Campo>
                </div>
              </fieldset>

              {/* 2. Colapso y averias */}
              <fieldset className="av-bloque">
                <legend>Colapso logístico y averías</legend>
                <div className="av-campos">
                  <Campo etiqueta="Pedidos incumplidos a la vez" unidad="pedidos" ayuda="Se declara el colapso al llegar a este número">
                    <input type="number" min={1} value={form.umbralColapsoVencidos} disabled={bloqueado} onChange={(e) => set('umbralColapsoVencidos', Number(e.target.value))} />
                  </Campo>
                  <Campo etiqueta="Pedidos sin unidad que no pueden esperar" unidad="pedidos" ayuda="Otra condición de colapso">
                    <input type="number" min={1} value={form.umbralColapsoBacklog} disabled={bloqueado} onChange={(e) => set('umbralColapsoBacklog', Number(e.target.value))} />
                  </Campo>
                  <Campo etiqueta="Averías aleatorias por día" unidad="por día" ayuda={form.generarAverias ? 'Se generan con la semilla (reproducibles)' : 'Desactivadas'}>
                    <input type="number" min={0} max={20} step={0.1} value={form.averiasPorDia} disabled={bloqueado || !form.generarAverias} onChange={(e) => set('averiasPorDia', Number(e.target.value))} />
                  </Campo>
                  <div className="av-campo av-check">
                    <label className="av-switch">
                      <input type="checkbox" checked={form.generarAverias} disabled={bloqueado} onChange={(e) => set('generarAverias', e.target.checked)} />
                      Generar averías aleatorias con la semilla
                    </label>
                  </div>
                </div>
              </fieldset>

              {/* 3. Flota: una fila por tipo de unidad */}
              <fieldset className="av-bloque span2">
                <legend>Flota por tipo de unidad</legend>
                <table className="av-tabla">
                  <thead>
                    <tr>
                      <th>Tipo</th><th>Unidades</th><th>Capacidad <span>paquetes</span></th>
                      <th>Velocidad <span>km/h{bloqueado ? ' · en caliente' : ''}</span></th><th>Costo <span>S/ por km</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {FLOTA.map(([tipo, letra, cant, cap, vel, costo]) => (
                      <tr key={tipo}>
                        <td><span className="fleet-letter">{letra}</span>{tipo}</td>
                        <td><input type="number" min={0} value={Number(op[cant])} disabled={bloqueado} onChange={(e) => setOp(cant, Number(e.target.value))} aria-label={`Unidades de ${tipo}`} /></td>
                        <td><input type="number" min={1} value={Number(op[cap])} disabled={bloqueado} onChange={(e) => setOp(cap, Number(e.target.value))} aria-label={`Capacidad de ${tipo}`} /></td>
                        <td><input type="number" min={0} step={0.5} value={Number(op[vel])} onChange={(e) => setOp(vel, Number(e.target.value))} aria-label={`Velocidad de ${tipo}`} className={bloqueado ? 'en-caliente' : undefined} /></td>
                        <td><input type="number" min={0} step={0.5} value={Number(op[costo])} disabled={bloqueado} onChange={(e) => setOp(costo, Number(e.target.value))} aria-label={`Costo por km de ${tipo}`} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {bloqueado && (
                  <div className="av-accion">
                    <button className="btn btn-sm btn-primary" disabled={!(op.velocidadAuto > 0 && op.velocidadMoto > 0 && op.velocidadBicicleta > 0)}
                      onClick={() => props.onVelocidadesEnVivo(op.velocidadAuto, op.velocidadMoto, op.velocidadBicicleta)}>
                      Aplicar velocidades a la corrida en curso
                    </button>
                    <span className="hint">Aplican desde la siguiente ventana de planificación, también a las unidades en ruta.</span>
                  </div>
                )}
              </fieldset>

              {/* 4. Plazos */}
              <fieldset className="av-bloque">
                <legend>Plazos de entrega</legend>
                <div className="av-campos">
                  {PLAZOS.map(([k, l]) => (
                    <Campo key={k} etiqueta={l} unidad="h">
                      <input type="number" min={0} step={0.5} value={Number(op[k])} disabled={bloqueado} onChange={(e) => setOp(k, Number(e.target.value))} />
                    </Campo>
                  ))}
                </div>
              </fieldset>

              {/* 5. Operacion */}
              <fieldset className="av-bloque">
                <legend>Operación y almacenes</legend>
                <div className="av-campos">
                  <Campo etiqueta="Entrega al cliente" unidad="h" ayuda="Acondicionamiento por cada entrega">
                    <input type="number" min={0} step={0.5} value={op.tiempoServicioH} disabled={bloqueado} onChange={(e) => setOp('tiempoServicioH', Number(e.target.value))} />
                  </Campo>
                  <Campo etiqueta="Pausa de alimentación" unidad="h" ayuda="Una por turno">
                    <input type="number" min={0} step={0.5} value={op.duracionAlimentacionH} disabled={bloqueado} onChange={(e) => setOp('duracionAlimentacionH', Number(e.target.value))} />
                  </Campo>
                  <Campo etiqueta="Cambios de turno" unidad="horas" ayuda={turnoValido ? '3 horas del día (0–23), separadas por coma' : 'Escriba 3 horas entre 0 y 23, p. ej. 7, 15, 23'} error={!turnoValido}>
                    <input value={textoTurnos} disabled={bloqueado} onChange={(e) => cambiarTurnos(e.target.value)} />
                  </Campo>
                  <Campo etiqueta="Capacidad de cada intermedio" unidad="paquetes" ayuda="El central no tiene límite">
                    <input type="number" min={1} value={op.capacidadAlmacenIntermedio} disabled={bloqueado} onChange={(e) => setOp('capacidadAlmacenIntermedio', Number(e.target.value))} />
                  </Campo>
                </div>
              </fieldset>

              {/* 6. Algoritmo */}
              <fieldset className="av-bloque span2">
                <legend>Parámetros del algoritmo · {algoritmo?.etiqueta}</legend>
                <div className="av-campos av-campos-5">
                  {Object.entries(form.parametrosAlgoritmo).map(([k, v]) => {
                    const d = PARAM_ALGORITMO[k];
                    return (
                      <Campo key={k} etiqueta={d?.[0] ?? k} ayuda={d?.[1]}>
                        <input type="number" step="any" value={v} disabled={bloqueado} onChange={(e) => setAlg(k, Number(e.target.value))} />
                      </Campo>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          </details>
        </div>
      </div>

      <div className="start-bar">
        <button className="btn btn-start btn-lg" disabled={!props.puedeIniciar || props.ocupado || bloqueado || !archivosValidos} onClick={props.onIniciar}>Iniciar corrida</button>
        <span className="hint">
          {bloqueado ? 'Hay una corrida en curso.' : archivosValidos ? 'Los archivos de entrada están validados. Puedes iniciar la corrida.'
            : 'Falta validar todos los archivos de entrada.'}
        </span>
      </div>
    </section>
  );
}
