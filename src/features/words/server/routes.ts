import "server-only";
import { route } from "@/server/http/api";
import { wordInput } from "../shared/words";
import { lookUp } from "./thesaurus";

/** A word the writer selected is private, so it travels in the body and never in an address. */
export const wordRoutes = [route("POST /words", { input: wordInput }, ({ input }) => lookUp(input.word))];
