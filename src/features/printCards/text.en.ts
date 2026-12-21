// The Print cards panel's own words. They load with the panel and with Settings, not with the chat.
const en = {
  featureTitle: "Print cards",
  featureHint:
    "A Print cards entry in the StrideAI menu on backlogs, boards and query results: wall board cards for the selected items with ID, title, estimate, owner and parent, coloured by parent or type, to print or save as a PDF. Uses no AI.",
  off: "Print cards is turned off for this project. A project administrator can turn it on in StrideAI Settings > Features.",
  none: "No work items were selected.",
  failed: "The selected items could not be read: {error}",
  count: "Cards: {count}",
  colourBy: "Colour by",
  byParent: "Parent",
  byType: "Type",
  size: "Card size",
  large: "Large, 4 a page",
  medium: "Medium, 6 a page",
  small: "Small, 8 a page",
  print: "Print",
  printHint: "Choose Save as PDF in the print window to keep a PDF.",
  download: "Download page",
  downloadHint: "A page with the cards that opens in any browser, for printing later or elsewhere.",
  capped: "Only the first {count} selected items are shown.",
  missing: "{count} selected items could not be read. They may be in another project.",
  fileTitle: "Cards",
};

export type PrintTextKey = keyof typeof en;
export default en;
