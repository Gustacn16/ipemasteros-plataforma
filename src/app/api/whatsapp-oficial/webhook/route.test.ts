import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ processarWebhook: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/modulos/whatsapp/oficial/webhook", async (original) => ({
  ...(await original<typeof import("@/modulos/whatsapp/oficial/webhook")>()),
  processarWebhook: m.processarWebhook,
}));

import { ErroWebhook } from "@/modulos/whatsapp/oficial/webhook";
import { POST } from "./route";

const SEGREDO = "seg";
const pedido = (corpo: string) =>
  new Request("http://localhost/api/whatsapp-oficial/webhook", {
    method: "POST",
    headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", SEGREDO).update(corpo).digest("hex") },
    body: corpo,
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WHATSAPP_OFICIAL_APP_SECRET", SEGREDO);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/whatsapp-oficial/webhook", () => {
  it("processado → 200", async () => {
    m.processarWebhook.mockResolvedValue({ status: 200, respostas: 0, modelos: 0, descadastros: 0 });
    expect((await POST(pedido("{}"))).status).toBe(200);
  });

  it("erro no processamento → 500 para a Meta reentregar, com log só do nome do erro", async () => {
    m.processarWebhook.mockRejectedValue(new ErroWebhook(2, new Error("5562991234567 texto secreto")));
    const r = await POST(pedido("{}"));
    expect(r.status).toBe(500);
    const log = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(log).toContain("2 item(ns)");
    expect(log).not.toContain("5562991234567");
    expect(log).not.toContain("secreto");
  });

  it("assinatura errada → 401 sem processar", async () => {
    const r = await POST(new Request("http://localhost/x", { method: "POST", headers: { "x-hub-signature-256": "sha256=00" }, body: "{}" }));
    expect(r.status).toBe(401);
    expect(m.processarWebhook).not.toHaveBeenCalled();
  });
});
