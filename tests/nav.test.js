import { describe, it, expect } from 'vitest';
import { parentOf, ancestors, nextStack } from '../src/ui/nav.js';

const go = (...hrefs) => hrefs.reduce((s, h) => nextStack(s, h), ['#/']);

describe('back button in the app: parent page', () => {
  it('knows the parent of every kind of page', () => {
    expect(parentOf('#/')).toBe(null);
    expect(parentOf('#/k/13')).toBe('/');
    expect(parentOf('#/k/13/o/passiv')).toBe('/k/13');
    expect(parentOf('#/k/13/g/passiv?x=1')).toBe('/k/13');
    expect(parentOf('#/k/13/toets')).toBe('/k/13');
    expect(parentOf('#/oefenen/herhaling')).toBe('/oefenen');
    expect(parentOf('#/oefenen/spel/snel')).toBe('/oefenen/spel');
    expect(parentOf('#/oefenen/proefexamen')).toBe('/oefenen');
    expect(parentOf('#/oefenen/proefexamen/a')).toBe('/oefenen/proefexamen');
    expect(parentOf('#/oefenen/proefexamen/a/lasa')).toBe('/oefenen/proefexamen/a');
    expect(parentOf('#/over')).toBe('/');
    expect(parentOf('#/prestaties')).toBe('/voortgang');
    expect(parentOf('#/statistieken')).toBe('/voortgang');
    expect(parentOf('#/luisteren')).toBe('/instellingen');
    expect(parentOf('#/instellingen')).toBe('/');
    expect(ancestors('#/oefenen/spel/snel')).toEqual(['/', '/oefenen', '/oefenen/spel']);
  });

  it('continue where you left off: the chapter comes in between', () => {
    expect(go('#/k/13/o/passiv')).toEqual(['#/', '#/k/13', '#/k/13/o/passiv']);
  });

  it('to the next exercise: back is the chapter', () => {
    expect(go('#/k/13', '#/k/13/o/a', '#/k/13/o/b')).toEqual(['#/', '#/k/13', '#/k/13/o/b']);
  });

  it('explanation from an exercise: back is the exercise', () => {
    expect(go('#/k/13/o/a', '#/k/13/g/passiv')).toEqual(['#/', '#/k/13', '#/k/13/o/a', '#/k/13/g/passiv']);
    expect(go('#/grammatica', '#/k/20/g/x')).toEqual(['#/', '#/grammatica', '#/k/20/g/x']);
  });

  it('to another part through the menu: only what belongs above it stays', () => {
    expect(go('#/k/13/o/a', '#/oefenen/werkwoorden')).toEqual(['#/', '#/oefenen', '#/oefenen/werkwoorden']);
    expect(go('#/k/13/o/a', '#/k/14')).toEqual(['#/', '#/k/14']);
  });

  it('to a page that is already on the stack: back to that place', () => {
    expect(go('#/k/13/o/a', '#/k/13/g/x', '#/k/13')).toEqual(['#/', '#/k/13']);
    expect(go('#/k/13', '#/')).toEqual(['#/']);
  });

  it('starting again does not stay on the stack', () => {
    expect(go('#/k/13/o/a?opnieuw', '#/k/13/g/x')).toEqual(['#/', '#/k/13', '#/k/13/o/a', '#/k/13/g/x']);
    expect(go('#/oefenen/luisteren?set=a&opnieuw')).toEqual(['#/', '#/oefenen', '#/oefenen/luisteren?set=a']);
  });
});
