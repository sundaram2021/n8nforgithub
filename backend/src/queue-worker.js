// Both stores use the same retry, notification, and shutdown behavior. A lease
// belongs to ONE attempt. Every write, including finish(), must check it.
export const DAY = 86_400_000;
export const MAX_ATTEMPTS = 3;
export const LEASE = 45_000;

export function validateLimits(concurrency, maxPending) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
    throw new Error('WORKFLOW_CONCURRENCY must be an integer from 1 through 16');
  }
  if (!Number.isInteger(maxPending) || maxPending < 1 || maxPending > 1_000_000) {
    throw new Error('WORKFLOW_MAX_PENDING must be an integer from 1 through 1000000');
  }
}

export async function runAttempt({ run, rule, expired, execute, checkpoint, controller, finish, notify }) {
  const heartbeat = setInterval(async () => {
    try { await checkpoint.assertLease(); } catch { controller.abort(); }
  }, LEASE / 3);
  heartbeat.unref();
  let result;
  try {
    if (run.approval !== rule.approval || expired) {
      result = { status: 'skipped', detail: 'Approval changed or delivery expired' };
    } else {
      run.input = JSON.parse(run.input);
      result = await execute(run, checkpoint, rule);
    }
  } catch {
    result = { status: 'failed', detail: 'Unexpected execution error' };
  } finally {
    clearInterval(heartbeat);
  }
  if (controller.signal.aborted) return false;
  if (run.confirmed) result = { status: 'completed', detail: run.detail };
  const retrying = result.retryable && run.attempts < MAX_ATTEMPTS && !run.manual;
  const status = retrying ? 'retrying' : result.status;
  const delay = retrying ? Math.max(run.attempts === 1 ? 5000 : 30000, result.delay || 0) : null;
  const retain = retrying || (status === 'failed' && !run.manual);
  const changed = await finish(status, result.detail, delay, retain);
  if (changed) notify(run, status, result.detail, rule);
  return changed;
}

export function worker({ concurrency, processOne, dispose }) {
  const active = new Set();
  let timer, closing;
  async function tick() {
    if (closing || active.size >= concurrency) return false;
    const task = processOne();
    active.add(task);
    try { return await task; } finally { active.delete(task); }
  }

  function start() {
    if (timer || closing) return;
    timer = setInterval(async () => {
      try {
        const slots = concurrency - active.size;
        await Promise.all(Array.from({ length: slots }, () => tick()));
      } catch {
        console.error('Run queue error. Check database availability.');
      }
    }, 500);
    timer.unref();
  }

  function close() {
    clearInterval(timer);
    closing ??= Promise.allSettled(active).then(dispose);
    return closing;
  }
  return { tick, start, close };
}
