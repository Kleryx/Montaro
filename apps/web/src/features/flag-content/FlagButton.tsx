/** Slot: implemented by its own issue; renders nothing until then. */
export function FlagButton({ target }: { target: { type: string; id: string } }) {
  void target;
  return null;
}
