import math
import sys
import shutil
from pathlib import Path

import bpy
from bpy_extras import node_shader_utils as nsu
from mathutils import Matrix, Vector


LIVERY = (1.0, 0.4, 0.0, 1.0)
OFF_WHITE = (0.76, 0.76, 0.77, 1.0)
DARK = (0.08, 0.08, 0.085, 1.0)
MID_GREY = (0.18, 0.18, 0.19, 1.0)
LIGHT_GREY = (0.28, 0.28, 0.30, 1.0)
BLACK = (0.035, 0.035, 0.04, 1.0)
LOGO_TEXTURE_PATH = Path(__file__).resolve().with_name("tu_wien.png")
TARGET_CAR_LENGTH_MM = 3000.0
DEFAULT_DECAL_EXPORT_METHOD = "geometry_cutout"
DECAL_EXPORT_METHODS = {"geometry_cutout", "baked_opaque", "transparent"}
LOGO_MATTE_COLOR = (0.16, 0.16, 0.17, 1.0)
LOGO_MASK_RESOLUTION = 512

ADS_DV_MATERIAL_COLORS = {
    "Material Air Filter": DARK,
    "Material Alloy": LIGHT_GREY,
    "Material ARB/shaft": MID_GREY,
    "Material Blue Button": LIVERY,
    "Material bolts": MID_GREY,
    "Material Brake discs": (0.38, 0.38, 0.40, 1.0),
    "Material bumpstop": DARK,
    "Material Carbon fibre": DARK,
    "Material CF Outside": DARK,
    "Material damper": MID_GREY,
    "Material display": DARK,
    "Material Green plastic": LIVERY,
    "Material handle": OFF_WHITE,
    "Material Headrest": DARK,
    "Material Hub": LIGHT_GREY,
    "Material LED": LIVERY,
    "Material Pads": (0.16, 0.16, 0.17, 1.0),
    "Material Plastic": OFF_WHITE,
    "Material Quick Release": LIGHT_GREY,
    "Material Radiator": MID_GREY,
    "Material Red Plastic": LIVERY,
    "Material Rim": LIGHT_GREY,
    "Material Rubber": BLACK,
    "Material Skin": OFF_WHITE,
    "Material Spring": MID_GREY,
    "Material suspension metal": MID_GREY,
    "Material tabs": MID_GREY,
    "Material tubular": MID_GREY,
    "Material White Plastic": OFF_WHITE,
}

SIMPLIFIED_MATERIALS = {
    "orange_body": {
        "color": LIVERY,
        "roughness": 0.32,
        "specular": 0.48,
        "clearcoat": 0.35,
        "clearcoat_roughness": 0.08,
    },
    "off_white": {
        "color": OFF_WHITE,
        "roughness": 0.62,
        "specular": 0.42,
        "clearcoat": 0.0,
    },
    "carbon": {
        "color": (0.16, 0.16, 0.17, 1.0),
        "roughness": 0.88,
        "specular": 0.26,
        "clearcoat": 0.0,
    },
    "rim_metal": {
        "color": (0.62, 0.62, 0.64, 1.0),
        "roughness": 0.16,
        "metallic": 0.96,
        "specular": 0.52,
    },
    "hub_metal": {
        "color": (0.48, 0.48, 0.50, 1.0),
        "roughness": 0.24,
        "metallic": 0.92,
        "specular": 0.5,
    },
    "fastener_metal": {
        "color": (0.34, 0.34, 0.36, 1.0),
        "roughness": 0.28,
        "metallic": 0.9,
        "specular": 0.48,
    },
    "structure_metal": {
        "color": (0.40, 0.40, 0.42, 1.0),
        "roughness": 0.34,
        "metallic": 0.86,
        "specular": 0.5,
    },
    "brake_disc": {
        "color": (0.21, 0.21, 0.22, 1.0),
        "roughness": 0.58,
        "metallic": 0.76,
        "specular": 0.44,
    },
    "brake_pad": {
        "color": (0.11, 0.11, 0.12, 1.0),
        "roughness": 0.9,
        "metallic": 0.0,
        "specular": 0.2,
    },
    "rubber": {
        "color": BLACK,
        "roughness": 0.96,
        "specular": 0.22,
    },
    "glass": {
        "color": (0.05, 0.05, 0.055, 0.12),
        "roughness": 0.04,
        "specular": 0.5,
        "transmission": 0.95,
        "ior": 1.45,
        "alpha": 0.12,
    },
    "accent": {
        "color": LIVERY,
        "roughness": 0.38,
        "specular": 0.5,
        "clearcoat": 0.22,
        "clearcoat_roughness": 0.05,
    },
}


