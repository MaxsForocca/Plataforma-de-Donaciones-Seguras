/**
 * GET /v1/audit (HU-10; CA-10.1). Solo AUDITOR (`audit:read`, scope `api/audit.read`); el segundo
 * factor lo exige el User Pool (T058). La autorización va ANTES de validar la consulta, así que un
 * DONANTE o GESTOR recibe 403 aunque los filtros sean inválidos.
 *
 * Filtros (todos opcionales): `type` (uno o varios tipos separados por coma), `from` y `to` (fecha
 * `YYYY-MM-DD` o instante ISO-8601 UTC, ambos inclusivos; una fecha sin hora cubre el día UTC
 * completo) y `limit` (1–100, por defecto 50). Responde los eventos más recientes primero. Cualquier
 * otro parámetro, un tipo desconocido o un rango invertido responde 400.
 */
import { isoDateTimeSchema } from "@donaciones/shared";
import type { APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import {
  authConfigFromEnv,
  withAuth,
  type AuthConfig,
  type AuthContext,
  type AuthEvent,
} from "../../authz/middleware";
import { getConfig } from "../../shared/config";
import { getDocumentClient } from "../../shared/dynamodb";
import { lazyHandler, type HandlerDeps } from "../../shared/handler";
import { badRequest, jsonResponse } from "../../shared/http";
import {
  AUDIT_DEFAULT_LIMIT,
  AUDIT_MAX_LIMIT,
  createAuditReadRepository,
  type AuditQuery,
  type AuditReadRepository,
} from "../query";
import { AUDIT_EVENT_TYPES, type AuditEventType } from "../repository";

const ALLOWED_PARAMS = new Set(["type", "from", "to", "limit"]);
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const invalid = (message: string) => badRequest("INVALID_REQUEST", message);

function parseTypes(raw: string | undefined): AuditEventType[] {
  if (raw === undefined) return [...AUDIT_EVENT_TYPES];
  const requested = raw.split(",").map((item) => item.trim());
  const types: AuditEventType[] = [];
  for (const item of requested) {
    if (!(AUDIT_EVENT_TYPES as readonly string[]).includes(item)) {
      throw invalid("tipo de evento no admitido");
    }
    if (!types.includes(item as AuditEventType)) types.push(item as AuditEventType);
  }
  return types;
}

/** Fecha (`YYYY-MM-DD`) o instante ISO-8601 UTC → ISO con milisegundos; `edge` fija el borde del día. */
function parseBound(raw: string | undefined, edge: "start" | "end"): string | undefined {
  if (raw === undefined) return undefined;
  if (DATE_ONLY.test(raw)) {
    const iso = `${raw}T${edge === "start" ? "00:00:00.000" : "23:59:59.999"}Z`;
    const date = new Date(iso);
    // Rechaza fechas inexistentes (p. ej. 2026-02-31), que JavaScript normalizaría en silencio.
    if (Number.isNaN(date.getTime()) || date.toISOString() !== iso) {
      throw invalid("fecha no válida");
    }
    return iso;
  }
  if (!isoDateTimeSchema.safeParse(raw).success) throw invalid("fecha no válida");
  return new Date(raw).toISOString();
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined) return AUDIT_DEFAULT_LIMIT;
  if (!/^\d{1,3}$/.test(raw)) throw invalid("limit no válido");
  const limit = Number(raw);
  if (limit < 1 || limit > AUDIT_MAX_LIMIT) throw invalid("limit fuera de rango");
  return limit;
}

export function parseAuditQuery(params: Record<string, string | undefined> | null | undefined) {
  const query = params ?? {};
  for (const name of Object.keys(query)) {
    if (!ALLOWED_PARAMS.has(name)) throw invalid("parámetro de consulta no admitido");
  }
  const from = parseBound(query.from, "start");
  const to = parseBound(query.to, "end");
  if (from !== undefined && to !== undefined && from > to)
    throw invalid("rango de fechas invertido");

  const result: AuditQuery = {
    eventTypes: parseTypes(query.type),
    limit: parseLimit(query.limit),
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  };
  return result;
}

export interface ListAuditEventsDeps extends HandlerDeps {
  repository: AuditReadRepository;
  config: AuthConfig;
  /** Reloj en milisegundos (inyectable en pruebas). */
  now?: () => number;
}

export function buildListAuditEventsHandler(deps: ListAuditEventsDeps) {
  return withAuth<AuthEvent>(
    {
      name: "listAuditEvents",
      action: "audit:read",
      config: deps.config,
      now: deps.now,
      createLogger: deps.createLogger,
    },
    async ({ event }: AuthContext<AuthEvent>): Promise<APIGatewayProxyStructuredResultV2> => {
      const query = parseAuditQuery(event.queryStringParameters);
      return jsonResponse(200, await deps.repository.list(query));
    },
  );
}

export const handler = lazyHandler<AuthEvent>(() =>
  buildListAuditEventsHandler({
    repository: createAuditReadRepository(getDocumentClient(), getConfig().tables.audit),
    config: authConfigFromEnv(),
  }),
);
