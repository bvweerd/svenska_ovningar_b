// The app loads two external scripts (GoatCounter, Turnstile). In happy-dom that is not possible and it gives a
// long error in the log. This helper intercepts them: they are remembered, not put in the page.
export const externalScripts = [];

const append = HTMLHeadElement.prototype.append;
HTMLHeadElement.prototype.append = function appendWithoutExternal(...nodes) {
  const external = nodes.filter((n) => n?.tagName === 'SCRIPT' && /^https?:/.test(n.src));
  externalScripts.push(...external);
  return append.apply(this, nodes.filter((n) => !external.includes(n)));
};
