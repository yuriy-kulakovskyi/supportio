// Read in module factories, so missing settings fail the boot instead of
// surfacing later as 502s.
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}