def patch_fbx_importer():
    orig_set = nsu.ShaderImageTextureWrapper.image.fset

    def safe_set(self, image):
        try:
            return orig_set(self, image)
        except Exception as exc:
            if "Non-Color" not in str(exc):
                raise
            try:
                self.node_image.image = image
            except Exception:
                pass

    nsu.ShaderImageTextureWrapper.image = property(
        nsu.ShaderImageTextureWrapper.image.fget,
        safe_set,
    )


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def clean_output_dir(output_dir):
    if not output_dir.exists():
        return
    protected_names = {
        "build_tuwr_edge.py",
        "build_tuwr_edge.sh",
        "optimize_tuwr_edge.sh",
        "mftc3.fbx",
        "tu_wien.png",
        "tuwr_edge.min.glb",
    }
    for child in output_dir.iterdir():
        if child.name in protected_names:
            continue
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()


def scene_bbox():
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh objects were imported")

    corners = []
    for obj in meshes:
        corners.extend(obj.matrix_world @ Vector(corner) for corner in obj.bound_box)

    mins = [min(v[i] for v in corners) for i in range(3)]
    maxs = [max(v[i] for v in corners) for i in range(3)]
    return mins, maxs, [maxs[i] - mins[i] for i in range(3)]


def scale_imported_scene_to_target_length(target_length_mm):
    _, _, dimensions = scene_bbox()
    current_length_m = max(dimensions[0], dimensions[1])
    if current_length_m <= 0.0:
        raise RuntimeError("Imported scene has zero horizontal extent")
    target_length_m = target_length_mm / 1000.0
    scale_factor = target_length_m / current_length_m

    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.context.scene.tool_settings.transform_pivot_point = "CURSOR"
    bpy.context.scene.cursor.location = (0.0, 0.0, 0.0)
    bpy.ops.transform.resize(value=(scale_factor, scale_factor, scale_factor))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def align_scene_to_rep103_vehicle_frame():
    roots = [obj for obj in bpy.data.objects if obj.parent is None]
    if not roots:
        raise RuntimeError("No root objects were imported")

    rotation = Matrix.Rotation(math.pi / 2.0, 4, "Z")
    for obj in roots:
        obj.matrix_world = rotation @ obj.matrix_world

    bpy.ops.object.select_all(action="DESELECT")
    for obj in roots:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = roots[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)


def translate_scene_to_ground():
    mins, _, _ = scene_bbox()
    z_offset = -mins[2]
    if abs(z_offset) <= 1e-9:
        return

    roots = [obj for obj in bpy.data.objects if obj.parent is None]
    if not roots:
        raise RuntimeError("No root objects were imported")

    for obj in roots:
        obj.location.z += z_offset

    bpy.context.view_layer.update()


