import { describe, expect, it } from "vitest";
import { html } from "../testing";
import { Chart, axisMax, ticks, type ChartSeries } from "./Chart";

const days = ["1", "2", "3"];
const cost: ChartSeries[] = [
  { id: "collect", label: "Collection", color: 1, kind: "bar", values: [3, 4, 5] },
  { id: "compact", label: "Compaction", color: 2, kind: "bar", values: [0, 6, 0.5] },
];

describe("Chart (FTR.NAB.MEM-0001 MEM-UK-01)", () => {
  it("ticks: four even steps from zero that cover the largest value", () => {
    expect(ticks(10)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(ticks(11)).toEqual([0, 5, 10, 15, 20]);
    expect(ticks(23410)).toEqual([0, 10000, 20000, 30000, 40000]);
    expect(ticks(0)).toEqual([0, 1, 2, 3, 4]);
  });

  it("the axis of stacked bars covers their sum; of separate ones, the largest", () => {
    expect(axisMax(cost, true, 3)).toBe(10);
    expect(axisMax(cost, false, 3)).toBe(6);
  });

  it("stacked bars, a line on the right axis, the legend and the table in the DOM", () => {
    const out = html(<Chart x={days} stacked ariaLabel="Cost" series={[...cost,
      { id: "created", label: "Records", color: 3, kind: "line", axis: "right", dashed: true, values: [100, 200, null] }]} />);
    expect(out).toContain('role="img" aria-label="Cost"');
    expect((out.match(/class="chart-bar g-c1"/g) ?? []).length).toBe(3);
    expect((out.match(/class="chart-bar g-c2"/g) ?? []).length).toBe(2); // a zero is not drawn
    expect(out).toContain('class="chart-line g-c3 dashed"');
    expect(out).toContain(">Collection</button>");
    // FTR.NAB.MEM-0003 design §3.6: the table is sr-only, the visible button is gone
    expect(out).toContain('class="chart-table sr-only"');
    expect(out).not.toContain("Show as a table");
  });

  it("formats default numbers in the locale of the kit", () => {
    const out = html(<Chart x={days} stacked ariaLabel="Cost" series={cost} />, "ru");
    expect(out).toContain(">2,5<");
  });

  it("table=\"toggle\" brings the visible button back", () => {
    const out = html(<Chart x={days} ariaLabel="Cost" series={cost} table="toggle" />);
    expect(out).toContain("Show as a table");
  });

  it("without data: the text instead of the axes", () => {
    const out = html(<Chart x={days} ariaLabel="Cost" series={[{ ...cost[0], values: [0, 0, null] }]} />);
    expect(out).toContain("No data");
    expect(out).not.toContain("<svg");
    expect(html(<Chart x={days} ariaLabel="Cost" series={[]} empty="Nothing this month" />)).toContain("Nothing this month");
  });
});
