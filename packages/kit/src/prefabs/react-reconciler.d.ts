// The little of react-reconciler's API the motion test drives; the package ships without types here.
declare module 'react-reconciler' {
  interface Reconciler {
    createContainer(containerInfo: unknown, tag: number, hydrationCallbacks: null, isStrictMode: boolean,
      concurrentUpdatesByDefaultOverride: null, identifierPrefix: string, onRecoverableError: (error: unknown) => void, transitionCallbacks: null): unknown
    updateContainer(element: unknown, container: unknown, parentComponent: null, callback: null): void
  }
  function createReconciler(hostConfig: Record<string, unknown>): Reconciler
  export default createReconciler
}
