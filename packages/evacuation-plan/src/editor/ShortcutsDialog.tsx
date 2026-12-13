import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';

import { formatShortcutTokens } from './types';

interface ShortcutsDialogProps {
  open: boolean;
  isMac: boolean;
  onOpenChange: (open: boolean) => void;
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex items-center rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
      {children}
    </kbd>
  );
}

export function ShortcutsDialog({ open, isMac, onOpenChange }: ShortcutsDialogProps) {
  const keys = formatShortcutTokens(isMac);

  const groups: { title: string; items: { label: string; keys: string[] }[] }[] = [
    {
      title: 'Selecție și mutare',
      items: [
        { label: 'Selectează mai multe elemente', keys: ['Trage pe fundal', 'Shift + click'] },
        { label: 'Selectează toate elementele', keys: [keys.selectAll] },
        { label: 'Mută selecția pe grilă', keys: ['↑', '↓', '←', '→'] },
        { label: 'Rotește elementul selectat cu 90° / 15°', keys: ['R', 'Shift + R'] },
        { label: 'Unghi liber la rotire sau perete (1°)', keys: ['Alt + trage'] },
        { label: 'Traseu de evacuare în diagonală', keys: ['Shift + trage / click'] },
        { label: 'Meniu rapid pe element', keys: ['Click dreapta'] },
        { label: 'Deselectează / revino la selecție', keys: ['Esc'] },
      ],
    },
    {
      title: 'Editare și istoric',
      items: [
        { label: 'Anulează ultima acțiune', keys: [keys.undo] },
        { label: 'Refă acțiunea anulată', keys: [keys.redo] },
        { label: 'Duplică elementul selectat', keys: [keys.duplicate] },
        { label: 'Copiază elementul selectat', keys: [keys.copy] },
        { label: 'Lipește elementul copiat', keys: [keys.paste] },
        { label: 'Șterge elementul selectat', keys: [keys.deleteKey] },
      ],
    },
    {
      title: 'Zoom și deplasare pe schiță',
      items: [
        { label: 'Mărește sau micșorează spre cursor', keys: [keys.wheelZoom] },
        { label: 'Mărește / micșorează schița', keys: ['+', '-'] },
        { label: 'Potrivește schița în cadru', keys: ['0'] },
        { label: 'Deplasează schița (pan)', keys: ['Space + trage'] },
      ],
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="evacuation-shortcuts-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Scurtături de tastatură</DialogTitle>
          <DialogDescription>
            Comenzi rapide pentru desenare, editare și navigare pe schiță.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {groups.map((group) => (
            <section key={group.title} className="rounded-lg border border-border bg-card p-3.5">
              <h3 className="mb-2.5 text-sm font-semibold text-foreground">{group.title}</h3>
              <ul className="divide-y divide-row-rule">
                {group.items.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-3 py-1.5 text-sm first:pt-0 last:pb-0"
                  >
                    <span className="text-foreground">{item.label}</span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      {item.keys.map((token) => (
                        <Kbd key={token}>{token}</Kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
