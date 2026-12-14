/**
 * Consulta de auditoría para el AUDITOR (HU-10; CA-10.1): lista los eventos más recientes con filtros
 * por tipo y fecha. Es solo UX: el backend exige el grupo AUDITOR (con MFA) y responde 403 a
 * cualquier otro usuario, caso que aquí se muestra como mensaje. Los eventos ya llegan con el actor
 * seudonimizado y sin tokens ni datos personales; la pantalla no intenta reconstruirlos.
 * Las fechas del filtro y de la tabla son UTC.
 */
import {
  AUDIT_EVENT_TYPES,
  type AuditEvent,
  type AuditEventType,
  type AuditOutcome,
} from "@donaciones/shared";
import { useState, type FormEvent } from "react";
import { ApiError } from "../services/apiClient";
import {
  DEFAULT_AUDIT_FILTERS,
  useAuditEvents,
  type AuditFilters,
} from "../services/useAuditEvents";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

const TYPE_LABEL: Record<AuditEventType, string> = {
  PROJECT_CREATED: "Proyecto creado",
  PROJECT_PUBLISHED: "Proyecto publicado",
  DONATION_CREATED: "Donación creada",
  DONATION_CONFIRMED: "Donación confirmada",
  DONATION_REJECTED: "Donación rechazada",
  ACCESS_DENIED: "Acceso denegado",
};

const OUTCOME_STYLE: Record<AuditOutcome, string> = {
  SUCCESS: "bg-green-100 text-green-800",
  DENIED: "bg-red-100 text-red-800",
};

const LIMITS = [25, 50, 100] as const;

/** `2026-11-11T12:00:00.000Z` → `2026-11-11 12:00:00 UTC` (sin conversión a hora local). */
export function formatUtc(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return "Solo los auditores pueden consultar esta sección.";
    if (error.status === 401) return "Tu sesión no es válida. Inicia sesión nuevamente.";
    if (error.status === 400)
      return "Revisa los filtros (por ejemplo, que la fecha inicial no sea posterior a la final).";
  }
  return "No se pudieron cargar los eventos. Inténtalo nuevamente.";
}

