export type Rgba = [number, number, number, number];

export const Colors = {
  chassis: [210, 28, 42, 255] as Rgba,
  wing: [26, 28, 32, 255] as Rgba,
  wheel: [12, 13, 15, 255] as Rgba,
  yellowCone: [255, 214, 10, 255] as Rgba,
  blueCone: [45, 115, 255, 255] as Rgba,
  orangeCone: [255, 130, 36, 255] as Rgba,
  unknownCone: [150, 158, 166, 255] as Rgba,
  centerline: [130, 232, 135, 255] as Rgba,
} as const;
