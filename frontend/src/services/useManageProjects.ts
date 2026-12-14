/**
 * Hooks del GESTOR para crear y publicar proyectos (HU-08). Son rutas protegidas: se envía el access
 * token y la decisión de autorización es siempre del backend (la SPA solo muestra el resultado).
 * El cuerpo de alta lleva únicamente `title`, `description` y `goalAmountCents`: el estado, el
 * acumulado, el id y el propietario los fija el servidor.
 */
import {
  projectSchema,
  type Project,
  type ProjectCreateRequest,
  uuidSchema,
} from "@donaciones/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./apiClient";
import { useApiClient } from "./useApiClient";

function parseProject(payload: unknown): Project {
  const parsed = projectSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(502, "INVALID_RESPONSE", "La respuesta del servidor no es válida.");
  }
  return parsed.data;
}

export function useCreateProject() {
  const api = useApiClient();
  return useMutation<Project, Error, ProjectCreateRequest>({
    mutationFn: async (input) =>
      parseProject(await api.post<unknown>("/v1/projects", input, { auth: true })),
  });
}

export function usePublishProject() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  return useMutation<Project, Error, string>({
    mutationFn: async (projectId) => {
      if (!uuidSchema.safeParse(projectId).success) {
        throw new ApiError(404, "NOT_FOUND", "Proyecto no encontrado.");
      }
      return parseProject(
        await api.patch<unknown>(`/v1/projects/${projectId}/publish`, undefined, { auth: true }),
      );
    },
    // El catálogo público cambia al publicar: se vuelve a consultar.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });
}

/** Mensaje seguro para el usuario según el estado HTTP (nunca detalles internos). */
export function manageErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Tu sesión no es válida. Inicia sesión nuevamente.";
    if (error.status === 403) return "Tu cuenta no tiene permiso para gestionar proyectos.";
    if (error.status === 409) return "Este proyecto ya estaba publicado.";
    if (error.status === 404) return "No se encontró el proyecto.";
    if (error.status === 400) return "Revisa los datos del proyecto e inténtalo nuevamente.";
  }
  return "No se pudo completar la operación. Inténtalo nuevamente.";
}
