import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as echarts from "echarts";
import { useKitLocale } from "../i18n";

/** FTR.NAB.DSH-0002 R17: unified dataviz chart spec shared by dashboards, chat cards and statistics. */
export type DatavizType = "bar" | "stacked_bar" | "percent_stacked_bar" | "line" | "area" | "stacked_area" | "pie" | "scatter" | "kpi" | "candlestick" | "waterfall";

export interface CandlestickPoint {
  open: number;
  high: number;
  low: number;
  close: number;
}

export type DatavizPoint = [number, number];

export interface DatavizSeries {
  id?: string;
  name?: string;
  values?: (number | null)[] | DatavizPoint[];
  candles?: CandlestickPoint[];
  color?: string;
  axis?: "left" | "right";
}

export interface DatavizData {
  labels?: string[];
  series?: DatavizSeries[];
  value?: string | number;
  delta?: string;
  /** Waterfall: optional absolute total appended after the deltas; without it a final value equal to the running sum is treated as the total. */
  totalLabel?: string;
  total?: number;
}

export interface DatavizSpec {
  title?: string;
  xAxis?: string;
  yAxis?: string;
  palette?: string[];
  [key: string]: unknown;
}

export interface DatavizChartProps {
  type: DatavizType;
  data?: DatavizData | null;
  spec?: DatavizSpec;
  height?: number;
  /** Fill the height of the parent instead of a fixed pixel height. */
  fill?: boolean;
  /** BCP 47 locale of the numbers; defaults to the locale of the kit and the page. */
  locale?: string;
  ariaLabel: string;
  empty?: ReactNode;
}

const PALETTE = ["#6D4AFF", "#12A876", "#C8333F", "#B87400", "#3AA0D8", "#8A5CF6"];

/** FTR.NAB.DSH-0002 R17: charts animate unless the user asked for reduced motion. */
function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Theme colours of the kit tokens around the chart (FTR.NAB.DSH-0002 R17). */
function chartTheme(el: HTMLElement) {
  const styles = getComputedStyle(el);
  const token = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  return {
    text: token("--text", "#1b1830"),
    text2: token("--text-2", "#55506e"),
    muted: token("--muted", "#8a86a0"),
    border: token("--border", "#e1dfea"),
    borderStrong: token("--border-strong", "#c9c5d8"),
    surface: token("--surface", "#ffffff"),
    font: token("--font", '"Onest", system-ui, sans-serif'),
  };
}

const finiteShareValue = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);

/** Formats a chart number with the decimal separator and digit grouping of the active locale. */
export function formatChartNumber(value: number, locale: string, maximumFractionDigits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
}

function formatChartValue(value: unknown, locale: string): string {
  if (Array.isArray(value)) return value.map((v) => formatChartValue(v, locale)).join(", ");
  if (typeof value === "number") return formatChartNumber(value, locale);
  return value == null ? "—" : String(value);
}

export type WaterfallKind = "base" | "delta" | "total";

export interface WaterfallStep {
  label: string;
  /** Signed delta for a change, absolute value for the starting bar and the total. */
  amount: number;
  base: number;
  height: number;
  color: string;
  kind: WaterfallKind;
}

function sameAmount(a: number, b: number) {
  return Math.abs(a - b) <= Math.max(0.005, Math.max(Math.abs(a), Math.abs(b)) * 1e-6);
}

/** FTR.NAB.DSH-0002 R17: a waterfall starts with the base bar, continues with signed
 * deltas and ends with an absolute total. A final value equal to the running sum is
 * treated as that total when no explicit total is given. */
