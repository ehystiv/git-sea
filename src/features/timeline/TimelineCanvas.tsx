import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { CommitSummary } from "../../lib/bindings";
import { useWindowFocused } from "../../lib/windowFocus";
import type { Emphasis } from "../graph/emphasis";
import type { GraphCanvasHandle } from "../graph/GraphCanvas";
import type { GraphIndex } from "../graph/GraphIndex";
import { MINIMAP_H, MINIMAP_W } from "../graph/minimapMath";
import { Minimap } from "../graph/MinimapOverlay";
import minimapStyles from "../graph/MinimapOverlay.module.css";
import { ZoomControls } from "../graph/ZoomControls";
import { CommitAnnouncer } from "../graph/CommitAnnouncer";
import { useT } from "../../lib/i18n";
import { timelineMinimap } from "./minimap";
import { DOCK_HANDLE } from "../dock/DockController";
import { useDockedWidgets } from "../dock/useDockedWidgets";
import { AXIS_H } from "./view";
import { TimelineController } from "./TimelineController";
import styles from "./TimelineCanvas.module.css";

interface TimelineCanvasProps {
  index: GraphIndex;
  /** Changes whenever the index gets new data. */
  version: number;
  /** Commit to show as selected when the canvas is created (e.g. after switching views). */
  initialSelectedId: string | null;
  /** False for a tab in the background: it keeps its state, stands still and ignores the keyboard. */
  active: boolean;
  /** False for the view of a split that does not have the keyboard. */
  keyboard: boolean;
  /** The overview in a corner; left out when two repositories share the window. */
  minimap: boolean;
  /** Dots travelling along the links. */
  flow: boolean;
  /** Commits to keep bright while the rest fades; built for `index`. */
  emphasis: Emphasis | null;
  onSelect: (commit: CommitSummary | null) => void;
  /** ⇧-click on another commit than the selected one. */
  onCompare?: (commit: CommitSummary) => void;
  /** Right-click on a commit, at window coordinates. */
  onContextMenu?: (commit: CommitSummary, x: number, y: number) => void;
  /** Pixels on the right covered by the floating details panel; the canvas keeps its size. */
  insetRight: number;
  /** The export button next to the zoom was pressed, at window coordinates. */
  onExport?: (x: number, y: number) => void;
}

