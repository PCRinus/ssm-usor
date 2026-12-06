import { Button } from '@ssm-usor/ui/components/button';
import { Link } from '@tanstack/react-router';

export function PositionsLink({ clientId }: { clientId: string }) {
  return (
    <Link
      to="/clienti/$clientId/posturi"
      params={{ clientId }}
      className="underline underline-offset-4"
    >
      Posturi și riscuri
    </Link>
  );
}

export function PositionsButton({ clientId }: { clientId: string }) {
  return (
    <Button asChild variant="outline" size="sm" className="bg-card">
      <Link to="/clienti/$clientId/posturi" params={{ clientId }}>
        Deschide Posturi și riscuri
      </Link>
    </Button>
  );
}
