/**
 * `volund.questions` — responder o card de pergunta do agente por código.
 *
 * Quando o agente abre um card, o stream emite `question_asked{request_id,
 * questions}` e a tool do outro lado fica BLOQUEADA fazendo poll. Responda aqui
 * e o **mesmo turno** segue — não há run a retomar.
 *
 *   for await (const ev of run.stream()) {
 *     if (ev.type === "question_asked") {
 *       // desenhe o card com ev.questions e colete a escolha
 *       await volund.questions.answer(ev.request_id, { "Qual sprint?": "Sprint 4" });
 *     }
 *   }
 *
 * Note a diferença para `approvals`: lá o evento é `awaiting_input`, que ENCERRA
 * o stream; aqui o stream continua, e é por isso que dá para responder sem
 * abandonar o `for await`.
 *
 * Sem resposta, a tool desiste em ~10 minutos e o agente encerra o turno
 * dizendo que aguarda — o card continua respondível depois disso.
 *
 * Espelha `POST /api/v1/questions/answer`.
 */

import { postJson, type HttpConfig } from "./http";

/** Mapa pergunta → opção escolhida, nos textos do próprio card. */
export type QuestionAnswers = Record<string, string>;

/** Resposta do servidor (shape opaco — `{ question: ... }`). */
export interface AnswerResult {
  question: unknown;
}

export class Questions {
  #http: HttpConfig;

  constructor(http: HttpConfig) {
    this.#http = http;
  }

  /**
   * Responde o card. `requestId` = o `request_id` do evento `question_asked`.
   *
   * As chaves de `answers` são os textos das perguntas, como vieram em
   * `ev.questions` — é assim que o agente as recebe de volta.
   */
  async answer(
    requestId: string,
    answers: QuestionAnswers,
    opts: { signal?: AbortSignal } = {}
  ): Promise<AnswerResult> {
    return postJson<AnswerResult>(
      this.#http,
      "/api/v1/questions/answer",
      { requestId, answers },
      opts.signal
    );
  }

  /**
   * Diz que a pessoa não quis responder. O agente é instruído a seguir com a
   * melhor decisão possível e a declarar a premissa que assumiu — em vez de
   * ficar esperando até o teto.
   */
  async skip(
    requestId: string,
    opts: { signal?: AbortSignal } = {}
  ): Promise<AnswerResult> {
    return postJson<AnswerResult>(
      this.#http,
      "/api/v1/questions/answer",
      { requestId, skipped: true },
      opts.signal
    );
  }
}
