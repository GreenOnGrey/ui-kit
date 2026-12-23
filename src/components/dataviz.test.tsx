import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardGrid, DatavizChart, KpiCard, formatChartNumber, pixelsToGridSpan } from "./Dataviz";

// FTR.NAB.DSH-0002 R17: dataviz components render without a product and expose accessible names.
describe("dataviz", () => {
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
