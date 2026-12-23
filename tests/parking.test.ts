import { formatMoney } from '../src/lib/format';
import P from '../src/data/params-2026.json';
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
  // Zwolle a publié le 2026-12-22 (CVDR774117) ; Leiden et 's-Hertogenbosch n'avaient rien au CVDR le 2026-12-23.
  it('jaar2027 leiden : pas encore publié', () => { const o = runTool('jaar2027', 'nl', { stad: 'leiden' }); expect(o.value).toBe('nog niet gepubliceerd'); expect(JSON.stringify(o)).not.toMatch(/undefined|NaN/); });
  it('jaar2027 zwolle 225,00, haarlem 241,20, nijmegen 48,00 (verordeningen 2027 lues le 2026-12-23)', () => {
    expect(runTool('jaar2027', 'nl', { stad: 'zwolle' }).value).toBe(`${formatMoney(225, 2, 'nl')} per jaar`);
    expect(runTool('jaar2027', 'nl', { stad: 'haarlem' }).value).toBe(`${formatMoney(241.2, 2, 'nl')} per jaar`);
    expect(runTool('jaar2027', 'nl', { stad: 'nijmegen' }).value).toBe(`${formatMoney(48, 2, 'nl')} per jaar`);
  });
  it('jaar2027 : aucune ville ne sort NaN, Infinity ou undefined (Breda 0 € → 0 €, Amersfoort eenmalig → per jaar)', () => {
    for (const l of ['nl', 'en'] as const) for (const stad of Object.keys(P.steden)) expect(JSON.stringify(runTool('jaar2027', l, { stad })), `${stad} ${l}`).not.toMatch(/undefined|NaN|Infinity|∞/);
    const b = JSON.stringify(runTool('jaar2027', 'nl', { stad: 'breda' })); expect(b).toContain(formatMoney(63.45, 2, 'nl')); expect(b).not.toContain('%');
    const a = JSON.stringify(runTool('jaar2027', 'nl', { stad: 'amersfoort' })); expect(a).toContain('eenmalig'); expect(a).toContain(formatMoney(60.8, 2, 'nl')); expect(a).not.toContain('Verschil per jaar');
  });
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

