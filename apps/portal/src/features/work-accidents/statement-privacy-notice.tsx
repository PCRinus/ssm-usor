import { Trans } from '@lingui/react/macro';

import { privacyPolicyUrl } from '@/features/participation/privacy-notice';

export function StatementPrivacyNoticeText({
  clientName,
  organizationName,
  eventDay,
}: {
  clientName: string;
  organizationName: string;
  eventDay: string;
}) {
  return (
    <div data-testid="statement-privacy-notice" className="grid gap-4 leading-relaxed">
      <p>
        <Trans>
          Declarația ta ajută comisia care cercetează evenimentul din {eventDay} de la{' '}
          <strong>{clientName}</strong>, cum cer Legea nr. 319/2006 a securității și sănătății în
          muncă și HG nr. 1425/2006. <strong>{organizationName}</strong>, prestatorul de servicii
          SSM al companiei, ține dosarul cercetării în numele angajatorului.
        </Trans>
      </p>
      <p>
        <Trans>
          Pe declarație apar datele tale de identificare: numele, CNP-ul, data și locul nașterii,
          domiciliul, prenumele părinților și actul de identitate. Cele pe care angajatorul le are
          deja sunt completate. Pe celelalte le scrii tu și rămân doar pe declarație, nu în datele
          tale de lucrător.
        </Trans>
      </p>
      <p>
        <Trans>
          Poza actului de identitate nu e obligatorie. O văd doar membrii comisiei din partea
          prestatorului. Se șterge când inspectoratul teritorial de muncă avizează dosarul, când
          cercetarea se încheie fără să fi fost trimis dosarul sau la 30 de zile după ce declarația
          a fost anulată ori cercetarea s-a încheiat fără aviz, deși dosarul a fost trimis.
        </Trans>
      </p>
      <p data-testid="statement-privacy-notice-ai">
        <Trans>
          Dacă fotografiezi buletinul ca să se completeze singur, modelul Gemini 3.1 Flash-Lite de
          la Google citește seria, numărul, emitentul și data eliberării. Cloudflare AI Gateway,
          prin Unified Billing, are jurnalele cererilor și ale răspunsurilor oprite și păstrează
          doar metadate de facturare (modelul, numărul de tokeni și costul). Google poate păstra
          fotografia și răspunsul modelului cel mult 55 de zile pentru depistarea abuzurilor. Poți
          completa datele și de mână.
        </Trans>
      </p>
      <p>
        <Trans>
          Semnezi declarația cu un cod primit pe e-mail sau prin SMS. După semnare declarația nu se
          mai schimbă: dacă trebuie corectată, specialistul o anulează și îți cere una nouă.
          Declarația semnată intră în dosarul cercetării, pe care angajatorul îl păstrează în arhiva
          lui.
        </Trans>
      </p>
      <p>
        <Trans>
          Datele sunt prelucrate pentru obligațiile legale ale angajatorului, nu pe baza unui acord
          pe care să ți-l cerem. Mai multe găsești în{' '}
          <a
            href={privacyPolicyUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium underline underline-offset-4"
          >
            politica de confidențialitate
          </a>
          .
        </Trans>
      </p>
    </div>
  );
}