export function buildWaterfallSteps(
  labels: string[],
  values: number[],
  total?: number,
  totalLabel?: string,
  palette: string[] = PALETTE,
): WaterfallStep[] {
  if (!values.length) return [];
  const endpoint = palette[0] ?? PALETTE[0];
  const positive = "#12A876";
  const negative = "#C8333F";
  const hasTotal = typeof total === "number" && Number.isFinite(total);
  const sumBeforeLast = values.slice(0, -1).reduce((sum, v) => sum + v, 0);
  const last = values[values.length - 1]!;
  const lastMatchesSum = values.length >= 2 && sameAmount(last, sumBeforeLast);
  const lastIsTotal = values.length >= 3 && lastMatchesSum;
  const consumedTotal = hasTotal && lastMatchesSum && sameAmount(last, total);
  const endsWithTotal = hasTotal ? consumedTotal : lastIsTotal;
  const steps: WaterfallStep[] = [];
  const limit = endsWithTotal ? values.length - 1 : values.length;
  let cumulative = 0;

  for (let i = 0; i < limit; i += 1) {
    const value = values[i]!;
    if (i === 0) {
      steps.push({
        label: labels[i] ?? "",
        amount: value,
        base: Math.min(0, value),
        height: Math.abs(value),
        color: endpoint,
        kind: "base",
      });
      cumulative = value;
      continue;
    }
    const next = cumulative + value;
    steps.push({
      label: labels[i] ?? "",
      amount: value,
      base: Math.min(cumulative, next),
      height: Math.abs(value),
      color: value >= 0 ? positive : negative,
      kind: "delta",
    });
    cumulative = next;
  }

  if (hasTotal) {
    const label = consumedTotal ? (totalLabel || labels[labels.length - 1]) : (totalLabel || "Total");
    steps.push({
      label: label || "Total",
      amount: total,
      base: Math.min(0, total),
      height: Math.abs(total),
      color: endpoint,
      kind: "total",
    });
  } else if (lastIsTotal) {
    steps.push({
      label: labels[labels.length - 1] ?? "",
      amount: last,
      base: Math.min(0, last),
      height: Math.abs(last),
      color: endpoint,
      kind: "total",
    });
  }
  return steps;
}

