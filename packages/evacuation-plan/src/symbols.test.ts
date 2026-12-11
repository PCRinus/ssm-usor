import { describe, expect, it } from 'vitest';

import { evacuationSymbolKinds } from './schema';
import {
  buildingWideInstallationKinds,
  equipmentKindToSymbolKind,
  fireEquipmentKindValues,
  fireInstallationKindValues,
  installationKindToSymbolKind,
  isBuildingWideInstallationKind,
  matchesSearchQuery,
  PALETTE_CATEGORY_LABELS,
  SYMBOL_BY_KIND,
  SYMBOL_DEFINITIONS,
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

  it('maps all 5 fire_equipment kinds and all 9 fire_installations kinds 1-to-1', () => {
    expect(fireEquipmentKindValues).toEqual([
      'extinguisher',
      'sand_box',
      'fire_post',
      'fire_blanket',
      'other',
    ]);
    expect(fireInstallationKindValues).toEqual([
      'detection_alarm',
      'interior_hydrants',
      'exterior_hydrants',
      'sprinklers',
      'smoke_exhaust',
      'emergency_lighting',
      'lightning_protection',
      'gas_detection',
      'other',
    ]);

    for (const eq of fireEquipmentKindValues) {
      const mapped = equipmentKindToSymbolKind(eq);
      expect(SYMBOL_BY_KIND[mapped]).toBeDefined();
    }
    expect(equipmentKindToSymbolKind('extinguisher', { wheeled: true })).toBe(
      'extinguisher_wheeled'
    );

    for (const inst of fireInstallationKindValues) {
      const mapped = installationKindToSymbolKind(inst);
      expect(SYMBOL_BY_KIND[mapped]).toBeDefined();
    }
    expect(installationKindToSymbolKind('detection_alarm')).toBe('alarm_panel');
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
