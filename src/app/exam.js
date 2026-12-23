// The mock exams of this site (content/exams/), per level (format.yaml). A site without that folder has none: then exams is empty and the
// interface shows nothing about it.
const files = import.meta.glob('../../content/exams/*.yaml', { eager: true, import: 'default' });

const format = files['../../content/exams/format.yaml'] ?? null;

/** The order of the options is fixed: it is part of the exam. A single field is named after its question. */
function prepare(item) {
  if (item.type === 'mc') return { ...item, shuffle: false };
  if (item.type === 'gap' && item.gaps.length === 1) return { ...item, gaps: [{ ...item.gaps[0], label: item.text.replace(/\s*___\s*/, ' ').trim() }] };
  return item;
}
const prepareParts = (parts) => Object.fromEntries(Object.entries(parts).map(([id, content]) => [id,
  Array.isArray(content) ? content.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, items: b.items.map(prepare) })) })) : content]));

export const examFormat = format;
const rank = (exam) => format.levels.findIndex((l) => l.id === exam.level);
/** The exams, lowest level first. exam.format: the parts, times and tips of its level. */
export const exams = !format ? [] : Object.values(files).filter((f) => f !== format)
  .map((exam) => ({ ...exam, format: format.levels[rank(exam)], parts: prepareParts(exam.parts) }))
  .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
export const examById = (id) => exams.find((e) => e.id === id) ?? null;
export const partById = (exam, id) => exam.format.parts.find((p) => p.id === id) ?? null;
/** "A1- en A2-niveau" */
export const levelNames = () => `${format.levels.map((l) => l.name).join('- en ')}-niveau`;
