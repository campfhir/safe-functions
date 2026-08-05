// Cross-file callees for the transitive-throw analysis. Bodies live here (not in
// a .d.ts) so the checker can see them.

export function throwsDirectly(raw: string): string {
  if (!raw) throw new Error("empty");
  return raw;
}

export function throwsIndirectly(raw: string): string {
  return throwsDirectly(raw);
}

export function catchesItsOwnThrow(raw: string): string {
  try {
    return throwsDirectly(raw);
  } catch {
    return "";
  }
}

export function neverThrows(n: number): number {
  return n + 1;
}

export function throwsInsideNestedCallback(items: string[]): string[] {
  // The `throw` belongs to the arrow function, which is never called here.
  const unused = () => {
    throw new Error("not reached");
  };
  void unused;
  return items;
}
