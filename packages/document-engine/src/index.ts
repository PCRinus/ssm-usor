export {
  type AnnexBlock,
  type AnnexBody,
  type AnnexPageCount,
  type AnnexParagraph,
  annexParagraphs,
  appendAnnexes,
  renderAnnex,
  renderAnnexZip,
} from './annex';
export { type AnnexDomain, annexTemplate } from './annex-template';
export {
  type ActKind,
  type ActName,
  type Citation,
  type CitationForm,
  parseAct,
  parseMarker,
  templateCitations,
  type TemplateSet,
  type TemplateSource,
} from './citations';
export { textWidth } from './content-widths';
export {
  emptyEventRegisters,
  eventRegisterAnnexes,
  eventRegisterData,
  type EventRegisterRow,
  type EventRegisterRows,
} from './event-registers';
export {
  buildFiamAnnexData,
  buildFiamData,
  type FiamAnnexContext,
  type FiamContext,
  fiamTypeKeys,
} from './fiam';
export {
  itmReportSignatureFields,
  itmReportSignatureLabels,
  type ItmWorkbookFormat,
  type ItmWorkbookSignatureLayout,
  itmWorkbookSignatureLayouts,
  itmWorkbookTemplate,
} from './itm-report-templates';
export { printableDocx } from './printable';
export { projectReadData } from './projection';
export * from './render';
export {
  buildSigningAgreementData,
  type SigningAgreementData,
  SigningAgreementDataError,
  type SigningAgreementFacts,
  type SigningCodeChannel,
  signingContractClauseText,
  signingTypeKeys,
} from './signing';
export {
  buildTestSheetData,
  type TestSheetData,
  type TestSheetFacts,
  testSheetTypeKey,
} from './test-sheet';
export { documentText, paragraphsOf } from './text';
export {
  age,
  buildWorkAccidentDocumentData,
  type CommissionMember,
  type DeclarantFacts,
  type IdentityDocumentType,
  type MaritalStatus,
  monthsBetween,
  notApplicableMark,
  seniority,
  type VictimConsequence,
  type WorkAccidentDocumentContext,
  type WorkAccidentDocumentData,
  type WorkAccidentEmployer,
  type WorkAccidentKind,
  type WorkAccidentTypeKey,
  workAccidentTypeKeys,
  type WorkAccidentVictim,
} from './work-accidents';
