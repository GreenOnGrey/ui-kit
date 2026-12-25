import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardGrid, DatavizChart, KpiCard, buildWaterfallSteps, formatChartNumber, pixelsToGridSpan } from "./Dataviz";

// FTR.NAB.DSH-0002 R17: dataviz components render without a product and expose accessible names.
describe("dataviz", () => {
  it("builds waterfall totals and endpoint colours", () => {
    const endpoints = buildWaterfallSteps(
      ["Прошлая неделя", "Число заказов", "Средний чек", "Текущая неделя"],
      [264.59, 21.69, 12.47, 298.75],
    );
    expect(endpoints.map((s) => s.label)).toEqual(["Прошлая неделя", "Число заказов", "Средний чек", "Текущая неделя"]);
    expect(endpoints.map((s) => s.kind)).toEqual(["base", "delta", "delta", "total"]);
    expect(endpoints[0]).toMatchObject({ base: 0, height: 264.59, color: "#6D4AFF" });
    expect(endpoints[1]).toMatchObject({ base: 264.59, height: 21.69, color: "#12A876" });
    expect(endpoints[2]).toMatchObject({ base: 286.28, height: 12.47, color: "#12A876" });
    expect(endpoints[3]).toMatchObject({ base: 0, height: 298.75, amount: 298.75, color: "#6D4AFF" });
  });
  it("keeps ordinary waterfall deltas green or red", () => {
    const steps = buildWaterfallSteps(["Base", "Volume", "Costs"], [100, 24, -18]);
    expect(steps.map((s) => s.kind)).toEqual(["base", "delta", "delta"]);
    expect(steps.map((s) => s.color)).toEqual(["#6D4AFF", "#12A876", "#C8333F"]);
    expect(steps[1]).toMatchObject({ base: 100, height: 24 });
    expect(steps[2]).toMatchObject({ base: 106, height: 18 });
  });
  it("appends an explicit total and avoids duplicating an included total", () => {
    const explicit = buildWaterfallSteps(["Base", "Volume", "Costs"], [100, 24, -18], 106, "Total");
    expect(explicit.map((s) => s.label)).toEqual(["Base", "Volume", "Costs", "Total"]);
    expect(explicit.map((s) => s.kind)).toEqual(["base", "delta", "delta", "total"]);
    expect(explicit[3]).toMatchObject({ base: 0, height: 106, color: "#6D4AFF" });

    const included = buildWaterfallSteps(["Base", "Volume", "Current"], [100, 24, 124], 124, "Total");
    expect(included.map((s) => s.label)).toEqual(["Base", "Volume", "Total"]);
    expect(included.map((s) => s.kind)).toEqual(["base", "delta", "total"]);
    expect(included[2]).toMatchObject({ base: 0, height: 124 });

    const twoValues = buildWaterfallSteps(["Base", "Total"], [100, 100], 100, "Total");
    expect(twoValues.map((s) => s.kind)).toEqual(["base", "total"]);
    expect(twoValues.map((s) => s.label)).toEqual(["Base", "Total"]);
  });
  it("keeps a final delta near the running sum as a delta", () => {
    const steps = buildWaterfallSteps(["Base", "Volume", "Costs", "Extra"], [100, 50, -50, 100.5]);
    expect(steps.map((s) => s.kind)).toEqual(["base", "delta", "delta", "delta"]);
    expect(steps[3]).toMatchObject({ base: 100, height: 100.5, color: "#12A876" });
  });
  it("formats chart numbers with the decimal separator of the locale", () => {
    expect(formatChartNumber(0.026056, "ru")).toBe("0,03");
    expect(formatChartNumber(0.026056, "en")).toBe("0.03");
    expect(formatChartNumber(0.055043, "ru")).toBe("0,06");
  });
  it("renders KPI and empty chart states", () => {
    const kpi = renderToStaticMarkup(<KpiCard value="12,7 млн ₽" delta="+3%" label="Revenue" />);
    expect(kpi).toContain("12,7 млн ₽");
    expect(kpi).toContain("+3%");
    const empty = renderToStaticMarkup(<DatavizChart type="bar" ariaLabel="Sales" empty="No data" />);
    expect(empty).toContain("No data");
  });
  it("renders empty states for candlestick and factor analysis", () => {
    expect(renderToStaticMarkup(<DatavizChart type="candlestick" ariaLabel="Prices" empty="No candles" />)).toContain("No candles");
    expect(renderToStaticMarkup(<DatavizChart type="waterfall" ariaLabel="Factors" empty="No waterfall" />)).toContain("No waterfall");
    expect(renderToStaticMarkup(<DatavizChart type="percent_stacked_bar" ariaLabel="Share" empty="No share" />)).toContain("No share");
    expect(renderToStaticMarkup(<DatavizChart type="stacked_area" ariaLabel="Trend" empty="No trend" />)).toContain("No trend");
  });
  it("renders a 12-column grid at explicit x/y/w/h", () => {
    const html = renderToStaticMarkup(<DashboardGrid items={[{ id: "a", x: 0, y: 0, w: 6, h: 4 }, { id: "b", x: 6, y: 0, w: 6, h: 3 }]} onChange={() => {}}>{(item) => <span>{item.id}</span>}</DashboardGrid>);
    expect(html).toContain("dz-grid");
    expect(html).toContain("grid-column:1 / span 6");
    expect(html).toContain("grid-column:7 / span 6");
    expect(html).toContain("grid-row:1 / span 4");
    expect(html).toContain("grid-row:1 / span 3");
    expect(html).toContain("dz-edit");
  });
  it("snaps resized pixels to the nearest grid spans", () => {
    const colStep = (1172 - 12 * 11) / 12 + 12;
    expect(pixelsToGridSpan(580, colStep, 12)).toBe(6);
    expect(pixelsToGridSpan(264, 92, 12)).toBe(3);
    expect(pixelsToGridSpan(50, colStep, 12, 1)).toBe(1);
    expect(pixelsToGridSpan(9999, colStep, 12, 1, 6)).toBe(6);
  });
});
