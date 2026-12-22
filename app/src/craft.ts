// What good work looks like. TASTE joins chats about something visible; the 3D guide, chats about 3D.
import { invoke } from '@tauri-apps/api/core';

/** joins chats that make something people look at; the rule for every chat is in the main prompt */
export const TASTE = `Taste (defaults; anything the user asks for, or the project already does, wins over this list):
- Make choices for this subject. Before designing, name to yourself who it is for, the one idea, the palette and the type; if the result would fit any other product unchanged, it is not done.
- No purple or blue-to-pink gradients, glowing blobs, glass cards, or grids of identical icon cards; no pill badge over the headline; no emoji as icons; no letter or grey-box placeholder icons or images (use a real icon set, a real asset, or leave it out); not everything rounded, bordered and centred; no fade-in on every element.
- Words: specific and plain. No "seamless", "unlock", "elevate", "powerful", no invented statistics, testimonials, logos or lorem ipsum.
- Less, finished: cut a feature rather than leave it half working.
- Render it, look at a screenshot at a wide and a narrow size, and fix what looks wrong before you say it is done.`;
const VISIBLE = /\b(ui|ux|gui|hud|design\w*|web ?sites?|web ?pages?|webseite|landing|homepage|page|screen|layout|style\w*|css|html|tailwind|theme|dashboard|button|modal|dialog|menu|sidebar|navbar|form|icons?|logo|app|game|frontend|component|animat\w+|oberfl\w+|seite|spiel)\b/i;
export const isVisible = (t: string) => VISIBLE.test(t);

const ABOUT_3D = /\b(3d|blender|bpy|low[- ]?poly|high[- ]?poly|mesh(es)?|glb|gltf|fbx|topology|retopo\w*|uv[- ]?(map|unwrap)\w*|rigg(ed|ing)|sculpt\w*|voxel|three\.?js|3d[- ]?print\w*|stl)\b|\.(blend|obj)\b|\bmodel (a|an|me|the) (?!in |for |class)\w+/i;
export const is3D = (t: string) => ABOUT_3D.test(t);

type Kit = { script: string; blender?: string | null };
let kit: Promise<Kit | null> | undefined;
export async function note3D(): Promise<string> {
  kit ??= invoke<Kit>('kit_3d').catch(() => null);
  const k = await kit;
  const tools = !k?.script ? '' : `
Your tools:
- Kit: ${k.script}. wc_check() lists faults (floating parts, unapplied scale, bad normals, non-manifold edges, missing UVs or materials, razor edges, default names). wc_sheet(r"<out>.png") renders four sides into one picture and leaves the scene as it was.
- With a Blender MCP connected, build in the open Blender and load the kit with exec(open(r"${k.script}").read()).
${k.blender ? `- Without it, run Blender yourself: & "${k.blender}" -b --python build.py  then  & "${k.blender}" -b scene.blend --python "${k.script}" -- sheet.png  (or -- model.glb sheet.png for a finished file). Save the .blend from your script.` : '- No installed Blender was found. Say so, and offer three.js or a glTF written by script; do not pretend to have used Blender.'}`;
  return `3D work in this chat. Aim for a model a game or product artist would sign, not stacked primitives.
Before building
- Settle what it is, its real size in metres, the style (realistic, stylised, low-poly), where it will be used and the triangle budget. Take proportions from the real object: write down 5 to 10 measurements or ratios first. If the user gave a picture, look at it and list its shapes.
- List every part and how it joins its neighbour. Nothing floats: parts overlap, sit in a socket, or are one mesh.
Building
1. Blockout: main masses only. Render the sheet and fix proportions before any detail; this is where most models fail.
2. Secondary shapes: tapers, curves, insets, thickness, seams, gaps where parts meet. Use profiles (curves, lathe, bevelled outlines, bmesh extrusions), arrays and mirrors instead of scaled cubes. Straight boxes and even spacing look fake: taper, crown and vary them.
3. Detail in clusters with quiet areas between them, and only where the real object has it.
4. Edges: bevel with 2 to 3 segments (width from real size) and weighted normals; for low-poly, facet on purpose instead.
5. Materials: one per real material, with base colour, roughness that varies, and metallic of 0 or 1. UV unwrap; bake procedural textures before exporting, because engines drop them.
6. Apply scale, name parts by what they are, origin at the base centre, z = 0 at the ground.
Characters and creatures: build the body as one continuous mesh (skin modifier or a subdivided cage), edge loops around joints, eyes and mouth; check the head-to-body ratio; never join balls and tubes.${tools}
Loop: after the blockout and after every stage, run the check and the sheet, open the picture, and write down the three worst things compared with the real object. Fix them and look again. Finish only when the check has no unexplained problems and the picture holds up from all four sides. If you cannot see pictures with this model, say so and rely on measurements.
Finally export what the target needs (GLB for web and most engines, FBX for rigs and Roblox), check the exported file too, and report size, triangles and materials.`;
}
