/** Chaque montant de vergunning et de naheffing affiché est retrouvé mot pour mot dans la verordening officielle
 *  (XML du CVDR téléchargé le 2026-11-13, data-raw/cvdr). Un montant tapé de travers fait échouer le test. */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import P from '../src/data/params-2026.json';
const texte = (f: string) => readFileSync(new URL(`../data-raw/cvdr/${f}.xml`, import.meta.url), 'utf8')
  .replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#8364;|&euro;/g, '€').replace(/&#[0-9]+;/g, (m) => String.fromCharCode(Number(m.slice(2, -1)))).replace(/\s+/g, ' ');
// data-raw/ est hors git : sur GitHub Actions (tâche planifiée), le test est sauté ; il tourne en local avec les XML.
const XML = existsSync(new URL('../data-raw/cvdr/', import.meta.url));
describe.skipIf(!XML)('montants lus dans les verordeningen', () => {
  for (const [slug, s] of Object.entries(P.steden)) it(slug, () => { const t = texte(s.file); for (const q of s.q) expect(t, `${slug}: « ${q} »`).toContain(q); });
  it('maximum wettelijk', () => expect(texte(P.naheffingMax.file)).toContain(P.naheffingMax.q));
  // 2027 : verordeningen déjà publiées au CVDR le 2026-11-22 (data-raw/cvdr/2027).
  for (const [slug, s] of Object.entries(P.jaar2027.steden)) it(`${slug} 2027`, () => { const t = texte(s.file); for (const q of s.q) expect(t, `${slug} 2027: « ${q} »`).toContain(q); });
  // Uurtarieven 2026 naast 2027 (Groningen, 2026-12-17) : het oude bedrag staat in de verordening 2026.
  // Den Haag (cité dans le texte de la page 2027, lu le 2026-12-23) : 2027 et 2026 dans leurs verordeningen.
  it('den haag 2027 en 2026', () => {
    const d = P.jaar2027.denHaag, t27 = texte(d.file), t26 = texte(d.file26);
    for (const q of d.q) expect(t27, q).toContain(q);
    for (const q of d.q26) expect(t26, q).toContain(q);
    expect(d.q[0]).toContain('102,60'); expect(d.verg).toBe(102.6); expect(d.q26[0]).toContain('99,20'); expect(d.vergOud).toBe(99.2);
    expect(d.nah).toBe(84.3); expect(d.nahOud).toBe(82);
  });
  it('groningen uur 2026', () => { const t = texte('Groningen'); for (const q of P.jaar2027.steden.groningen.q26) expect(t, q).toContain(q); });
});
describe('maximum 2027 (Staatscourant 2026, 26024)', () => {
  it('84,30 au 1er janvier 2027, au-dessus de 2026', () => {
    expect(P.jaar2027.naheffingMax.bedrag).toBe(84.3);
    expect(P.jaar2027.naheffingMax.van).toBe(P.naheffingMax.bedrag);
    for (const s of Object.values(P.jaar2027.steden)) expect(s.nah).toBeLessThanOrEqual(P.jaar2027.naheffingMax.bedrag);
  });
});
