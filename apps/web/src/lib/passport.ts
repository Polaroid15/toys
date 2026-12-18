/** Сувенир на устройстве. Не используется для начислений или доступа. */
export function hasStamp(slug: string): boolean {
  try {
    return localStorage.getItem(`toys:finish:v1:${slug}`) === "1";
  } catch {
    return false;
  }
}

export function stampFinish(slug: string, visible: boolean): boolean {
  if (!visible || hasStamp(slug)) return false;
  try {
    localStorage.setItem(`toys:finish:v1:${slug}`, "1");
    return true;
  } catch {
    return false;
  }
}
