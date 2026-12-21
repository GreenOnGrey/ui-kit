import { useEffect, useRef, type ReactNode } from "react";
import * as echarts from "echarts";

/** FTR.NAB.DSH-0002 R17: unified dataviz chart spec shared by dashboards, chat cards and statistics. */
export type DatavizType = "bar" | "stacked_bar" | "line" | "area" | "pie" | "scatter" | "kpi" | "candlestick" | "factor_analysis";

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
  /** Factor analysis: variables (rows), factors (columns) and loadings matrix. */
  variables?: string[];
  factors?: string[];
  loadings?: number[][];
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
  ariaLabel: string;
  empty?: ReactNode;
}

const PALETTE = ["#6D4AFF", "#12A876", "#C8333F", "#B87400", "#3AA0D8", "#8A5CF6"];

/** Interactive ECharts chart; follows the container width and the product theme tokens. */
export function DatavizChart({ type, data, spec, height = 220, ariaLabel, empty }: DatavizChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const hasData = !!data && ((data.labels?.length ?? 0) > 0 || (data.series?.length ?? 0) > 0 || data.value !== undefined ||
    (data.loadings?.length ?? 0) > 0);
  useEffect(() => {
    const el = box.current;
    if (!el || !data || !hasData || type === "kpi") return;
    const chart = echarts.init(el, undefined, { renderer: "svg" });
    const labels = data.labels ?? [];
    const series = data.series ?? [];
    const palette = spec?.palette?.length ? spec.palette : PALETTE;
    if (type === "pie") {
      chart.setOption({
        tooltip: { trigger: "item" },
        legend: { bottom: 0 },
        series: [{ type: "pie", radius: ["38%", "68%"], label: { fontFamily: "Onest" }, data: labels.map((name, i) => ({ name, value: series[0]?.values?.[i] ?? 0 })), itemStyle: { color: (p: { dataIndex: number }) => palette[p.dataIndex % palette.length] } }],
      });
    } else if (type === "factor_analysis") {
      const vars = data.variables ?? [];
      const factors = data.factors ?? [];
      const loadings = data.loadings ?? [];
      const vals = loadings.flat().filter((v) => typeof v === "number");
      const maxAbs = Math.max(0.01, ...vals.map((v) => Math.abs(v)));
      const heat: [number, number, number][] = [];
      loadings.forEach((row, vi) => row.forEach((val, fi) => heat.push([fi, vi, val])));
      chart.setOption({
        tooltip: { position: "top", formatter: (p: { value: [number, number, number] }) => `${vars[p.value[1]] ?? ""} × ${factors[p.value[0]] ?? ""}: ${p.value[2]}` },
        grid: { left: 120, right: 24, top: 20, bottom: 64 },
        xAxis: { type: "category", data: factors, splitArea: { show: true } },
        yAxis: { type: "category", data: vars, splitArea: { show: true } },
        visualMap: { min: -maxAbs, max: maxAbs, calculable: true, orient: "horizontal", left: "center", bottom: 0,
          inRange: { color: ["#3AA0D8", "#F6F5FA", "#C8333F"] } },
        series: [{ type: "heatmap", data: heat, label: { show: true, formatter: (p: { value: [number, number, number] }) => p.value[2].toFixed(2) } }],
      });
    } else if (type === "candlestick") {
      chart.setOption({
        tooltip: { trigger: "axis" },
        legend: { bottom: 0, type: "scroll" },
        grid: { left: 56, right: 24, top: 20, bottom: 48 },
        xAxis: { type: "category", data: labels },
        yAxis: { type: "value", scale: true },
        series: series.map((s) => ({
          name: s.name ?? "OHLC",
          type: "candlestick",
          data: (s.candles ?? []).map((c) => [c.open, c.close, c.low, c.high]),
          itemStyle: { color: "#12A876", color0: "#C8333F", borderColor: "#12A876", borderColor0: "#C8333F" },
        })),
      });
    } else {
      const kind = type === "scatter" ? "scatter" : type === "line" || type === "area" ? "line" : "bar";
      const option: echarts.EChartsOption = {
        color: palette,
        tooltip: { trigger: "axis" },
        legend: { bottom: 0, type: "scroll" },
        grid: { left: 48, right: 24, top: 20, bottom: 48 },
        xAxis: type === "scatter" ? { type: "value", name: spec?.xAxis ?? "" } : { type: "category", data: labels },
        yAxis: { type: "value", name: spec?.yAxis ?? "" },
        series: series.map((s, i) => ({
          name: s.name ?? `Series ${i + 1}`,
          type: kind,
          data: s.values ?? [],
          smooth: kind === "line",
          stack: type === "stacked_bar" ? "total" : undefined,
          areaStyle: type === "area" ? { opacity: 0.25 } : undefined,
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
  }, [type, data, spec, hasData]);
  if (type === "kpi") {
    return <KpiCard value={data?.value ?? "—"} delta={data?.delta} label={ariaLabel} />;
  }
  if (!hasData) return <div className="dz-empty" style={{ height }}>{empty ?? "—"}</div>;
  return <div ref={box} className="dz-chart" style={{ height }} role="img" aria-label={ariaLabel} />;
}

/** KPI card of a dashboard (FTR.NAB.DSH-0002 R17). */
export function KpiCard({ value, delta, label }: { value: string | number; delta?: string; label: string }) {
  return (
    <div className="dz-kpi" aria-label={label}>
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

/** 12-column dashboard grid with HTML drag reordering and pointer resize (FTR.NAB.DSH-0002 R2). */
export function DashboardGrid({ items, readOnly, onChange, children }: DashboardGridProps) {
  const drag = useRef<string | null>(null);
  const move = (target: string) => {
    if (readOnly || !drag.current || drag.current === target) return;
    const next = items.map((it) => ({ ...it }));
    const a = next.find((it) => it.id === drag.current);
    const b = next.find((it) => it.id === target);
    drag.current = null;
    if (!a || !b) return;
    [a.x, a.y, b.x, b.y] = [b.x, b.y, a.x, a.y];
    onChange(next);
  };
  const startResize = (item: DashboardGridItem, e: React.PointerEvent) => {
    if (readOnly) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, sw = item.w, sh = item.h;
    const up = () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointermove", onMove);
    };
    const onMove = (ev: PointerEvent) => {
      const w = Math.min(12, Math.max(1, Math.round(sw + (ev.clientX - sx) / 60)));
      const h = Math.max(1, Math.round(sh + (ev.clientY - sy) / 60));
      onChange(items.map((it) => it.id === item.id ? { ...it, w, h } : it));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="dz-grid">
      {items.map((item) => (
        <div key={item.id} className="dz-grid-item" style={{ gridColumn: `span ${Math.min(12, Math.max(1, item.w))}` }}
          draggable={!readOnly} onDragStart={() => { drag.current = item.id; }} onDragOver={(e) => e.preventDefault()} onDrop={() => move(item.id)}>
          {children(item)}
          {!readOnly && <button type="button" className="dz-resize" aria-label="Resize" onPointerDown={(e) => startResize(item, e)} />}
        </div>
      ))}
    </div>
  );
}
