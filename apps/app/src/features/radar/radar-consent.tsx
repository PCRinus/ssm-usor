import { HelpLink } from '@/components/help-link';

export function RadarConsent() {
  return (
    <p
      data-testid="radar-consent"
      className="border-t px-5 pt-3 pb-4 text-[13px] leading-[18px] text-muted-foreground"
    >
      Ofertele prin e-mail sau SMS cer acordul prealabil al organizației (Legea 506/2004,{' '}
      <span className="whitespace-nowrap">
        art. 12).
        <HelpLink
          topic="radar.contactare"
          label="Ce spune legea despre ofertele prin e-mail și SMS"
          className="ml-0.5"
        />
      </span>
    </p>
  );
}
