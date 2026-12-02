// REPO-ONLY STAND-IN. Not part of the scene.
//
// In a real project the editor writes this file (and the rest of its closure)
// into src/scripts/runtime/ the moment a script imports './runtime/game'. Here
// the one line points tsc — and the vitest suite that boots these scripts — at
// the master the editor would have copied, so the fixture is checked against the
// real signatures instead of a stale transcription. A scene built from the
// fixture must not copy this directory: the module has to come from the
// editor's own generation pass.
export * from '../../../../runtime-modules/game'
