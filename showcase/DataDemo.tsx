import { useState } from "react";
import { Chart, Combobox, DatavizChart, FileTree, Icon, IconButton, KpiCard, type ChartSeries, type ComboItem, type FileTreeItem } from "../src";

// Invented numbers of a month, as the usage of the memory of Nabu shows them (FTR.NAB.MEM-0001 R26), made by a
// fixed rule so every run draws the same chart.
const DAYS = Array.from({ length: 30 }, (_, i) => String(i + 1));
const wave = (i: number, s: number) => (Math.sin(i * 1.7 + s) + 1) / 2;
const MONDAYS = new Set([3, 10, 17, 24]);
const COST: ChartSeries[] = [
  { id: "collect", label: "Collection", color: 1, kind: "bar", values: DAYS.map((_, i) => +(9 + wave(i, 1) * 6).toFixed(2)) },
  { id: "compact", label: "Compaction", color: 2, kind: "bar", values: DAYS.map((d) => (MONDAYS.has(+d) ? 9.5 : 0.2)) },
];
const VOLUME: ChartSeries[] = [
  { id: "read", label: "Messages read", color: 4, kind: "line", values: DAYS.map((d, i) => (+d % 7 === 1 || +d % 7 === 2 ? 6000 : 22000) + Math.round(wave(i, 2) * 8000)) },
  { id: "created", label: "Records created", color: 3, kind: "line", axis: "right", dashed: true, values: DAYS.map((_, i) => 500 + Math.round(wave(i, 3) * 400)) },
];
/** Two charts of a month: stacked bars; two lines on two axes. */
export function Charts() {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <Chart x={DAYS} series={COST} stacked height={150} ariaLabel="Cost, $" format={(v) => `$${v}`} />
      <Chart x={DAYS} series={VOLUME} height={150} ariaLabel="Messages and records" />
    </div>
  );
}
export const EmptyChart = () => <Chart x={DAYS} series={[{ ...COST[0], values: DAYS.map(() => 0) }]} height={80} ariaLabel="Cost, $" />;

const TAGS: ComboItem[] = [
  { id: "p1", label: "Maria Petrova", hint: "m.petrova@corp.example", meta: "12 d.", group: "people", icon: "user" },
  { id: "p2", label: "Ilya Petrov", hint: "i.petrov@corp.example", meta: "3 d.", group: "people", icon: "user" },
  { id: "p3", label: "Anna Sokolova", hint: "a.sokolova@corp.example", meta: "9 d.", group: "people", icon: "user" },
  { id: "t1", label: "Petrol station rollout", meta: "7 d.", group: "topics", icon: "tag" },
  { id: "t2", label: "Release 2.4", meta: "19 d.", group: "topics", icon: "tag" },
];
const GROUPS = [{ id: "people", label: "People" }, { id: "topics", label: "Topics" }];
const search = async (q: string) => TAGS.filter((t) => `${t.label} ${t.hint ?? ""}`.toLowerCase().includes(q.toLowerCase()));
const fail = () => Promise.reject(new Error("down"));

/** A field with suggestions: grouped, the match in bold, the choice becomes a chip. */
export function ComboDemo() {
  const [chosen, setChosen] = useState<ComboItem | null>(null);
  return (
    <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
      <div style={{ width: 300 }}>
        <Combobox load={search} onSelect={setChosen} placeholder="Person or topic" ariaLabel="Person or topic" groups={GROUPS} />
      </div>
      {chosen && <span className="chip">{chosen.label}</span>}
    </div>
  );
}

/** A source that fails: the error and «Retry» in the list. */
export const FailingCombo = () => (
  <div style={{ width: 300 }}>
    <Combobox load={fail} onSelect={() => {}} placeholder="A source that fails" ariaLabel="A source that fails" />
  </div>
);

// ─── File tree (FTR.NAB.CMN-0005 R28) ─────────────────────────────
// The output of tools in the space of Nabu: a folder loaded when it opens, the nested level shifted to the right,
// the sizes in bytes, kilobytes, megabytes and gigabytes, and the lock of a delivered context.
const TREE: Record<string, FileTreeItem[]> = {
  "": [
    { path: "t", name: "t", isDir: true, size: 59648, files: 4, modifiedAt: "2026-10-27T10:19:00" },
    { path: "a.md", name: "a.md", isDir: false, size: 181, modifiedAt: "2026-10-27T10:19:00" },
    { path: "a.pptx", name: "a.pptx", isDir: false, size: 29696, modifiedAt: "2026-10-27T10:19:00" },
    { path: "b.md", name: "b.md", isDir: false, size: 147, modifiedAt: "2026-10-27T10:19:00" },
    { path: "deck-raw.pdf", name: "deck-raw.pdf", isDir: false, size: 236851, modifiedAt: "2026-10-27T10:19:00" },
    { path: "deck.pdf", name: "deck.pdf", isDir: false, size: 488858, modifiedAt: "2026-10-27T10:19:00" },
    { path: "hi11-11.png", name: "hi11-11.png", isDir: false, size: 129946, modifiedAt: "2026-11-02T16:23:00" },
    { path: "recording.mp4", name: "recording.mp4", isDir: false, size: 5662310, modifiedAt: "2026-11-02T16:25:00" },
    { path: ".context/gitlab", name: ".context/gitlab", isDir: true, size: 131557909, files: 134, modifiedAt: "2026-10-27T10:19:00", readOnly: true },
  ],
  t: [
    { path: "t/test.md", name: "test.md", isDir: false, size: 181, modifiedAt: "2026-10-27T10:19:00" },
    { path: "t/report.pdf", name: "report.pdf", isDir: false, size: 29696, modifiedAt: "2026-10-27T10:19:00" },
  ],
  ".context/gitlab": [
    { path: ".context/gitlab/SKILL.md", name: "SKILL.md", isDir: false, size: 4210, modifiedAt: "2026-10-27T10:19:00", readOnly: true },
    { path: ".context/gitlab/references", name: "references", isDir: true, size: 131553699, files: 133, modifiedAt: "2026-10-27T10:19:00", readOnly: true },
  ],
};
const loadTree = (path: string) => Promise.resolve(TREE[path] ?? []);

