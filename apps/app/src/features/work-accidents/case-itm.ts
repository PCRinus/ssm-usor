import { type CountyCode, itmDirectory, type WorkAccidentPlace } from '@ssm-usor/contracts';

export type CaseItm = {
  name: string;
  eventFormUrl: string | null;
  eventFormNeedsEmployerAccount: boolean;
  email: string | null;
  phone: string;
  address: string | null;
};

export type CaseItms = {
  // Norme art. 125: the ITM of the county where the event happened.
  itm: CaseItm | null;
  // Shown beside it when the client's seat lies in another county.
  seatItm: CaseItm | null;
  // The place has no county, so `itm` is the seat's.
  fromSeat: boolean;
};

function itmOf(countyCode: CountyCode): CaseItm {
  const entry = itmDirectory[countyCode];
  return {
    name: entry.name,
    eventFormUrl: entry.eventFormUrl,
    eventFormNeedsEmployerAccount: entry.eventFormNeedsEmployerAccount,
    email: entry.eventEmail ?? entry.registryEmail,
    phone: entry.eventPhone ?? entry.registryPhone,
    address: entry.registryAddress,
  };
}

export function caseItms(
  place: Pick<WorkAccidentPlace, 'countyCode'>,
  seatCountyCode: CountyCode | null
): CaseItms {
  const placeCounty = place.countyCode;
  if (!placeCounty) {
    return {
      itm: seatCountyCode ? itmOf(seatCountyCode) : null,
      seatItm: null,
      fromSeat: seatCountyCode !== null,
    };
  }
  return {
    itm: itmOf(placeCounty),
    seatItm: seatCountyCode && seatCountyCode !== placeCounty ? itmOf(seatCountyCode) : null,
    fromSeat: false,
  };
}
