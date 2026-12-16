export async function storeExport(
  bucket: Pick<R2Bucket, 'put'>,
  archive: Response,
  scheduledTime: number
) {
  const sha256 = archive.headers.get('x-archive-sha256');
  const size = Number(archive.headers.get('x-archive-size'));
  if (
    archive.status !== 200 ||
    !archive.body ||
    !sha256 ||
    !/^[0-9a-f]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size <= 0
  ) {
    await archive.body?.cancel().catch(() => undefined);
    throw new Error('Database export failed');
  }

  const key = `database/v1/${new Date(scheduledTime).toISOString()}-${crypto.randomUUID()}.dump.age`;
  // The container proxy wraps responses in an unsized stream. R2 requires a known length.
  const { readable, writable } = new FixedLengthStream(size);
  const [stored] = await Promise.all([
    bucket.put(key, readable, {
      sha256,
      onlyIf: new Headers({ 'If-None-Match': '*' }),
    }),
    archive.body.pipeTo(writable),
  ]);
  if (!stored || stored.size !== size) throw new Error('Database archive write failed');
}
