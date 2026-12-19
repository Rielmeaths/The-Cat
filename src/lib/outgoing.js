const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createOutgoingLimiter({
  minGapMs = 300,
  maxPerMinute = 20,
  windowMs = 60_000,
  now = Date.now,
  sleep = defaultSleep,
} = {}) {
  const sent = [];
  let lastSentAt = -Infinity;
  let chain = Promise.resolve();

  return function limit(send) {
    const task = chain.then(async () => {
      while (sent.length > 0 && now() - sent[0] >= windowMs) sent.shift();
      let earliest = Math.max(now(), lastSentAt + minGapMs);
      if (sent.length >= maxPerMinute) {
        earliest = Math.max(earliest, sent[0] + windowMs);
      }
      const waitMs = earliest - now();
      if (waitMs > 0) await sleep(waitMs);
      const sentAt = now();
      sent.push(sentAt);
      lastSentAt = sentAt;
      return send();
    });
    chain = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };
}
