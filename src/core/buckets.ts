export const promotedBuckets = ["bootstrap", "sdlc", "engineering", "meta"] as const;

export type PromotedBucket = (typeof promotedBuckets)[number];

export function isPromotedBucket(value: string): value is PromotedBucket {
  return (promotedBuckets as ReadonlyArray<string>).includes(value);
}

export const skillIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