/** The history on a time axis: one row per lane of the graph layout, newest commits on the right. */
export const TimelineCanvas = forwardRef<GraphCanvasHandle, TimelineCanvasProps>(function TimelineCanvas(
  { index, version, initialSelectedId, active, keyboard, minimap: showMinimap, flow, emphasis, onSelect, onCompare, onContextMenu, insetRight, onExport },
  ref,
) {
  const m = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flowCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const minimapBoxRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  // The top corners sit below the date axis.
  useDockedWidgets(wrapRef, { minimap: minimapBoxRef, zoom: zoomRef }, insetRight, AXIS_H);
  const focused = useWindowFocused();
  const controllerRef = useRef<TimelineController | null>(null);
  const onSelectRef = useRef(onSelect);
  const onCompareRef = useRef(onCompare);
  const onContextMenuRef = useRef(onContextMenu);
  const flowRef = useRef(flow);
  const keyboardRef = useRef(keyboard);
  const emphasisRef = useRef(emphasis);
  const insetRef = useRef(insetRight);
  const pendingSelectRef = useRef<string | null>(null);
  const [zoom, setZoom] = useState(1);
  /** For screen readers: the commit the canvas has selected. */
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onCompareRef.current = onCompare;
    onContextMenuRef.current = onContextMenu;
  }, [onSelect, onCompare, onContextMenu]);

  useImperativeHandle(
    ref,
    () => ({
      selectById: (id) => {
        const at = index.indexOf(id);
        if (at !== null) controllerRef.current?.select(at);
      },
      clearSelection: () => controllerRef.current?.select(null, false),
      zoomIn: () => controllerRef.current?.zoomBy(1.5),
      zoomOut: () => controllerRef.current?.zoomBy(1 / 1.5),
      fit: () => controllerRef.current?.fit(),
      snapshot: () => controllerRef.current?.snapshot() ?? Promise.resolve(null),
    }),
    [index],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const flowCanvas = flowCanvasRef.current;
    const minimapCanvas = minimapRef.current;
    if (!canvas || !wrap || !flowCanvas || !minimapCanvas) return;

    const controller = new TimelineController(canvas, index, {
      onSelect: (i) => {
        const commit = i === null ? null : (index.commits[i] ?? null);
        setSelectedId(commit?.id ?? null);
        onSelectRef.current(commit);
      },
      onZoom: setZoom,
      onCompare: (i) => {
        const commit = index.commits[i];
        if (commit) onCompareRef.current?.(commit);
      },
      onContextMenu: (i, x, y) => {
        const commit = index.commits[i];
        if (commit) onContextMenuRef.current?.(commit, x, y);
      },
    });
    controllerRef.current = controller;
    controller.attachFlowCanvas(flowCanvas);
    controller.setFlow(flowRef.current);
    controller.setKeyboard(keyboardRef.current);
    controller.setEmphasis(emphasisRef.current);
    controller.setInsetRight(insetRef.current);

    const observer = new ResizeObserver(() => {
      const { width, height } = wrap.getBoundingClientRect();
      controller.resize(width, height, window.devicePixelRatio || 1);
    });
    observer.observe(wrap);
    const { width, height } = wrap.getBoundingClientRect();
    controller.resize(width, height, window.devicePixelRatio || 1);
    controller.dataChanged();
    const initial = initialSelectedId === null ? null : index.indexOf(initialSelectedId);
    if (initial !== null) controller.select(initial);
    else pendingSelectRef.current = initialSelectedId;

    const minimap = new Minimap(minimapCanvas, timelineMinimap(index, () => controller.timelineData()), controller);

    return () => {
      minimap.destroy();
      observer.disconnect();
      controller.destroy();
      controllerRef.current = null;
    };
  }, [index]);

  useEffect(() => {
    controllerRef.current?.dataChanged();
    const pending = pendingSelectRef.current;
    const at = pending === null ? null : index.indexOf(pending);
    if (at !== null) {
      pendingSelectRef.current = null;
      controllerRef.current?.select(at);
    }
  }, [version, index]);

  useEffect(() => {
    controllerRef.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    keyboardRef.current = keyboard;
    controllerRef.current?.setKeyboard(keyboard);
  }, [keyboard]);

  useEffect(() => {
    flowRef.current = flow;
    controllerRef.current?.setFlow(flow);
  }, [flow]);

  useEffect(() => {
    emphasisRef.current = emphasis;
    controllerRef.current?.setEmphasis(emphasis);
  }, [emphasis]);

  useEffect(() => {
    insetRef.current = insetRight;
    controllerRef.current?.setInsetRight(insetRight);
  }, [insetRight]);

  // After the controller's creation, so a new one learns the focus too.
  useEffect(() => {
    controllerRef.current?.setFocused(focused);
  }, [focused, index]);

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label={m.a11y.timeline} />
      <CommitAnnouncer index={index} version={version} selectedId={selectedId} />
      <canvas ref={flowCanvasRef} className={styles.flow} aria-hidden="true" />
      <div ref={minimapBoxRef} className={minimapStyles.box} hidden={!showMinimap}>
        <canvas
          ref={minimapRef}
          className={minimapStyles.minimap}
          style={{ width: MINIMAP_W, height: MINIMAP_H }}
          role="img"
          aria-label={m.graph.minimap}
          title={m.graph.minimapTitle}
        />
        <div className={minimapStyles.grip} {...{ [DOCK_HANDLE]: "" }} title={m.dock.move} aria-hidden="true" />
      </div>
      <ZoomControls
        ref={zoomRef}
        zoom={zoom}
        onFit={() => controllerRef.current?.fit()}
        onZoomIn={() => controllerRef.current?.zoomBy(1.5)}
        onZoomOut={() => controllerRef.current?.zoomBy(1 / 1.5)}
        onExport={onExport}
      />
    </div>
  );
});
