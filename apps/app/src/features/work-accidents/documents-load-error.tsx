import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';

export function DocumentsLoadError({ retry }: { retry: () => void }) {
  return (
    <Notice
      variant="destructive"
      data-testid="work-accident-documents-load-error"
      action={
        <Button type="button" size="sm" variant="outline" className="max-sm:h-11" onClick={retry}>
          Încearcă din nou
        </Button>
      }
    >
      Nu am putut încărca documentele.
    </Notice>
  );
}
