/**
 * HU-10 — Pantalla «Auditoría» (AUDITOR): carga, filtros por tipo y fecha (enviados como query), tabla
 * con el actor seudonimizado, estado vacío y errores 403/500. Usa un fetch simulado.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../src/auth/AuthProvider";
import { AuditPage, formatUtc } from "../src/pages/AuditPage";
import { buildAuditPath, DEFAULT_AUDIT_FILTERS } from "../src/services/useAuditEvents";
import { fakeAuth, TOKEN } from "./helpers";

const BASE = "https://api.example.com/academic";

const auditEvent = (overrides: Record<string, unknown> = {}) => ({
  eventId: "00000000-0000-4000-8000-000000000001",
  timestamp: "2026-11-11T12:00:00.000Z",
  eventType: "PROJECT_PUBLISHED",
  requestId: "req-abc",
  actorRef: "actor:0123456789abcdef",
  action: "project_published",
  resourceRef: "00000000-0000-4000-8000-0000000000a1",
  outcome: "SUCCESS",
  ...overrides,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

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
          groups: ["AUDITOR"],
          getAccessToken: () => TOKEN,
        })}
      >
        <AuditPage />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe("consulta inicial", () => {
  it("pide /v1/audit con el Bearer token y el límite por defecto", async () => {
    fetchMock.mockResolvedValue(json(200, [auditEvent()]));
    renderPage();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/v1/audit?limit=50`);
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>)["authorization"]).toBe(`Bearer ${TOKEN}`);
  });

  it("muestra estado de carga y luego la tabla con fecha UTC y actor seudonimizado", async () => {
    fetchMock.mockResolvedValue(
      json(200, [
        auditEvent(),
        auditEvent({
          eventId: "00000000-0000-4000-8000-000000000002",
          eventType: "ACCESS_DENIED",
          outcome: "DENIED",
        }),
      ]),
    );
    renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Cargando eventos…");

    const table = await screen.findByRole("table", { name: "Eventos de auditoría" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getAllByText("2026-11-11 12:00:00 UTC")).toHaveLength(2);
    expect(within(table).getAllByText("actor:0123456789abcdef")).toHaveLength(2);
    expect(within(table).getByText("Acceso denegado")).toBeInTheDocument();
    expect(within(table).getByText("DENIED")).toBeInTheDocument();
  });

  it("estado vacío cuando no hay eventos", async () => {
    fetchMock.mockResolvedValue(json(200, []));
    renderPage();
    expect(
      await screen.findByText("No hay eventos que coincidan con los filtros."),
    ).toBeInTheDocument();
  });
});

describe("filtros", () => {
  it("envía tipo, fechas y límite elegidos al pulsar Consultar", async () => {
    fetchMock.mockResolvedValue(json(200, []));
    renderPage();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "Proyecto creado" }));
    await user.click(screen.getByRole("checkbox", { name: "Acceso denegado" }));
    await user.type(screen.getByLabelText("Desde (UTC)"), "2026-11-01");
    await user.type(screen.getByLabelText("Hasta (UTC)"), "2026-11-12");
    await user.selectOptions(screen.getByLabelText("Máximo de eventos"), "100");
    await user.click(screen.getByRole("button", { name: "Consultar" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [url] = fetchMock.mock.calls[1] as [string];
    const query = new URL(url).searchParams;
    expect(query.get("type")).toBe("PROJECT_CREATED,ACCESS_DENIED");
    expect(query.get("from")).toBe("2026-11-01");
    expect(query.get("to")).toBe("2026-11-12");
    expect(query.get("limit")).toBe("100");
  });

  it("no consulta con un rango invertido y avisa", async () => {
    fetchMock.mockResolvedValue(json(200, []));
    renderPage();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Desde (UTC)"), "2026-11-12");
    await user.type(screen.getByLabelText("Hasta (UTC)"), "2026-11-01");
    expect(screen.getByRole("button", { name: "Consultar" })).toBeDisabled();
    expect(
      screen.getByText("La fecha inicial no puede ser posterior a la final."),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("Limpiar filtros vuelve a la consulta por defecto", async () => {
    fetchMock.mockResolvedValue(json(200, []));
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: "Proyecto creado" }));
    await user.click(screen.getByRole("button", { name: "Consultar" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(screen.getByRole("checkbox", { name: "Proyecto creado" })).not.toBeChecked();
    expect(buildAuditPath(DEFAULT_AUDIT_FILTERS)).toBe("/v1/audit?limit=50");
  });
});

describe("errores", () => {
  it("403: mensaje claro, sin botón de reintentar ni detalle del servidor", async () => {
    fetchMock.mockResolvedValue(
      json(403, { code: "FORBIDDEN", message: "detalle interno", requestId: "r-9" }),
    );
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Solo los auditores pueden consultar esta sección.");
    expect(alert).not.toHaveTextContent("detalle interno");
    expect(within(alert).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("500: ofrece reintentar", async () => {
    fetchMock.mockResolvedValueOnce(
      json(500, { code: "INTERNAL_ERROR", message: "x", requestId: "r-1" }),
    );
    fetchMock.mockResolvedValueOnce(json(200, [auditEvent()]));
    renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("una respuesta con forma inesperada se trata como error", async () => {
    fetchMock.mockResolvedValue(json(200, [{ eventId: 1 }]));
    renderPage();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("formatUtc", () => {
  it("no convierte a hora local", () => {
    expect(formatUtc("2026-11-12T03:04:05.678Z")).toBe("2026-11-12 03:04:05 UTC");
  });
});
