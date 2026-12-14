/**
 * HU-10 — Consulta de auditoría, `GET /v1/audit` (CA-10.1):
 * - Solo AUDITOR con el scope `api/audit.read`; DONANTE y GESTOR reciben 403 (y la autorización va
 *   antes de validar los filtros); sin token o con ID token, 401.
 * - Filtros por tipo y fecha (inclusivos), límite y orden descendente; entradas inválidas → 400.
 * - La respuesta cumple `auditEventSchema` y no expone la clave `sk`, el `sub` ni secretos.
 * - Solo se usa `Query` por clave (nunca `Scan`).
 */
import { auditEventSchema } from "@donaciones/shared";
import { describe, expect, it } from "vitest";
import { buildListAuditEventsHandler } from "../../../src/audit/handlers/listAuditEvents";
import { createAuditReadRepository } from "../../../src/audit/query";
import { buildAuditEvent, type AuditEventType } from "../../../src/audit/repository";
import { createLogger } from "../../../src/shared/logger";
import { createFakeTables } from "../../helpers/fakeTables";
import { DONOR_A_SUB, MANAGER_SUB } from "../../helpers/fixtures";
import {
  auditorEvent,
  donanteEvent,
  FIXED_NOW_MS,
  gestorEvent,
  testConfig,
} from "../../helpers/setup";

const config = testConfig();
const authConfig = { clientId: config.cognito.clientId, issuer: config.cognito.issuer };