const treeActions = (item: FileTreeItem) =>
  item.isDir ? null : <IconButton label={`Download ${item.name}`}><Icon name="download" size={15} /></IconButton>;

/** A tree of files: folders open on a click, the actions come from the product. */
export function FileTreeDemo() {
  return <FileTree load={loadTree} empty="No files" error={() => "The list is unavailable"} reloadKey={0} actions={treeActions} />;
}

// ─── Dataviz (FTR.NAB.DSH-0002 R17) ────────────────────────────────
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const CANDLES = [
  { open: 112, high: 121, low: 108, close: 118 },
  { open: 118, high: 126, low: 115, close: 122 },
  { open: 122, high: 125, low: 112, close: 114 },
  { open: 114, high: 119, low: 109, close: 117 },
  { open: 117, high: 129, low: 116, close: 126 },
  { open: 126, high: 131, low: 119, close: 121 },
];
const WATERFALL_LABELS = ["Base", "Volume", "Price", "Mix", "Costs"];
const WATERFALL_VALUES = [100, 24, -18, 12, -9];
const SAMPLE_SERIES = [
  { name: "Plan", values: [48, 56, 61, 70, 74, 82] },
  { name: "Fact", values: [45, 58, 66, 68, 79, 86] },
];
const PIE_SERIES = [{ name: "Share", values: [47, 28, 16, 9] }];
const SCATTER_SERIES = [{ name: "Points", values: [[1, 2], [2, 3], [3, 5], [4, 4], [5, 7]] as [number, number][] }];
const CANDLE_SERIES = [{ name: "MOEX", candles: CANDLES }];

/** All dataviz chart types of the kit in one section, on one height so the cards line up. */
export function DatavizDemo() {
  const cell = { border: "1px solid var(--border)", borderRadius: 10, padding: 12, background: "var(--surface)" } as const;
  const chartHeight = 160;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
      <div style={cell}><div className="small muted">bar</div><DatavizChart type="bar" data={{ labels: MONTHS, series: SAMPLE_SERIES }} ariaLabel="Bar chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">stacked_bar</div><DatavizChart type="stacked_bar" data={{ labels: MONTHS, series: SAMPLE_SERIES }} ariaLabel="Stacked bar chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">percent_stacked_bar</div><DatavizChart type="percent_stacked_bar" data={{ labels: MONTHS, series: SAMPLE_SERIES }} ariaLabel="100% stacked bar chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">line</div><DatavizChart type="line" data={{ labels: MONTHS, series: SAMPLE_SERIES }} ariaLabel="Line chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">area</div><DatavizChart type="area" data={{ labels: MONTHS, series: SAMPLE_SERIES }} ariaLabel="Area chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">stacked_area</div><DatavizChart type="stacked_area" data={{ labels: MONTHS, series: SAMPLE_SERIES }} ariaLabel="Stacked area chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">pie</div><DatavizChart type="pie" data={{ labels: ["Direct", "Partner", "Online", "Other"], series: PIE_SERIES }} ariaLabel="Pie chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">scatter</div><DatavizChart type="scatter" data={{ series: SCATTER_SERIES }} ariaLabel="Scatter chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">kpi</div><KpiCard value="12,7 млн ₽" delta="+3,1 %" label="Revenue KPI" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">candlestick</div><DatavizChart type="candlestick" data={{ labels: MONTHS, series: CANDLE_SERIES }} ariaLabel="Candlestick chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">waterfall</div><DatavizChart type="waterfall" data={{ labels: WATERFALL_LABELS, series: [{ name: "Contribution", values: WATERFALL_VALUES }], totalLabel: "Total", total: 109 }} ariaLabel="Waterfall chart" height={chartHeight} /></div>
      <div style={cell}><div className="small muted">No data</div><DatavizChart type="pie" data={null} ariaLabel="Empty pie" empty="No data" height={chartHeight} /></div>
    </div>
  );
}