/** Interactive ECharts chart; follows the container width and the product theme tokens. */
export function DatavizChart({ type, data, spec, height = 220, fill, locale: localeOverride, ariaLabel, empty }: DatavizChartProps) {
  const kitLocale = useKitLocale();
  const locale = localeOverride || kitLocale;
  const box = useRef<HTMLDivElement>(null);
  // FTR.NAB.DSH-0002 R17: a hidden series stays hidden when the chart is re-created after a data refresh.
  const legendSelected = useRef<Record<string, boolean>>({});
  const [theme, setTheme] = useState<ReturnType<typeof chartTheme> | null>(null);
  const hasData = !!data && ((data.labels?.length ?? 0) > 0 || (data.series?.length ?? 0) > 0 || data.value !== undefined);
  // The theme of the product can change without this component rendering again.
  useEffect(() => {
    const update = () => { if (box.current) setTheme(chartTheme(box.current)); };
    update();
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(update) : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    mq?.addEventListener?.("change", update);
    return () => { mo?.disconnect(); mq?.removeEventListener?.("change", update); };
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el || !data || !hasData || type === "kpi" || !theme) return;
    const chart = echarts.init(el, undefined, { renderer: "svg" });
    chart.on("legendselectchanged", (raw: unknown) => {
      const ev = raw as { selected?: Record<string, boolean> };
      if (ev.selected) legendSelected.current = { ...ev.selected };
    });
    const animation = !prefersReducedMotion();
    const labels = data.labels ?? [];
    const series = data.series ?? [];
    const palette = spec?.palette?.length ? spec.palette : PALETTE;
    const tooltip = {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderWidth: 1,
      padding: [6, 10] as [number, number],
      textStyle: { color: theme.text, fontFamily: theme.font, fontSize: 12 },
      extraCssText: "border-radius: var(--r-s); box-shadow: var(--shadow);",
    };
    const legend = {
      bottom: 0,
      type: "scroll" as const,
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 12,
      textStyle: { color: theme.text2, fontFamily: theme.font, fontSize: 12 },
      pageTextStyle: { color: theme.text2, fontFamily: theme.font, fontSize: 12 },
      pageIconColor: theme.text2,
      pageIconInactiveColor: theme.muted,
      ...(Object.keys(legendSelected.current).length ? { selected: { ...legendSelected.current } } : {}),
    };
    const axisLabel = { color: theme.muted, fontFamily: theme.font, fontSize: 10 };
    const axisLine = { lineStyle: { color: theme.border } };
    const splitLine = { lineStyle: { color: theme.border } };
    const valueAxisLabel = { ...axisLabel, formatter: (value: number | string) => formatChartNumber(Number(value), locale) };
    const tooltipValue = (value: unknown) => formatChartValue(value, locale);
    const tooltipPercent = (value: unknown) => `${formatChartNumber(Number(value), locale, 1)}%`;
    if (type === "pie") {
      chart.setOption({
        animation,
        textStyle: { color: theme.muted, fontFamily: theme.font },
        tooltip: { ...tooltip, trigger: "item", formatter: (p: { name?: string; value?: unknown; percent?: number }) =>
          `${p.name ?? ""}: ${formatChartValue(p.value, locale)} (${formatChartNumber(p.percent ?? 0, locale, 1)}%)` },
        legend: { ...legend, left: "center" },
        series: [{
          type: "pie",
          radius: ["36%", "58%"],
          center: ["50%", "42%"],
          avoidLabelOverlap: true,
          label: { show: false },
          labelLine: { show: false },
          data: labels.map((name, i) => ({ name, value: series[0]?.values?.[i] ?? 0 })),
          itemStyle: { color: (p: { dataIndex: number }) => palette[p.dataIndex % palette.length] },
        }],
      });
    } else if (type === "waterfall") {
      const raw = (series[0]?.values ?? []).map((v) => (typeof v === "number" ? v : 0));
      const steps = buildWaterfallSteps(labels, raw, data.total, data.totalLabel, palette);
      const base = steps.map((s) => ({ value: s.base, itemStyle: { color: "transparent" } }));
      const bars = steps.map((s) => ({ value: s.height, itemStyle: { color: s.color } }));
      chart.setOption({
        animation,
        textStyle: { color: theme.muted, fontFamily: theme.font },
        tooltip: { ...tooltip, trigger: "axis", formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0]?.dataIndex ?? 0;
          const step = steps[i];
          return `${step?.label ?? ""}: ${step ? formatChartNumber(step.amount, locale) : "—"}`;
        } },
        grid: { left: 56, right: 24, top: 20, bottom: 48 },
        xAxis: { type: "category", data: steps.map((s) => s.label), axisLabel, axisLine, axisTick: { show: false } },
        yAxis: { type: "value", axisLabel: valueAxisLabel, splitLine },
        series: [
          { name: "base", type: "bar", stack: "wf", silent: true, data: base, barMaxWidth: 46 },
          { name: series[0]?.name ?? "Change", type: "bar", stack: "wf", data: bars, barMaxWidth: 46 },
        ],
      });
    } else if (type === "candlestick") {
      chart.setOption({
        animation,
        textStyle: { color: theme.muted, fontFamily: theme.font },
        tooltip: { ...tooltip, trigger: "axis", valueFormatter: tooltipValue },
        legend,
        grid: { left: 56, right: 24, top: 20, bottom: 48 },
        xAxis: { type: "category", data: labels, axisLabel, axisLine, axisTick: { show: false } },
        yAxis: { type: "value", scale: true, axisLabel: valueAxisLabel, splitLine },
        series: series.map((s) => ({
          name: s.name ?? "OHLC",
          type: "candlestick",
          data: (s.candles ?? []).map((c) => [c.open, c.close, c.low, c.high]),
          itemStyle: { color: "#12A876", color0: "#C8333F", borderColor: "#12A876", borderColor0: "#C8333F" },
        })),
      });
    } else {
      const kind = type === "scatter" ? "scatter" : type === "line" || type === "area" || type === "stacked_area" ? "line" : "bar";
      const percent = type === "percent_stacked_bar";
      const totals = labels.map((_, idx) => series.reduce((sum, s) => sum + finiteShareValue(s.values?.[idx]), 0));
      const seriesData = (s: DatavizSeries) => percent
        ? labels.map((_, idx) => {
            const total = totals[idx] ?? 0;
            return total > 0 ? +((finiteShareValue(s.values?.[idx]) / total) * 100).toFixed(2) : 0;
          })
        : (s.values ?? []);
      const option: echarts.EChartsOption = {
        animation,
        color: palette,
        textStyle: { color: theme.muted, fontFamily: theme.font },
        tooltip: { ...tooltip, trigger: "axis", valueFormatter: percent ? tooltipPercent : tooltipValue },
        legend,
        grid: { left: 48, right: 24, top: 20, bottom: 48 },
        xAxis: type === "scatter"
          ? { type: "value", name: spec?.xAxis ?? "", axisLabel: valueAxisLabel, axisLine, splitLine }
          : { type: "category", data: labels, axisLabel, axisLine, axisTick: { show: false } },
        yAxis: percent
          ? { type: "value", name: spec?.yAxis ?? "", min: 0, max: 100, interval: 25, axisLabel: { ...axisLabel, formatter: (value: number | string) => `${formatChartNumber(Number(value), locale)}%` }, splitLine }
          : { type: "value", name: spec?.yAxis ?? "", axisLabel: valueAxisLabel, splitLine },
        series: series.map((s, i) => ({
          name: s.name ?? `Series ${i + 1}`,
          type: kind,
          data: seriesData(s),
          smooth: kind === "line",
          stack: type === "stacked_bar" || type === "stacked_area" || percent ? "total" : undefined,
          areaStyle: type === "area" || type === "stacked_area" ? { opacity: 0.25 } : undefined,
          symbolSize: type === "scatter" ? 10 : undefined,
          itemStyle: { color: s.color ?? palette[i % palette.length] },
          lineStyle: { width: 3, color: s.color ?? palette[i % palette.length] },
        })),
      };
      chart.setOption(option);
    }
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => chart.resize()) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); chart.dispose(); };
  }, [type, data, spec, hasData, theme, locale]);
  if (type === "kpi") {
    return <KpiCard value={data?.value ?? "—"} delta={data?.delta} label={ariaLabel} height={fill ? undefined : height} fill={fill} />;
  }
  if (!hasData) return <div className={`dz-empty${fill ? " dz-fill" : ""}`} style={fill ? undefined : { height }}>{empty ?? "—"}</div>;
  return <div ref={box} className={`dz-chart${fill ? " dz-fill" : ""}`} style={fill ? undefined : { height }} role="img" aria-label={ariaLabel} />;
}

