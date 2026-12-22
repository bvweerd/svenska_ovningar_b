// Short, stable hash of a JSON value (djb2), for answer hashes and synchronization.
export function hashItem(item) {
  const s = JSON.stringify(item);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