export function AuditPage() {
  const [draft, setDraft] = useState<AuditFilters>(DEFAULT_AUDIT_FILTERS);
  const [applied, setApplied] = useState<AuditFilters>(DEFAULT_AUDIT_FILTERS);
  const query = useAuditEvents(applied);

  const rangeInvalid = draft.from !== "" && draft.to !== "" && draft.from > draft.to;

  function toggleType(type: AuditEventType) {
    setDraft((current) => ({
      ...current,
      types: current.types.includes(type)
        ? current.types.filter((item) => item !== type)
        : [...current.types, type],
    }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (rangeInvalid) return;
    setApplied({ ...draft, types: [...draft.types] });
  }

  function onClear() {
    setDraft(DEFAULT_AUDIT_FILTERS);
    setApplied(DEFAULT_AUDIT_FILTERS);
  }

  const events: AuditEvent[] = query.data ?? [];

  return (
    <section aria-labelledby="titulo-auditoria">
      <h1 id="titulo-auditoria" className="text-2xl font-semibold">
        Auditoría
      </h1>
      <p className="mt-1 text-slate-700">
        Eventos críticos del sistema, de más reciente a más antiguo. El actor aparece seudonimizado
        y nunca se muestran tokens ni datos personales. Las fechas están en UTC.
      </p>

      <form
        onSubmit={onSubmit}
        noValidate
        className="mt-6 space-y-4 rounded border border-slate-200 p-4"
      >
        <fieldset>
          <legend className="font-medium">Tipo de evento</legend>
          <p className="text-sm text-slate-700">Sin selección se consultan todos los tipos.</p>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
            {AUDIT_EVENT_TYPES.map((type) => (
              <label key={type} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.types.includes(type)}
                  onChange={() => toggleType(type)}
                  className={focusRing}
                />
                {TYPE_LABEL[type]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="desde" className="block text-sm font-medium">
              Desde (UTC)
            </label>
            <input
              id="desde"
              type="date"
              value={draft.from}
              onChange={(e) => setDraft((c) => ({ ...c, from: e.target.value }))}
              className={`mt-1 rounded border border-slate-400 px-3 py-2 ${focusRing}`}
            />
          </div>
          <div>
            <label htmlFor="hasta" className="block text-sm font-medium">
              Hasta (UTC)
            </label>
            <input
              id="hasta"
              type="date"
              value={draft.to}
              onChange={(e) => setDraft((c) => ({ ...c, to: e.target.value }))}
              className={`mt-1 rounded border border-slate-400 px-3 py-2 ${focusRing}`}
            />
          </div>
          <div>
            <label htmlFor="limite" className="block text-sm font-medium">
              Máximo de eventos
            </label>
            <select
              id="limite"
              value={draft.limit}
              onChange={(e) => setDraft((c) => ({ ...c, limit: Number(e.target.value) }))}
              className={`mt-1 rounded border border-slate-400 px-3 py-2 ${focusRing}`}
            >
              {LIMITS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={rangeInvalid}
            className={`rounded bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 disabled:opacity-60 ${focusRing}`}
          >
            Consultar
          </button>
          <button
            type="button"
            onClick={onClear}
            className={`rounded border border-slate-400 px-4 py-2 font-medium hover:bg-slate-100 ${focusRing}`}
          >
            Limpiar filtros
          </button>
        </div>
        {rangeInvalid && (
          <p role="alert" className="text-sm text-red-800">
            La fecha inicial no puede ser posterior a la final.
          </p>
        )}
      </form>

      {query.isPending && (
        <p role="status" className="mt-6 text-slate-700">
          Cargando eventos…
        </p>
      )}

      {query.isError && (
        <div role="alert" className="mt-6 rounded border border-red-300 bg-red-50 p-4 text-red-900">
          <p>{errorMessage(query.error)}</p>
          {!(query.error instanceof ApiError && query.error.status === 403) && (
            <button
              type="button"
              onClick={() => void query.refetch()}
              className={`mt-3 rounded bg-red-800 px-3 py-2 text-sm font-medium text-white hover:bg-red-900 ${focusRing}`}
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {query.isSuccess && events.length === 0 && (
        <p className="mt-6 rounded border border-slate-200 bg-slate-50 p-6 text-center text-slate-800">
          No hay eventos que coincidan con los filtros.
        </p>
      )}

      {query.isSuccess && events.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <p role="status" className="mb-2 text-sm text-slate-700">
            {events.length} {events.length === 1 ? "evento" : "eventos"}
            {events.length === applied.limit ? " (puede haber más: ajusta los filtros)" : ""}.
          </p>
          <table className="w-full border-collapse border border-slate-200 text-left text-sm text-slate-800">
            <caption className="sr-only">Eventos de auditoría</caption>
            <thead className="border-b border-slate-200 bg-slate-100 text-slate-900">
              <tr>
                <th scope="col" className="p-3">
                  Fecha
                </th>
                <th scope="col" className="p-3">
                  Evento
                </th>
                <th scope="col" className="p-3">
                  Resultado
                </th>
                <th scope="col" className="p-3">
                  Recurso
                </th>
                <th scope="col" className="p-3">
                  Actor
                </th>
                <th scope="col" className="p-3">
                  Solicitud
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {events.map((item) => (
                <tr key={item.eventId} className="hover:bg-slate-50">
                  <td className="whitespace-nowrap p-3">{formatUtc(item.timestamp)}</td>
                  <td className="p-3">{TYPE_LABEL[item.eventType]}</td>
                  <td className="p-3">
                    <span
                      className={`inline-block rounded px-2 py-1 text-xs font-medium ${OUTCOME_STYLE[item.outcome]}`}
                    >
                      {item.outcome}
                    </span>
                  </td>
                  <td className="break-all p-3 font-mono text-xs">{item.resourceRef}</td>
                  <td className="whitespace-nowrap p-3 font-mono text-xs">{item.actorRef}</td>
                  <td className="break-all p-3 font-mono text-xs">{item.requestId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
