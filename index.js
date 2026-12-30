import { coverage, isPredicting, measure, predict } from './predict.js';
import { createHash } from 'node:crypto';
import { mkdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const inject = ['llm', 'connection'];
const PATH = '/api/local-composer-predictions';
const TTL = 15 * 60_000;
const IDLE = 60 * 60_000;
const digest = value => createHash('sha256').update(value).digest('hex');
const route = o => JSON.stringify([o.provider, o.model, o.reasoningEffort]);

// A missing metric is not a zero hit. Neither one changes the user's switch.
function followWarning(sample) {
  if (!sample || sample.pending) return undefined;
  if (!sample.follow) return 'followUnknown';
  if (sample.follow.read === 0) return 'followMiss';
}
function warning(sample) {
  if (!sample) return undefined;
  if (!sample.prediction) return 'unknown';
  if (sample.prediction.read === 0) return 'miss';
  return followWarning(sample);
}
function view(s) {
  if (!s) return { mode: 'off' };
  const { reason, sample, previous } = s;
  // Keep a follow-up warning visible while the next sample is still incomplete.
  const alert = (s.job ? undefined : warning(sample)) || (sample?.pending ? followWarning(previous) : undefined);
  const phase = s.job ? 'wait' : s.turn !== undefined ? 'reply' : !reason && !sample && !s.hint ? 'waiting' : undefined;
  return { mode:'on', reason, sample, previous, alert, phase, revision:s.revision, ...s.hint };
}
// The UI can mount late or see idle before the durable turn/end. Wait for the
// actual Host event without starting a model call or returning conversation data.
function notify(s) {
  s.revision++;
  for (const wake of s.listeners) wake();
}
function waitForChange(s, signal) {
  if (signal.aborted) return;
  return new Promise(resolve => {
    function wake() {
      clearTimeout(timer);
      signal.removeEventListener('abort', wake);
      s.listeners.delete(wake);
      resolve();
    }
    const timer = setTimeout(wake, 25000);
    s.listeners.add(wake);
    signal.addEventListener('abort', wake, {once:true});
  });
}
function clear(s) {
  s.frame = null;
  s.turn = undefined;
}
function finishCheck(s, usage) {
  const sample = s.sample;
  if (!sample?.pending) return;
  sample.follow = coverage(sample.base, usage);
  sample.pending = false;
}
function cancel(s) {
  if (!s.job) return;
  s.job.abort();
  s.job = null;
  s.reason = 'cancelled';
}

export function apply(ctx) {
  const root = process.env.LOCALAPPDATA || process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
  const profile = process.env.DSH_PROFILE_DIR || process.env.DSH_PROFILE || 'default';
  return mount(ctx, join(root, 'dsh-composer-predictions', digest(profile)));
}

export function mount(ctx, directory) {
  const sessions = new Map();
  // One empty file per opt-out. No conversation data or unbounded in-memory set.
  const marker = id => join(directory, digest(id) + '.off');
  function ensure(id) {
    if (!sessions.has(id)) {
      try {
        statSync(marker(id));
        return;
      } catch (err) {
        // Never start a billable call on an unreadable preference.
        if (err.code !== 'ENOENT') return {storageError:true};
      }
      sessions.set(id, {revision:0, listeners:new Set(), idleAt:Date.now()+IDLE});
    }
    return sessions.get(id);
  }
  // Release an unfinished frame if the agent exits without a turn/end.
  ctx.on('agent/disposed', ({agent}) => {
    const s = sessions.get(agent.id);
    if (s?.turn === undefined) return;
    clear(s);
    s.reason = 'skipped';
    s.expires = Date.now() + TTL;
    s.idleAt = Date.now() + IDLE;
    notify(s);
  });
  const prune = setInterval(() => {
    const now = Date.now();
    for (const [id,s] of sessions) {
      if (s.turn !== undefined || s.job) continue;
      if (s.idleAt <= now && !s.listeners.size) {
        sessions.delete(id);
      } else if (s.expires <= now) {
        s.sample = s.previous = s.reason = s.expires = undefined;
        notify(s);
      }
    }
  }, 15_000);
  prune.unref?.();
  ctx.on('dispose', () => {
    clearInterval(prune);
    for (const s of sessions.values()) { cancel(s); notify(s); }
    sessions.clear();
  });

  ctx.on('llm/stream', (request, next) => {
    const s = sessions.get(request.sessionId);
    if (s && !request.purpose && s.turn !== undefined && !isPredicting()) {
      // Only the first chat call counts. After a route change the raw hit still
      // counts, but the prior input is no longer a comparable denominator.
      if (s.frame) finishCheck(s);
      if (s.sample?.pending && s.sample.route !== route(request)) s.sample.base = undefined;
      s.frame = { request };
    }
    return next();
  });

  ctx.on('session/event', (session, e) => {
    const {origin, delegationDepth} = session.header;
    if (origin === 'subagent' || origin === 'side' || delegationDepth > 0) return;
    const s = e.type === 'turn/start' ? ensure(session.id) : sessions.get(session.id);
    if (!s || s.storageError) return;
    const d = e.data;
    if (e.type === 'turn/start' || e.type === 'user/message') {
      if (s.hint) { s.hint = undefined; notify(s); }
      cancel(s);
    }
    if (e.type === 'turn/start') {
      clear(s);
      s.reason = undefined;
      s.turn = d.turn;
      return;
    }
    if (s.turn === undefined || s.turn !== d.turn) return;
    if (e.type === 'assistant/attempt') finishCheck(s);
    if (e.type === 'assistant/message') {
      const f = s.frame;
      if (!f || d.interrupted || f.request.model !== d.message.source?.model || f.request.provider !== d.message.source?.provider) {
        finishCheck(s);
        s.frame = null;
        s.reason = d.interrupted ? 'skipped' : 'capture';
        return;
      }
      finishCheck(s, d.usage);
      f.answer = d.message;
      f.base = measure(d.usage)?.total;
    }
    if (e.type !== 'turn/end') return;
    const f = s.frame;
    clear(s);
    s.expires = Date.now() + TTL;
    s.idleAt = Date.now() + IDLE;
    if (f || d.reason?.kind === 'completed') finishCheck(s);
    if (d.reason?.kind !== 'completed') s.reason = 'skipped';
    else if (!f?.answer) s.reason ??= 'capture';
    else {
      const blocks = f.answer.content;
      if (blocks.some(b => b.type === 'tool-call') || !blocks.some(b => b.type === 'text' && b.text.trim())) s.reason = 'skipped';
      else {
        s.reason = undefined;
        // Do not await the model in the session event listener.
        void generate(s, f, performance.now());
      }
    }
    notify(s);
  });

  async function handle(id, action, signal, query) {
    let s = sessions.get(id);
    // Commit before acknowledging the switch. A failed write leaves the old mode intact.
    try {
      if (action === 'off') {
        mkdirSync(directory, {recursive:true, mode:0o700});
        writeFileSync(marker(id), '', {flag:'a', mode:0o600});
      } else if (action === 'on') unlinkSync(marker(id));
    } catch (err) {
      if (action !== 'on' || err.code !== 'ENOENT') return {...view(s), storageError:true};
    }
    if (action === 'off') {
      if (s) { cancel(s); sessions.delete(id); notify(s); }
      return view();
    }
    if (!s) s = ensure(id);
    if (s?.storageError) return {mode:'off', storageError:true};
    if (!s) return view();
    s.idleAt = Date.now() + IDLE;
    if (action === 'dismiss' && s.hint && query.get('ticket') === s.hint.hintId) {
      s.hint = undefined;
      notify(s);
    }
    if (action === 'watch' && query.get('revision') === String(s.revision)) {
      await waitForChange(s, signal);
      if (sessions.get(id) !== s) return view();
    }
    return view(s);
  }

  async function generate(s, f, readyAt) {
    const job = s.job = new AbortController();
    const deadline = AbortSignal.timeout(30_000);
    const combined = AbortSignal.any([job.signal, deadline]);
    s.previous = s.sample;
    const start = performance.now();
    const timing = { dispatchMs:Math.round(start - readyAt) };
    const sample = s.sample = { base:f.base, route:route(f.request), prediction:null, pending:true, timing };
    s.reason = undefined;
    try {
      const result = await predict(ctx.llm, f, combined, timing);
      combined.throwIfAborted();
      sample.prediction = result.metric;
      if (result.suggestion === undefined) s.reason = 'invalid';
      else {
        if (result.suggestion === null) s.reason = 'noText';
        else s.hint = { suggestion:result.suggestion, hintId:crypto.randomUUID() };
      }
    } catch {
      if (s.job === job) s.reason = deadline.aborted ? 'timeout' : combined.aborted ? 'cancelled' : 'failed';
    } finally {
      timing.requestMs = Math.round(performance.now() - start);
      if (s.job === job) {
        s.job = null;
        s.expires = Date.now() + TTL;
        s.idleAt = Date.now() + IDLE;
        notify(s);
      }
    }
  }

  return ctx.connection.fetch.register({
    path: PATH, methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      const q = new URL(request.url).searchParams;
      const id = q.get('sessionId'), action = q.get('action');
      if (request.headers.get('x-composer-predictions') !== '1' || !id || id.length > 192 ||
          !['on', 'off', 'status', 'watch', 'dismiss'].includes(action)) return new Response(null, { status: 400 });
      const data = await handle(id, action, request.signal, q);
      return Response.json({ protocol: 6, ...data }, { headers: { 'cache-control': 'private, no-store' } });
    },
  });
}
