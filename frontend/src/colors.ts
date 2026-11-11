export const palette: Record<string, string> = {
  butter: "#eee3ac",
  sage: "#c9d4b8",
  lavender: "#dcd4e6",
  peach: "#efd3bd",
  blue: "#c9dce7",
};
export function resolveColor(color: unknown): string {
  if (typeof color !== "string") return palette.sage;
  return (
    palette[color] ?? (/^#[0-9a-f]{6}$/i.test(color) ? color : palette.sage)
  );
}
