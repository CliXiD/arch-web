/** A value as text: a string as is, anything else as JSON. Rendered as a text child only [NFR-001]. */
export function text(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}
