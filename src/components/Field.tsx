import { useId, type CSSProperties, type ReactNode } from "react";

export interface FieldProps {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** The label names a group of controls (checkboxes, chips) rather than one input. */
  group?: boolean;
  /** Do not reserve the bottom margin when the parent lays fields out with gap. */
  flush?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/** A form field of the kit: label, control, optional hint and error with one style shared by all products
 *  (FTR.NAB.CMN-0005 tech §3.3). */
export function Field({ label, htmlFor, hint, error, group, flush, className, style, children }: FieldProps) {
  const id = useId();
  const labelId = group ? `${id}-label` : undefined;
  return (
    <div className={`field${flush ? " flush" : ""}${className ? ` ${className}` : ""}`} style={style}
      role={group ? "group" : undefined} aria-labelledby={labelId}>
      {label != null && (group
        ? <div className="field-label" id={labelId}>{label}</div>
        : <label htmlFor={htmlFor}>{label}</label>)}
      {children}
      {hint != null && <div className="hint">{hint}</div>}
      {error != null && <div className="err-text" role="alert">{error}</div>}
    </div>
  );
}
