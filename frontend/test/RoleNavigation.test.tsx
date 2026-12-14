/**
 * Navegación por grupo (solo UX; HU-08, HU-10): cada rol ve los enlaces de sus pantallas. Ocultar un
 * enlace NO es autorización: el backend responde 403 a quien no tenga el grupo (ver las pruebas de
 * RBAC del backend). Un usuario sin grupos conocidos conserva el comportamiento anterior.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../src/App";
import { AuthContext } from "../src/auth/AuthProvider";
import { fakeAuth, TOKEN } from "./helpers";

beforeEach(() => {
  vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com/academic");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]", { status: 200 })),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function renderAs(groups: string[], status: "authenticated" | "unauthenticated" = "authenticated") {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AuthContext.Provider value={fakeAuth({ status, groups, getAccessToken: () => TOKEN })}>
        <MemoryRouter initialEntries={["/"]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

const link = (name: string) => screen.queryByRole("link", { name });

describe("enlaces por grupo", () => {
  it("DONANTE ve «Mis donaciones» y no las pantallas de gestión ni auditoría", () => {
    renderAs(["DONANTE"]);
    expect(link("Mis donaciones")).toBeInTheDocument();
    expect(link("Gestionar proyectos")).not.toBeInTheDocument();
    expect(link("Auditoría")).not.toBeInTheDocument();
  });

  it("GESTOR ve «Gestionar proyectos» y no «Mis donaciones» ni «Auditoría»", () => {
    renderAs(["GESTOR"]);
    expect(link("Gestionar proyectos")).toHaveAttribute("href", "/manage/projects");
    expect(link("Mis donaciones")).not.toBeInTheDocument();
    expect(link("Auditoría")).not.toBeInTheDocument();
  });

  it("AUDITOR ve «Auditoría» y no «Mis donaciones» ni «Gestionar proyectos»", () => {
    renderAs(["AUDITOR"]);
    expect(link("Auditoría")).toHaveAttribute("href", "/audit");
    expect(link("Mis donaciones")).not.toBeInTheDocument();
    expect(link("Gestionar proyectos")).not.toBeInTheDocument();
  });

  it("sin sesión no aparece ninguno de los tres", () => {
    renderAs([], "unauthenticated");
    expect(link("Mis donaciones")).not.toBeInTheDocument();
    expect(link("Gestionar proyectos")).not.toBeInTheDocument();
    expect(link("Auditoría")).not.toBeInTheDocument();
  });
});
