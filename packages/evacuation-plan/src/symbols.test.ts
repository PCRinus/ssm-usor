import { fireEquipmentKinds, fireInstallationKinds } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { safetySigns } from './safety-signs';
import { evacuationSymbolKinds } from './schema';
import {
  buildingWideInstallationKinds,
  equipmentKindToSymbolKind,
  fireEquipmentKindValues,
  fireInstallationKindValues,
  installationKindToSymbolKind,
  installationKindToSymbolKinds,
  isBuildingWideInstallationKind,
  matchesSearchQuery,
  PALETTE_CATEGORY_LABELS,
  SYMBOL_BY_KIND,
  SYMBOL_DEFINITIONS,
  type VectorPrimitive,
} from './symbols';

describe('ISO 7010 & Romanian technical symbol catalogue', () => {
  it('defines every symbol kind with non-empty vector primitives and bilingual labels', () => {
    expect(SYMBOL_DEFINITIONS.length).toBe(evacuationSymbolKinds.length);
    for (const kind of evacuationSymbolKinds) {
      const def = SYMBOL_BY_KIND[kind];
      expect(def).toBeDefined();
      expect(def.labelRo.length).toBeGreaterThan(2);
      expect(def.labelEn.length).toBeGreaterThan(2);
      expect(def.svgPrimitives.length).toBeGreaterThan(0);
    }
  });

  it('uses shared sign geometry only for the corresponding safety meaning', () => {
    const coded = SYMBOL_DEFINITIONS.filter((def) => def.isoCode);
    expect(new Set(coded.map((def) => def.isoCode)).size).toBe(coded.length);
    for (const def of coded) {
      expect(def.svgPrimitives).toBe(safetySigns[def.isoCode!]);
    }
    expect(SYMBOL_BY_KIND.electrical_panel.isoCode).toBeUndefined();
    expect(SYMBOL_BY_KIND.hydrant_interior.isoCode).toBeUndefined();
    expect(SYMBOL_BY_KIND.electricity_warning.isoCode).toBe('W012');
    expect(SYMBOL_BY_KIND.hose_reel.isoCode).toBe('F002');
    expect(installationKindToSymbolKinds('interior_hydrants')).toContain('hose_reel');
  });

  it('uses only filled paths that pdf-lib reproduces without quadratic drift', () => {
    for (const primitives of Object.values(safetySigns)) {
      for (const path of primitives) {
        expect(path.type).toBe('path');
        expect(path.d).toMatch(/^[MLCZ0-9., -]+$/);
      }
    }
  });

  it('uses accurate ISO 7010 codes for radioactive (W003) and evacuation chair (E060)', () => {
    expect(SYMBOL_BY_KIND.radioactive.isoCode).toBe('W003');
    expect(
      matchesSearchQuery('W003', [
        SYMBOL_BY_KIND.radioactive.isoCode,
        ...SYMBOL_BY_KIND.radioactive.searchTerms,
      ])
    ).toBe(true);

    expect(SYMBOL_BY_KIND.evacuation_chair.isoCode).toBe('E060');
    expect(
      matchesSearchQuery('E060', [
        SYMBOL_BY_KIND.evacuation_chair.isoCode,
        ...SYMBOL_BY_KIND.evacuation_chair.searchTerms,
      ])
    ).toBe(true);
  });

  it('uses the Romanian inlet plate as the only local symbol with lettering', () => {
    const local = SYMBOL_DEFINITIONS.filter((def) => !def.isoCode);
    expect(local.length).toBeGreaterThan(10);
    for (const def of local) {
      if (def.kind === 'dry_riser') {
        expect(def.svgPrimitives.flatMap((p) => (p.type === 'text' ? [p.text] : []))).toEqual([
          'COLOANĂ',
          'USCATĂ',
        ]);
        expect(def.defaultLabel).toBeUndefined();
        continue;
      }
      expect(def.svgPrimitives[0], def.kind).toMatchObject({ type: 'rect', fill: '#ffffff' });
      expect(
        def.svgPrimitives.some((p) => p.type === 'text'),
        def.kind
      ).toBe(false);
    }
  });

  it('tells the gas and water valves apart by shape, not only by colour', () => {
    const shape = (primitives: readonly VectorPrimitive[]) =>
      JSON.stringify(primitives, (key, value: unknown) =>
        key === 'fill' || key === 'stroke' ? undefined : value
      );
    expect(shape(SYMBOL_BY_KIND.gas_valve.svgPrimitives)).not.toBe(
      shape(SYMBOL_BY_KIND.water_valve.svgPrimitives)
    );
  });

  it('marks an emergency stop with the E020 button sign', () => {
    expect(SYMBOL_BY_KIND.emergency_stop.isoCode).toBe('E020');
    expect(SYMBOL_BY_KIND.emergency_stop.svgPrimitives).toBe(safetySigns.E020);
  });

  it('maps every contract fire_equipment and fire_installations kind 1-to-1 without drift', () => {
    expect(fireEquipmentKindValues).toEqual(fireEquipmentKinds);
    expect(fireInstallationKindValues).toEqual(fireInstallationKinds);

    for (const eq of fireEquipmentKinds) {
      const mapped = equipmentKindToSymbolKind(eq);
      expect(SYMBOL_BY_KIND[mapped]).toBeDefined();
    }
    expect(equipmentKindToSymbolKind('extinguisher', { wheeled: true })).toBe(
      'extinguisher_wheeled'
    );

    for (const inst of fireInstallationKinds) {
      const mapped = installationKindToSymbolKind(inst);
      expect(SYMBOL_BY_KIND[mapped]).toBeDefined();
    }
    expect(installationKindToSymbolKind('detection_alarm')).toBe('alarm_panel');
    expect(installationKindToSymbolKinds('detection_alarm')).toEqual([
      'alarm_panel',
      'alarm_button',
    ]);
    expect(installationKindToSymbolKind('interior_hydrants')).toBe('hydrant_interior');
  });

  it('marks lightning_protection and emergency_lighting as building-wide installations', () => {
    expect(buildingWideInstallationKinds).toEqual(['lightning_protection', 'emergency_lighting']);
    expect(isBuildingWideInstallationKind('lightning_protection')).toBe(true);
    expect(isBuildingWideInstallationKind('emergency_lighting')).toBe(true);
    expect(isBuildingWideInstallationKind('interior_hydrants')).toBe(false);
  });

  it('matches Romanian queries without diacritics and ISO 7010 codes', () => {
    const ext = SYMBOL_BY_KIND.extinguisher;
    expect(matchesSearchQuery('stingator', [ext.labelRo, ext.isoCode, ...ext.searchTerms])).toBe(
      true
    );
    expect(matchesSearchQuery('F001', [ext.labelRo, ext.isoCode, ...ext.searchTerms])).toBe(true);
    expect(matchesSearchQuery('hidrant', [ext.labelRo, ext.isoCode, ...ext.searchTerms])).toBe(
      false
    );
  });

  it('follows ADR 035 vocabulary (no PSI or dosar in labels)', () => {
    for (const label of Object.values(PALETTE_CATEGORY_LABELS)) {
      expect(label).not.toMatch(/\bPSI\b/i);
      expect(label).not.toMatch(/\bdosar\b/i);
    }
    for (const def of SYMBOL_DEFINITIONS) {
      expect(def.labelRo).not.toMatch(/\bPSI\b/i);
      expect(def.shortRo).not.toMatch(/\bPSI\b/i);
      expect(def.labelRo).not.toMatch(/\bdosar\b/i);
    }
  });
});
