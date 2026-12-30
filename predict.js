import { AsyncLocalStorage } from 'node:async_hooks';

// Keep provenance local: a custom purpose makes Billion Context skip the
// conversation projection. The scope also covers deferred stream iteration.
const predictionScope = new AsyncLocalStorage();
export const isPredicting = () => predictionScope.getStore() === true;

// DSH counts uncached input, cache read, cache write and output separately.
const count = n => Number.isSafeInteger(n) && n >= 0;
export function measure(u) {
  if (!u) return null;
  const { inputTokens: fresh, cacheReadTokens: read, cacheWriteTokens: write = 0, outputTokens: out } = u;
  if (![fresh, read, write, out].every(count)) return null;
  const total = fresh + read + write;
  if (!total || !count(total + out) || (u.totalTokens !== undefined && u.totalTokens !== total + out)) return null;
  return { total, read, out };
}

export function coverage(base, usage) {
  // A direct cache-read count answers hit/miss even when a ratio can't be computed.
  if (!count(usage?.cacheReadTokens)) return null;
  const m = measure(usage);
  if (!m) return { read:usage.cacheReadTokens };
  if (!count(base) || !base) return m;
  // Only the previous main input is known reusable. Extra hits may cover the final answer too.
  return { ...m, base, percent: Math.min(100, Math.floor(1000 * m.read / base) / 10) };
}

const instruction = `This is an app-generated request for a suggested next user message. The user did not write this message.

Your suggestion will appear in the user's empty message composer. They can accept it, edit it, or ignore it; it will not be sent automatically.

Predict this user's next message from the whole conversation. Before choosing a new content question, consider whether they want an operation on material already produced. The object may be the assistant's own answer, a draft, a list, a comparison, or an external artifact. They may want to reuse it in a different form, make it easier to read or copy, obtain more items of the same kind, retry an earlier response after discussing its flaw, or make one precise change. Choose such a move only when the user's purpose, prior reactions, or intended use supports it. Preserve the actual object and requested deliverable; an adjacent explanation or extra content is a different action. If no transformation is supported, choose the strongest grounded question, reply, or continuation. Keep the necessary linked requirements, without inventing observations or a new agenda.

Return only one valid JSON object with exactly one field: {"suggestion":"<next user message>"} or {"suggestion":null}. Do not include Markdown fences or any surrounding text. Set suggestion to exactly one natural message in the user's voice, one line, at most 240 characters. No alternatives or explanation. Prefer a grounded prediction; use null only if every concrete next move is arbitrary.`;

export function parse(text) {
  try {
    const o = JSON.parse(text);
    if (!o || Object.keys(o).length !== 1 || !Object.hasOwn(o, 'suggestion')) return undefined;
    if (o.suggestion === null) return null;
    const s = o.suggestion;
    if (typeof s !== 'string' || !s.trim() || [...s].length > 240 || /[\p{Cc}\p{Cf}\u2028\u2029]|^\s*(?:\/|```|<)|<\/?(?:system|tool|developer)\b/iu.test(s)) return undefined;
    return s.trim();
  } catch { return undefined; }
}

export function predict(llm, snapshot, signal, timing = {}) {
  return predictionScope.run(true, runPrediction, llm, snapshot, signal, timing);
}

async function runPrediction(llm, snapshot, signal, timing) {
  const { request, answer } = snapshot;
  const options = {
    ...request, signal,
    maxTokens: Math.min(request.maxTokens ?? 512, 512),
    messages: [...request.messages, answer, { role: 'user', content: [{ type: 'text', text: instruction }] }],
  };
  // Keep tools for prefix matching. Only consume stream data; never dispatch a tool.
  let text = '', blocks = '', usage, finish;
  signal.throwIfAborted();
  const start = performance.now();
  for await (const chunk of llm.stream(options)) {
    signal.throwIfAborted();
    if (chunk.type === 'tool-call-delta' || chunk.blockType === 'tool-call' || chunk.block?.type === 'tool-call') throw Error('tool');
    if (chunk.type === 'text-delta') text += chunk.text;
    if (chunk.type === 'block-end' && chunk.block.type === 'text') blocks += chunk.block.text;
    if (timing.firstTextMs === undefined && (text || blocks)) timing.firstTextMs = Math.round(performance.now() - start);
    if (chunk.type === 'usage') usage = chunk.usage;
    if (chunk.type === 'finish') finish = chunk.reason.kind;
    if (text.length > 2048 || blocks.length > 2048) throw Error('long');
  }
  signal.throwIfAborted();
  return { metric: coverage(snapshot.base, usage), suggestion: finish === 'stop' ? parse(blocks || text) : undefined };
}
