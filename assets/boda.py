"""Blender e-boda hero asset (Night-2 timebox). Headless: blender -b --python boda.py
Models a stylized e-boda at park scale (~1.6 long), exports GLB + preview render.
Out dir: $BLENDER_OUT or TEMP.
"""
import math
import os
import sys

import bpy

OUT = os.environ.get("BLENDER_OUT", os.path.join(os.environ.get("TEMP", "/tmp"), "blender_out"))
os.makedirs(OUT, exist_ok=True)

# ---- clean scene ----
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)


def mat(name, base, metallic=0.0, rough=0.6, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m


MAT_BODY = mat("BodyRed", (0.85, 0.12, 0.12), rough=0.45)
MAT_DARK = mat("DarkMetal", (0.08, 0.08, 0.09), metallic=0.6, rough=0.4)
MAT_TIRE = mat("Tire", (0.05, 0.05, 0.05), rough=0.9)
MAT_SEAT = mat("Seat", (0.12, 0.1, 0.1), rough=0.8)
MAT_CHROME = mat("Chrome", (0.7, 0.72, 0.75), metallic=0.9, rough=0.25)
MAT_BATT = mat("BattGreen", (0.1, 0.45, 0.25), rough=0.5)
MAT_LAMP = mat("Lamp", (1, 1, 1), emission=(1.0, 0.9, 0.7), emission_strength=2.0)


def box(name, loc, size, material):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], size[2])
    o.data.materials.append(material)
    return o


def cyl(name, loc, r1, r2, depth, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(
        radius=r1, depth=depth, location=loc, rotation=rot, vertices=16
    )
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    return o


def torus(name, loc, major, minor, material):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor, location=loc, major_segments=24, minor_segments=12
    )
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    return o


def sphere(name, loc, r, material):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=16, ring_count=8)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(material)
    return o


# ---- wheels (axle lateral Y, roll along X). Torus default lies flat: rotate to vertical.
for i, wx in enumerate((-0.65, 0.65)):
    w = torus(f"Wheel_{i}", (wx, 0.0, 0.4), 0.32, 0.07, MAT_TIRE)
    w.rotation_euler = (math.pi / 2, 0, 0)
    cyl(f"Hub_{i}", (wx, 0.0, 0.4), 0.06, 0.06, 0.1, MAT_CHROME, rot=(math.pi / 2, 0, 0))
    for k in range(3):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(wx, 0.0, 0.4))
        s = bpy.context.active_object
        s.name = f"Spoke_{i}_{k}"
        s.scale = (0.03, 0.03, 0.56)
        s.rotation_euler = (0, k * math.pi / 3, 0)
        s.data.materials.append(MAT_CHROME)

# ---- frame ----
# down tube: from handlebar base (0.55, 0, 0.95) to floorboard front (0.35, 0, 0.35)
bpy.ops.mesh.primitive_cylinder_add(radius=0.045, depth=1.0, vertices=12)
dt = bpy.context.active_object
dt.name = "DownTube"
dt.data.materials.append(MAT_BODY)
dt.location = (0.49, 0.0, 0.675)
dt.rotation_euler = (0, 0.27, 0)
dt.scale = (1, 1, 0.67)
# seat tube
cyl("SeatTube", (-0.25, 0.0, 0.62), 0.045, 0.045, 0.62, MAT_BODY, rot=(0, 0.18, 0))
# top tube
box("TopTube", (0.12, 0.0, 0.88), (0.72, 0.07, 0.07), MAT_BODY)
# floorboard
box("Floor", (0.18, 0.0, 0.32), (0.62, 0.34, 0.07), MAT_DARK)
# rear rack
box("Rack", (-0.62, 0.0, 0.78), (0.4, 0.3, 0.05), MAT_DARK)
# seat
seat = box("Seat", (-0.28, 0.0, 1.0), (0.55, 0.3, 0.12), MAT_SEAT)
# battery box under seat (the swappable pack)
box("BatteryPack", (-0.28, 0.0, 0.72), (0.42, 0.26, 0.3), MAT_BATT)
# handlebar post + bar + grips
cyl("BarPost", (0.58, 0.0, 1.1), 0.035, 0.035, 0.5, MAT_CHROME, rot=(0, -0.15, 0))
bpy.ops.mesh.primitive_cylinder_add(radius=0.03, depth=0.56, vertices=12,
                                    location=(0.6, 0.0, 1.36), rotation=(math.pi / 2, 0, 0))
bar = bpy.context.active_object
bar.name = "HandleBar"
bar.data.materials.append(MAT_CHROME)
box("GripL", (0.6, -0.3, 1.36), (0.07, 0.12, 0.07), MAT_SEAT)
box("GripR", (0.6, 0.3, 1.36), (0.07, 0.12, 0.07), MAT_SEAT)
# headlight
sphere("Headlamp", (0.64, 0.0, 1.2), 0.07, MAT_LAMP)
# front + rear fenders (scaled full tori standing in the wheel plane)
for i, wx in enumerate((-0.65, 0.65)):
    f = torus(f"Fender_{i}", (wx, 0.0, 0.62), 0.36, 0.035, MAT_BODY)
    f.rotation_euler = (math.pi / 2, 0, 0)
    f.scale = (1, 0.55, 1)

print("objects:", len(bpy.context.scene.objects))

# ---- save source .blend + export GLB (Y-up, metres, forward +X) ----
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "boda.blend"))
glb_path = os.path.join(OUT, "boda.glb")
bpy.ops.export_scene.gltf(
    filepath=glb_path, export_format="GLB", use_selection=False, export_yup=True
)
print("exported:", glb_path, os.path.getsize(glb_path), "bytes")

# ---- preview render ----
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 800
scene.render.resolution_y = 600
scene.render.film_transparent = True
scene.render.filepath = os.path.join(OUT, "boda_preview.png")
scene.render.image_settings.file_format = "PNG"
# key light
bpy.ops.object.light_add(type="SUN", location=(4, -6, 8))
sun = bpy.context.active_object
sun.data.energy = 6.0
# fill
bpy.ops.object.light_add(type="SUN", location=(-5, 4, 3))
fill_light = bpy.context.active_object
fill_light.data.energy = 2.5
# camera 3/4 view
bpy.ops.object.camera_add(location=(3.4, -3.8, 2.4))
cam = bpy.context.active_object
scene.camera = cam
# aim at (0, 0, 0.7)
dx, dy, dz = 0 - 3.4, 0 - (-3.8), 0.7 - 2.4
import mathutils

direction = mathutils.Vector((dx, dy, dz))
rot = direction.to_track_quat("-Z", "Y")
cam.rotation_euler = rot.to_euler()
bpy.ops.render.render(write_still=True)
print("preview:", scene.render.filepath)
