import { describe, expect, it } from "vitest";

import { VolundOS } from "../src/client";
import { VolundForbiddenError, VolundNotFoundError } from "../src/errors";

/**
 * `volund.questions` — a resposta ao card que o agente abriu.
 *
 * Diferente de `approvals`, aqui não há run a retomar: a tool do outro lado está
 * BLOQUEADA em poll, e a resposta gravada a solta em ~2s. Estes testes cobrem o
 * que o SDK controla — o endpoint, o corpo e o roteamento de erro.
 */

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface Call {
  url: string;
  init: RequestInit;
}

function mockFetch(handler: () => Response) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: typeof input === "string" ? input : input.toString(), init: init ?? {} });
    return handler();
  }) as typeof fetch;
  return { fetch: fn, calls };
}

const OK = { question: { id: "q_1", status: "answered" } };

describe("questions.answer / skip", () => {
  it("answer → POST com requestId e answers", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, OK));
    const volund = new VolundOS({ apiKey: "k", baseUrl: "https://api.test", fetch });

    const res = await volund.questions.answer("q_1", { "Qual sprint?": "Sprint 4" });

    expect(calls).toHaveLength(1);
    const c = calls[0]!;
    expect(c.url).toBe("https://api.test/api/v1/questions/answer");
    expect(c.init.method).toBe("POST");
    const h = c.init.headers as Record<string, string>;
    expect(h["authorization"] ?? h["Authorization"]).toBe("Bearer k");
    expect(JSON.parse(c.init.body as string)).toEqual({
      requestId: "q_1",
      answers: { "Qual sprint?": "Sprint 4" },
    });
    expect(res).toEqual(OK);
  });

  it("skip → manda skipped, e NÃO manda answers", async () => {
    const { fetch, calls } = mockFetch(() =>
      jsonResponse(200, { question: { id: "q_1", status: "skipped" } }),
    );
    const volund = new VolundOS({ apiKey: "k", baseUrl: "https://api.test", fetch });

    await volund.questions.skip("q_1");

    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body).toEqual({ requestId: "q_1", skipped: true });
    expect(body).not.toHaveProperty("answers");
  });

  it("o id vai percent-encoded na URL? não — ele é corpo, não caminho", async () => {
    const { fetch, calls } = mockFetch(() => jsonResponse(200, OK));
    const volund = new VolundOS({ apiKey: "k", baseUrl: "https://api.test", fetch });

    await volund.questions.answer("id/com/barra", { a: "b" });

    // O path é fixo: um id estranho não pode escapar para o caminho da URL.
    expect(calls[0]!.url).toBe("https://api.test/api/v1/questions/answer");
    expect(JSON.parse(calls[0]!.init.body as string).requestId).toBe("id/com/barra");
  });

  it("404 vira VolundNotFoundError", async () => {
    const { fetch } = mockFetch(() => jsonResponse(404, { error: "question_not_found" }));
    const volund = new VolundOS({ apiKey: "k", baseUrl: "https://api.test", fetch });
    await expect(volund.questions.answer("sumiu", { a: "b" })).rejects.toBeInstanceOf(
      VolundNotFoundError,
    );
  });

  it("403 vira VolundForbiddenError", async () => {
    const { fetch } = mockFetch(() => jsonResponse(403, { error: "forbidden" }));
    const volund = new VolundOS({ apiKey: "k", baseUrl: "https://api.test", fetch });
    await expect(volund.questions.skip("q_1")).rejects.toBeInstanceOf(VolundForbiddenError);
  });

  it("409 (já respondida) chega como erro, não como sucesso silencioso", async () => {
    const { fetch } = mockFetch(() =>
      jsonResponse(409, { error: "already_answered", message: "Esta pergunta já foi respondida." }),
    );
    const volund = new VolundOS({ apiKey: "k", baseUrl: "https://api.test", fetch });
    await expect(volund.questions.answer("q_1", { a: "b" })).rejects.toThrow();
  });
});
