import type { Draft } from './checks';

export class WriterOutputError extends Error {
  override name = 'WriterOutputError';
}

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
  if (lines[2]?.trim() !== '') {
    throw new WriterOutputError("The writer's answer needs an empty line after DESCRIERE.");
  }
  const body = lines.slice(3).join('\n').trim();
  if (!body) throw new WriterOutputError("The writer's answer has no body.");
  if (/^```/m.test(body)) {
    throw new WriterOutputError("The writer's answer holds a code fence.");
  }
  return { title, description, body };
}

export const writerText = (draft: Draft) =>
  `TITLU: ${draft.title}\nDESCRIERE: ${draft.description}\n\n${draft.body}\n`;
