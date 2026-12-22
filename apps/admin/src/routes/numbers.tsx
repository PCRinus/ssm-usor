import { createFileRoute } from '@tanstack/react-router';

import { requireStep } from '@/features/auth/require-step';
import { numbersSearchOf } from '@/features/numbers/api';
import { NumbersPage } from '@/features/numbers/numbers-page';

export const Route = createFileRoute('/numbers')({
  validateSearch: numbersSearchOf,
  beforeLoad: ({ context: { auth } }) => requireStep(auth, 'admin'),
  component: NumbersRoute,
});

function NumbersRoute() {
  return <NumbersPage search={Route.useSearch()} />;
}