/** KPI card of a dashboard (FTR.NAB.DSH-0002 R17). */
export function KpiCard({ value, delta, label, height, fill }: { value: string | number; delta?: string; label: string; height?: number; fill?: boolean }) {
  return (
    <div className={`dz-kpi${fill ? " dz-fill" : ""}`} aria-label={label} style={height ? { minHeight: height } : undefined}>
      <b>{String(value)}</b>
      {delta && <span>{delta}</span>}
    </div>
  );
}

export interface DashboardGridItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DashboardGridProps {
  items: DashboardGridItem[];
  readOnly?: boolean;
  onChange(items: DashboardGridItem[]): void;
  children(item: DashboardGridItem): ReactNode;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const GRID_COLS = 12;
const GRID_GAP = 12;

/** Snaps a pixel size of a card to the nearest number of grid cells. */
export function pixelsToGridSpan(size: number, step: number, gap: number, min = 1, max = Number.POSITIVE_INFINITY): number {
  return clamp(Math.round((size + gap) / step), min, max);
}

function overlaps(a: DashboardGridItem, b: DashboardGridItem): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function gridMetrics(el: HTMLElement | null) {
  const gap = GRID_GAP;
  const width = el?.getBoundingClientRect().width ?? 0;
  const colW = width > 0 ? (width - gap * (GRID_COLS - 1)) / GRID_COLS : 60;
  const row = el ? Number.parseFloat(getComputedStyle(el).getPropertyValue("--dz-row")) : 80;
  const rowH = Number.isFinite(row) && row > 0 ? row : 80;
  return {
    gap, width: width > 0 ? width : colW * GRID_COLS + gap * (GRID_COLS - 1),
    colStep: colW + gap, rowStep: rowH + gap, rowH,
  };
}

function reposition(items: DashboardGridItem[], item: DashboardGridItem, x: number, y: number): { next: DashboardGridItem[]; swapId?: string } {
  const candidate = { ...item, x, y };
  const hit = items.find((it) => it.id !== item.id && overlaps(candidate, it));
  if (!hit) {
    return { next: items.map((it) => it.id === item.id ? candidate : it) };
  }
  return {
    next: items.map((it) => {
      if (it.id === item.id) return { ...candidate, x: hit.x, y: hit.y };
      if (it.id === hit.id) return { ...it, x: item.x, y: item.y };
      return it;
    }),
    swapId: hit.id,
  };
}

function beginGesture(pointerId: number, handle: HTMLElement, onBlur: () => void) {
  window.addEventListener("blur", onBlur);
  return () => {
    window.removeEventListener("blur", onBlur);
    try { if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId); } catch { /* already released */ }
  };
}