def make_material(
    name,
    color,
    roughness=0.5,
    metallic=0.0,
    alpha=1.0,
    specular=0.5,
    clearcoat=0.0,
    clearcoat_roughness=0.0,
    transmission=0.0,
    transmission_roughness=0.0,
    ior=1.45,
):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    set_bsdf_input(bsdf, "Specular", specular)
    set_bsdf_input(bsdf, "Clearcoat", clearcoat)
    set_bsdf_input(bsdf, "Clearcoat Roughness", clearcoat_roughness)
    set_bsdf_input(bsdf, "Transmission", transmission)
    set_bsdf_input(bsdf, "Transmission Roughness", transmission_roughness)
    set_bsdf_input(bsdf, "IOR", ior)
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        material.blend_method = "BLEND"
        material.shadow_method = "HASHED"
    return material


def load_texture_image(path):
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = "sRGB"
    image.pack()
    return image


def prepare_logo_texture(path, matte_color, baked_opaque=False):
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = "sRGB"
    pixels = list(image.pixels[:])
    matte_r, matte_g, matte_b, _ = matte_color
    for idx in range(0, len(pixels), 4):
        r, g, b, a = pixels[idx : idx + 4]
        if a <= 0.0:
            pixels[idx] = matte_r
            pixels[idx + 1] = matte_g
            pixels[idx + 2] = matte_b
            pixels[idx + 3] = 1.0 if baked_opaque else 0.0
        elif baked_opaque:
            pixels[idx + 3] = 1.0
    image.pixels[:] = pixels
    image.pack()
    return image


def build_logo_alpha_mask(path, target_resolution=LOGO_MASK_RESOLUTION):
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = "sRGB"
    source_width, source_height = image.size
    target_width = min(target_resolution, source_width)
    target_height = max(1, round(target_width * source_height / source_width))
    if source_width != target_width or source_height != target_height:
        image.scale(target_width, target_height)

    pixels = list(image.pixels[:])
    mask = []
    for y in range(target_height):
        row = []
        row_offset = y * target_width * 4
        for x in range(target_width):
            alpha = pixels[row_offset + x * 4 + 3]
            row.append(alpha > 0.05)
        mask.append(row)
    return image, mask


def mask_to_rectangles(mask):
    rectangles = []
    active = {}
    height = len(mask)
    width = len(mask[0]) if height else 0

    for y in range(height):
        row = mask[y]
        segments = []
        x = 0
        while x < width:
            if not row[x]:
                x += 1
                continue
            start = x
            while x < width and row[x]:
                x += 1
            segments.append((start, x))

        next_active = {}
        for segment in segments:
            rect = active.pop(segment, None)
            if rect is None:
                rect = {"x0": segment[0], "x1": segment[1], "y0": y, "y1": y + 1}
            else:
                rect["y1"] = y + 1
            next_active[segment] = rect

        rectangles.extend(active.values())
        active = next_active

    rectangles.extend(active.values())
    return rectangles


def create_logo_cutout_mesh(name, image_path, material, decal_size, resolution=LOGO_MASK_RESOLUTION):
    image, mask = build_logo_alpha_mask(image_path, target_resolution=resolution)
    rectangles = mask_to_rectangles(mask)
    width, height = image.size
    if width <= 0 or height <= 0:
        raise RuntimeError("Logo texture has invalid dimensions")

    vertices = []
    faces = []
    for rect in rectangles:
        x0 = (rect["x0"] / width - 0.5) * decal_size
        x1 = (rect["x1"] / width - 0.5) * decal_size
        y0 = (rect["y0"] / height - 0.5) * decal_size
        y1 = (rect["y1"] / height - 0.5) * decal_size
        base = len(vertices)
        vertices.extend(
            [
                (x0, y0, 0.0),
                (x1, y0, 0.0),
                (x1, y1, 0.0),
                (x0, y1, 0.0),
            ]
        )
        faces.append((base, base + 1, base + 2, base + 3))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    apply_material(obj, material)
    return obj


def apply_material(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)


def clear_color_attributes(obj):
    mesh = obj.data
    for attr in list(getattr(mesh, "color_attributes", [])):
        mesh.color_attributes.remove(attr)
    for attr in list(getattr(mesh, "vertex_colors", [])):
        mesh.vertex_colors.remove(attr)


