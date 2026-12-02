# Missing dialog reproduction

Create a blank project, copy `ModalVisibilityProof.ts` to `src/scripts/`, attach it
to one entity and build. Run the assistant's `mobile_check` tool.

The fixture registers one dialog whose render returns null, while an unrelated
score panel remains visible. The previous check treated that score panel as dialog
content and reported no M1 issue. The corrected check must report M1 for `modal 0`;
its capture shows the score panel with no dialog. Inspect that image before calling
the screen reviewed. This exercises the desktop engine's phone layout measurement,
not the native mobile renderer.

Automated proof: `npx vitest run packages/ui/src/ai/mobile-check.test.ts`. The tests
also cover an empty dialog wrapper, another dialog's content, and visible content
nested through an unnamed layout node.
