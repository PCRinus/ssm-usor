export function ShortcutsPopover({ isMac }: { isMac: boolean }) {
  const mod = isMac ? '⌘' : 'Ctrl+';
  return (
    <div className="evp-shortcuts-popover" role="dialog" aria-label="Scurtături de tastatură">
      <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 8 }}>
        Scurtături de tastatură
      </div>
      <div className="evp-shortcut-row">
        <span>Copiază element</span>
        <span className="evp-kbd">{mod}C</span>
      </div>
      <div className="evp-shortcut-row">
        <span>Lipește element</span>
        <span className="evp-kbd">{mod}V</span>
      </div>
      <div className="evp-shortcut-row">
        <span>Duplică rapid</span>
        <span className="evp-kbd">{mod}D</span>
      </div>
      <div className="evp-shortcut-row">
        <span>Anulează / Refă</span>
        <span style={{ display: 'inline-flex', gap: 4 }}>
          <span className="evp-kbd">{mod}Z</span>
          <span className="evp-kbd">{mod}⇧Z</span>
        </span>
      </div>
      <div className="evp-shortcut-row">
        <span>Rotește ușă / punct afișare / rampă</span>
        <span className="evp-kbd">R</span>
      </div>
      <div className="evp-shortcut-row">
        <span>Mută pe grilă</span>
        <span className="evp-kbd">↑ ↓ ← →</span>
      </div>
      <div className="evp-shortcut-row">
        <span>Șterge selecția</span>
        <span className="evp-kbd">Delete / ⌫</span>
      </div>
      <div className="evp-shortcut-row">
        <span>Oprește trasarea traseului</span>
        <span className="evp-kbd">Click dreapta / Esc</span>
      </div>
    </div>
  );
}
