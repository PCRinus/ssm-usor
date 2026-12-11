import { Download } from 'lucide-react';
import { useMemo } from 'react';

import { posterRotationForFacing } from '../geometry';
import { buildPosterPages } from '../poster';
import { PosterPreviewSvg } from '../PosterPreviewSvg';
import type { EvacuationPaperFormat, EvacuationPlanScene, EvacuationPosterLayout } from '../schema';

interface PrintPreviewProps {
  plan: EvacuationPlanScene;
  activePinId: string | null;
  onSelectPin: (pinId: string) => void;
  onChangeLayout: (layout: EvacuationPosterLayout) => void;
  onChangeFormat: (format: EvacuationPaperFormat) => void;
  onChangeBilingual: (bilingual: boolean) => void;
  onDownloadPdf: () => void;
  isExporting: boolean;
  maxPostingPointsForExport?: number;
  colophonText?: string | null;
}

export function PrintPreview({
  plan,
  activePinId,
  onSelectPin,
  onChangeLayout,
  onChangeFormat,
  onChangeBilingual,
  onDownloadPdf,
  isExporting,
  maxPostingPointsForExport,
  colophonText,
}: PrintPreviewProps) {
  const effectivePinId =
    plan.postingPoints.find((p) => p.id === activePinId)?.id ?? plan.postingPoints[0]?.id ?? null;

  const activePinIdx = effectivePinId
    ? plan.postingPoints.findIndex((p) => p.id === effectivePinId)
    : -1;

  const page = useMemo(() => {
    const pages = buildPosterPages(plan, {
      postingPointId: effectivePinId ?? undefined,
      colophonText,
    });
    return pages[0];
  }, [plan, effectivePinId, colophonText]);

  const hasExportCap =
    maxPostingPointsForExport != null &&
    maxPostingPointsForExport > 0 &&
    plan.postingPoints.length > maxPostingPointsForExport;

  return (
    <main className="evp-stage" aria-label="Previzualizare tipar">
      <div className="evp-preview-controls">
        <div className="evp-pin-tabs">
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--evp-muted)' }}>
            Afiș per perete:
          </span>
          {plan.postingPoints.length === 0 ? (
            <span style={{ fontSize: 12, color: 'var(--evp-muted)' }}>
              Niciun punct „Vă aflați aici” plasat (plan nerotit).
            </span>
          ) : (
            plan.postingPoints.map((pin, idx) => {
              const isCapped =
                maxPostingPointsForExport != null && idx >= maxPostingPointsForExport;
              return (
                <button
                  key={pin.id}
                  type="button"
                  className={`evp-pin-tab ${pin.id === effectivePinId ? 'active' : ''} ${isCapped ? 'capped' : ''}`}
                  onClick={() => onSelectPin(pin.id)}
                >
                  <span>{pin.label}</span>
                  <span style={{ opacity: 0.85, fontSize: 10.5 }}>
                    ({posterRotationForFacing(pin.facing)}°)
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="evp-select"
            aria-label="Model afiș"
            value={plan.meta.layout}
            onChange={(e) => onChangeLayout(e.target.value as EvacuationPosterLayout)}
          >
            <option value="romanian_3col">Cadru românesc (3 col. Incendiu + Cutremur)</option>
            <option value="iso_23601">SR ISO 23601 (bandă verde)</option>
            <option value="pvc_insert">Doar schița (pentru panou PVC cu buzunar)</option>
          </select>

          {plan.meta.layout !== 'pvc_insert' && (
            <label className="evp-checkbox-label">
              <input
                type="checkbox"
                checked={plan.meta.bilingual}
                onChange={(e) => onChangeBilingual(e.target.checked)}
              />
              RO + EN
            </label>
          )}

          <select
            className="evp-select"
            aria-label="Format tipar"
            value={plan.meta.paperFormat}
            onChange={(e) => onChangeFormat(e.target.value as EvacuationPaperFormat)}
          >
            <option value="A3">A3 peisaj (holuri / nivel)</option>
            <option value="A4">A4 portret (încăperi / cazare)</option>
          </select>

          <button
            type="button"
            className="evp-btn evp-btn-primary"
            disabled={isExporting}
            onClick={onDownloadPdf}
          >
            <Download size={14} aria-hidden="true" />
            {isExporting ? 'Se generează PDF…' : 'Descarcă PDF'}
          </button>
        </div>
      </div>

      {hasExportCap && (
        <div className="evp-stage-hint warn">
          <span>
            <strong>
              {activePinIdx >= (maxPostingPointsForExport ?? 1)
                ? `Previzualizare afiș #${activePinIdx + 1}: `
                : 'Plan cu mai multe puncte de afișare: '}
            </strong>
            Descărcarea gratuită include{' '}
            {maxPostingPointsForExport === 1
              ? 'primul punct de afișare'
              : `primele ${maxPostingPointsForExport} puncte de afișare`}{' '}
            în PDF vectorial. Exportul în lot pentru toate punctele de afișare rotite, fără subsol,
            va fi disponibil în SSM Ușor (în curând).
          </span>
        </div>
      )}

      {page && (
        <div className={`evp-poster-frame format-${plan.meta.paperFormat}`}>
          <PosterPreviewSvg page={page} />
        </div>
      )}
    </main>
  );
}
