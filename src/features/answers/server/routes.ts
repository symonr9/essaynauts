import "server-only";
import { InSteps, route } from "@/server/http/api";
import { notFound } from "@/server/errors";
import { answersChange, askInput, keyedProvider, keyInput, questionInput } from "../shared/answers";
import { askLibrary, suggestQuestion } from "./ask";
import { checkKey, ollamaCloudModels, ollamaModels } from "./providers";
import { keyChange, present, readAnswers, saveAnswers } from "./settings";

function keyedOf(name: string | undefined) {
  const provider = keyedProvider.safeParse(name);
  if (!provider.success) throw notFound("provider");
  return provider.data;
}

export const answerRoutes = [
  route("GET /answers", {}, ({ app }) => present(readAnswers(app))),
  route("PATCH /answers", { input: answersChange }, ({ app, input }) => saveAnswers(app, input)),
  /** Keep a key only after its provider accepts it. */
  route("PUT /answers/keys/:provider", { input: keyInput }, async ({ app, params, input }) => {
    const provider = keyedOf(params.provider);
    await checkKey(app, provider, input.key);
    return saveAnswers(app, keyChange(app, provider, input.key));
  }),
  route("DELETE /answers/keys/:provider", {}, ({ app, params }) =>
    saveAnswers(app, keyChange(app, keyedOf(params.provider), null)),
  ),
  route("GET /answers/ollama", {}, async ({ app }) => ({ models: await ollamaModels(app) })),
  route("GET /answers/ollama-cloud", {}, async ({ app }) => ({
    models: await ollamaCloudModels(app, readAnswers(app)),
  })),
  route(
    "POST /answers/ask",
    { input: askInput },
    ({ app, input, request }) => new InSteps((tell) => askLibrary(app, input, request, tell)),
  ),
  route("POST /answers/question", { input: questionInput }, ({ app, input, request }) =>
    suggestQuestion(app, input, request),
  ),
];
