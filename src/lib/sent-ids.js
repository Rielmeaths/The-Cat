export function createSentIds({ max = 500 } = {}) {
  const ids = new Set();
  return {
    add(id) {
      if (typeof id !== 'string' || id.length === 0) return;
      if (ids.has(id)) ids.delete(id);
      ids.add(id);
      while (ids.size > max) {
        const oldest = ids.values().next().value;
        ids.delete(oldest);
      }
    },
    has(id) {
      return ids.has(id);
    },
    get size() {
      return ids.size;
    },
  };
}
