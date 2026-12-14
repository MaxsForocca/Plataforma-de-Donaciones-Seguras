/**
 * HU-08 — Pantalla «Gestionar proyectos» (GESTOR): validación del formulario, alta con el cuerpo
 * mínimo (sin estado, acumulado ni propietario), publicación con PATCH, y errores 403 y 409 del
 * servidor mostrados con mensajes seguros. Usa un fetch simulado; nunca toca la red.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../src/auth/AuthProvider";
import { ManageProjectsPage } from "../src/pages/ManageProjectsPage";
import { fakeAuth, TOKEN } from "./helpers";

const BASE = "https://api.example.com/academic";
const PROJECT_ID = "00000000-0000-4000-8000-0000000000a1";

const project = (overrides: Record<string, unknown> = {}) => ({
  projectId: PROJECT_ID,
  title: "Comedor Santa Rosa",
  description: "Almuerzos para 40 niños.",
  goalAmountCents: 500_000,
  confirmedAmountCents: 0,
  currency: "PEN",
  status: "BORRADOR",
  createdAt: "2026-11-12T10:00:00.000Z",
  updatedAt: "2026-11-12T10:00:00.000Z",
  ...overrides,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const envelope = (code: string) => ({ code, message: "detalle interno", requestId: "r-1" });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("VITE_API_BASE_URL", BASE);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AuthContext.Provider
        value={fakeAuth({
          status: "authenticated",
          groups: ["GESTOR"],
          getAccessToken: () => TOKEN,
        })}
      >
        <MemoryRouter>
          <ManageProjectsPage />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

async function fillForm(title = "Comedor Santa Rosa", goal = "5,000.00") {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Título"), title);
  await user.type(screen.getByLabelText("Descripción"), "Almuerzos para 40 niños.");
  await user.type(screen.getByLabelText(/Meta en soles/), goal);
  return user;
}

describe("validación del formulario (solo UX)", () => {
  it("no envía nada con el formulario vacío y marca los campos", async () => {
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));
    expect(screen.getByText("Escribe el título del proyecto.")).toBeInTheDocument();
    expect(screen.getByText("Escribe la descripción.")).toBeInTheDocument();
    expect(screen.getByText(/Indica una meta válida/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["0", "abc", "12,5", "1e3", "-5", "10.999"])("rechaza la meta %s", async (goal) => {
    renderPage();
    const user = await fillForm("Título válido", goal);
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));
    expect(screen.getByText(/Indica una meta válida/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rechaza HTML en el título", async () => {
    renderPage();
    const user = await fillForm("<script>x</script>");
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));
    expect(screen.getByText("No se admiten los caracteres < ni >.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("alta y publicación", () => {
  it("crea el proyecto enviando solo título, descripción y meta en céntimos, con el Bearer token", async () => {
    fetchMock.mockResolvedValueOnce(json(201, project()));
    renderPage();
    const user = await fillForm();
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/v1/projects`);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["authorization"]).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(init.body as string)).toEqual({
      title: "Comedor Santa Rosa",
      description: "Almuerzos para 40 niños.",
      goalAmountCents: 500_000,
    });

    expect(await screen.findByText("Comedor Santa Rosa", { selector: "td" })).toBeInTheDocument();
    expect(screen.getByText("S/ 5,000.00")).toBeInTheDocument();
    expect(screen.getByText("BORRADOR")).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveValue(""); // el formulario se limpia
  });

  it("publica con PATCH y pasa a PUBLICADO con enlace al catálogo", async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, project()))
      .mockResolvedValueOnce(json(200, project({ status: "PUBLICADO" })));
    renderPage();
    const user = await fillForm();
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));
    await user.click(await screen.findByRole("button", { name: "Publicar Comedor Santa Rosa" }));

    await waitFor(() => expect(screen.getByText("PUBLICADO")).toBeInTheDocument());
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe(`${BASE}/v1/projects/${PROJECT_ID}/publish`);
    expect(init.method).toBe("PATCH");
    expect(screen.getByRole("link", { name: "Ver en el catálogo" })).toHaveAttribute(
      "href",
      `/projects/${PROJECT_ID}`,
    );
  });
});

describe("errores del servidor (mensajes seguros)", () => {
  it("403 al crear: dice que no tiene permiso, sin mostrar el detalle del servidor", async () => {
    fetchMock.mockResolvedValueOnce(json(403, envelope("FORBIDDEN")));
    renderPage();
    const user = await fillForm();
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Tu cuenta no tiene permiso para gestionar proyectos.");
    expect(alert).not.toHaveTextContent("detalle interno");
  });

  it("409 al publicar: avisa que ya estaba publicado", async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, project()))
      .mockResolvedValueOnce(json(409, envelope("CONFLICT")));
    renderPage();
    const user = await fillForm();
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));
    await user.click(await screen.findByRole("button", { name: /Publicar/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Este proyecto ya estaba publicado.",
    );
  });

  it("una respuesta con forma inesperada no se muestra como proyecto", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { projectId: "no-es-uuid" }));
    renderPage();
    const user = await fillForm();
    await user.click(screen.getByRole("button", { name: "Crear proyecto" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
