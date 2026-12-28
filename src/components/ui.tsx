import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useKitT } from "../i18n";
import { Icon, type IconName } from "./Icon";

// ─── Modal ─────────────────────────────────────────────────────────

/** `wide` — a dialog of 760px; `page` — nearly the whole page (FTR.NAB.CMN-0005 R24, ui-kit 1.26.0): a note, a
 *  document read on its own, anything that a side panel made too narrow. The body scrolls, the head and the foot stay. */
export function Modal({ title, onClose, children, footer, wide = false, page = false }: {
  title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; page?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The first field takes the focus once, when the dialog opens — not on every render: a product keeps the form
  // beside its dialog, the form renders again on every letter and makes a new onClose with it, and the caret must
  // stay in the field being typed in (ui-kit 1.19.0).
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input, textarea, select, button.primary")?.focus();
  }, []);
  // Escape follows the handler of the latest render
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? " wide" : ""}${page ? " page" : ""}`} role="dialog" aria-modal="true" ref={ref}>
        <header>{title}</header>
        <div className="mb">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

// ─── Side panel ────────────────────────────────────────────────────

/** A panel that slides in from the right edge over the page, with a fixed head and foot and a scrolling body
 *  (FTR.NAB.CMN-0005 R29): the record of a list is read and changed here without leaving the list. The head
 *  keeps its title, subtitle and close button; a product puts its actions in `footer`. Escape, the backdrop
 *  and the close button call `onClose`. `wide` is for panels with tabs or tables; on a phone it takes the
 *  whole width. The first field takes the focus once when the panel opens, as in `Modal`. */
export function SidePanel({ title, subtitle, label, onClose, children, footer, wide = false, closeLabel }: {
  title: ReactNode; subtitle?: ReactNode; label?: string; onClose: () => void; children: ReactNode; footer?: ReactNode;
  wide?: boolean; closeLabel?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const t = useKitT();
  // The first field or the panel itself takes the focus once, when the panel opens.
  useEffect(() => {
    const target = ref.current?.querySelector<HTMLElement>("input, textarea, select, button.primary") ?? ref.current;
    target?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <div className="sidepanel-backdrop" onClick={onClose} />
      <aside className={`sidepanel${wide ? " wide" : ""}`} role="dialog" aria-modal="true"
        aria-label={label ?? (typeof title === "string" ? title : undefined)} tabIndex={-1} ref={ref}>
        <div className="sidepanel-hd">
          <div className="sidepanel-title">
            <b>{title}</b>
            {subtitle && <div className="small muted">{subtitle}</div>}
          </div>
          <button type="button" className="iconbtn" onClick={onClose} aria-label={closeLabel ?? t("close")} title={closeLabel ?? t("close")}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="sidepanel-bd">{children}</div>
        {footer && <div className="sidepanel-ft">{footer}</div>}
      </aside>
    </>
  );
}

// ─── Toasts ────────────────────────────────────────────────────────

export interface ToastSpec {
  kind?: "error" | "ok" | "info";
  title: string;
  text?: ReactNode;
  actions?: { label: string; primary?: boolean; onClick: () => void }[];
  sticky?: boolean;
}

const ToastCtx = createContext<(t: ToastSpec) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<(ToastSpec & { id: number })[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const push = useCallback((t: ToastSpec) => {
    const id = next.current++;
    setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
    if (!t.sticky && !t.actions) setTimeout(() => dismiss(id), 6000);
  }, [dismiss]);
  const close = useKitT()("close");
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind ?? "info"}`} role={t.kind === "error" ? "alert" : "status"}>
            <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
              <div className="grow">
                <b>{t.title}</b>
                {t.text && <span className="small t2">{t.text}</span>}
              </div>
              <button className="iconbtn" style={{ width: 24, height: 24 }} onClick={() => dismiss(t.id)} aria-label={close}>
                <Icon name="x" size={14} />
              </button>
            </div>
            {t.actions && (
              <div className="acts">
                {t.actions.map((a) => (
                  <button key={a.label} className={`btn sm${a.primary ? " primary" : ""}`} onClick={() => { dismiss(t.id); a.onClick(); }}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ─── Small pieces ──────────────────────────────────────────────────

/** Two letters of a name for an avatar without a picture. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/** The avatar of a user or of an agent. What an agent looks like is decided by the
 * product (R7): it gives the icon and the colour variant — a class beside `.avatar.agent`. */
export function Avatar({ name, url, small, agent, icon, variant }: {
  name: string; url?: string | null; small?: boolean; agent?: boolean; icon?: IconName; variant?: string;
}) {
  const cls = `avatar${small ? " s" : ""}${agent ? " agent" : ""}${agent && variant ? ` ${variant}` : ""}`;
  return (
    <span className={cls} aria-hidden="true">
      {url ? <img src={url} alt="" />
        : agent && icon ? <Icon name={icon} size={small ? 14 : 18} />
        : agent ? name.slice(0, 1).toUpperCase() : initials(name)}
    </span>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" className="switch" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
      <span className={`sw${on ? " on" : ""}`} />
      {label}
    </button>
  );
}

/** A labelled checkbox: the native input keeps keyboard and form behaviour, the kit draws the box
 *  (FTR.NAB.CMN-0005 R3, qa CMP-19). */
export function Checkbox({ checked, onChange, label, disabled, id }: {
  checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; id?: string;
}) {
  return (
    <label className={`checkbox${disabled ? " disabled" : ""}`}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty dashed">
      <div className="ic"><Icon name={icon} /></div>
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Loading() {
  const t = useKitT();
  return <div className="loading">{t("loading")}</div>;
}

/** Popover menu closed by an outside click. */
export function useOutside<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open, close]);
  return ref;
}
