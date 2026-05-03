export type SceneAsset = {
  bytes: Uint8Array;
  mediaType: "model/gltf-binary";
};

export type SceneAssets = {
  car: SceneAsset;
};

const ASSET_URLS = {
  car: "/assets/tuwr_edge/tuwr_edge.glb",
};

const CONE_ASSET_URLS = {
  coneYellow: "/assets/cones/traffic-cone-mini-yellow.glb",
  coneBlue: "/assets/cones/traffic-cone-mini-blue.glb",
  coneOrangeSmall: "/assets/cones/traffic-cone-mini-orange.glb",
  coneOrangeBig: "/assets/cones/traffic-cone-big-orange.glb",
};

export async function loadSceneAssets(): Promise<SceneAssets> {
  const car = await loadAsset(ASSET_URLS.car);
  return {
    car,
  };
}

export type ConeAssetKind = "yellow" | "blue" | "orangeSmall" | "orangeBig";

export async function loadConeAsset(kind: ConeAssetKind): Promise<SceneAsset> {
  switch (kind) {
    case "yellow":
      return loadAsset(CONE_ASSET_URLS.coneYellow);
    case "blue":
      return loadAsset(CONE_ASSET_URLS.coneBlue);
    case "orangeSmall":
      return loadAsset(CONE_ASSET_URLS.coneOrangeSmall);
    case "orangeBig":
      return loadAsset(CONE_ASSET_URLS.coneOrangeBig);
  }
}

async function loadAsset(url: string): Promise<SceneAsset> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`unable to load asset ${url}: HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    bytes,
    mediaType: "model/gltf-binary",
  };
}
