import { cn } from '@ssm-usor/ui/lib/utils';
import { FileText, Image as ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { type ImportImageFile, isHeic, useImportImage } from './use-import-image';

export function ImportThumbnail({
  importId,
  file,
  className,
}: {
  importId: string;
  file: ImportImageFile;
  className: string;
}) {
  const canDraw = file.mimeType.startsWith('image/') && (!isHeic(file.mimeType) || file.hasDerived);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (!canDraw || !node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry) setVisible(entry.isIntersecting);
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [canDraw, node]);

  const { image, drawable, url } = useImportImage(importId, file, visible);
  if (drawable && url) {
    return (
      <img
        ref={setNode}
        data-no-replay
        src={url}
        alt=""
        loading="lazy"
        data-testid="import-thumbnail"
        className={cn('shrink-0 rounded-md bg-secondary object-cover', className)}
      />
    );
  }
  const Icon = image ? ImageIcon : FileText;
  return (
    <span
      ref={setNode}
      data-testid="import-thumbnail-placeholder"
      className={cn('grid shrink-0 place-items-center rounded-md bg-secondary', className)}
      aria-hidden="true"
    >
      <Icon className="size-4 text-muted-foreground" />
    </span>
  );
}
