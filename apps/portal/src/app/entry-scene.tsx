import desktopDay from '@/assets/entry-scene/desktop-day.svg';
import phoneDay from '@/assets/entry-scene/phone-day.svg';

const phone = '(width < 40rem)';
const still = '(prefers-reduced-motion: reduce)';

// Drawn by designs/portal-entry-scene/build.mjs. An SVG in an <img> does not see the
// reduced-motion setting, so #still is the same file with its animations off.
export function EntryScene() {
  return (
    <picture>
      <source media={`${phone} and ${still}`} srcSet={`${phoneDay}#still`} />
      <source media={phone} srcSet={phoneDay} />
      <source media={still} srcSet={`${desktopDay}#still`} />
      <img
        src={desktopDay}
        alt=""
        decoding="async"
        fetchPriority="low"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-auto w-full"
      />
    </picture>
  );
}
