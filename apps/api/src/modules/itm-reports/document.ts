export type ItmReportFormat = 'standard' | 'timis' | 'bihor' | 'caras_severin' | 'brasov';

export type ItmReportRow = {
  activities: string;
  beneficiary: string;
  caen: string;
  employees: number | null;
  participants: number | null;
  eventsYes: number | null;
  eventsNo: number | null;
  minorAccidents: number | null;
  workAccidents: number | null;
  commuteAccidents: number | null;
  dangerousIncidents: number | null;
  occupationalDiseases: number | null;
  cause: string;
  people: string;
  hours: number | null;
  controls: string;
  remarks: string;
};

export type ItmReportDocument = {
  semester: { year: number; half: 1 | 2 };
  format: ItmReportFormat;
  header: {
    serviceName: string;
    locality: string;
    address: string;
    county: string;
    postalCode: string;
    phone: string;
    fax?: string;
    email: string;
    cui: string;
    tradeRegisterNumber: string;
    tradeRegisterDate: string;
    certificateNumber: string;
    certificateDate: string;
    reportNumber: string;
    reportDate: string;
    legalRepresentativeName: string;
    legalRepresentativeRole?: string;
    headOfServiceName: string;
  };
  rows: ItmReportRow[];
  totals: {
    eventsYes: number | null;
    eventsNo: number | null;
    minorAccidents: number | null;
    workAccidents: number | null;
    commuteAccidents: number | null;
    dangerousIncidents: number | null;
    occupationalDiseases: number | null;
    people: number | null;
    hours: number | null;
  };
};
