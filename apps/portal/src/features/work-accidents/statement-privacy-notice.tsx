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
          cercetarea se încheie fără dosar sau la 30 de zile după ce declarația a fost anulată ori
          abandonată.
        </Trans>
      </p>
      <p data-testid="statement-privacy-notice-ai">
        <Trans>
          Dacă fotografiezi buletinul ca să se completeze singur, datele de pe el sunt citite de un
          model de inteligență artificială, Gemini 3.1 Flash-Lite de la Google, prin AI Gateway de
          la Cloudflare, cu înregistrarea cererilor și a răspunsurilor oprită. Se păstrează doar
          date de facturare (modelul, volumul de text procesat și costul), nimic din imagine sau din
          datele citite. Poți completa datele și de mână.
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