import { getTool as getToolT } from '../src/lib/tool-specs';
import { optsOf as optsOfT, resolve as resolveT, type SelectIn as SelT } from '../src/lib/tool-types';
describe('avis du testeur du 2026-12-20 (kosten)', () => {
  const run = (v: Record<string, string>) => runTool('kosten', 'nl', undefined, { dag: '2', aankomst: '600', duur: '2', ...v });
  const row = (o: ReturnType<typeof run>, k: string) => o.rows.find((r) => r[0] === k)?.[1];
  const sp = getToolT('kosten', 'nl'); const zone = sp.inputs.find((i) => i.id === 'zone') as SelT; const duur = sp.inputs.find((i) => i.id === 'duur') as SelT;
  it('Amsterdam T11 : 2 heures = 2 × le tarif horaire du registre, départ 12:00, code affiché', () => { const a = K.city('amsterdam'), z = K.zone(a, 'T11'); const o = run({ stad: 'amsterdam', zone: 'T11' }); expect(o.value).toBe(formatMoney(2 * z.h, 2, 'nl')); expect(row(o, 'Vertrek')).toBe('12:00'); expect(row(o, 'Zone in het register')).toBe('registercode T11'); });
  it('la durée est une liste de 15 min à 7 jours : « 120 » est 5 dagen, une valeur hors liste ne devient jamais 24 heures', () => { const o = optsOfT(duur, {}); expect(o[0].label).toBe('15 min'); expect(o.map((x) => x.value)).toEqual(expect.arrayContaining(['0.5', '1', '2', '24', '48', '168'])); expect(o.find((x) => x.value === '120')!.label).toBe('5 dagen (120 uur)'); expect(o.some((x) => x.value === '192')).toBe(false); expect(o.find((x) => x.value === '1.5')!.label).toBe('1,5 uur'); expect(resolveT(sp.inputs, { stad: 'amsterdam', zone: 'T11', dag: '2', aankomst: '600', duur: '121' }).duur).toBe('0.25'); });
  it('plusieurs jours (décision 2026-12-21) : somme des jours, départ nommé, 7 jours = « volgende »', () => {
    const a = K.city('amsterdam'), z = a.z.find((x) => x.i === 'T11')!;
    const five = K.stay(a, z, 2, 600, 5 * 1440).total, perDay = [2, 3, 4, 5, 6].reduce((t, d) => t + K.stay(a, z, d, 600, 1440).total, 0);
    expect(five).toBeGreaterThan(K.stay(a, z, 2, 600, 1440).total);
    expect(five).toBeCloseTo(perDay, 1);
    const o = run({ stad: 'amsterdam', zone: 'T11', duur: '120' });
    expect(row(o, 'Vertrek')).toBe('zondag 10:00'); expect(o.sub).toMatch(/Meer dagen: elke dag telt/);
    expect(row(run({ stad: 'amsterdam', zone: 'T11', duur: '168' }), 'Vertrek')).toBe('volgende dinsdag 10:00');
  });
  it('zone sans heures payantes dans le registre (Eindhoven B42) : « Onbekend », pas gratuit', () => {
    const o = run({ stad: 'eindhoven', zone: 'B42' }); expect(o.value).toBe('Onbekend'); expect(o.sub).toMatch(/niet dat parkeren gratis is/);
    expect(runTool('gratis', 'nl', undefined, { stad: 'eindhoven', zone: 'B42' }).value).toBe('Onbekend');
  });
  it('zones de même prix : le code du registre vient en tête du libellé', () => { const o = optsOfT(zone, { stad: 'amsterdam' }); const t11 = o.find((x) => x.value === 'T11')!.label, t11a = o.find((x) => x.value === 'T11A')!.label; expect(t11).toMatch(/^Registercode T11 · €/); expect(t11a).toMatch(/^Registercode T11A · €/); expect(new Set(o.map((x) => x.label)).size).toBe(o.length); });
  it('toutes les villes : aucun libellé en double dans la liste des zones', () => { for (const c of K.CITIES) { const o = optsOfT(zone, { stad: c.s }).map((x) => x.label); expect(new Set(o).size, c.s).toBe(o.length); } });
  it('zone limitée à 30 minutes, 2 heures demandées : prix des 30 minutes, pas 4 fois ; autre zone proposée', () => {
    const c = K.city('alkmaar'), z = c.z.find((x) => x.w.length && x.w.every((w) => w[4] === 30))!; expect(z, 'zone de 30 min à Alkmaar').toBeTruthy();
    const o = run({ stad: 'alkmaar', zone: z.i }), half = run({ stad: 'alkmaar', zone: z.i, duur: '0.5' });
    expect(o.value).toBe(half.value); expect(o.label).toMatch(/voor de toegestane 30 min/); expect(o.sub).toMatch(/u vroeg 2 u, maar hier mag u maximaal 30 min/); expect(o.sub).toMatch(/Kies hierboven een andere zone in Alkmaar/); expect(row(o, 'Vertrek')).toBe('uiterlijk 10:30');
    expect(half.label).toBe('Parkeerkosten in Alkmaar'); expect(optsOfT(zone, { stad: 'alkmaar' }).find((x) => x.value === z.i)!.label).toMatch(/^Max\. 30 min · /);
  });
  it('23:30 + 1 heure : départ le lendemain 00:30, nommé ; 24 heures : même heure le lendemain ; dimanche → lundi', () => { expect(row(run({ stad: 'amsterdam', zone: 'T11', aankomst: '1410', duur: '1' }), 'Vertrek')).toBe('woensdag 00:30'); expect(row(run({ stad: 'amsterdam', zone: 'T11', duur: '24' }), 'Vertrek')).toBe('woensdag 10:00'); expect(row(run({ stad: 'amsterdam', zone: 'T11', dag: '7', aankomst: '1410', duur: '1' }), 'Vertrek')).toBe('maandag 00:30'); });
  it('23:30 sur deux jours : payé jusqu’à minuit seulement (30 min sur 2 h)', () => { const a = K.city('amsterdam'), z = defaultZone(a); const r = K.stay(a, z, 2, 1410, 120); expect(r.paid).toBe(30); expect(r.total).toBeCloseTo(z.h / 2, 2); });
  it('changement de ville : l’ancienne zone est invalidée, le jour, l’heure et la durée sont gardés', () => { const v = resolveT(sp.inputs, { stad: 'alkmaar', zone: 'T11', dag: '5', aankomst: '900', duur: '3' }); expect(v.zone).toBe(''); expect([v.dag, v.aankomst, v.duur]).toEqual(['5', '900', '3']); expect(run({ stad: 'alkmaar', zone: '' }).label).toMatch(/Alkmaar, duurste zone/); });
  it('accueil : lien vers la page de la ville choisie, dans la langue de la page', () => { expect(runTool('kosten', 'en', { 'p_rotterdam': '/en/parking-rotterdam/' }, { stad: 'rotterdam' }).link).toEqual({ href: '/en/parking-rotterdam/', text: 'All zones and rates in Rotterdam' }); expect(run({ stad: 'rotterdam' }).link).toBeUndefined(); });
});
