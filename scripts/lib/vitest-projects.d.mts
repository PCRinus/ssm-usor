export declare const DEFAULT_INCLUDE: readonly string[];
export declare const DEFAULT_EXCLUDE: readonly string[];

export declare function needsIsolation(source: string, extraPatterns?: readonly RegExp[]): boolean;

export interface SharedProjectTestOptions {
  environment?: 'node' | 'jsdom' | 'happy-dom' | 'edge-runtime';
  setupFiles?: string | string[];
  environmentOptions?: Record<string, unknown>;
  testTimeout?: number;
}

export interface SplitIsolatedProjectsOptions {
  name: string;
  cwd: string;
  include?: string[];
  exclude?: string[];
  extraPatterns?: readonly RegExp[];
  test?: SharedProjectTestOptions;
}

export declare function splitIsolatedProjects(options: SplitIsolatedProjectsOptions): Array<{
  extends: true;
  test: SharedProjectTestOptions & {
    name: string;
    include: string[];
    exclude: string[];
    isolate?: boolean;
  };
}>;
