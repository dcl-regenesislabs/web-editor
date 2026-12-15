export interface PreviewConnection {
  evaluate<T>(fn: () => T | Promise<T>): Promise<T>
  evaluate<T, A>(fn: (arg: A) => T | Promise<T>, arg: A, timeoutMs?: number): Promise<T>
  close(): void
}

export function connectPreview(endpoint: string, framePath: string): Promise<PreviewConnection>
