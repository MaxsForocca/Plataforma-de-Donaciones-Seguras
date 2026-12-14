/**
 * Gestión de proyectos para el GESTOR (HU-08; CA-08.1, CA-08.2): crear un proyecto en BORRADOR y
 * publicarlo. La pantalla es solo UX: la autorización (rol GESTOR) la decide el backend y un usuario
 * sin permiso recibe 403, que aquí se muestra como mensaje. Importes en soles con aritmética de
 * texto/BigInt (`parsePenToCents`), nunca con decimales de punto flotante.
 *
 * El backend no ofrece listado de borradores, por lo que la lista muestra los proyectos creados en
 * esta sesión del navegador; se pierde al recargar la página.
 */
import {
  DESCRIPTION_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  type Project,
  type ProjectStatus,
} from "@donaciones/shared";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { formatPen, parsePenToCents } from "../services/money";
import {
  manageErrorMessage,
  useCreateProject,
  usePublishProject,
} from "../services/useManageProjects";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
const field = `mt-1 w-full rounded border border-slate-400 px-3 py-2 ${focusRing}`;

interface FormErrors {
  title?: string;
  description?: string;
  goal?: string;
}

function validate(title: string, description: string, goal: string) {
  const errors: FormErrors = {};
  const cleanTitle = title.trim();
  const cleanDescription = description.trim();
  if (cleanTitle.length === 0) errors.title = "Escribe el título del proyecto.";
  else if (cleanTitle.length > TITLE_MAX_LENGTH)
    errors.title = `El título admite hasta ${TITLE_MAX_LENGTH} caracteres.`;
  else if (/[<>]/.test(cleanTitle)) errors.title = "No se admiten los caracteres < ni >.";

  if (cleanDescription.length === 0) errors.description = "Escribe la descripción.";
  else if (cleanDescription.length > DESCRIPTION_MAX_LENGTH)
    errors.description = `La descripción admite hasta ${DESCRIPTION_MAX_LENGTH} caracteres.`;
  else if (/[<>]/.test(cleanDescription))
    errors.description = "No se admiten los caracteres < ni >.";

  const cents = parsePenToCents(goal);
  if (cents === null || cents <= 0)
    errors.goal = "Indica una meta válida en soles, p. ej. 5000.00.";

  return { errors, cleanTitle, cleanDescription, cents };
}

const STATUS_STYLE: Record<ProjectStatus, string> = {
  BORRADOR: "bg-amber-100 text-amber-800",
  PUBLICADO: "bg-green-100 text-green-800",
};

