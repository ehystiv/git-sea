import type { Edge, GraphRow } from "../../lib/bindings";

/** Number of distinct branch colours the palette provides (as `COLOR_COUNT` in the backend). */
export const COLOR_COUNT = 8;

interface Slot {
  expects: string;
  color: number;
}

/**
 * Lane assignment for a graph laid out on the frontend: the same rules as the backend's
 * `src-tauri/src/graph/lanes.rs`, for the views that show a part of the history with a layout of
 * its own (the first-parent view). Commits are pushed children first, one at a time:
 * 1. A commit takes the first lane waiting for it, else the first free lane.
 * 2. Every other lane waiting for it merges into it (`MergeIn`) and is freed.
 * 3. The first parent continues on the same lane, keeping its colour.
 * 4. The other parents join the lane already waiting for them, or open a new one (`ForkOut`).
 * 5. Trailing free lanes are dropped; free lanes in the middle are reused.
 */
export class LaneLayout {
  private lanes: Array<Slot | null> = [];
  private rotate = 0;

  push(id: string, parents: readonly string[]): GraphRow {
    const incoming: number[] = [];
    this.lanes.forEach((slot, i) => {
      if (slot?.expects === id) incoming.push(i);
    });

    let node = incoming[0];
    let color: number;
    if (node === undefined) {
      node = this.freeSlot();
      color = this.pickColor();
      this.lanes[node] = { expects: id, color };
    } else color = this.lanes[node]?.color ?? 0;

    const edges: Edge[] = [];
    this.lanes.forEach((slot, i) => {
      if (!slot) return;
      if (i === node) {
        if (incoming.length > 0) edges.push({ fromLane: i, toLane: i, kind: "In", color });
      } else if (slot.expects === id) edges.push({ fromLane: i, toLane: node, kind: "MergeIn", color: slot.color });
      else edges.push({ fromLane: i, toLane: i, kind: "Through", color: slot.color });
    });
    for (const lane of incoming.slice(1)) this.lanes[lane] = null;

    const [first, ...rest] = parents;
    if (first === undefined) this.lanes[node] = null;
    else {
      this.lanes[node] = { expects: first, color };
      edges.push({ fromLane: node, toLane: node, kind: "Out", color });
      rest.forEach((parent, n) => {
        if (parent === first || rest.slice(0, n).includes(parent)) return;
        let lane = this.lanes.findIndex((slot) => slot?.expects === parent);
        let laneColor: number;
        if (lane < 0) {
          lane = this.freeSlot();
          laneColor = this.pickColor();
          this.lanes[lane] = { expects: parent, color: laneColor };
        } else laneColor = this.lanes[lane]?.color ?? 0;
        edges.push({ fromLane: node, toLane: lane, kind: "ForkOut", color: laneColor });
      });
    }

    while (this.lanes.length > 0 && this.lanes[this.lanes.length - 1] === null) this.lanes.pop();
    return { lane: node, color, edges };
  }

  /** Lowest free lane, opening a new one on the right if every lane is taken. */
  private freeSlot(): number {
    const at = this.lanes.indexOf(null);
    if (at >= 0) return at;
    this.lanes.push(null);
    return this.lanes.length - 1;
  }

  /** Lowest palette colour not used by an active lane; rotates when all are taken. */
  private pickColor(): number {
    const used = new Set(this.lanes.map((slot) => slot?.color));
    for (let c = 0; c < COLOR_COUNT; c++) if (!used.has(c)) return c;
    const color = this.rotate % COLOR_COUNT;
    this.rotate++;
    return color;
  }
}
