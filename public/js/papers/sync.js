import { api } from '../core/api.js';

// Project server time on a monotonic clock. The server alone grants pause time.
export function sync(data, status, finish, progress, showNetwork) {
  const { paper, token, responses, heartbeatMs, gapMs } = data;
  let seq = data.seq,
    busy = false,
    dirty = false,
    stopped = false,
    submitting = false,
    timer,
    retry;
  let deadline,
    lastContact,
    allowance,
    blocked = false,
    interrupted = false;
  const events = [];
  const focused = () =>
    !document.hidden && document.hasFocus() && (!paper.fullscreen || !!document.fullscreenElement);
  function updateClock(result) {
    const now = performance.now();
    deadline = now + Date.parse(result.endAt) - result.now;
    lastContact = now + Date.parse(result.lastSeen) - result.now;
    allowance = result.remainingPauseMs;
  }
  updateClock(data);
  function block() {
    if (stopped) return;
    blocked = true;
    showNetwork(true, 'Reconnecting…');
  }
  function remain() {
    const now = performance.now();
    const gap = now - lastContact - gapMs;
    if (!blocked && paper.lastStartAt && gap > 0) {
      block();
      send();
    }
    let credit = 0;
    if (blocked) {
      if (focused() && !interrupted && deadline > lastContact + gapMs)
        credit = Math.min(allowance, Math.max(0, gap));
      const msg =
        credit > 0 && credit < allowance
          ? 'Timer paused · ' + Math.ceil((allowance - credit) / 1000) + 's of pause time left'
          : gap < 0 && allowance && !interrupted
            ? 'Checking connection · timer running'
            : 'Timer running · reconnect as soon as possible';
      showNetwork(true, msg);
    }
    return Math.max(0, Math.ceil((deadline + credit - now) / 1000));
  }
  function queue(delay) {
    clearTimeout(timer);
    timer = setTimeout(send, delay);
  }
  function changed(delay = 180) {
    if (stopped) return;
    dirty = true;
    status.textContent = 'Saving…';
    queue(deadline - performance.now() < 10000 ? 0 : delay);
  }
  async function send() {
    if (stopped || busy) return;
    if (!navigator.onLine) {
      block();
      queue(2500);
      return;
    }
    busy = true;
    const body = retry || {
      ...progress(),
      token,
      seq: ++seq,
      events: events.splice(0, 20),
      submit: submitting,
    };
    if (!retry) {
      if (dirty || submitting) body.responses = structuredClone(responses);
      dirty = false;
    }
    body.focused = focused() && !interrupted;
    let delay = heartbeatMs;
    try {
      const result = await api(
        '/exams/mine/' + paper._id + '/sync',
        'POST',
        body,
        AbortSignal.timeout?.(8000),
      );
      retry = null;
      if (stopped) return;
      updateClock(result);
      if (result.submitted) return finish('Test submitted successfully.');
      // An acknowledged retry can refer to an old check-in. Sync again before unlocking.
      const stale = paper.lastStartAt && performance.now() - lastContact >= gapMs;
      if (!stale && navigator.onLine) {
        interrupted = false;
        if (blocked) {
          blocked = false;
          showNetwork(false);
        }
      }
      status.textContent = dirty ? 'Saving…' : 'Saved';
      if (stale || events.length || dirty || submitting) delay = 0;
    } catch (err) {
      if (stopped) return;
      if (err.status && err.status < 500 && err.status !== 429) return finish(err.message);
      retry = body;
      block();
      status.textContent = 'Connection lost · retrying';
      delay = 2500;
    } finally {
      busy = false;
      if (!stopped) queue(delay);
    }
  }
  queue(heartbeatMs);
  return {
    remain,
    changed,
    reconnect() {
      if (blocked || retry || dirty) send();
    },
    offline() {
      block();
      queue(2500);
    },
    flag(kind) {
      interrupted = true;
      if (events.length < 20) events.push(kind);
      send();
    },
    submit() {
      submitting = true;
      status.textContent = 'Submitting…';
      send();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
