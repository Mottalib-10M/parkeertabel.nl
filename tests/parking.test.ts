import { formatMoney } from '../src/lib/format';
/** Moteur de stationnement : cas tirés du registre NPR (lu le 2026-11-12) et vérifiés à la main sur les CSV. */
import { describe, it, expect } from 'vitest';
import * as K from '../src/lib/engine/parking';
import { runTool, defaultZone } from '../src/lib/tool-specs';
import { CITY_PAGES } from '../src/lib/planned';

describe('tarifs du registre', () => {
  // Les montants du registre changent au 1er janvier (relu chaque lundi) : la règle de calcul se teste sur un tarif
  // figé, les données fraîches par des invariants (audit 2026-12-10, n° 5).
  it('tarif à la minute : 0,1335 €/min = 8,01 €/h ; pas de 15 min arrondi au pas supérieur', () => {
    expect(K.fareCost([{ a: 0, b: 1440, amt: 0.1335, step: 1 }], 60)).toBe(8.01);
    expect(K.fareCost([{ a: 0, b: 1440, amt: 1, step: 15 }], 61)).toBe(5);
  });
  it('chaque ville a des zones de rue, chaque zone de rue payante a un tarif horaire entre 0 et 15 €', () => {
    for (const c of K.CITIES) {
      expect(K.streetZones(c).length, c.n).toBeGreaterThan(0);
      for (const z of K.streetZones(c)) { expect(z.h, `${c.n} ${z.i}`).toBeGreaterThanOrEqual(0); expect(z.h, `${c.n} ${z.i}`).toBeLessThan(15); }
    }
  });
  it('Amsterdam : zone centrale payante, avec une dagkaart plus chère que l\'heure', () => {
    const c = K.city('amsterdam'), z = defaultZone(c);
    expect(z.h).toBeGreaterThan(0);
    expect(z.p.some((p) => p.a > z.h)).toBe(true);
  });
  it('Rotterdam : zone centrale payante un mardi, au tarif de la zone ; des zones moins chères ailleurs', () => {
    const c = K.city('rotterdam'), z = defaultZone(c);
    expect(z.h).toBeGreaterThan(0);
    expect(K.paidSpans(c, z, 2).some((s) => s[2] === z.h)).toBe(true);
    expect(K.streetZones(c).some((x) => x.h > 0 && x.h < z.h)).toBe(true);
  });
});
describe('calcul d\'un stationnement', () => {
  const c = K.city('amsterdam'), z = defaultZone(c);
  it('2 h un mardi à 10:00 dans la zone 1 = 2 × le tarif horaire', () => expect(K.stay(c, z, 2, 600, 120).total).toBeCloseTo(2 * z.h, 2));
  it('de 23:00 à 01:00 : seule la première heure est payante', () => { const r = K.stay(c, z, 2, 1380, 120); expect(r.paid).toBe(60); expect(r.total).toBeCloseTo(z.h, 2); });
  it('dimanche avant midi : gratuit', () => expect(K.stay(c, z, 7, 540, 120).total).toBe(0));
  it('prochaine minute gratuite après 10:00 un mardi = minuit', () => expect(K.nextFree(c, z, 2, 600)).toEqual([3, 0]));
  it('point dans un polygone', () => expect(K.inRing([0.5, 0.5], [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]])).toBe(true));
});
describe('outils', () => {
  for (const kind of ['kosten', 'gratis', 'dagkaart', 'vergunning', 'naheffing', 'pr']) for (const l of ['nl', 'en'] as const)
    it(`${kind} (${l}) rend un chiffre`, () => { const o = runTool(kind, l); expect(o.value).toMatch(/\d/); expect(JSON.stringify(o)).not.toMatch(/undefined|NaN/); });
  // 2027 : chiffre pour les villes publiées, « nog niet gepubliceerd » pour les autres, jamais un montant inventé.
  it('jaar2027 utrecht : 12 x 56,75 = 681,00', () => expect(runTool('jaar2027', 'nl', { stad: 'utrecht' }).value).toBe(`${formatMoney(681, 2, 'nl')} per jaar`));
  it('jaar2027 rotterdam : 116,40 par an (verordening 2027 publiée le 2026-11-12)', () => expect(runTool('jaar2027', 'nl', { stad: 'rotterdam' }).value).toBe(`${formatMoney(116.4, 2, 'nl')} per jaar`));
  it('jaar2027 zwolle : pas encore publié', () => { const o = runTool('jaar2027', 'nl', { stad: 'zwolle' }); expect(o.value).toBe('nog niet gepubliceerd'); expect(JSON.stringify(o)).not.toMatch(/undefined|NaN/); });
  it('jaar2027 (en) groningen', () => expect(runTool('jaar2027', 'en', { stad: 'groningen' }).value).toBe(`${formatMoney(408.8, 2, 'en')} a year`));
  it('jaar2027 groningen : uurtarief binnenstad 5,00 → 6,00 (verordening 2027, lu le 2026-12-17)', () => { const nl = JSON.stringify(runTool('jaar2027', 'nl', { stad: 'groningen' })), en = JSON.stringify(runTool('jaar2027', 'en', { stad: 'groningen' })); expect(nl).toContain(`${formatMoney(5, 2, 'nl')} → ${formatMoney(6, 2, 'nl')}`); expect(en).toContain('zone Oranjewijk, Schildersbuurt and other areas around the centre'); expect(en).not.toContain('andere wijken'); });
  for (const s of CITY_PAGES) it(`kosten ${s} : la zone centrale est payante`, () => expect(runTool('kosten', 'nl', { stad: s }, { zone: defaultZone(K.city(s)).i }).value).not.toBe('€ 0,00'));
});
// Audit 2026-12-10 : la table GEOMETRIE est datée jj/mm/aaaa et a plusieurs lignes par zone ; build-npr.py n'en gardait
// qu'une, et aucune à Utrecht. Toutes les lignes en vigueur doivent être dans public/data/geo.
import { readFileSync } from 'node:fs';
describe('géométrie des zones', () => {
  const geo = (s: string) => JSON.parse(readFileSync(new URL(`../public/data/geo/${s}.json`, import.meta.url), 'utf8')) as Array<{ id: string; rings: number[][][] }>;
  it('Utrecht a ses zones sur la carte', () => expect(geo('utrecht').length).toBeGreaterThan(60));
  it('Amsterdam T12A garde tous ses polygones (au moins 5)', () => expect(geo('amsterdam').find((z) => z.id === 'T12A')!.rings.length).toBeGreaterThanOrEqual(5));
});
