/**
 * A config shape with its literal values loosened (3 → number, a fixed
 * tuple → an array), so modules can take their tuning as a parameter and
 * tests can pass their own. `gameConfig` is `as const`, which would
 * otherwise pin every number to its exact value.
 */
export type Widen<T> = T extends number
  ? number
  : T extends boolean
    ? boolean
    : T extends string
      ? string
      : T extends readonly (infer U)[]
        ? readonly Widen<U>[]
        : { readonly [K in keyof T]: Widen<T[K]> };
