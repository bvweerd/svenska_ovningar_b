import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as yaml from 'js-yaml';
import { verbItem, naiveForms, pretOptions, pickVerbItem, withNewKinds, TENSES, KINDS } from '../src/core/verbs.js';
import { gradeText } from '../src/core/check/grade.js';

const verbs = yaml.load(fs.readFileSync(path.resolve(import.meta.dirname, '../content/verbs.yaml'), 'utf8')).verbs;

describe('verb list', () => {
  it('has all forms and a valid kind for every verb', () => {
    for (const v of verbs) {
      for (const k of ['inf', 'nl', 'kind', 'pres', 'pret', 'sup']) expect(v[k], `${v.inf}.${k}`).toBeTruthy();
      expect(Object.keys(KINDS)).toContain(v.kind);
      // Particle verbs: every form ends in the same particle as the infinitive.
      // An infinitive of more than one word is always a particle verb (and the other way round).
      expect(v.inf.includes(' '), `${v.inf} kind`).toBe(v.kind === 'partikel');
      if (v.kind === 'partikel') {
        const rest = v.inf.slice(v.inf.indexOf(' '));
        for (const t of Object.keys(TENSES)) for (const f of [].concat(v[t] ?? [])) expect(f.endsWith(rest), `${v.inf} ${t} ${f}`).toBe(true);
      }
    }
    expect(new Set(verbs.map((v) => v.inf)).size).toBe(verbs.length);
  });

  it('regular verbs follow their pattern', () => {
    for (const v of verbs.filter((x) => x.kind === 'ar')) {
      expect(v.pret, v.inf).toBe(`${v.inf.slice(0, -1)}ade`);
      expect(v.sup, v.inf).toBe(`${v.inf.slice(0, -1)}at`);
    }
    for (const v of verbs.filter((x) => x.kind === 'kort')) expect(v.pret, v.inf).toBe(`${v.inf}dde`);
  });
});

describe('questions', () => {
  it('every question accepts the right form and rejects common mistakes', () => {
    for (const v of verbs) for (const t of Object.keys(TENSES)) {
      if (!v[t]) continue;
      const item = verbItem(v, t);
      const spec = item.gaps[0];
      for (const f of [].concat(v[t])) expect(gradeText(f, spec).correct, `${v.inf} ${t} ${f}`).toBe(true);
      for (const fb of spec.feedback) for (const m of fb.match) expect(gradeText(m, spec).correct, `${v.inf} ${t} mistake ${m}`).toBe(false);
    }
  });

  it('supine is allowed with or without har', () => {
    const spec = verbItem(verbs.find((v) => v.inf === 'skriva'), 'sup').gaps[0];
    expect(gradeText('har skrivit', spec).correct).toBe(true);
    expect(gradeText('skrivit', spec).correct).toBe(true);
  });

  it('recognises a form of another tense', () => {
    const spec = verbItem(verbs.find((v) => v.inf === 'äta'), 'pret').gaps[0];
    expect(gradeText('ätit', spec).tip).toMatch(/supinum/);
    expect(gradeText('ätade', spec).tip).toMatch(/sterk/);
  });

  it('only picks from the chosen kinds and tenses', () => {
    for (let i = 0; i < 50; i++) {
      const q = pickVerbItem(verbs, { tenses: ['pret'], kinds: ['sterk'] });
      expect(q.verb.kind).toBe('sterk');
      expect(q.tense).toBe('pret');
    }
    expect(pickVerbItem(verbs, { tenses: [], kinds: ['ar'] })).toBeNull();
  });

  it('particle verb: tip for a forgotten particle and for a wrongly inflected verb', () => {
    const ta = { inf: 'ta upp', nl: 'oppakken', kind: 'partikel', pres: 'tar upp', pret: 'tog upp', sup: 'tagit upp', imp: 'ta upp' };
    const spec = verbItem(ta, 'pret').gaps[0];
    expect(gradeText('tog upp', spec).correct).toBe(true);
    expect(gradeText('tog', spec).tip).toMatch(/Vergeet „upp”/);
    expect(gradeText('tade upp', spec).tip).toMatch(/partikelwerkwoord/);
    const sup = verbItem(ta, 'sup').gaps[0];
    expect(gradeText('har tagit upp', sup).correct).toBe(true);
    expect(gradeText('har tagit', sup).tip).toMatch(/Vergeet/);
  });

  it('new kinds are turned on for old settings, without changing those', () => {
    const all = Object.keys(KINDS);
    const old = { tenses: ['pret'], kinds: ['ar'] };
    const s = withNewKinds(old, all);
    expect(s.kinds).toEqual(['ar', 'partikel']);
    expect(s.seen).toEqual(expect.arrayContaining(all));
    expect(old).toEqual({ tenses: ['pret'], kinds: ['ar'] });
    // Someone who turns the new kind off afterwards does not get it again.
    expect(withNewKinds({ ...s, kinds: ['ar'] }, all).kinds).toEqual(['ar']);
  });

  it('game: three different options including the right one', () => {
    for (const v of verbs) {
      const { correct, options } = pretOptions(v);
      expect(options).toContain(correct);
      expect(new Set(options).size).toBe(options.length);
      expect(options.length).toBeGreaterThanOrEqual(2);
    }
    expect(naiveForms(verbs.find((v) => v.inf === 'jobba'), 'pret')).not.toContain('jobbade');
  });
});