export function ManageProjectsPage() {
  const create = useCreateProject();
  const publish = usePublishProject();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [goal, setGoal] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [projects, setProjects] = useState<Project[]>([]);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return; // evita el doble envío
    const result = validate(title, description, goal);
    setErrors(result.errors);
    if (Object.keys(result.errors).length > 0 || result.cents === null) return;

    create.mutate(
      {
        title: result.cleanTitle,
        description: result.cleanDescription,
        goalAmountCents: result.cents,
      },
      {
        onSuccess: (project) => {
          setProjects((current) => [project, ...current]);
          setTitle("");
          setDescription("");
          setGoal("");
        },
      },
    );
  }

  function onPublish(projectId: string) {
    if (publishingId) return;
    setPublishError(null);
    setPublishingId(projectId);
    publish.mutate(projectId, {
      onSuccess: (published) =>
        setProjects((current) =>
          current.map((item) => (item.projectId === published.projectId ? published : item)),
        ),
      onError: (error) => setPublishError(manageErrorMessage(error)),
      onSettled: () => setPublishingId(null),
    });
  }

  return (
    <section aria-labelledby="titulo-gestion">
      <h1 id="titulo-gestion" className="text-2xl font-semibold">
        Gestionar proyectos
      </h1>
      <p className="mt-1 text-slate-700">
        Crea un proyecto en borrador y publícalo para que aparezca en el catálogo. Solo las cuentas
        del grupo GESTOR tienen permiso; el servidor lo verifica en cada solicitud.
      </p>

      <form onSubmit={onSubmit} noValidate className="mt-6 max-w-xl space-y-4">
        <div>
          <label htmlFor="titulo" className="block font-medium">
            Título
          </label>
          <input
            id="titulo"
            type="text"
            value={title}
            maxLength={TITLE_MAX_LENGTH}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? "error-titulo" : undefined}
            className={field}
          />
          {errors.title && (
            <p id="error-titulo" role="alert" className="mt-1 text-sm text-red-800">
              {errors.title}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="descripcion" className="block font-medium">
            Descripción
          </label>
          <textarea
            id="descripcion"
            rows={4}
            value={description}
            maxLength={DESCRIPTION_MAX_LENGTH}
            onChange={(e) => setDescription(e.target.value)}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? "error-descripcion" : undefined}
            className={field}
          />
          {errors.description && (
            <p id="error-descripcion" role="alert" className="mt-1 text-sm text-red-800">
              {errors.description}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="meta" className="block font-medium">
            Meta en soles (S/)
          </label>
          <input
            id="meta"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            aria-invalid={errors.goal ? true : undefined}
            aria-describedby={errors.goal ? "error-meta" : undefined}
            className={`${field} max-w-xs`}
          />
          {errors.goal && (
            <p id="error-meta" role="alert" className="mt-1 text-sm text-red-800">
              {errors.goal}
            </p>
          )}
        </div>

        {create.isError && (
          <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-red-900">
            {manageErrorMessage(create.error)}
          </p>
        )}

        <button
          type="submit"
          disabled={create.isPending}
          className={`rounded bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 disabled:opacity-60 ${focusRing}`}
        >
          {create.isPending ? "Creando…" : "Crear proyecto"}
        </button>
      </form>

      <h2 className="mt-10 text-xl font-semibold">Proyectos creados en esta sesión</h2>
      {publishError && (
        <p role="alert" className="mt-3 rounded border border-red-300 bg-red-50 p-3 text-red-900">
          {publishError}
        </p>
      )}
      {projects.length === 0 ? (
        <p className="mt-2 text-slate-700">
          Aún no has creado proyectos en esta sesión. El servidor no lista borradores: si recargas
          la página, esta lista se reinicia.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse border border-slate-200 text-left text-sm text-slate-800">
            <caption className="sr-only">Proyectos creados en esta sesión</caption>
            <thead className="border-b border-slate-200 bg-slate-100 text-slate-900">
              <tr>
                <th scope="col" className="p-3">
                  Título
                </th>
                <th scope="col" className="p-3 text-right">
                  Meta
                </th>
                <th scope="col" className="p-3">
                  Estado
                </th>
                <th scope="col" className="p-3 text-center">
                  Acción
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {projects.map((project) => (
                <tr key={project.projectId}>
                  <td className="p-3">{project.title}</td>
                  <td className="whitespace-nowrap p-3 text-right font-medium">
                    {formatPen(project.goalAmountCents)}
                  </td>
                  <td className="p-3">
                    <span
                      className={`inline-block rounded px-2 py-1 text-xs font-medium ${STATUS_STYLE[project.status]}`}
                    >
                      {project.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap p-3 text-center">
                    {project.status === "BORRADOR" ? (
                      <button
                        type="button"
                        onClick={() => onPublish(project.projectId)}
                        disabled={publishingId !== null}
                        aria-label={`Publicar ${project.title}`}
                        className={`rounded bg-green-700 px-3 py-1 text-xs font-medium text-white hover:bg-green-800 disabled:opacity-60 ${focusRing}`}
                      >
                        {publishingId === project.projectId ? "Publicando…" : "Publicar"}
                      </button>
                    ) : (
                      <Link
                        to={`/projects/${project.projectId}`}
                        className={`text-blue-900 underline ${focusRing}`}
                      >
                        Ver en el catálogo
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
