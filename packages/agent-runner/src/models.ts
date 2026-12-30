/** The user's own model server, such as vLLM, SGLang, LM Studio or Ollama, spoken to the way OpenAI's API is. */
export interface ModelServer {
  /** Up to and including the version, such as `http://spark:30000/v1`. */
  address: string;
  key?: string;
  /** How many tokens the model may read and write at once. Asked from the server when missing. */
  context?: number;
  /** The model can look at pictures, such as the playtest's screenshots. */
  sees?: boolean;
}

/** Which model an agent uses. Without one, the agent uses its own default. */
export interface ModelChoice {
  model: string;
  server?: ModelServer;
}

export interface ServedModel {
  id: string;
  context?: number;
}

/**
 * The least a model needs to build a game. The instructions and tools take about 16,000 tokens, and OpenCode keeps room for the
 * answer, so at 32,768 it summarized after every step and never got to write the game.
 */
export const LEAST_CONTEXT = 65536;

/** How much context to use, or plain words for why there isn't enough. */
export function contextFor({ context }: ModelServer, { id, context: room }: ServedModel): number {
  const least = LEAST_CONTEXT.toLocaleString("en-US");
  if (!room && !context)
    throw new Error(
      `The model server doesn't say how much context ${id} has. Enter it in Settings. Building games needs at least ${least} tokens.`,
    );
  const usable = Math.min(room ?? Number.POSITIVE_INFINITY, context ?? Number.POSITIVE_INFINITY);
  if (usable < LEAST_CONTEXT)
    throw new Error(
      `${id} has a context of ${usable.toLocaleString("en-US")} tokens, and building games needs at least ${least}. Give it more on the model server.`,
    );
  return usable;
}

/** A name the agent can take as one argument, and never as a flag. */
export const isModelName = (name: string) => /^[^\s-]\S{0,199}$/.test(name) && !/\p{Cc}/u.test(name);

/** The models a server offers. Throws plain words when it can't be used. */
export async function servedModels({ address, key }: ModelServer): Promise<ServedModel[]> {
  const ask = (url: string) =>
    fetch(url, { headers: key ? { authorization: `Bearer ${key}` } : {}, redirect: "error", signal: AbortSignal.timeout(8000) });
  let response: Response;
  try {
    response = await ask(`${address}/models`);
  } catch {
    throw new Error(`The model server at ${address} doesn't answer. Check that it is running and that this computer can reach it.`);
  }
  if (response.status === 401 || response.status === 403)
    throw new Error(key ? "The model server refused this key." : "The model server asks for a key.");
  const body = (await response.json().catch(() => null)) as { data?: { id?: unknown; max_model_len?: unknown }[] } | null;
  if (!response.ok || !Array.isArray(body?.data))
    throw new Error(`${address} isn't a model server the studio can use. The address usually ends in /v1.`);
  const models = body.data
    .filter((one) => typeof one?.id === "string")
    .map((one): ServedModel => ({ id: one.id as string, context: typeof one.max_model_len === "number" ? one.max_model_len : undefined }));
  // Ollama doesn't say here, but tells how much room the models it has loaded were given.
  if (models.some((one) => !one.context)) {
    const loaded = (await ask(`${address.replace(/\/v1$/, "")}/api/ps`)
      .then((answer) => (answer.ok ? answer.json() : null))
      .catch(() => null)) as { models?: { name?: string; context_length?: number }[] } | null;
    if (Array.isArray(loaded?.models))
      for (const one of models) one.context ??= loaded.models.find((model) => model.name === one.id)?.context_length || undefined;
  }
  return models;
}

/** The chosen model on its server, or plain words for why it can't be used. */
export async function findModel(server: ModelServer, model: string): Promise<ServedModel> {
  const models = await servedModels(server);
  const found = models.find((one) => one.id === model);
  if (found) return found;
  const names = models.slice(0, 12).map((one) => one.id);
  throw new Error(
    names.length ? `The model server has no model called ${model}. It has: ${names.join(", ")}.` : "The model server has no models loaded.",
  );
}