def set_bsdf_input(bsdf, name, value):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = value


def recolor_imported_materials(color_map):
    for material in bpy.data.materials:
        color = color_map.get(material.name)
        if not color:
            continue
        material.diffuse_color = color
        if material.use_nodes and material.node_tree:
            bsdf = material.node_tree.nodes.get("Principled BSDF")
            if bsdf and "Base Color" in bsdf.inputs:
                bsdf.inputs["Base Color"].default_value = color
                if "Alpha" in bsdf.inputs:
                    bsdf.inputs["Alpha"].default_value = color[3]


def make_simplified_material(name, spec):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    output.location = (260, 0)
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (0, 0)
    tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    tree.nodes.active = output
    if hasattr(output, "is_active_output"):
        output.is_active_output = True
    color = spec["color"]
    material.diffuse_color = color
    set_bsdf_input(bsdf, "Base Color", color)
    set_bsdf_input(bsdf, "Roughness", spec.get("roughness", 0.55))
    set_bsdf_input(bsdf, "Metallic", spec.get("metallic", 0.0))
    set_bsdf_input(bsdf, "Specular", spec.get("specular", 0.5))
    set_bsdf_input(bsdf, "Clearcoat", spec.get("clearcoat", 0.0))
    set_bsdf_input(bsdf, "Clearcoat Roughness", spec.get("clearcoat_roughness", 0.0))
    set_bsdf_input(bsdf, "Transmission", spec.get("transmission", 0.0))
    set_bsdf_input(bsdf, "Transmission Roughness", spec.get("transmission_roughness", 0.0))
    set_bsdf_input(bsdf, "IOR", spec.get("ior", 1.45))
    alpha = spec.get("alpha", color[3])
    if alpha < 1.0 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        material.blend_method = "BLEND"
        material.shadow_method = "HASHED"
    else:
        material.blend_method = "OPAQUE"
    return material


def classify_object_material(name):
    lname = name.lower()
    if any(key in lname for key in ("tyre", "tire", "rubber")):
        return "rubber"
    if any(key in lname for key in ("display", "glass", "windshield", "visor")):
        return "glass"
    if "brake disc" in lname or "brakedisc" in lname:
        return "brake_disc"
    if "brake pad" in lname or "brakepad" in lname:
        return "brake_pad"
    if "rw" in lname and "endplate" in lname:
        return "carbon"
    if "rim" in lname or "wheel" in lname:
        return "rim_metal"
    if "hub" in lname:
        return "hub_metal"
    if any(key in lname for key in ("lugs", "nuts", "bolt", "bolts", "screw", "screws")):
        return "fastener_metal"
    if any(key in lname for key in ("carbon", "cf", "wing", "flap", "endplate", "undertray", "funnel")):
        return "carbon"
    if any(key in lname for key in ("shaft", "wishbone", "rocker", "damper", "spring", "suspension", "tab", "tube", "arb", "column", "handle", "release", "jacking", "quick", "metal", "runner", "exhaust", "radiator", "airfilter", "admission", "support", "hoop")):
        return "structure_metal"
    if any(key in lname for key in ("nose", "sidepod", "engine cover", "rear chassis", "monocoque", "body", "cover", "skin", "seta rojo", "red plastic", "button", "start button", "led")):
        return "orange_body"
    if any(key in lname for key in ("plastic", "dashboard", "seat", "skin")):
        return "off_white"
    return "off_white"


def assign_simplified_materials():
    library = {
        key: make_simplified_material(key, spec)
        for key, spec in SIMPLIFIED_MATERIALS.items()
    }
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        material_key = classify_object_material(obj.name)
        material = library[material_key]
        obj.data.materials.clear()
        obj.data.materials.append(material)
        clear_color_attributes(obj)
        for poly in obj.data.polygons:
            poly.material_index = 0
        uv = obj.data.uv_layers.active
        if uv is None:
            uv = obj.data.uv_layers.new(name="UVMap")
        for loop in uv.data:
            loop.uv = (0.0, 0.0)


