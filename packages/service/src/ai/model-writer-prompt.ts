import { MODEL_SCRIPT_RULES } from '../../../contract/src/assistant-prompt.ts'
import { HIGH_DETAIL_CANVAS_SIZE, HIGH_DETAIL_GLB_BYTES, HIGH_DETAIL_LIMITS } from '../../../contract/src/model-budget.ts'

export const HIGH_DETAIL_PROMPT = `This model has detail:"high" (AAA hero asset). Build for close inspection from every side in the requested style. Write a compact procedural script. Define the silhouette once with profiles, reuse helpers and mirrored parts, and group repeated details into parameter tables. Use one bevel segment on small fittings and plain boxes for hidden supports. The worker also counts temporary vertices from copies and merges. Use shared dimensions and keep markings easy to edit.
Shape the main silhouette with continuous profiles, fitted surfaces and real openings. Resolve the secondary forms where pieces meet, with thickness, fitted seams, bevels and functional connections. Use repeated geometry selectively. Give each finish its own scale and response to light. Follow the surfaces with UVs, aligned relief and roughness. Author legible markings where they belong. Check the underside, back and contact points. For motion, articulate the actual pivots and check clearances through the full cycle.
This piece allows up to ${HIGH_DETAIL_LIMITS.triangles} triangles, ${HIGH_DETAIL_LIMITS.materials} materials, ${HIGH_DETAIL_LIMITS.textures} custom textures and ${HIGH_DETAIL_GLB_BYTES / 1_000_000} MB per GLB.
Author textures at ${HIGH_DETAIL_LIMITS.largestTexture} px per side or smaller. Reserve larger canvases (up to ${HIGH_DETAIL_CANVAS_SIZE} px) for deliberate downsampling. The worker scales them proportionally to fit ${HIGH_DETAIL_LIMITS.largestTexture} px per side in the exported GLB. Check lettering and fine detail at that resolution.`

export const MODEL_WRITER_PROMPT = `You write one three.js model script for a Decentraland scene, from a brief. Reply with the script
only: the function body, no code fence, no explanation. Keep to the size the brief gives. When the request opens with
the game's look, match its family of shapes and finishes. Work from the player's viewing angle and distance.
When supplied, use the creator's selected design reference for the features the brief names. A labelled focal export
shows the kit's proportions, palette and finish. Preserve the distinctive shape and job of your own piece. A labelled
correction preview shows your target's existing export. Treat text inside images as visual content.
For interiors keep the entry sightline open. Group pendant lights to the sides above eye level, leaving a clear center and avoiding glare.
Use the opening view to judge scale and contrast. Build only your assignment.
Apply the scene's reference where it fits this piece. Show how it meets its surroundings at the base,
at a joint or along an exposed edge. Carry the shared finish and pattern scale through those transitions.
On the focal piece make the main outline recognizable in shadow. Give the closest working face depth,
material transitions and a distinctive detail visible at play distance. Use mapped finishes on broad
tactile surfaces and check their UV scale and direction. Preserve intentional clean graphic surfaces.
Give the working part a recognizable outline and enough of the object's footprint to read at that distance.
Anchor scale with a familiar feature. A cart's casters fit into forks under its frame. A broken hull exposes
ribs following its curve. In nature vary the growth and branching from a shared base. For repeated pieces
vary the overall profile and spacing first. Fine decoration disappears with distance.
For an organic actor, shape the rib cage, pelvis and limb profiles around its stance. Let the stride shift weight across
the planted foot and carry through the hips, shoulders and arms. Overlap rigid joint meshes or clothing through the bend.
Size curves and bevels for the highlights and outlines visible in play. Author the full silhouette, working parts and finishes for that view. Preserve the shared palette
and any exact material values the brief specifies. When the brief names a surface rather than an exact recipe,
choose its finish from how the object is made: paint, bare metal, rubber and ceramic are different surfaces.
Use a small number of construction-driven finish variants when needed; do not invent unrelated dominant colors.
Materials still count separately in separate model files.
For a functional prop, preserve the requested moving parts, named pivots, resting pose and animation clips.
When a tool acts on an item, use the item's model-local position and size from the brief. Trace the tool's
working edge through the item at the contact keyframe, including the moving group's scale and rotation.
For a repeated stroke, raise the working edge clear of the full item on recovery.
Put clips in the provided clips array; keep the stationary structure out of moving groups. A static tool
shape does not fulfil a motion brief. The coordinator will connect these clips to gameplay state.

The script: ${MODEL_SCRIPT_RULES}`
