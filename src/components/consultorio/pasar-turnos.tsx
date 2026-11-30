"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { guardarPase, ocupacionDelDia } from "@/app/consultorio/agenda/actions";
import { Confirmacion } from "@/components/consultorio/confirmacion";
import {
  choquesDeLlegada,
  diaCorto,
  diaDeSemana,
  duracionEnPalabras,
  duraciones,
  horariosDeInicio,
  terminaDespuesDeLas20,
  type Tramo,
} from "@/lib/consultorio/agenda-horario";

export type TurnoAPasar = {
  id: string;
  patientName: string;
  reason: string;
  timeLocal: string;
  durationMinutes: number;
  sobreturno: boolean;
  reminder: boolean;
  puedeAvisar: boolean;
};

type Modo = "mover" | "copiar";

type Fila = {
  id: string;
  nombre: string;
  motivo: string;
  horaOriginal: string;
  duracionOriginal: number;
  timeLocal: string;
  durationMinutes: number;
  incluir: boolean;
  sobreturno: boolean;
  avisar: boolean;
  puedeAvisar: boolean;
};

function opcionesDeHora(original: string) {
  const lista = horariosDeInicio();
  return lista.includes(original) ? lista : [...lista, original].sort();
}

function opcionesDeDuracion(original: number) {
  const lista: number[] = [...duraciones];
  return lista.includes(original) ? lista : [...lista, original].sort((a, b) => a - b);
}

function diaEnPalabras(iso: string) {
  return `${diaDeSemana(iso).toLowerCase()} ${diaCorto(iso)}`;
}

