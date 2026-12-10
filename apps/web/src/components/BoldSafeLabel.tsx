/**
 * The label with room kept for its bold form, so the bar does not shift when an item becomes active: a hidden bold copy
 * sets the width.
 */
export function BoldSafeLabel({ children }: { children: string }) {
  return (
    <span className="grid">
      <span className="col-start-1 row-start-1 group-aria-[current=page]:font-semibold">{children}</span>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 h-0 font-semibold">
        {children}
      </span>
    </span>
  );
}
