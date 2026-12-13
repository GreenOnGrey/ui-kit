import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useKitT } from "../i18n";
import { Icon } from "./Icon";
import { Loading } from "./ui";

/** One row of the tree: a file or a folder. `path` is the key of the row and the argument of `load`. */
export interface FileTreeItem {
  path: string;
  name: string;
  isDir: boolean;
  /** Bytes. A folder carries the size of everything inside it. */
  size: number;
  /** Files inside a folder. */
  files?: number;
  /** ISO time of the last change. */
  modifiedAt?: string;
  /** No removal: the row ends with a lock (a delivered skill, a context). */
  readOnly?: boolean;
}

/**
 * A tree of files and folders (FTR.NAB.SPC-0001 R2, FTR.NAB.CMN-0005 R28): a level is loaded when its folder is
 * opened, the nested levels are shifted to the right, and the sizes are worded in bytes, kilobytes, megabytes or
 * gigabytes. The kit knows nothing of files: the product loads a level and draws the actions of a row.
 */
export interface FileTreeProps {
  /** The path of the first level; `""` by default. */
  root?: string;
  /** The entries of one level, loaded when the level is shown. */
  load: (path: string) => Promise<FileTreeItem[]>;
  /** The actions of a row, rightmost. The kit adds the lock of a `readOnly` row itself. */
  actions?: (item: FileTreeItem) => ReactNode;
  /** What an empty level shows. */
  empty?: ReactNode;
  /** The text of a failed level; the retry button follows it. */
  error?: (e: unknown) => ReactNode;
  /** A new value clears the loaded levels and loads the root again — after a removal or an upload. */
  reloadKey?: unknown;
}

const SIZE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;

/** `181 B`, `58.3 KB`, `5.4 MB` (FTR.NAB.SPC-0001 R2a). */
export function formatBytes(n: number, lng: string): string {
  let i = 0;
  let v = n;
  while (v >= 1024 && i < SIZE_UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  return new Intl.NumberFormat(lng, { style: "unit", unit: SIZE_UNITS[i], unitDisplay: "short", maximumFractionDigits: 1 }).format(v);
}

/** The time of a row, or a dash when the product has none. */
export function formatTreeDate(iso: string | undefined, lng: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(lng, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

/** The columns of a row: the toggle, the name, the size, the count, the date and the actions. */
const COLUMNS = "56px minmax(160px,1fr) 90px 70px 160px 110px";

type Level = { items?: FileTreeItem[]; error?: unknown; loading?: boolean };

export function FileTree({ root = "", load, actions, empty, error, reloadKey }: FileTreeProps) {
  const t = useKitT();
  const { i18n } = useTranslation();
  const lng = i18n.language;
  const [levels, setLevels] = useState<Map<string, Level>>(new Map());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const generation = useRef(0);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);

  const fetchLevel = useCallback(async (path: string) => {
    const g = generation.current;
    setLevels((prev) => new Map(prev).set(path, { loading: true }));
    try {
      const items = await loadRef.current(path);
      if (g === generation.current) setLevels((prev) => new Map(prev).set(path, { items }));
    } catch (e) {
      if (g === generation.current) setLevels((prev) => new Map(prev).set(path, { error: e }));
    }
  }, []);

  useEffect(() => {
    generation.current++;
    setLevels(new Map());
    setOpen(new Set());
    void fetchLevel(root);
  }, [root, reloadKey, fetchLevel]);

  const toggle = (item: FileTreeItem) => {
    if (!item.isDir) return;
    const opening = !open.has(item.path);
    setOpen((prev) => {
      const next = new Set(prev);
      if (opening) next.add(item.path); else next.delete(item.path);
      return next;
    });
    if (opening && !levels.has(item.path)) void fetchLevel(item.path);
  };

  const renderLevel = (path: string, depth: number): ReactNode => {
    const level = levels.get(path);
    if (!level || level.loading) return <div className="emptypad"><Loading /></div>;
    if (level.error) {
      return (
        <div className="emptypad">
          <span>{error ? error(level.error) : t("loadFailed")}</span>{" "}
          <button className="btn sm" onClick={() => void fetchLevel(path)}>{t("retry")}</button>
        </div>
      );
    }
    const items = level.items ?? [];
    if (items.length === 0) return <div className="emptypad">{empty}</div>;
    return items.map((item) => {
      const expanded = item.isDir && open.has(item.path);
      return (
        <Fragment key={item.path}>
          <div style={{ display: "grid", gridTemplateColumns: COLUMNS, gap: 8, alignItems: "center", padding: "6px 14px", borderTop: "1px solid var(--border)" }}>
            <button className="iconbtn" style={{ width: 24, height: 24, color: "var(--muted)" }}
              aria-expanded={item.isDir ? expanded : undefined} aria-label={item.name}
              disabled={!item.isDir} onClick={() => toggle(item)}>
              {item.isDir ? (expanded ? "▾" : "▸") : ""}
            </button>
            <span className="mono" style={{ paddingLeft: depth * 18, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item.path}>
              <Icon name={item.isDir ? "box" : "files"} size={14} /> {item.name}
            </span>
            <span className="small muted" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{formatBytes(item.size, lng)}</span>
            <span className="small muted" style={{ textAlign: "right" }}>{item.isDir ? item.files ?? 0 : "—"}</span>
            <span className="small muted" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{formatTreeDate(item.modifiedAt, lng)}</span>
            <span className="row" style={{ justifyContent: "flex-end", gap: 2, flexWrap: "nowrap" }}>
              {actions?.(item)}
              {item.readOnly && <Icon name="lock" size={14} />}
            </span>
          </div>
          {expanded && renderLevel(item.path, depth + 1)}
        </Fragment>
      );
    });
  };

  return <div>{renderLevel(root, 0)}</div>;
}
