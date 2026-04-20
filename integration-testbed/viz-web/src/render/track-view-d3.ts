import { line, scaleLinear, select } from "d3";

import type { CarDatum, ConeDatum, Point2D } from "../types.ts";

type Bounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export class TrackViewD3 {
  private readonly width = 960;
  private readonly height = 640;
  private readonly padding = 48;
  private readonly svg;
  private readonly pathLayer;
  private readonly conesLayer;
  private readonly carLayer;
  private readonly emptyState;

  private xScale = scaleLinear([0, 1], [this.padding, this.width - this.padding]);
  private yScale = scaleLinear([0, 1], [this.height - this.padding, this.padding]);
  private cones: ConeDatum[] = [];
  private path: Point2D[] = [];
  private car: CarDatum | null = null;

  constructor(private readonly root: HTMLElement) {
    this.svg = select(this.root).append("svg")
      .attr("class", "track-view")
      .attr("viewBox", `0 0 ${this.width} ${this.height}`)
      .attr("aria-label", "PRISM track viewer");
    this.pathLayer = this.svg.append("g").attr("class", "path-layer");
    this.conesLayer = this.svg.append("g").attr("class", "cones-layer");
    this.carLayer = this.svg.append("g").attr("class", "car-layer");
    this.emptyState = this.svg.append("text")
      .attr("class", "empty-state")
      .attr("x", this.width / 2)
      .attr("y", this.height / 2)
      .attr("text-anchor", "middle")
      .text("Waiting for track geometry...");

    const carMarker = this.carLayer.append("g").attr("class", "car-marker").style("display", "none");
    carMarker.append("polygon").attr("points", "16,0 -12,9 -7,0 -12,-9");
    carMarker.append("circle").attr("r", 3.5).attr("cx", -3).attr("cy", 0);
  }

  setTrack(cones: ConeDatum[], path: Point2D[]): void {
    this.cones = cones;
    this.path = path;
    this.recomputeScales();
    this.renderTrack();
    if (this.car) {
      this.setCar(this.car);
    }
  }

  setCar(car: CarDatum): void {
    this.car = car;
    const marker = this.carLayer.select<SVGGElement>(".car-marker");
    marker
      .style("display", null)
      .attr(
        "transform",
        `translate(${this.xScale(car.x)},${this.yScale(car.y)}) rotate(${-car.yaw * 180 / Math.PI})`,
      );
  }

  private recomputeScales(): void {
    const points = [...this.cones, ...this.path];
    if (points.length === 0) {
      return;
    }

    const bounds = boundsFor(points);
    const width = Math.max(bounds.maxX - bounds.minX, 1);
    const height = Math.max(bounds.maxY - bounds.minY, 1);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const innerWidth = this.width - (2 * this.padding);
    const innerHeight = this.height - (2 * this.padding);
    const metersPerPixel = Math.max(width / innerWidth, height / innerHeight);
    const fittedWidth = innerWidth * metersPerPixel;
    const fittedHeight = innerHeight * metersPerPixel;
    const margin = 2.5;

    this.xScale = scaleLinear(
      [centerX - (fittedWidth / 2) - margin, centerX + (fittedWidth / 2) + margin],
      [this.padding, this.width - this.padding],
    );
    this.yScale = scaleLinear(
      [centerY - (fittedHeight / 2) - margin, centerY + (fittedHeight / 2) + margin],
      [this.height - this.padding, this.padding],
    );
  }

  private renderTrack(): void {
    const hasTrack = this.path.length > 0 || this.cones.length > 0;
    this.emptyState.style("display", hasTrack ? "none" : null);

    const pathLine = line<Point2D>()
      .x((point: Point2D) => this.xScale(point.x))
      .y((point: Point2D) => this.yScale(point.y));

    this.pathLayer.selectAll<SVGPathElement, Point2D[]>(".global-path")
      .data(this.path.length > 0 ? [this.path] : [])
      .join("path")
      .attr("class", "global-path")
      .attr("d", (points: Point2D[]) => pathLine(points) ?? "");

    this.conesLayer.selectAll<SVGCircleElement, ConeDatum>("circle")
      .data(this.cones)
      .join("circle")
      .attr("class", (cone: ConeDatum) => `cone cone-${coneClass(cone.color)}`)
      .attr("r", 4.5)
      .attr("cx", (cone: ConeDatum) => this.xScale(cone.x))
      .attr("cy", (cone: ConeDatum) => this.yScale(cone.y));
  }
}

function boundsFor(points: Point2D[]): Bounds {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  return { minX, maxX, minY, maxY };
}

function coneClass(color: number): string {
  switch (color) {
    case 1:
      return "yellow";
    case 2:
      return "blue";
    case 3:
    case 4:
      return "orange";
    default:
      return "unknown";
  }
}
