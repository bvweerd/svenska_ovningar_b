// A very small mock exam in the shape of content/exams/, for the page tests on a site that has none (tests/ui-exam.test.js).
export const format = {
  notice: { chapters: [12], exercises: ['eindtoets-a2'] },
  checked: '2026-12-23',
  official: [{ id: 'x', name: 'Prov X', level: 'B2', text: 'Een examen.', note: 'Een opmerking.', links: [{ label: 'Voorbeeld', url: 'https://example.org/prov' }] }],
  parts: [
    { id: 'lasa', skill: 'read', title: 'Läsa', nl: 'lezen', minutes: 60, b2: 20, c1: 25, intro: 'Lees de tekst.' },
    { id: 'hora', skill: 'listen', title: 'Höra', nl: 'luisteren', minutes: 30, b2: 20, c1: 25, intro: 'Luister.' },
    { id: 'skriva', skill: 'write', title: 'Skriva', nl: 'schrijven', minutes: 90, intro: 'Schrijf een tekst.' },
    { id: 'sprak', skill: 'language', title: 'Språk', nl: 'grammatica en woorden', minutes: 20, extra: true, intro: 'Twee vragen.' },
  ],
  tips: ['Heeft je tekst een slot?'],
};

export const exam = {
  id: 'a',
  title: 'Proefexamen A',
  parts: {
    lasa: [{ id: 'l1', title: 'Del 1', instruction: 'Klopt de zin?', blocks: [{ title: 'Boken', text: 'Anna läser en bok.', chapters: [3, 14], items: [
      { id: 'l1-1', type: 'truefalse', statement: 'Anna läser.', answer: true, explain: 'Dat staat er.' },
      { id: 'l1-2', type: 'mc', prompt: 'Vad läser Anna?', options: ['En tidning.', 'En bok.', 'Ett brev.'], answer: 1, explain: '„En bok”.' },
    ] }] }],
    hora: [
      { id: 'h1', title: 'Del 1', instruction: 'Kies.', plays: 1, blocks: [{ lines: ['Per: Hej!', 'Lisa: Hej på dig!'], chapters: [3, 14], items: [
        { id: 'h1-1', type: 'mc', prompt: 'Vad säger Per?', options: ['Hej!', 'Hej då!', 'Tack!'], answer: 0, explain: '„Hej!”' }] }] },
      { id: 'h2', title: 'Del 2', instruction: 'Vul in.', plays: 2, blocks: [{ say: 'Jag dricker kaffe och äter bröd.', chapters: [3, 14], items: [
        { id: 'h2-1', type: 'gap', text: 'Jag dricker ___ och äter ___.', gaps: [{ answers: ['kaffe'], explain: 'Koffie.' }, { answers: ['bröd'], explain: 'Brood.' }] }] }] },
    ],
    skriva: { theme: 'Min dag', task: 'Skriv om din dag.', words: ['morgon'], chapters: [3, 14], item: { id: 'skriva-a', type: 'free', prompt: 'Min dag', model: 'I dag har jag läst en bok.' } },
    sprak: [{ id: 's1', title: 'Del 1', instruction: 'Vul in.', blocks: [{ items: [
      { id: 's1-1', type: 'gap', topic: 'particip', text: 'Alla ___ (anställa) är här.', gaps: [{ answers: ['anställda'] }], explain: 'De werknemers.' },
      { id: 's1-2', type: 'mc', topic: 'particip', prompt: 'Det var ___ (bra).', options: ['bra', 'braa'], answer: 0, explain: 'Bra.' },
    ] }] }],
  },
};