let counter = 0;
function event(eventType: AuditEventType, iso: string, outcome: "SUCCESS" | "DENIED" = "SUCCESS") {
  counter += 1;
  const id = `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
  return buildAuditEvent(
    {
      eventType,
      requestId: `req-${counter}`,
      actorSub: MANAGER_SUB,
      action: eventType.toLowerCase(),
      resourceRef: "00000000-0000-4000-8000-0000000000aa",
      outcome,
      metadata: { amountCents: 2500, token: "no-debe-aparecer" },
    },
    { now: () => new Date(iso), newId: () => id },
  );
}

const EVENTS = [
  event("PROJECT_CREATED", "2026-11-10T09:00:00.000Z"),
  event("PROJECT_PUBLISHED", "2026-11-10T09:05:00.000Z"),
  event("DONATION_CREATED", "2026-11-10T23:59:59.999Z"),
  event("DONATION_CONFIRMED", "2026-11-11T00:00:00.000Z"),
  event("DONATION_REJECTED", "2026-11-11T08:30:00.000Z"),
  event("ACCESS_DENIED", "2026-11-11T10:00:00.000Z", "DENIED"),
  event("DONATION_CREATED", "2026-11-11T11:00:00.000Z"),
];

function setup() {
  const fake = createFakeTables(config, { audit: EVENTS });
  const lines: string[] = [];
  const handler = buildListAuditEventsHandler({
    repository: createAuditReadRepository(fake.client, config.tables.audit),
    config: authConfig,
    createLogger: (id) => createLogger(id, { sink: (line) => lines.push(line) }),
    now: () => FIXED_NOW_MS,
  });
  const call = async (query?: Record<string, string>, make = auditorEvent) => {
    const response = await handler(make({ path: "/v1/audit", query }));
    const body = response.body ? (JSON.parse(response.body) as unknown) : undefined;
    return { status: response.statusCode, body };
  };
  return { fake, call, lines };
}

describe("autorización (RBAC en el servidor)", () => {
  it("DONANTE y GESTOR reciben 403", async () => {
    const { call } = setup();
    expect((await call(undefined, donanteEvent)).status).toBe(403);
    expect((await call(undefined, gestorEvent)).status).toBe(403);
  });

  it("un AUDITOR sin el scope api/audit.read recibe 403", async () => {
    const { call } = setup();
    expect((await call(undefined, (o) => auditorEvent({ ...o, scopes: [] }))).status).toBe(403);
  });

  it("la autorización va antes de validar los filtros", async () => {
    const { call } = setup();
    expect((await call({ type: "NO_EXISTE", limit: "x" }, donanteEvent)).status).toBe(403);
  });

  it("sin token o con un ID token responde 401", async () => {
    const { call } = setup();
    expect((await call(undefined, (o) => auditorEvent({ ...o, authorizer: false }))).status).toBe(
      401,
    );
    expect((await call(undefined, (o) => auditorEvent({ ...o, tokenUse: "id" }))).status).toBe(401);
  });

  it("un DONANTE no obtiene eventos aunque pida un tipo concreto", async () => {
    const { call, fake } = setup();
    const result = await call({ type: "DONATION_CREATED" }, donanteEvent);
    expect(result.status).toBe(403);
    expect(fake.client.calls.filter((c) => c.name === "QueryCommand")).toHaveLength(0);
  });
});

describe("consulta del AUDITOR", () => {
  it("devuelve todos los eventos, los más recientes primero", async () => {
    const { call } = setup();
    const { status, body } = await call();
    expect(status).toBe(200);
    const items = body as { timestamp: string }[];
    expect(items).toHaveLength(7);
    const times = items.map((item) => item.timestamp);
    expect(times).toEqual([...times].sort().reverse());
    expect(times[0]).toBe("2026-11-11T11:00:00.000Z");
  });

  it("cada evento cumple auditEventSchema y no expone sk, sub ni secretos", async () => {
    const { call } = setup();
    const { body } = await call();
    for (const item of body as unknown[]) {
      expect(auditEventSchema.safeParse(item).success).toBe(true);
      expect(item).not.toHaveProperty("sk");
    }
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(MANAGER_SUB);
    expect(raw).not.toContain(DONOR_A_SUB);
    expect(raw).not.toContain("no-debe-aparecer");
    expect(raw).toContain("actor:");
  });

  it("filtra por un tipo y por varios tipos (sin duplicados)", async () => {
    const { call } = setup();
    const one = (await call({ type: "DONATION_CREATED" })).body as { eventType: string }[];
    expect(one).toHaveLength(2);
    expect(new Set(one.map((item) => item.eventType))).toEqual(new Set(["DONATION_CREATED"]));

    const many = (await call({ type: "PROJECT_CREATED, ACCESS_DENIED,PROJECT_CREATED" })).body as {
      eventType: string;
    }[];
    expect(many.map((item) => item.eventType)).toEqual(["ACCESS_DENIED", "PROJECT_CREATED"]);
  });

  it("filtra por fecha: un día UTC completo, inclusivo en ambos extremos", async () => {
    const { call } = setup();
    const day = (await call({ from: "2026-11-10", to: "2026-11-10" })).body as unknown[];
    expect(day).toHaveLength(3); // incluye 23:59:59.999
    const next = (await call({ from: "2026-11-11" })).body as unknown[];
    expect(next).toHaveLength(4); // incluye 00:00:00.000
    const upTo = (await call({ to: "2026-11-10" })).body as unknown[];
    expect(upTo).toHaveLength(3);
  });

  it("filtra por instante ISO y combina tipo y fecha", async () => {
    const { call } = setup();
    const range = (await call({ from: "2026-11-10T09:05:00Z", to: "2026-11-11T00:00:00.000Z" }))
      .body as { timestamp: string }[];
    expect(range.map((item) => item.timestamp)).toEqual([
      "2026-11-11T00:00:00.000Z",
      "2026-11-10T23:59:59.999Z",
      "2026-11-10T09:05:00.000Z",
    ]);

    const combined = (
      await call({ type: "DONATION_CREATED", from: "2026-11-11", to: "2026-11-11" })
    ).body as unknown[];
    expect(combined).toHaveLength(1);
  });

  it("aplica el límite sobre los más recientes y responde [] si no hay coincidencias", async () => {
    const { call } = setup();
    const limited = (await call({ limit: "2" })).body as { timestamp: string }[];
    expect(limited.map((item) => item.timestamp)).toEqual([
      "2026-11-11T11:00:00.000Z",
      "2026-11-11T10:00:00.000Z",
    ]);
    const none = await call({ from: "2027-01-01" });
    expect(none.status).toBe(200);
    expect(none.body).toEqual([]);
  });

  it("solo usa Query por clave, en orden descendente y con límite (nunca Scan)", async () => {
    const { call, fake } = setup();
    await call({ type: "DONATION_CREATED,ACCESS_DENIED", limit: "10" });
    const calls = fake.client.calls;
    expect(calls.every((c) => c.name === "QueryCommand")).toBe(true);
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c.input.ScanIndexForward).toBe(false);
      expect(c.input.Limit).toBe(10);
      expect(c.input.KeyConditionExpression).toContain("eventType = :t");
    }
  });
});

describe("validación de la consulta (400 uniforme)", () => {
  it.each([
    ["tipo desconocido", { type: "NO_EXISTE" }],
    ["tipo vacío", { type: "" }],
    ["tipo con coma final", { type: "PROJECT_CREATED," }],
    ["fecha inválida", { from: "ayer" }],
    ["fecha inexistente", { from: "2026-02-31" }],
    ["instante con desfase", { to: "2026-11-11T10:00:00+05:00" }],
    ["rango invertido", { from: "2026-11-11", to: "2026-11-10" }],
    ["limit cero", { limit: "0" }],
    ["limit excesivo", { limit: "101" }],
    ["limit decimal", { limit: "1.5" }],
    ["limit negativo", { limit: "-1" }],
    ["limit no numérico", { limit: "abc" }],
    ["parámetro no admitido", { cursor: "x" }],
    ["intento de inyección de actor", { actorRef: "actor:abc" }],
  ])("%s", async (_name, query) => {
    const { call, fake } = setup();
    const { status, body } = await call(query);
    expect(status).toBe(400);
    expect(body).toMatchObject({ code: "INVALID_REQUEST" });
    expect(fake.client.calls).toHaveLength(0); // ni siquiera llega a la base de datos
  });
});
