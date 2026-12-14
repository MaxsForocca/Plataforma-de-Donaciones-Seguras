/**
 * HU-10 — Consulta de auditoría contra DynamoDB Local: contrasta con la base real la semántica que el
 * doble en memoria solo imita (orden por `sk`, `BETWEEN` inclusivo, `Limit` por tipo y combinación de
 * tipos). Los mismos escenarios corren con el doble en `test/unit/audit/list.test.ts`.
 * Se omite automáticamente si no existe `DYNAMODB_LOCAL_ENDPOINT`.
 */
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { beforeAll, describe, expect, it } from "vitest";
import { buildListAuditEventsHandler } from "../../src/audit/handlers/listAuditEvents";
import { createAuditReadRepository } from "../../src/audit/query";
import { buildAuditEvent, type AuditEventType } from "../../src/audit/repository";
import { createLogger } from "../../src/shared/logger";
import { MANAGER_SUB } from "../helpers/fixtures";
import {
  auditorEvent,
  createLocalClients,
  donanteEvent,
  FIXED_NOW_MS,
  hasLocalDynamo,
  isolatedConfig,
  resetTables,
} from "../helpers/setup";

const config = isolatedConfig("auditq");
const authConfig = { clientId: config.cognito.clientId, issuer: config.cognito.issuer };

let counter = 0;
function event(eventType: AuditEventType, iso: string) {
  counter += 1;
  const id = `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
  return buildAuditEvent(
    {
      eventType,
      requestId: `req-${counter}`,
      actorSub: MANAGER_SUB,
      action: eventType.toLowerCase(),
      resourceRef: "00000000-0000-4000-8000-0000000000aa",
      outcome: "SUCCESS",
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
  event("ACCESS_DENIED", "2026-11-11T10:00:00.000Z"),
  event("DONATION_CREATED", "2026-11-11T11:00:00.000Z"),
];

describe.skipIf(!hasLocalDynamo())("DynamoDB Local: consulta de auditoría (HU-10)", () => {
  const { raw, doc } = hasLocalDynamo()
    ? createLocalClients()
    : ({} as ReturnType<typeof createLocalClients>);
  const handler = buildListAuditEventsHandler({
    repository: createAuditReadRepository(doc, config.tables.audit),
    config: authConfig,
    createLogger: (id) => createLogger(id, { sink: () => {} }),
    now: () => FIXED_NOW_MS,
  });

  const call = async (query?: Record<string, string>, make = auditorEvent) => {
    const response = await handler(make({ path: "/v1/audit", query }));
    return {
      status: response.statusCode,
      body: JSON.parse(response.body as string) as { timestamp: string; eventType: string }[],
    };
  };

  beforeAll(async () => {
    await resetTables(raw, config);
    for (const item of EVENTS) {
      await doc.send(new PutCommand({ TableName: config.tables.audit, Item: item }));
    }
  });

  it("devuelve todos los eventos, los más recientes primero", async () => {
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body).toHaveLength(7);
    const times = body.map((item) => item.timestamp);
    expect(times).toEqual([...times].sort().reverse());
  });

  it("filtra por uno o varios tipos", async () => {
    const one = await call({ type: "DONATION_CREATED" });
    expect(one.body).toHaveLength(2);
    const many = await call({ type: "PROJECT_CREATED,ACCESS_DENIED" });
    expect(many.body.map((item) => item.eventType)).toEqual(["ACCESS_DENIED", "PROJECT_CREATED"]);
  });

  it("filtra por día UTC completo y por instante, con extremos inclusivos", async () => {
    expect((await call({ from: "2026-11-10", to: "2026-11-10" })).body).toHaveLength(3);
    expect((await call({ from: "2026-11-11" })).body).toHaveLength(4);
    const range = await call({ from: "2026-11-10T09:05:00Z", to: "2026-11-11T00:00:00.000Z" });
    expect(range.body.map((item) => item.timestamp)).toEqual([
      "2026-11-11T00:00:00.000Z",
      "2026-11-10T23:59:59.999Z",
      "2026-11-10T09:05:00.000Z",
    ]);
  });

  it("aplica el límite sobre los más recientes", async () => {
    const { body } = await call({ limit: "2" });
    expect(body.map((item) => item.timestamp)).toEqual([
      "2026-11-11T11:00:00.000Z",
      "2026-11-11T10:00:00.000Z",
    ]);
  });

  it("un DONANTE recibe 403 y un filtro inválido recibe 400", async () => {
    expect((await call(undefined, donanteEvent)).status).toBe(403);
    expect((await call({ type: "NO_EXISTE" })).status).toBe(400);
  });
});
