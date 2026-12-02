import { type Draft, withoutTimelines } from './checks';

export class WriterOutputError extends Error {
  override name = 'WriterOutputError';
}

// A missing lede is reported by the checks rather than refused here, so a draft without one
// still reaches the review it was paid for.
export function parseWriterOutput(text: string): Draft {
  const lines = text.replace(/\r\n/g, '\n').trim().split('\n');
  const field = (index: number, name: string) => {
    const match = new RegExp(`^${name}:[ \\t]*(.+)$`).exec(lines[index] ?? '');
    if (!match) {
      throw new WriterOutputError(
        `Line ${index + 1} of the writer's answer should be "${name}: …", not "${(lines[index] ?? '').slice(0, 80)}".`
      );
    }
    return match[1]!.trim();
  };
  const title = field(0, 'TITLU');
  const description = field(1, 'DESCRIERE');
  const hasLede = /^LEAD:/.test(lines[2] ?? '');
  const lede = hasLede ? lines[2]!.slice('LEAD:'.length).trim() : '';
  const blank = hasLede ? 3 : 2;
  if (lines[blank]?.trim() !== '') {
    throw new WriterOutputError(
      `The writer's answer needs an empty line after ${hasLede ? 'LEAD' : 'DESCRIERE'}.`
    );
  }
  const body = lines
    .slice(blank + 1)
    .join('\n')
    .trim();
  if (!body) throw new WriterOutputError("The writer's answer has no body.");
  if (/^```(?!timeline\b)/m.test(withoutTimelines(body))) {
    throw new WriterOutputError("The writer's answer holds a code fence other than a timeline.");
  }
  return { title, description, lede, body };
}

export const writerText = (draft: Draft) =>
  `TITLU: ${draft.title}\nDESCRIERE: ${draft.description}\nLEAD: ${draft.lede}\n\n${draft.body}\n`;
