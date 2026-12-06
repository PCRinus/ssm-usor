import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

// The DuckDB command line, not its Node binding: a native package would be installed for every
// workspace install and CI job, while only this importer needs it.
export const duckdbBinary = () => process.env.DUCKDB_PATH ?? 'duckdb';

export const sqlString = (value: string) => `'${value.replaceAll("'", "''")}'`;

export function runDuckDb(sql: string, binary = duckdbBinary()) {
  return new Promise<void>((resolve, reject) => {
    const env = { ...process.env };
    delete env.AI_AGENT;
    const child = spawn(binary, ['-bail', '-batch'], { env, stdio: ['pipe', 'ignore', 'pipe'] });
    let errors = '';
    child.stderr.on('data', (chunk: Buffer) => {
      errors = (errors + chunk.toString()).slice(-4000);
    });
    child.on('error', (error) =>
      reject(new Error(`DuckDB did not start (${error.message}); install it or set DUCKDB_PATH.`))
    );
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`DuckDB failed (${code}): ${errors.trim()}`))
    );
    child.stdin.end(sql);
  });
}

export async function* jsonLines<T = unknown>(path: string): AsyncGenerator<T> {
  const lines = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) if (line.trim()) yield JSON.parse(line) as T;
}

export async function xlsxToJsonLines(workbook: string, output: string) {
  await runDuckDb(`INSTALL excel; LOAD excel;
COPY (SELECT * FROM read_xlsx(${sqlString(workbook)}, all_varchar = true))
TO ${sqlString(output)} (FORMAT json);`);
}
