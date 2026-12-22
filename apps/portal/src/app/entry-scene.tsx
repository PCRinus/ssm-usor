import desktopDay from '@/assets/entry-scene/desktop-day.svg';
import desktopNight from '@/assets/entry-scene/desktop-night.svg';
import phoneDay from '@/assets/entry-scene/phone-day.svg';
import phoneNight from '@/assets/entry-scene/phone-night.svg';
import { useIsDark } from '@/features/theme/theme';

const phone = '(width < 40rem)';
const still = '(prefers-reduced-motion: reduce)';

// Drawn by designs/portal-entry-scene/build.mjs. An SVG in an <img> does not see the
// reduced-motion setting, so #still is the same file with its animations off.
export function EntryScene() {
  const [phoneScene, desktopScene] = useIsDark()
    ? [phoneNight, desktopNight]
    : [phoneDay, desktopDay];
  return (
    <picture>
      <source media={`${phone} and ${still}`} srcSet={`${phoneScene}#still`} />
      <source media={phone} srcSet={phoneScene} />
      <source media={still} srcSet={`${desktopScene}#still`} />
      <img
        src={desktopScene}
        alt=""
        decoding="async"
        fetchPriority="low"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-auto w-full"
      />
    </picture>
  );
}
