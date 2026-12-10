/** A6 landscape: 148 × 105 mm. */
export const CARD_WIDTH_MM = 148;
export const CARD_HEIGHT_MM = 105;

/**
 * Print stylesheet: one A6 landscape page with no margin, showing only the card (the site
 * navigation and the print button are hidden).
 */
export const PRINT_CSS = `
@page { size: ${CARD_WIDTH_MM}mm ${CARD_HEIGHT_MM}mm; margin: 0; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  body * { visibility: hidden !important; }
  /* Printing from the dialog: only the dialog (with the card) stays in the flow. */
  html:has([role='dialog']) body > *:not(:has([role='dialog'])) { display: none !important; }
  [role='dialog'] {
    transform: none !important; position: static !important; width: auto !important;
    box-shadow: none !important; background: transparent !important; padding: 0 !important;
  }
  .trail-card, .trail-card * { visibility: visible !important; }
  .trail-card-retry { display: none !important; }
  .trail-card {
    position: absolute !important; left: 0; top: 0;
    width: ${CARD_WIDTH_MM}mm !important; height: ${CARD_HEIGHT_MM}mm !important;
    border: 0 !important; box-shadow: none !important;
    break-inside: avoid; page-break-after: avoid; page-break-before: avoid;
  }
}
`;
