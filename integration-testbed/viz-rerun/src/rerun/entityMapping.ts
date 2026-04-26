import { ConeColor, type ConeDatum, type Point2D } from "../zenoh/types";
import { Colors, type Rgba } from "./colors";
import { EntityPath } from "./entityPaths";

export type ConeGroup = {
  entityPath: string;
  color: Rgba;
  points: Array<[number, number, number]>;
};

type ConeEntityPath = string | null;

export function point2dTo3d(point: Point2D, z = 0): [number, number, number] {
  return [point.x, point.y, z];
}

export function centerlineToLineStrip(path: Point2D[]): Array<[number, number, number]> {
  return path.map((point) => point2dTo3d(point, 0.03));
}

export function groupConesByRerunEntity(cones: ConeDatum[]): ConeGroup[] {
  const groups = new Map<string, ConeGroup>([
    [EntityPath.conesYellow, { entityPath: EntityPath.conesYellow, color: Colors.yellowCone, points: [] }],
    [EntityPath.conesBlue, { entityPath: EntityPath.conesBlue, color: Colors.blueCone, points: [] }],
    [EntityPath.conesOrangeSmall, { entityPath: EntityPath.conesOrangeSmall, color: Colors.orangeCone, points: [] }],
    [EntityPath.conesOrangeBig, { entityPath: EntityPath.conesOrangeBig, color: Colors.orangeCone, points: [] }],
  ]);
  for (const cone of cones) {
    const entityPath = entityPathForConeColor(cone.color);
    if (!entityPath) {
      continue;
    }
    groups.get(entityPath)?.points.push(point2dTo3d(cone, 0.0));
  }
  return Array.from(groups.values());
}

export function entityPathForConeColor(color: number): ConeEntityPath {
  switch (color) {
    case ConeColor.YELLOW:
      return EntityPath.conesYellow;
    case ConeColor.BLUE:
      return EntityPath.conesBlue;
    case ConeColor.ORANGE_SMALL:
      return EntityPath.conesOrangeSmall;
    case ConeColor.ORANGE_BIG:
      return EntityPath.conesOrangeBig;
    default:
      return null;
  }
}