interface GridGesture {
  items: DashboardGridItem[];
  activeId: string;
  mode: "drag" | "resize";
  swapId?: string;
  preview?: { id: string; width: number; height: number };
}

/** 12-column dashboard grid: cards live at x/y/w/h, drag swaps with live preview, resize changes both axes (FTR.NAB.DSH-0002 R2). */
export function DashboardGrid({ items, readOnly, onChange, children }: DashboardGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const [gesture, setGesture] = useState<GridGesture | null>(null);

  useEffect(() => () => { cleanupRef.current?.(); cleanupRef.current = null; }, []);

  const startDrag = (item: DashboardGridItem, e: React.PointerEvent) => {
    if (readOnly || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea")) return;
    e.preventDefault();
    cleanupRef.current?.();
    const pointerId = e.pointerId;
    const handle = e.currentTarget as HTMLElement;
    try { handle.setPointerCapture(pointerId); } catch { /* synthetic events */ }
    const initial = items.map((it) => ({ ...it }));
    const { colStep, rowStep } = gridMetrics(gridRef.current);
    const sx = e.clientX, sy = e.clientY;
    let latest = initial;
    let swapId: string | undefined;
    let active = true;
    let removeAbort: (() => void) | null = null;
    function onMove(ev: PointerEvent) {
      if (!active || ev.pointerId !== pointerId) return;
      ev.preventDefault();
      const nx = clamp(item.x + Math.round((ev.clientX - sx) / colStep), 0, GRID_COLS - item.w);
      const ny = Math.max(0, item.y + Math.round((ev.clientY - sy) / rowStep));
      const moved = reposition(initial, item, nx, ny);
      latest = moved.next;
      swapId = moved.swapId;
      setGesture({ items: latest, activeId: item.id, mode: "drag", swapId });
    }
    function cleanup() {
      active = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      handle.removeEventListener("lostpointercapture", onLost);
      removeAbort?.();
      removeAbort = null;
      if (cleanupRef.current === cleanup) cleanupRef.current = null;
    }
    function finish(commit: boolean) {
      if (!active) return;
      cleanup();
      setGesture(null);
      if (commit && latest !== initial) onChange(latest);
    }
    function onUp(ev: PointerEvent) { if (ev.pointerId === pointerId) finish(true); }
    function onCancel(ev: PointerEvent) { if (ev.pointerId === pointerId) finish(false); }
    function onLost(ev: PointerEvent) { if (ev.pointerId === pointerId) finish(false); }
    removeAbort = beginGesture(pointerId, handle, () => finish(false));
    cleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    handle.addEventListener("lostpointercapture", onLost);
    setGesture({ items: initial, activeId: item.id, mode: "drag" });
  };

  const startResize = (item: DashboardGridItem, e: React.PointerEvent) => {
    if (readOnly || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    cleanupRef.current?.();
    const pointerId = e.pointerId;
    const handle = e.currentTarget as HTMLElement;
    try { handle.setPointerCapture(pointerId); } catch { /* synthetic events */ }
    const initial = items.map((it) => ({ ...it }));
    const metrics = gridMetrics(gridRef.current);
    const itemEl = handle.closest(".dz-grid-item") as HTMLElement | null;
    const rect = itemEl?.getBoundingClientRect();
    const startWidth = rect?.width || item.w * metrics.colStep - metrics.gap;
    const startHeight = rect?.height || item.h * metrics.rowStep - metrics.gap;
    const minWidth = metrics.colStep - metrics.gap;
    const maxWidth = Math.max(minWidth, metrics.width - item.x * metrics.colStep);
    const minHeight = metrics.rowH;
    const sx = e.clientX, sy = e.clientY;
    let preview: { id: string; width: number; height: number } | null = null;
    let active = true;
    let removeAbort: (() => void) | null = null;
    function onMove(ev: PointerEvent) {
      if (!active || ev.pointerId !== pointerId) return;
      ev.preventDefault();
      // Pixel preview follows the pointer continuously; it snaps to the grid
      // only on release, so there is no half-cell dead zone and no jump.
      const width = clamp(startWidth + ev.clientX - sx, minWidth, maxWidth);
      const height = Math.max(minHeight, startHeight + ev.clientY - sy);
      preview = { id: item.id, width, height };
      setGesture({ items: initial, activeId: item.id, mode: "resize", preview });
    }
    function cleanup() {
      active = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      handle.removeEventListener("lostpointercapture", onLost);
      removeAbort?.();
      removeAbort = null;
      if (cleanupRef.current === cleanup) cleanupRef.current = null;
    }
    function finish(commit: boolean) {
      if (!active) return;
      cleanup();
      setGesture(null);
      if (!commit || !preview) return;
      const w = pixelsToGridSpan(preview.width, metrics.colStep, metrics.gap, 1, GRID_COLS - item.x);
      const h = pixelsToGridSpan(preview.height, metrics.rowStep, metrics.gap, 1);
      if (w === item.w && h === item.h) return;
      onChange(initial.map((it) => it.id === item.id ? { ...it, w, h } : it));
    }
    function onUp(ev: PointerEvent) { if (ev.pointerId === pointerId) finish(true); }
    function onCancel(ev: PointerEvent) { if (ev.pointerId === pointerId) finish(false); }
    function onLost(ev: PointerEvent) { if (ev.pointerId === pointerId) finish(false); }
    removeAbort = beginGesture(pointerId, handle, () => finish(false));
    cleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    handle.addEventListener("lostpointercapture", onLost);
    setGesture({ items: initial, activeId: item.id, mode: "resize" });
  };

  const display = gesture?.items ?? items;
  return (
    <div ref={gridRef} className={`dz-grid${readOnly ? "" : " dz-edit"}`}>
      {display.map((item) => {
        const x = clamp(item.x, 0, GRID_COLS - 1);
        const y = Math.max(0, item.y);
        const w = clamp(item.w, 1, GRID_COLS - x);
        const h = Math.max(1, item.h);
        const dragging = gesture?.activeId === item.id && gesture.mode === "drag";
        const resizing = gesture?.activeId === item.id && gesture.mode === "resize";
        const preview = resizing && gesture?.preview?.id === item.id ? gesture.preview : null;
        const cls = `dz-grid-item${dragging ? " dz-active" : ""}${resizing ? " dz-resizing" : ""}${gesture?.swapId === item.id ? " dz-swap" : ""}`;
        const style: CSSProperties = {
          gridColumn: `${x + 1} / span ${w}`, gridRow: `${y + 1} / span ${h}`,
          ...(preview ? { width: preview.width, height: preview.height, justifySelf: "start", alignSelf: "start", zIndex: 4 } : {}),
        };
        return (
          <div key={item.id} className={cls}
            style={style}
            data-x={item.x} data-y={item.y} data-w={item.w} data-h={item.h}
            onPointerDown={(e) => startDrag(item, e)}>
            {children(item)}
            {!readOnly && <button type="button" className="dz-resize" aria-label="Resize" title="Resize"
              onPointerDown={(e) => startResize(item, e)} />}
          </div>
        );
      })}
    </div>
  );
}
