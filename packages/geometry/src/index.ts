/**
 * @lumencarta/geometry
 *
 * Polygons, curves, walls, Clipper2 binding and visibility polygons. Pure functions over plain
 * point arrays. Must run in Node without a window: no PixiJS, no DOM.
 */
export const PACKAGE_NAME = '@lumencarta/geometry';

export type { Area, Point, Polygon, Ring } from './types';
export {
  areaOf,
  distanceToEdges,
  pointInArea,
  pointInRing,
  polygonArea,
  ringSelfIntersects,
  ringsOf,
  segmentsIntersect,
  signedArea,
} from './measure';
export {
  areasConnect,
  CLIPPER_SCALE,
  closeGaps,
  growRing,
  intersectAreas,
  normalizeArea,
  obstacleArea,
  offsetArea,
  subtractArea,
  unionAll,
  unionAreas,
} from './boolean';
export {
  circleSegments,
  curveTolerancePx,
  DEFAULT_CURVE_TOLERANCE_DD,
  ellipse,
  flattenClosedCurve,
  flattenCubic,
  polygon,
  rectangle,
} from './shapes';
export {
  cleanPolyline,
  wallBand,
  type WallBand,
  type WallBandOptions,
  type WallCap,
  type WallJoin,
} from './wall-band';
export {
  cutPolyline,
  nearestOnPolyline,
  pointAtDistance,
  polylineLength,
  subPolyline,
  type Interval,
  type LinePiece,
  type NearestPoint,
  type PolylinePoint,
} from './polyline';
export { ObstacleIndex, type Obstacle, type TurnedBox } from './obstacles';
export { pathCurve } from './path-curve';
export { visibilityPolygon, type Segment } from './visibility';
export { wallCorners, type WallCorner } from './wall-corners';
export {
  casterShadow,
  longShadows,
  ringSegments,
  type ShadowCaster,
  type SlopedSegment,
} from './long-shadows';
export {
  isRectangle,
  roofGeometry,
  type RoofFace,
  type RoofForm,
  type RoofGeometry,
  type RoofLine,
} from './roof';
export {
  SkeletonError,
  straightSkeleton,
  type SkeletonArc,
  type SkeletonNode,
  type StraightSkeleton,
} from './straight-skeleton';
export { maskOutline, simplifyRing } from './mask-outline';
export {
  extendEnds,
  wallDrawOrder,
  wallJunctions,
  type WallEnd,
  type WallEnds,
  type WallLine,
} from './wall-junctions';
