export interface BenchFrame {
  evaluate<Arg, Result>(fn: (arg: Arg) => Result | Promise<Result>, arg?: Arg): Promise<Result>
  bind(name: string, handler: (payload: string) => void | Promise<void>): Promise<void>
}

export interface BenchSigner {
  address: string
  headers(method: string, url: string): Record<string, string>
}

export const BENCH_SIGN_IN: string
export function createBenchSigner(page: { origin: string; projects: string }): Promise<BenchSigner>
export function installBenchHost(options: { address: string; projects: string; answerMs: number }): void
export function benchSignIn(frame: BenchFrame, options?: { answerMs?: number }): Promise<{ address: string; signOut(): Promise<void> }>
