// What apps/pdf offers other Workers over its service binding (ADR 005).

/** `message` of the error `convertDocx` rejects with when the conversion service fails. */
export const pdfConversionFailed = 'pdf_conversion_failed';

export interface PdfService {
  /**
   * A Word document as a PDF/A-2b file, laid out by LibreOffice. Takes seconds, and longer
   * when the container behind it has to start first. Rejects when it cannot be converted.
   */
  convertDocx(docx: ArrayBuffer): Promise<ArrayBuffer>;
  /**
   * Several Word documents as one PDF/A-2b file, in the order given: a document and the
   * files it annexes (ADR 012). Rejects when any of them cannot be converted.
   */
  convertDocuments(files: ArrayBuffer[]): Promise<ArrayBuffer>;
  /**
   * The signed sheet's template as a PDF form, its content controls as text fields named by
   * their titles once the signer prepares it (ADR 023). Not PDF/A: LibreOffice would tag the
   * fields into a structure tree that makes every later fill look like an unpermitted change.
   */
  convertForm(docx: ArrayBuffer): Promise<ArrayBuffer>;
  /**
   * An Excel workbook as a PDF/A-2b file, laid out by LibreOffice from the sheet's own page
   * setup: an ITM's report format (ADR 051). Rejects when it cannot be converted.
   */
  convertXlsx(xlsx: ArrayBuffer): Promise<ArrayBuffer>;
  /** Several PDFs as one, in the order given, their form fields flattened into the pages. */
  mergePdfs(files: ArrayBuffer[]): Promise<ArrayBuffer>;
}
