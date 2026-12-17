import { expect, it, vi } from 'vitest';

import { uploadImportObject } from './import-storage';

const upload = vi.hoisted(() =>
  vi.fn<(path: string, file: Blob) => Promise<{ error: null }>>().mockResolvedValue({ error: null })
);

vi.mock('@/lib/supabase', () => ({
  supabase: { storage: { from: () => ({ upload }) } },
}));

it('sends the registered MIME type even when the browser supplies another Word type', async () => {
  const file = new Blob(['document'], { type: 'application/msword' });
  const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  await uploadImportObject('document.docx', file, docx);
  const sent = upload.mock.calls[0]![1];
  expect(sent.type).toBe(docx);
  expect(sent.size).toBe(file.size);
});
