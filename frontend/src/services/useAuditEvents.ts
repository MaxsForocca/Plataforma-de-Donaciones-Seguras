/**
 * Hook del AUDITOR para consultar eventos de auditoría (HU-10): `GET /v1/audit` con filtros por tipo
 * y fecha. Ruta protegida: envía el access token; el backend decide (solo AUDITOR con MFA).
 * Valida la respuesta con `auditEventSchema`.
 */
import { auditEventSchema, type AuditEvent, type AuditEventType } from "@donaciones/shared";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { ApiError } from "./apiClient";
import { useApiClient } from "./useApiClient";

export interface AuditFilters {
  /** Vacío = todos los tipos. */
  types: readonly AuditEventType[];
  /** `YYYY-MM-DD` (UTC) o vacío. */
  from: string;
  to: string;
  limit: number;
}

export const DEFAULT_AUDIT_FILTERS: AuditFilters = { types: [], from: "", to: "", limit: 50 };

const auditListSchema = z.array(auditEventSchema);

export function buildAuditPath(filters: AuditFilters): string {
  const params = new URLSearchParams();
  if (filters.types.length > 0) params.set("type", filters.types.join(","));
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  params.set("limit", String(filters.limit));
  return `/v1/audit?${params.toString()}`;
}

export function useAuditEvents(filters: AuditFilters) {
  const api = useApiClient();
  return useQuery<AuditEvent[], Error>({
    queryKey: ["audit", filters],
    retry: false,
    queryFn: async ({ signal }) => {
      const payload = await api.get<unknown>(buildAuditPath(filters), { auth: true, signal });
      const parsed = auditListSchema.safeParse(payload);
      if (!parsed.success) {
        throw new ApiError(502, "INVALID_RESPONSE", "La respuesta del servidor no es válida.");
      }
      return parsed.data;
    },
  });
}