def add_cube(name, location, size, material, rotation=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0] / 2.0, size[1] / 2.0, size[2] / 2.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    apply_material(obj, material)
    return obj


def add_cylinder(name, location, radius, depth, material, rotation=(0.0, 0.0, 0.0), vertices=20):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    apply_material(obj, material)
    return obj


def add_plane(name, location, size, material, rotation=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_plane_add(location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0] / 2.0, size[1] / 2.0, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    apply_material(obj, material)
    return obj


def add_sphere(name, location, radius, material, scale=(1.0, 1.0, 1.0), segments=32, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments,
        ring_count=rings,
        radius=radius,
        location=location,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    apply_material(obj, material)
    return obj


def make_logo_material(name, image_path, baked_opaque=False):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = False

    tree = material.node_tree
    tree.nodes.clear()

    output = tree.nodes.new("ShaderNodeOutputMaterial")
    output.location = (260, 0)
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (20, 0)
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.location = (-260, 0)
    tex.image = load_texture_image(image_path)
    tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    tree.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    if baked_opaque:
        material.blend_method = "OPAQUE"
        material.shadow_method = "OPAQUE"
    else:
        material.blend_method = "BLEND"
        material.shadow_method = "HASHED"
    set_bsdf_input(bsdf, "Base Color", (1.0, 1.0, 1.0, 1.0))
    set_bsdf_input(bsdf, "Roughness", 0.42)
    set_bsdf_input(bsdf, "Metallic", 0.0)
    set_bsdf_input(bsdf, "Specular", 0.5)
    return material


def add_rear_wing_logo_decals(side_objects=None, decal_export_method=DEFAULT_DECAL_EXPORT_METHOD):
    baked_opaque = decal_export_method == "baked_opaque"
    transparent = decal_export_method == "transparent"
    geometry_cutout = decal_export_method == "geometry_cutout"

    if geometry_cutout:
        logo_material = make_material(
            "tu_wien_logo",
            (1.0, 1.0, 1.0, 1.0),
            roughness=0.42,
            metallic=0.0,
            alpha=1.0,
            specular=0.5,
        )
    else:
        prepare_logo_texture(LOGO_TEXTURE_PATH, LOGO_MATTE_COLOR, baked_opaque=baked_opaque)
        logo_material = make_logo_material("tu_wien_logo", LOGO_TEXTURE_PATH, baked_opaque=baked_opaque)

    if side_objects is None:
        side_objects = [
            obj
            for obj in bpy.data.objects
            if obj.type == "MESH" and ("rw endplate" in obj.name.lower() or obj.name.lower() in {"rear_left_endplate", "rear_right_endplate"})
        ]

    for obj in side_objects:
        local_corners = [Vector(corner) for corner in obj.bound_box]
        local_mins = [min(v[i] for v in local_corners) for i in range(3)]
        local_maxs = [max(v[i] for v in local_corners) for i in range(3)]
        local_center_x = (local_mins[0] + local_maxs[0]) * 0.5
        local_center_z = (local_mins[2] + local_maxs[2]) * 0.5
        face_extent_x = local_maxs[0] - local_mins[0]
        face_extent_z = local_maxs[2] - local_mins[2]
        face_size = min(face_extent_x, face_extent_z) * 0.86
        decal_size = face_size * 0.8
        local_center_z += decal_size * 0.1  # move decal slightly upwards
        offset = max(0.0005, (local_maxs[1] - local_mins[1]) * 0.01)
        face_positions = [
            ("left", local_mins[1] - offset, math.radians(90.0), 0.0),
            ("right", local_maxs[1] + offset, math.radians(-90.0), math.pi),
        ]
        for suffix, local_y, x_rot, z_rot in face_positions:
            logo_name = f"{obj.name}_logo_{suffix}"
            if geometry_cutout:
                logo = create_logo_cutout_mesh(logo_name, LOGO_TEXTURE_PATH, logo_material, decal_size)
            else:
                logo = add_plane(
                    logo_name,
                    (0.0, 0.0, 0.0),
                    (1.0, 1.0),
                    logo_material,
            )
            logo.parent = obj
            logo.matrix_parent_inverse = Matrix.Identity(4)
            if geometry_cutout:
                logo.matrix_basis = (
                    Matrix.Translation((local_center_x, local_y, local_center_z))
                    @ Matrix.Rotation(x_rot, 4, "X")
                    @ Matrix.Rotation(z_rot, 4, "Z")
                )
            else:
                logo.matrix_basis = (
                    Matrix.Translation((local_center_x, local_y, local_center_z))
                    @ Matrix.Rotation(x_rot, 4, "X")
                    @ Matrix.Rotation(z_rot, 4, "Z")
                    @ Matrix.Diagonal((decal_size, decal_size, 1.0, 1.0))
                )


def export_geometry_only(input_fbx, output_dir, stem, decal_export_method=DEFAULT_DECAL_EXPORT_METHOD):
    reset_scene()
    patch_fbx_importer()
    bpy.ops.import_scene.fbx(filepath=str(input_fbx), use_image_search=False)
    scale_imported_scene_to_target_length(TARGET_CAR_LENGTH_MM)
    align_scene_to_rep103_vehicle_frame()
    assign_simplified_materials()
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            clear_color_attributes(obj)
    add_rear_wing_logo_decals(decal_export_method=decal_export_method)
    translate_scene_to_ground()

    clean_output_dir(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output_dir / f"{stem}.glb"),
        export_format="GLB",
        export_yup=False,
        export_apply=True,
        export_materials="EXPORT",
    )

def export_colored_fbx(input_fbx, output_dir, stem, color_map, decal_export_method=DEFAULT_DECAL_EXPORT_METHOD):
    reset_scene()
    patch_fbx_importer()
    bpy.ops.import_scene.fbx(filepath=str(input_fbx), use_image_search=False)
    scale_imported_scene_to_target_length(TARGET_CAR_LENGTH_MM)
    align_scene_to_rep103_vehicle_frame()
    assign_simplified_materials()
    add_rear_wing_logo_decals(decal_export_method=decal_export_method)
    translate_scene_to_ground()

    clean_output_dir(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output_dir / f"{stem}.glb"),
        export_format="GLB",
        export_yup=False,
        export_apply=True,
        export_materials="EXPORT",
    )
    bpy.ops.export_scene.fbx(
        filepath=str(output_dir / f"{stem}.fbx"),
        use_selection=False,
        object_types={"ARMATURE", "MESH"},
        use_mesh_modifiers=True,
        use_armature_deform_only=False,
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


def main(argv):
    if len(argv) not in {4, 5}:
        raise SystemExit(
            "usage: blender --background --python build_tuwr_edge.py -- <source.fbx> <output_dir> <stem> <detailed|colored> [<baked_opaque|transparent>]"
        )

    input_fbx = Path(argv[0]).resolve()
    output_dir = Path(argv[1]).resolve()
    stem = argv[2]
    mode = argv[3]
    decal_export_method = argv[4] if len(argv) == 5 else DEFAULT_DECAL_EXPORT_METHOD

    if decal_export_method not in DECAL_EXPORT_METHODS:
        raise SystemExit("decal export method must be geometry_cutout, baked_opaque or transparent")

    if mode == "detailed":
        export_geometry_only(input_fbx, output_dir, stem, decal_export_method=decal_export_method)
    elif mode == "colored":
        export_colored_fbx(input_fbx, output_dir, stem, ADS_DV_MATERIAL_COLORS, decal_export_method=decal_export_method)
    else:
        raise SystemExit("mode must be detailed or colored")


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:])
