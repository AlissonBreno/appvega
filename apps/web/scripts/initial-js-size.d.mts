export const LIMIT_BYTES: number;
export function initialJsPaths(html: string): string[];
export function measureGzip(
  paths: string[],
  read: (path: string) => Buffer,
): { files: { path: string; bytes: number }[]; total: number };
