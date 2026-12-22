import { createFileRoute } from '@tanstack/react-router';

import { StatementPage } from '@/features/work-accidents/statement-page';

export const Route = createFileRoute('/_participant/_portal/declaratii/$statementId')({
  component: StatementRoute,
  staticData: { focusPage: true },
});

function StatementRoute() {
  const { statementId } = Route.useParams();
  return <StatementPage key={statementId} statementId={statementId} />;
}
