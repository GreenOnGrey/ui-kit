import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardGrid, DatavizChart, KpiCard } from "./Dataviz";

// FTR.NAB.DSH-0002 R17: dataviz components render without a product and expose accessible names.
describe("dataviz", () => {
  it("renders KPI and empty chart states", () => {
    const kpi = renderToStaticMarkup(<KpiCard value="12,7 млн ₽" delta="+3%" label="Revenue" />);
    expect(kpi).toContain("12,7 млн ₽");
    expect(kpi).toContain("+3%");
    const empty = renderToStaticMarkup(<DatavizChart type="bar" ariaLabel="Sales" empty="No data" />);
    expect(empty).toContain("No data");
  });
  it("renders empty states for candlestick and factor analysis", () => {
    expect(renderToStaticMarkup(<DatavizChart type="candlestick" ariaLabel="Prices" empty="No candles" />)).toContain("No candles");
    expect(renderToStaticMarkup(<DatavizChart type="factor_analysis" ariaLabel="Factors" empty="No factors" />)).toContain("No factors");
  });
  it("renders a 12-column grid", () => {
    const html = renderToStaticMarkup(<DashboardGrid items={[{ id: "a", x: 0, y: 0, w: 6, h: 4 }]} onChange={() => {}}>{(it) => <span>{it.id}</span>}</DashboardGrid>);
    expect(html).toContain("dz-grid");
    expect(html).toContain("span 6");
  });
});
