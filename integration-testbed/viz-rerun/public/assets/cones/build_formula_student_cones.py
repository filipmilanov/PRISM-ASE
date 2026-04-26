import math
import sys
from pathlib import Path

import bpy


SEGMENTS = 64
ROOT = Path(__file__).resolve().parents[3]
OUTPUT_DIR = ROOT / "public/assets/cones"
BLEND_PATH = OUTPUT_DIR / "formula_student_cones.blend"

ORANGE = (1.0, 0.34, 0.02, 1.0)
YELLOW = (1.0, 0.82, 0.04, 1.0)
BLUE = (0.02, 0.16, 0.95, 1.0)
WHITE = (0.96, 0.96, 0.96, 1.0)
BLACK = (0.06, 0.06, 0.06, 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_principled(material, color, roughness, metallic=0.0):
    material.use_nodes = True
    nodes = material.node_tree.nodes
    bsdf = next((node for node in nodes if node.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    output = next((node for node in nodes if node.type == "OUTPUT_MATERIAL"), None)
    if output is None:
        output = nodes.new("ShaderNodeOutputMaterial")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if not output.inputs["Surface"].is_linked:
        material.node_tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])


def create_material(name, color, roughness):
    material = bpy.data.materials.new(name)
    set_principled(material, color, roughness)
    return material


def create_beveled_base(name, footprint_mm, height_mm, bevel_mm, material):
    footprint = footprint_mm / 1000.0
    height = height_mm / 1000.0
    bevel = bevel_mm / 1000.0

    bpy.ops.mesh.primitive_cube_add(
        location=(0.0, 0.0, height / 2.0),
        size=1.0,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (footprint, footprint, height)
    bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    modifier = obj.modifiers.new(name="Bevel", type="BEVEL")
    modifier.limit_method = "NONE"
    modifier.width = bevel
    modifier.segments = 4
    modifier.profile = 0.7
    bpy.ops.object.modifier_apply(modifier=modifier.name)

    obj.data.materials.append(material)
    obj.data.use_auto_smooth = True
    bpy.ops.object.shade_smooth()
    return obj


def lerp(a, b, t):
    return a + (b - a) * t


def in_bands(z, bands):
    return any(start <= z < end for start, end in bands)


def build_body_mesh(
    name,
    base_z_mm,
    collar_z_mm,
    top_z_mm,
    base_radius_mm,
    collar_radius_mm,
    top_radius_mm,
    bands_mm,
    band_offset_mm,
    body_material,
    band_material,
):
    base_z = base_z_mm / 1000.0
    collar_z = collar_z_mm / 1000.0
    top_z = top_z_mm / 1000.0
    base_radius = base_radius_mm / 1000.0
    collar_radius = collar_radius_mm / 1000.0
    top_radius = top_radius_mm / 1000.0
    band_offset = band_offset_mm / 1000.0
    bands = [(start / 1000.0, end / 1000.0) for start, end in bands_mm]

    z_values = sorted({base_z, collar_z, top_z} | {value / 1000.0 for band in bands_mm for value in band})

    def radius_at(z):
        if z <= collar_z:
            if collar_z == base_z:
                radius = collar_radius
            else:
                radius = lerp(base_radius, collar_radius, (z - base_z) / (collar_z - base_z))
        else:
            radius = lerp(collar_radius, top_radius, (z - collar_z) / (top_z - collar_z))
        if in_bands(z, bands):
            radius += band_offset
        return radius

    verts = []
    for z in z_values:
        radius = radius_at(z)
        for index in range(SEGMENTS):
            angle = (2.0 * math.pi * index) / SEGMENTS
            verts.append((radius * math.cos(angle), radius * math.sin(angle), z))

    bottom_center = len(verts)
    verts.append((0.0, 0.0, base_z))
    top_center = len(verts)
    verts.append((0.0, 0.0, top_z))

    faces = []
    materials = [body_material, band_material]
    for index in range(len(z_values) - 1):
        z0 = z_values[index]
        z1 = z_values[index + 1]
        mid = (z0 + z1) / 2.0
        material_index = 1 if in_bands(mid, bands) else 0
        ring0 = index * SEGMENTS
        ring1 = (index + 1) * SEGMENTS
        for seg in range(SEGMENTS):
            a = ring0 + seg
            b = ring0 + ((seg + 1) % SEGMENTS)
            c = ring1 + ((seg + 1) % SEGMENTS)
            d = ring1 + seg
            faces.append((a, b, c, d))

    for seg in range(SEGMENTS):
        faces.append((bottom_center, (seg + 1) % SEGMENTS, seg))
    for seg in range(SEGMENTS):
        ring = (len(z_values) - 1) * SEGMENTS
        faces.append((top_center, ring + seg, ring + ((seg + 1) % SEGMENTS)))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.use_auto_smooth = True

    mesh.materials.append(body_material)
    mesh.materials.append(band_material)

    for poly_index, polygon in enumerate(mesh.polygons):
        if poly_index < (len(z_values) - 1) * SEGMENTS:
            z0 = z_values[poly_index // SEGMENTS]
            z1 = z_values[poly_index // SEGMENTS + 1]
            mid = (z0 + z1) / 2.0
            polygon.material_index = 1 if in_bands(mid, bands) else 0
        else:
            polygon.material_index = 0

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth()
    return obj


def create_cone_collection(name):
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    return collection


def link_object_to_collection(obj, collection):
    for old_collection in list(obj.users_collection):
        old_collection.objects.unlink(obj)
    collection.objects.link(obj)


def build_cone_variant(spec):
    collection = create_cone_collection(spec["collection"])

    base_material = create_material(spec["base_material_name"], spec["body_color"], 0.55)
    body_material = base_material
    band_material = create_material(spec["band_material_name"], spec["band_color"], 0.38)

    base = create_beveled_base(
        spec["base_name"],
        spec["footprint_mm"],
        spec["base_height_mm"],
        spec["base_bevel_mm"],
        base_material,
    )
    link_object_to_collection(base, collection)

    body = build_body_mesh(
        spec["body_name"],
        spec["base_height_mm"],
        spec["collar_peak_mm"],
        spec["height_mm"],
        spec["body_bottom_radius_mm"],
        spec["collar_radius_mm"],
        spec["top_radius_mm"],
        spec["bands_mm"],
        spec["band_offset_mm"],
        body_material,
        band_material,
    )
    link_object_to_collection(body, collection)
    return collection


def select_collection_objects(collection):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in collection.objects:
        if obj.type == "MESH":
            obj.select_set(True)


def export_variant(collection, fbx_path, glb_path):
    select_collection_objects(collection)
    bpy.context.view_layer.objects.active = next(obj for obj in collection.objects if obj.type == "MESH")
    bpy.ops.export_scene.fbx(
        filepath=str(fbx_path),
        use_selection=True,
        object_types={"MESH"},
        use_mesh_modifiers=True,
        add_leaf_bones=False,
        bake_space_transform=False,
        apply_unit_scale=True,
        axis_forward="-Z",
        axis_up="Y",
        path_mode="COPY",
        embed_textures=False,
        use_mesh_edges=False,
        use_tspace=False,
        mesh_smooth_type="FACE",
        use_custom_props=False,
        use_metadata=False,
    )
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=False,
        export_apply=True,
        export_materials="EXPORT",
        use_selection=True,
    )


def main():
    reset_scene()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    variants = [
        {
            "collection": "traffic_cone_big_orange",
            "base_name": "traffic_cone_big_orange_base",
            "body_name": "traffic_cone_big_orange_body",
            "base_material_name": "traffic_orange_pvc",
            "band_material_name": "traffic_white_foil",
            "body_color": ORANGE,
            "band_color": WHITE,
            "footprint_mm": 285,
            "base_height_mm": 28,
            "base_bevel_mm": 5,
            "collar_peak_mm": 46,
            "body_bottom_radius_mm": 92.5,
            "collar_radius_mm": 105.0,
            "top_radius_mm": 21.0,
            "height_mm": 505,
            "band_offset_mm": 1.0,
            "bands_mm": [(165, 250), (305, 390)],
        },
        {
            "collection": "traffic_cone_mini_yellow",
            "base_name": "traffic_cone_mini_yellow_base",
            "body_name": "traffic_cone_mini_yellow_body",
            "base_material_name": "traffic_yellow_pvc",
            "band_material_name": "traffic_black_foil",
            "body_color": YELLOW,
            "band_color": BLACK,
            "footprint_mm": 228,
            "base_height_mm": 20,
            "base_bevel_mm": 4,
            "collar_peak_mm": 34,
            "body_bottom_radius_mm": 66.0,
            "collar_radius_mm": 82.5,
            "top_radius_mm": 16.0,
            "height_mm": 325,
            "band_offset_mm": 1.0,
            "bands_mm": [(160, 220)],
        },
        {
            "collection": "traffic_cone_mini_blue",
            "base_name": "traffic_cone_mini_blue_base",
            "body_name": "traffic_cone_mini_blue_body",
            "base_material_name": "traffic_blue_pvc",
            "band_material_name": "traffic_white_foil",
            "body_color": BLUE,
            "band_color": WHITE,
            "footprint_mm": 228,
            "base_height_mm": 20,
            "base_bevel_mm": 4,
            "collar_peak_mm": 34,
            "body_bottom_radius_mm": 66.0,
            "collar_radius_mm": 82.5,
            "top_radius_mm": 16.0,
            "height_mm": 325,
            "band_offset_mm": 1.0,
            "bands_mm": [(160, 220)],
        },
        {
            "collection": "traffic_cone_mini_orange",
            "base_name": "traffic_cone_mini_orange_base",
            "body_name": "traffic_cone_mini_orange_body",
            "base_material_name": "traffic_orange_pvc_small",
            "band_material_name": "traffic_white_foil_small",
            "body_color": ORANGE,
            "band_color": WHITE,
            "footprint_mm": 230,
            "base_height_mm": 20,
            "base_bevel_mm": 4,
            "collar_peak_mm": 34,
            "body_bottom_radius_mm": 66.0,
            "collar_radius_mm": 82.5,
            "top_radius_mm": 16.0,
            "height_mm": 305,
            "band_offset_mm": 1.0,
            "bands_mm": [(150, 235)],
        },
    ]

    collections = [build_cone_variant(spec) for spec in variants]
    export_names = {
        "traffic_cone_big_orange": "traffic-cone-big-orange",
        "traffic_cone_mini_yellow": "traffic-cone-mini-yellow",
        "traffic_cone_mini_blue": "traffic-cone-mini-blue",
        "traffic_cone_mini_orange": "traffic-cone-mini-orange",
    }

    for spec, collection in zip(variants, collections):
        stem = export_names[spec["collection"]]
        export_variant(
            collection,
            OUTPUT_DIR / f"{stem}.fbx",
            OUTPUT_DIR / f"{stem}.glb",
        )

    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))


if __name__ == "__main__":
    main()
