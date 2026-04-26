import { describe, expect, it } from "vitest";

import { ConeColor } from "../zenoh/types";
import { centerlineToLineStrip, entityPathForConeColor, groupConesByRerunEntity, point2dTo3d } from "./entityMapping";
import { EntityPath } from "./entityPaths";

describe("entity mapping", () => {
  it("lifts 2D coordinates into 3D", () => {
    expect(point2dTo3d({ x: 1, y: 2 }, 0.03)).toEqual([1, 2, 0.03]);
    expect(centerlineToLineStrip([{ x: 3, y: 4 }])).toEqual([[3, 4, 0.03]]);
  });

  it("groups cone colors by stable entity path", () => {
    expect(entityPathForConeColor(ConeColor.YELLOW)).toBe(EntityPath.conesYellow);
    expect(entityPathForConeColor(ConeColor.BLUE)).toBe(EntityPath.conesBlue);
    expect(entityPathForConeColor(ConeColor.ORANGE_SMALL)).toBe(EntityPath.conesOrangeSmall);
    expect(entityPathForConeColor(ConeColor.ORANGE_BIG)).toBe(EntityPath.conesOrangeBig);
    expect(entityPathForConeColor(ConeColor.UNKNOWN)).toBe(null);
    expect(entityPathForConeColor(99)).toBe(null);

    const groups = groupConesByRerunEntity([
      { x: 1, y: 2, color: ConeColor.YELLOW },
      { x: 3, y: 4, color: ConeColor.BLUE },
      { x: 5, y: 6, color: ConeColor.UNKNOWN },
    ]);
    expect(groups).toMatchObject([
      { points: [[1, 2, 0.0]] },
      { points: [[3, 4, 0.0]] },
      { points: [] },
      { points: [] },
    ]);
  });
});
