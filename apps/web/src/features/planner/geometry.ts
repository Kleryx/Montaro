type Position = readonly number[];

function squaredDistance(a: Position, b: Position): number {
  const meanLat = (((a[1] ?? 0) + (b[1] ?? 0)) / 2) * (Math.PI / 180);
  const dx = ((a[0] ?? 0) - (b[0] ?? 0)) * Math.cos(meanLat);
  const dy = (a[1] ?? 0) - (b[1] ?? 0);
  return dx * dx + dy * dy;
}

/** Index of the vertex of `line` closest to `point`, looking from vertex `from` onwards. */
export function nearestVertex(line: readonly Position[], point: Position, from = 0): number {
  let best = Math.min(from, Math.max(line.length - 1, 0));
  let bestDistance = Infinity;
  for (let index = best; index < line.length; index += 1) {
    const vertex = line[index];
    if (!vertex) continue;
    const distance = squaredDistance(vertex, point);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

/**
 * Where a point dragged out of the route goes in the waypoint list: the index of the first waypoint
 * after the route section the pointer is on. `waypoints` are the (snapped) positions the route passes
 * through, in order; `null` when the route has no section (fewer than two waypoints).
 */
export function insertionIndex(
  line: readonly Position[],
  waypoints: readonly Position[],
  point: Position,
): number | null {
  if (waypoints.length < 2 || line.length < 2) return null;
  const positions: number[] = [];
  let from = 0;
  for (const waypoint of waypoints) {
    from = nearestVertex(line, waypoint, from);
    positions.push(from);
  }
  const hit = nearestVertex(line, point);
  let section = 0;
  for (let index = 0; index < positions.length - 1; index += 1) {
    if ((positions[index] ?? 0) <= hit) section = index;
  }
  return section + 1;
}
