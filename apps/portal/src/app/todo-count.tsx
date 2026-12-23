import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';

export function TodoCount({ count }: { count: number }) {
  const { t } = useLingui();
  if (count === 0) return null;
  return (
    <span
      data-testid="todo-count"
      className="rounded-full bg-accent px-2 py-px text-xs leading-normal font-semibold text-accent-foreground tabular-nums"
    >
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">
        {t({
          message: plural(count, {
            one: ', un lucru de făcut',
            few: ', # lucruri de făcut',
            other: ', # de lucruri de făcut',
          }),
        })}
      </span>
    </span>
  );
}
