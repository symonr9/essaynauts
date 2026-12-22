import "server-only";
import { route } from "@/server/http/api";
import { answersChange, askInput, keyInput, questionInput } from "../shared/answers";
import { askLibrary, suggestQuestion } from "./ask";
import { checkKey, ollamaModels } from "./providers";
import { present, readAnswers, saveAnswers } from "./settings";

export const answerRoutes = [
  route("GET /answers", {}, ({ app }) => present(readAnswers(app))),
  route("PATCH /answers", { input: answersChange }, ({ app, input }) => saveAnswers(app, input)),
  /** Keep a key only after Claude accepts it. */
  route("PUT /answers/key", { input: keyInput }, async ({ app, input }) => {
    await checkKey(app, input.key);
    return saveAnswers(app, { key: input.key, provider: "claude" });
  }),
  route("DELETE /answers/key", {}, ({ app }) => {
    const { provider } = readAnswers(app);
    return saveAnswers(app, { key: null, provider: provider === "claude" ? "off" : provider });
  }),
  route("GET /answers/ollama", {}, async ({ app }) => ({ models: await ollamaModels(app) })),
  route("POST /answers/ask", { input: askInput }, ({ app, input, request }) =>
    askLibrary(app, input, request),
  ),
  route("POST /answers/question", { input: questionInput }, ({ app, input, request }) =>
    suggestQuestion(app, input, request),
  ),
];
