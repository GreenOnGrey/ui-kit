import type { ReactNode } from "react";

export interface FieldProps {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  /** Do not reserve the bottom margin when the parent lays fields out with gap. */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}

/** A form field of the kit: label, control, optional hint and error with one style shared by all products
 *  (FTR.NAB.CMN-0005 tech §3.3). */
export function Field({ label, htmlFor, hint, error, flush, className, children }: FieldProps) {
  return (
    <div className={`field${flush ? " flush" : ""}${className ? ` ${className}` : ""}`}>
      {label != null && <label htmlFor={htmlFor}>{label}</label>}
      {children}
      {hint != null && <div className="hint">{hint}</div>}
      {error != null && <div className="err-text" role="alert">{error}</div>}
    </div>
  );
}
