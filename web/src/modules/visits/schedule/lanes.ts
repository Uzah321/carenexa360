import type { Visit } from "../../../lib/types";
import { timeToMinutes } from "./time";

export interface Lane {
  index: number;
  count: number;
}

/**
 * Splits a row's overlapping visits into lanes, so a double-up's places (or
 * several open calls at once) sit one above the other instead of on top of
 * each other. Lane count is per cluster of overlapping visits, so a row only
 * thins out where something actually overlaps.
 */
export function assignLanes(visits: Visit[]): { lanes: Map<number, Lane>; maxLanes: number } {
  const lanes = new Map<number, Lane>();
  const sorted = [...visits].sort(
    (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time) || (a.slot ?? 1) - (b.slot ?? 1),
  );

  let cluster: Visit[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  let maxLanes = 1;

  const closeCluster = () => {
    for (const v of cluster) {
      const lane = lanes.get(v.id);
      if (lane) lane.count = laneEnds.length;
    }
    maxLanes = Math.max(maxLanes, laneEnds.length);
    cluster = [];
    laneEnds = [];
  };

  for (const visit of sorted) {
    const start = timeToMinutes(visit.start_time);
    const end = timeToMinutes(visit.end_time);
    if (start >= clusterEnd) closeCluster();

    let index = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (index === -1) {
      index = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[index] = end;
    }
    lanes.set(visit.id, { index, count: 1 });
    cluster.push(visit);
    clusterEnd = Math.max(clusterEnd, end);
  }
  closeCluster();

  return { lanes, maxLanes };
}
