# Mesh Viewer

Mesh Viewer is a lightweight browser app for inspecting `.glb` models in the
PRISM integration testbed. It uses Three.js to render a loaded mesh, lets you
orbit around it with the mouse, and shows a small HUD with file status and
frame hints. It also lists the mesh extensions found in the loaded `.glb`.

It is intended for quick visual checks of vehicle meshes and related assets,
including the TUWR Edge-inspired racecar model used in this testbed. The
model was adapted from one created by MAD Formula Team (University Carlos III
of Madrid).
The viewer uses the ROS REP-103 coordinate frame convention.

## Screenshot

The screenshot below shows a Formula One Student racecar adapted to resemble
the TUWR Edge, based on a model created by MAD Formula Team (University Carlos
III de Madrid).

![Mesh Viewer screenshot](mesh-viewer.png)

## Run

```sh
npm install
npm run dev
```

## Build

```sh
npm run build
```

## Preview

```sh
npm run preview
```

## Controls

- Drop a `.glb` file into the page or click the upload button.
- Drag to orbit around the model.
- Scroll to zoom.
- Press `c` to toggle the coordinate frame / axes overlay.

## Troubleshooting

- If the viewer stays on "Waiting for a .glb file", load a binary glTF file
  with a `.glb` extension.
- If the canvas stays blank, confirm that the browser supports WebGL and that
  the file you loaded contains geometry.
