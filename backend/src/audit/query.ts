/**
 * Consulta de eventos de auditoría (HU-10, CA-10.1). Solo lectura: se consulta la clave de la tabla
 * (`eventType` + `sk = <timestamp>#<eventId>`), una vez por tipo, y se combinan los resultados.
 * No se usa `Scan`: el costo y la latencia dependen del número de tipos pedidos, no del tamaño de la
 * tabla. Los eventos ya se persisten sin secretos (actor seudonimizado y metadatos filtrados), y
 * aquí además se devuelve una vista explícita sin la clave interna `sk`.
 */
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { DocClient } from "../shared/dynamodb";
import type { AuditEventItem, AuditEventType } from "./repository";

export const AUDIT_DEFAULT_LIMIT = 50;
export const AUDIT_MAX_LIMIT = 100;

export interface AuditQuery {
  /** Tipos a consultar (al menos uno). */
  eventTypes: readonly AuditEventType[];
  /** Límite inferior inclusivo, ISO-8601 UTC con milisegundos (`toISOString()`). */
  from?: string;
  /** Límite superior inclusivo, ISO-8601 UTC con milisegundos. */
  to?: string;
  /** 1..AUDIT_MAX_LIMIT: máximo de eventos devueltos (los más recientes). */
  limit: number;
}

export interface AuditEventView {
  eventId: string;
  timestamp: string;
  eventType: AuditEventType;
  requestId: string;
  actorRef: string;
  action: string;
  resourceRef: string;
  outcome: AuditEventItem["outcome"];
  metadata?: AuditEventItem["metadata"];
}

export function toAuditEventView(item: AuditEventItem): AuditEventView {
  return {
    eventId: item.eventId,
    timestamp: item.timestamp,
    eventType: item.eventType,
    requestId: item.requestId,
    actorRef: item.actorRef,
    action: item.action,
    resourceRef: item.resourceRef,
    outcome: item.outcome,
    ...(item.metadata ? { metadata: item.metadata } : {}),
  };
}

export interface AuditReadRepository {
  list(query: AuditQuery): Promise<AuditEventView[]>;
}

/** `~` (0x7E) es mayor que cualquier carácter de un UUID: incluye todos los eventos de ese instante. */
const UPPER_SUFFIX = "#~";

export function createAuditReadRepository(
  client: DocClient,
  tableName: string,
): AuditReadRepository {
  async function queryType(eventType: AuditEventType, query: AuditQuery) {
    const values: Record<string, unknown> = { ":t": eventType };
    let condition = "eventType = :t";
    if (query.from !== undefined && query.to !== undefined) {
      condition += " AND sk BETWEEN :from AND :to";
      values[":from"] = query.from;
      values[":to"] = `${query.to}${UPPER_SUFFIX}`;
    } else if (query.from !== undefined) {
      condition += " AND sk >= :from";
      values[":from"] = query.from;
    } else if (query.to !== undefined) {
      condition += " AND sk <= :to";
      values[":to"] = `${query.to}${UPPER_SUFFIX}`;
    }
    const output = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: condition,
        ExpressionAttributeValues: values,
        ScanIndexForward: false, // más recientes primero
        Limit: query.limit,
      }),
    );
    return (output.Items ?? []) as AuditEventItem[];
  }

  return {
    async list(query) {
      const perType = await Promise.all(query.eventTypes.map((type) => queryType(type, query)));
      return perType
        .flat()
        .sort((a, b) => (a.sk < b.sk ? 1 : a.sk > b.sk ? -1 : 0))
        .slice(0, query.limit)
        .map(toAuditEventView);
    },
  };
}