export function PasarTurnos({
  origen,
  turnos,
  cerrarHref,
  destino,
  onElegirDia,
}: {
  origen: string;
  turnos: TurnoAPasar[];
  cerrarHref: string;
  // El día destino se elige en el calendario de la agenda, que entra en "modo elegir día".
  destino: string;
  onElegirDia: () => void;
}) {
  const [modo, setModo] = useState<Modo>("mover");
  const [filas, setFilas] = useState<Fila[]>(() =>
    turnos.map((turno) => ({
      id: turno.id,
      nombre: turno.patientName,
      motivo: turno.reason,
      horaOriginal: turno.timeLocal,
      duracionOriginal: turno.durationMinutes,
      timeLocal: turno.timeLocal,
      durationMinutes: turno.durationMinutes,
      incluir: true,
      sobreturno: turno.sobreturno,
      avisar: turno.reminder && turno.puedeAvisar,
      puedeAvisar: turno.puedeAvisar,
    })),
  );
  // Se guarda junto con el día al que corresponde, así no se usa la ocupación de otro día mientras carga.
  const [ocupacion, setOcupacion] = useState<{ dia: string; tramos: Tramo[] }>({ dia: "", tramos: [] });
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!destino) return;
    let vigente = true;
    void ocupacionDelDia(destino)
      .then((tramos) => {
        if (vigente) setOcupacion({ dia: destino, tramos });
      })
      .catch(() => {
        // Si no se pudo leer, el servidor vuelve a revisar los choques al guardar.
        if (vigente) setOcupacion({ dia: destino, tramos: [] });
      });
    return () => {
      vigente = false;
    };
  }, [destino]);

  const ocupacionLista = Boolean(destino) && ocupacion.dia === destino;
  const tramos = ocupacionLista ? ocupacion.tramos : [];
  const elegidas = filas.filter((fila) => fila.incluir);
  const choques = ocupacionLista
    ? choquesDeLlegada(
        elegidas.map((fila) => ({
          id: fila.id,
          nombre: fila.nombre,
          timeLocal: fila.timeLocal,
          durationMinutes: fila.durationMinutes,
          sobreturno: fila.sobreturno,
        })),
        tramos,
      )
    : new Map<string, string>();
  const avisos = elegidas.filter((fila) => fila.avisar && fila.puedeAvisar).length;
  const listo = Boolean(destino) && ocupacionLista && elegidas.length > 0 && choques.size === 0 && !pending;
  const cantidad = `${elegidas.length} ${elegidas.length === 1 ? "turno" : "turnos"}`;
  const verbo = modo === "mover" ? "Mover" : "Copiar";
  const textoBoton = destino
    ? `${verbo} ${cantidad} al ${diaDeSemana(destino).toLowerCase()} ${Number(destino.slice(8))}`
    : `${verbo} ${cantidad}`;

  function cambiar(id: string, cambio: Partial<Fila>) {
    setFilas((lista) => lista.map((fila) => (fila.id === id ? { ...fila, ...cambio } : fila)));
    setError("");
  }

  async function guardar() {
    setConfirmar(false);
    setError("");
    setPending(true);
    const result = await guardarPase({
      origen,
      destino,
      modo,
      items: elegidas.map((fila) => ({
        turnoId: fila.id,
        timeLocal: fila.timeLocal,
        durationMinutes: fila.durationMinutes,
        sobreturno: fila.sobreturno,
        avisar: fila.avisar && fila.puedeAvisar,
      })),
    });
    if (result?.error) {
      setError(result.error);
      setPending(false);
    }
  }

  const textoConfirmacion = [
    `Se ${elegidas.length === 1 ? "crea 1 turno" : `crean ${elegidas.length} turnos`} el ${destino ? diaEnPalabras(destino) : ""}.`,
    modo === "mover"
      ? `${elegidas.length === 1 ? "El del" : "Los del"} ${diaEnPalabras(origen)} ${elegidas.length === 1 ? "queda cancelado" : "quedan cancelados"}.`
      : `${elegidas.length === 1 ? "El del" : "Los del"} ${diaEnPalabras(origen)} ${elegidas.length === 1 ? "queda" : "quedan"} como ${elegidas.length === 1 ? "está" : "están"}.`,
    avisos > 0
      ? `Se avisa por WhatsApp a ${avisos === 1 ? "1 paciente" : `${avisos} pacientes`}.`
      : "No se manda ningún WhatsApp.",
  ].join(" ");

  return (
    <section aria-labelledby="pasar-titulo" className="mt-4 border-t border-sand pt-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="pasar-titulo" className="font-serif text-3xl leading-tight text-forest">
          Pasar turnos
        </h2>
        <Link
          href={cerrarHref}
          scroll={false}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border-2 border-forest bg-white px-4 font-semibold text-forest hover:bg-forest hover:text-cream"
        >
          <CloseIcon />
          Cerrar
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Qué hacer con los turnos">
        {(["mover", "copiar"] as const).map((opcion) => (
          <button
            key={opcion}
            type="button"
            role="radio"
            aria-checked={modo === opcion}
            onClick={() => setModo(opcion)}
            className={`h-12 rounded-xl border ${modo === opcion ? "border-forest bg-forest text-cream" : "border-sand bg-white text-forest"}`}
          >
            {opcion === "mover" ? "Mover" : "Copiar"}
          </button>
        ))}
      </div>

      {destino ? (
        <div id="pasar-destino" className="mt-4 flex scroll-mt-4 items-center justify-between gap-3">
          <p className="font-serif text-2xl leading-tight text-forest">Al {diaEnPalabras(destino)}</p>
          <button
            type="button"
            onClick={onElegirDia}
            className="shrink-0 text-sm text-gold-ink underline underline-offset-2"
          >
            Cambiar
          </button>
        </div>
      ) : (
        <button
          id="pasar-destino"
          type="button"
          onClick={onElegirDia}
          className="mt-4 flex w-full scroll-mt-4 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#e6b325] bg-[#e6b325]/10 px-4 py-3 text-forest"
        >
          <ArrowUp />
          Elegí el día en el calendario
        </button>
      )}

      {/* Los turnos aparecen recién con el día elegido: antes no se sabe si chocan. */}
      <div className={`mt-4 flex-col gap-3 ${destino ? "flex" : "hidden"}`}>
        {filas.map((fila) => {
          const choque = fila.incluir ? choques.get(fila.id) : undefined;
          const tarde = fila.incluir && terminaDespuesDeLas20(fila.timeLocal, fila.durationMinutes);
          const cambiada = fila.timeLocal !== fila.horaOriginal || fila.durationMinutes !== fila.duracionOriginal;
          return (
            <article
              key={fila.id}
              className={`rounded-[22px] border bg-white p-4 ${choque ? "border-[#6b2e2a]" : "border-sand"} ${fila.incluir ? "" : "opacity-60"}`}
            >
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={fila.incluir}
                  onChange={(event) => cambiar(fila.id, { incluir: event.target.checked })}
                  className="mt-1.5 h-5 w-5 shrink-0 accent-forest"
                />
                <span className="min-w-0">
                  <span className="block font-serif text-2xl leading-tight text-forest">{fila.nombre}</span>
                  <span className="block text-sm text-muted">
                    {fila.motivo} · era a las {fila.horaOriginal}
                  </span>
                </span>
              </label>

              {fila.incluir ? (
                <>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <label className="text-sm text-muted">
                      Hora
                      <select
                        value={fila.timeLocal}
                        onChange={(event) => cambiar(fila.id, { timeLocal: event.target.value })}
                        className="mt-1 h-12 w-full rounded-xl border border-sand bg-white px-3 text-lg text-forest"
                      >
                        {opcionesDeHora(fila.horaOriginal).map((hora) => (
                          <option key={hora} value={hora}>
                            {hora}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm text-muted">
                      Duración
                      <select
                        value={fila.durationMinutes}
                        onChange={(event) => cambiar(fila.id, { durationMinutes: Number(event.target.value) })}
                        className="mt-1 h-12 w-full rounded-xl border border-sand bg-white px-3 text-lg text-forest"
                      >
                        {opcionesDeDuracion(fila.duracionOriginal).map((item) => (
                          <option key={item} value={item}>
                            {duracionEnPalabras(item)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {cambiada ? (
                    <button
                      type="button"
                      className="mt-2 text-sm text-gold-ink"
                      onClick={() =>
                        cambiar(fila.id, { timeLocal: fila.horaOriginal, durationMinutes: fila.duracionOriginal })
                      }
                    >
                      Volver a {fila.horaOriginal} · {duracionEnPalabras(fila.duracionOriginal)}
                    </button>
                  ) : null}

                  {choque ? <p className="mt-3 text-[#6b2e2a]">{choque}</p> : null}
                  {tarde ? <p className="mt-2 text-sm text-gold-ink">Termina después de las 20:00.</p> : null}

                  <div className="mt-3 flex flex-col gap-2 border-t border-sand pt-3">
                    {choque || fila.sobreturno ? (
                      <label className="flex items-center gap-3 text-forest">
                        <input
                          type="checkbox"
                          checked={fila.sobreturno}
                          onChange={(event) => cambiar(fila.id, { sobreturno: event.target.checked })}
                          className="h-5 w-5 accent-forest"
                        />
                        Sobreturno
                      </label>
                    ) : null}
                    <label className={`flex items-center gap-3 ${fila.puedeAvisar ? "text-forest" : "text-muted"}`}>
                      <input
                        type="checkbox"
                        checked={fila.avisar && fila.puedeAvisar}
                        disabled={!fila.puedeAvisar}
                        onChange={(event) => cambiar(fila.id, { avisar: event.target.checked })}
                        className="h-5 w-5 accent-forest"
                      />
                      {fila.puedeAvisar ? "Avisar por WhatsApp" : "Sin teléfono para avisar"}
                    </label>
                  </div>
                </>
              ) : null}
            </article>
          );
        })}
      </div>

      {error ? <p className="mt-4 text-[#6b2e2a]">{error}</p> : null}
      {destino && ocupacionLista && choques.size > 0 ? (
        <p className="mt-4 text-[#6b2e2a]">
          {choques.size === 1 ? "Resolvé el turno marcado en rojo." : `Resolvé los ${choques.size} turnos marcados en rojo.`}
        </p>
      ) : null}

      {destino ? (
        <div className="mt-6 flex justify-end pb-4">
          <button
            type="button"
            disabled={!listo}
            className="h-12 rounded-full bg-forest px-6 text-cream disabled:opacity-40"
            onClick={() => setConfirmar(true)}
          >
            {pending ? "Guardando…" : !ocupacionLista ? "Revisando el día…" : textoBoton}
          </button>
        </div>
      ) : null}

      {confirmar ? (
        <Confirmacion
          title={`¿${verbo} ${cantidad}?`}
          text={textoConfirmacion}
          confirm={`Sí, ${verbo.toLowerCase()}`}
          onClose={() => setConfirmar(false)}
          onConfirm={() => void guardar()}
        />
      ) : null}
    </section>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function ArrowUp() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 text-gold-ink" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}
