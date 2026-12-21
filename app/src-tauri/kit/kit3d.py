"""WestCode 3D kit: look at a model from four sides and check it for faults.

In a live Blender (MCP):   exec(open(PATH).read()); print(wc_check()); wc_sheet(r"C:/out/sheet.png")
From a terminal:           blender -b [scene.blend] --python kit3d.py -- [model.glb|fbx|obj] sheet.png
Nothing in the scene is changed: camera, lights and render settings are put back.
"""
import bpy, bmesh, json, math, os, sys, tempfile
from mathutils import Vector


def _meshes(objs=None):
    return [o for o in (objs or bpy.context.scene.objects) if o.type in {"MESH", "CURVE", "SURFACE", "FONT", "META"} and not o.hide_render]


def _bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = [e.matrix_world @ Vector(c) for e in (o.evaluated_get(dg) for o in objs) for c in e.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def wc_check(objs=None):
    """Faults and numbers for the visible model, as JSON text. An empty "problems" list is the goal."""
    objs = _meshes(objs)
    if not objs:
        return json.dumps({"problems": ["No visible mesh objects."]})
    dg = bpy.context.evaluated_depsgraph_get()
    problems, tris, boxes = [], 0, []
    lo, hi = _bounds(objs); size = hi - lo; span = max(size) or 1
    for o in objs:
        s = o.matrix_world.to_scale()
        if any(abs(v - 1) > 1e-3 for v in s): problems.append(f"{o.name}: scale not applied {tuple(round(v, 3) for v in s)}")
        ev = o.evaluated_get(dg)
        try: me = ev.to_mesh()
        except RuntimeError: continue
        bm = bmesh.new(); bm.from_mesh(me); bm.transform(o.matrix_world)
        t = sum(max(0, len(f.verts) - 2) for f in bm.faces); tris += t
        loose = sum(1 for v in bm.verts if not v.link_faces)
        multi = sum(1 for e in bm.edges if len(e.link_faces) > 2)
        flat = sum(1 for f in bm.faces if f.calc_area() < 1e-10)
        flips = sum(1 for e in bm.edges if len(e.link_faces) == 2 and not e.is_contiguous)
        hard = sum(1 for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(75))
        if loose: problems.append(f"{o.name}: {loose} loose vertices")
        if multi: problems.append(f"{o.name}: {multi} edges shared by more than two faces")
        if flat: problems.append(f"{o.name}: {flat} zero-area faces")
        if flips: problems.append(f"{o.name}: {flips} edges with normals facing opposite ways")
        if hard and t < 60 and max(o.dimensions) > span * .15: problems.append(f"{o.name}: {hard} razor-sharp edges on a large, plain part; bevel it unless the style wants that")
        if not o.data.materials or not any(o.data.materials): problems.append(f"{o.name}: no material")
        if o.type == "MESH" and not me.uv_layers: problems.append(f"{o.name}: no UV map (needed for textures and most engines)")
        # separate pieces inside this object, to find parts that float
        bm.verts.ensure_lookup_table(); seen = set()
        for v in bm.verts:
            if v.index in seen or len(boxes) > 400: continue
            stack, a, b = [v], v.co.copy(), v.co.copy(); seen.add(v.index)
            while stack:
                w = stack.pop()
                for i in range(3): a[i] = min(a[i], w.co[i]); b[i] = max(b[i], w.co[i])
                for e in w.link_edges:
                    x = e.other_vert(w)
                    if x.index not in seen: seen.add(x.index); stack.append(x)
            boxes.append((o.name, a, b))
        bm.free(); ev.to_mesh_clear()
    pad = span * .004; group = list(range(len(boxes)))
    def root(i):
        while group[i] != i: group[i] = group[group[i]]; i = group[i]
        return i
    for i, (_, a, b) in enumerate(boxes):
        for j in range(i):
            c, d = boxes[j][1], boxes[j][2]
            if all(a[k] - pad <= d[k] and c[k] - pad <= b[k] for k in range(3)): group[root(i)] = root(j)
    if boxes:
        def vol(i): d = boxes[i][2] - boxes[i][1]; return d.length
        main = root(max(range(len(boxes)), key=vol))
        away = sorted({boxes[i][0] for i in range(len(boxes)) if root(i) != main})
        if away: problems.append("Not touching the main body (floating?): " + ", ".join(away[:12]))
    mats = {m.name for o in objs for m in (o.data.materials or []) if m}
    default = [o.name for o in objs if o.name.split(".")[0] in {"Cube", "Cylinder", "Sphere", "Plane", "Cone", "Torus", "Icosphere"}]
    if default: problems.append("Default names, rename them: " + ", ".join(default[:8]))
    if abs(lo.z) > span * .02: problems.append(f"Does not stand on the ground: lowest point is z = {lo.z:.3f}")
    return json.dumps({"objects": len(objs), "triangles": tris, "materials": sorted(mats)[:24], "size_m": [round(v, 3) for v in size], "problems": problems}, indent=1)


def _engines():
    r = bpy.context.scene.render
    try: r.engine = "?"
    except TypeError as e: return str(e)
    return ""


def wc_sheet(path, objs=None, px=512):
    """Render front, side, back three-quarter and front three-quarter views into one picture."""
    import numpy as np
    sc = bpy.context.scene; r = sc.render; objs = _meshes(objs)
    if not objs: raise RuntimeError("Nothing to render.")
    lo, hi = _bounds(objs); mid = (lo + hi) / 2; rad = max((hi - lo).length / 2, 1e-4)
    keep = {k: getattr(r, k) for k in ("engine", "resolution_x", "resolution_y", "resolution_percentage", "filepath", "film_transparent")}
    fmt, cam0, world0 = r.image_settings.file_format, sc.camera, sc.world
    made, shots, tmp = [], [], tempfile.mkdtemp(prefix="wc3d")
    try:
        names = _engines()
        for want in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "CYCLES"):
            if f"'{want}'" in names: r.engine = want; break
        r.resolution_x = r.resolution_y = px; r.resolution_percentage = 100; r.film_transparent = False
        r.image_settings.file_format = "PNG"
        w = bpy.data.worlds.new("wc_world"); w.color = (.32, .33, .35); sc.world = w
        cd = bpy.data.cameras.new("wc_cam"); cam = bpy.data.objects.new("wc_cam", cd); sc.collection.objects.link(cam); made.append(cam); sc.camera = cam
        cd.lens = 70; dist = rad / math.sin(cd.angle / 2) * 1.06; cd.clip_start = max(dist / 1000, 1e-4); cd.clip_end = dist * 20
        own = [o for o in sc.objects if o.type == "LIGHT" and not o.hide_render]
        # lights travel with the camera, so no side is left in the dark
        rig = []
        for side, up, power in ((-.7, .7, 3.0), (.9, .2, 1.3)):
            if own: break
            ld = bpy.data.lights.new("wc_light", "SUN"); ld.energy = power; ld.angle = .2
            sun = bpy.data.objects.new("wc_light", ld); sc.collection.objects.link(sun); made.append(sun); rig.append((sun, side, up))
        for i, d in enumerate([(0, -1, .08), (1, 0, .08), (-.8, 1, .55), (.75, -1, .5)]):
            v = Vector(d).normalized(); cam.location = mid + v * dist; cam.rotation_euler = (-v).to_track_quat("-Z", "Y").to_euler()
            right = Vector((-v.y, v.x, 0)).normalized()
            for sun, side, up in rig: sun.rotation_euler = (-(v + right * side + Vector((0, 0, up)))).to_track_quat("-Z", "Y").to_euler()
            r.filepath = os.path.join(tmp, f"{i}.png"); bpy.ops.render.render(write_still=True); shots.append(r.filepath)
        sheet = np.zeros((px * 2, px * 2, 4), dtype=np.float32)
        for i, f in enumerate(shots):
            im = bpy.data.images.load(f); a = np.empty(px * px * 4, dtype=np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
            row, col = 1 - i // 2, i % 2; sheet[row * px:(row + 1) * px, col * px:(col + 1) * px] = a.reshape(px, px, 4)
        out = bpy.data.images.new("wc_sheet", px * 2, px * 2, alpha=False); out.pixels.foreach_set(sheet.ravel()); out.filepath_raw = path; out.file_format = "PNG"; out.save(); bpy.data.images.remove(out)
    finally:
        for k, v in keep.items(): setattr(r, k, v)
        r.image_settings.file_format = fmt; sc.camera = cam0
        if sc.world is not world0: t = sc.world; sc.world = world0; bpy.data.worlds.remove(t)
        for o in made:
            d = o.data; kind = o.type; bpy.data.objects.remove(o); (bpy.data.cameras if kind == "CAMERA" else bpy.data.lights).remove(d)
        for f in shots:
            if os.path.exists(f): os.remove(f)
        os.rmdir(tmp) if os.path.isdir(tmp) and not os.listdir(tmp) else None
    return path


if __name__ == "__main__" and "--" in sys.argv and bpy.app.background:
    a = sys.argv[sys.argv.index("--") + 1:]
    if len(a) == 2:
        bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete()
        ext = a[0].rsplit(".", 1)[-1].lower()
        {"glb": bpy.ops.import_scene.gltf, "gltf": bpy.ops.import_scene.gltf, "fbx": bpy.ops.import_scene.fbx, "obj": getattr(bpy.ops.wm, "obj_import", None)}[ext](filepath=os.path.abspath(a[0]))
    print("WC_CHECK " + wc_check()); print("WC_SHEET " + wc_sheet(os.path.abspath(a[-1])))
