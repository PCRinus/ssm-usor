import { useIsDark } from '@/features/theme/theme';

export function Logo({ alt, className }: { alt: string; className: string }) {
  return (
    <img
      src={useIsDark() ? '/brand/logo-dark.png' : '/brand/logo.png'}
      alt={alt}
      width={480}
      height={160}
      className={className}
    />
  );
}
