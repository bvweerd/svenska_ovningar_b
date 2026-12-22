// Small text helpers, also usable in core (pure).

/** "1 vraag", "3 vragen". */
export const plural = (n, one, more) => `${n} ${n === 1 ? one : more}`;
