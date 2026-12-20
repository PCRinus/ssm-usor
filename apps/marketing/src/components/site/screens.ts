import clientOverview from '../../assets/screens/client-overview.png';
import dashboard from '../../assets/screens/dashboard.png';
import documents from '../../assets/screens/documents.png';
import importEmployees from '../../assets/screens/import-employees.png';
import importReview from '../../assets/screens/import-review.png';
import itmReport from '../../assets/screens/itm-report.png';
import itmReportSigning from '../../assets/screens/itm-report-signing.png';
import legislation from '../../assets/screens/legislation.png';
import legislationDiff from '../../assets/screens/legislation-diff.png';
import phoneDashboard from '../../assets/screens/phone-dashboard.png';
import phonePortalHome from '../../assets/screens/phone-portal-home.png';
import phonePortalSign from '../../assets/screens/phone-portal-sign.png';
import phonePortalStatement from '../../assets/screens/phone-portal-statement.png';
import phonePortalTest from '../../assets/screens/phone-portal-test.png';
import radar from '../../assets/screens/radar.png';
import radarZone from '../../assets/screens/radar-zone.png';
import riskLibrary from '../../assets/screens/risk-library.png';
import signatures from '../../assets/screens/signatures.png';
import workAccidents from '../../assets/screens/work-accidents.png';

export const screens = {
  clientOverview,
  dashboard,
  documents,
  importEmployees,
  importReview,
  itmReport,
  itmReportSigning,
  legislation,
  legislationDiff,
  phoneDashboard,
  phonePortalHome,
  phonePortalSign,
  phonePortalStatement,
  phonePortalTest,
  radar,
  radarZone,
  riskLibrary,
  signatures,
  workAccidents,
};

export type ScreenName = keyof typeof screens;
