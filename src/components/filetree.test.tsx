import { describe, expect, it } from "vitest";
import { html } from "../testing";
import { FileRow, FileTree, formatBytes, formatTreeDate } from "./FileTree";

describe("FileTree (R28)", () => {
  it("words a size in the unit it belongs to", () => {
    expect(formatBytes(181, "en")).toBe("181 byte");
    expect(formatBytes(59648, "en")).toBe("58.3 kB");
    expect(formatBytes(5662310, "en")).toBe("5.4 MB");
    expect(formatBytes(131557909, "en")).toBe("125.5 MB");
    expect(formatBytes(5 * 1024 ** 3, "en")).toBe("5 GB");
    expect(formatBytes(181, "ru")).toBe("181 Б");
    expect(formatBytes(59648, "ru")).toBe("58,3 кБ");
  });

  it("words the date of a row, or a dash when the product has none", () => {
    expect(formatTreeDate(undefined, "en")).toBe("—");
    expect(formatTreeDate("2026-10-27T10:19:00", "en")).toContain("2026");
  });

  it("shows the loading line before the first level arrives", () => {
    const out = html(<FileTree load={() => new Promise(() => {})} />);
    expect(out).toContain("Loading…");
  });

  it("renders a shared file row with badges, actions and lock", () => {
    const out = html(<FileRow name="q4.xlsx" path="reports/q4.xlsx" isDir={false} depth={1}
      size="1.8 MB" files="—" modifiedAt="today" badges={<span>local</span>}
      actions={<button>download</button>} readOnly />);
    expect(out).toContain("q4.xlsx");
    expect(out).toContain("local");
    expect(out).toContain("download");
    expect(out).toContain("padding-left:18px");
    expect(out).toContain("aria-label=\"reports/q4.xlsx\"");
    expect(out).toContain("grid-template-columns:24px minmax(0,1fr) 84px 44px 180px 152px");
  });
});
