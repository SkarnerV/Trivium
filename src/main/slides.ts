import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {
  access,
  constants,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {SlidesEngine} from '../shared/protocol.ts';

const CONVERSION_TIMEOUT_MS = 30_000;
const SNAPSHOT_RETRY_DELAYS = [120, 250, 400];
const TRANSIENT_LOCK_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'EMFILE']);

export interface SlidesConversionResult {
  pdf: Uint8Array;
  engine: SlidesEngine;
}

export interface SlidesConverter {
  detect(): Promise<SlidesEngine | undefined>;
  convert(
    bytes: Uint8Array,
    ext: '.pptx' | '.ppt',
    signal: AbortSignal,
  ): Promise<SlidesConversionResult>;
}

interface DetectedBackend {
  engine: SlidesEngine;
  sofficePath?: string;
}

/**
 * Reads a presentation file into memory and closes the descriptor immediately so the original file stays unlocked
 * for AI edits. Retries briefly if the writer is mid-save on Windows (transient lock or half-written ZIP).
 */
export async function readSlidesSnapshot(
  file: string,
  expectZip: boolean,
  delays: number[] = SNAPSHOT_RETRY_DELAYS,
): Promise<Uint8Array> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const buffer = await readFile(file);
      const bytes = new Uint8Array(
        buffer.buffer,
        buffer.byteOffset,
        buffer.byteLength,
      );
      if (!expectZip || isZipArchive(bytes)) {
        return bytes;
      }
      lastError = new Error('Presentation file is still being written.');
    } catch (error: unknown) {
      lastError = error;
      const code = errorCode(error);
      if (!code || !TRANSIENT_LOCK_CODES.has(code)) {
        throw error;
      }
    }
    const wait = delays[attempt];
    if (wait !== undefined) {
      await delay(wait);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Could not read presentation snapshot.');
}

/** Fast structural check so snapshot reading can tell a complete ZIP from a half-written file. */
export function isZipArchive(bytes: Uint8Array): boolean {
  if (bytes.length < 22) {
    return false;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) {
    return false;
  }
  return findEocd(bytes, view) >= 0;
}

function findEocd(bytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      const commentLen = view.getUint16(offset + 20, true);
      if (offset + 22 + commentLen === bytes.length) {
        return offset;
      }
    }
  }
  return -1;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : undefined;
  }
  return undefined;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

/**
 * Hybrid converter backend for Plan C:
 * 1. LibreOffice (`soffice --headless` with an isolated temporary user profile) on all platforms.
 * 2. Windows PowerPoint COM automation on a uniquely named temporary copy when LibreOffice is absent.
 */
export function createDefaultSlidesConverter(): SlidesConverter {
  let cached: Promise<DetectedBackend | undefined> | undefined;

  const detectBackend = (): Promise<DetectedBackend | undefined> => {
    cached ??= probeBackend();
    return cached;
  };

  return {
    async detect(): Promise<SlidesEngine | undefined> {
      const found = await detectBackend();
      return found?.engine;
    },
    async convert(
      bytes: Uint8Array,
      ext: '.pptx' | '.ppt',
      signal: AbortSignal,
    ): Promise<SlidesConversionResult> {
      const backend = await detectBackend();
      if (!backend) {
        throw new Error('No local presentation converter is available.');
      }
      const workDir = await mkdtemp(join(tmpdir(), 'trivium-slides-'));
      try {
        const stem = `deck-${randomUUID().replaceAll('-', '')}`;
        const inputPath = join(workDir, `${stem}${ext}`);
        const outputPath = join(workDir, `${stem}.pdf`);
        await writeFile(inputPath, bytes);
        if (signal.aborted) {
          throw new Error('Slide conversion aborted.');
        }

        if (backend.engine === 'libreoffice' && backend.sofficePath) {
          await convertWithLibreOffice(
            backend.sofficePath,
            inputPath,
            workDir,
            signal,
          );
        } else {
          await convertWithPowerPoint(inputPath, outputPath, signal);
        }

        if (signal.aborted) {
          throw new Error('Slide conversion aborted.');
        }
        const pdfBuffer = await readFile(outputPath);
        return {
          pdf: new Uint8Array(
            pdfBuffer.buffer,
            pdfBuffer.byteOffset,
            pdfBuffer.byteLength,
          ),
          engine: backend.engine,
        };
      } finally {
        await rm(workDir, {recursive: true, force: true}).catch(() => {});
      }
    },
  };
}

async function probeBackend(): Promise<DetectedBackend | undefined> {
  const sofficePath = await findSoffice();
  if (sofficePath) {
    return {engine: 'libreoffice', sofficePath};
  }
  if (process.platform === 'win32' && (await hasWindowsPowerPoint())) {
    return {engine: 'powerpoint'};
  }
  return undefined;
}

async function findSoffice(): Promise<string | undefined> {
  const candidates: string[] = [];
  const override = process.env.TRIVIUM_SOFFICE_PATH?.trim();
  if (override) {
    candidates.push(override);
  }
  const binary = process.platform === 'win32' ? 'soffice.exe' : 'soffice';
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(delimiter)) {
    if (dir) {
      candidates.push(join(dir, binary));
    }
  }
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/LibreOffice.app/Contents/MacOS/soffice',
      '/opt/homebrew/bin/soffice',
      '/usr/local/bin/soffice',
    );
  } else {
    candidates.push('/usr/bin/soffice', '/usr/local/bin/soffice');
  }

  const mode = process.platform === 'win32' ? constants.F_OK : constants.X_OK;
  for (const candidate of candidates) {
    try {
      await access(candidate, mode);
      return candidate;
    } catch {
      // Try next candidate.
    }
  }
  return undefined;
}

async function hasWindowsPowerPoint(): Promise<boolean> {
  const keys = [
    'HKCR\\PowerPoint.Application',
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\POWERPNT.EXE',
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths\\POWERPNT.EXE',
  ];
  for (const key of keys) {
    try {
      await runProcess('reg.exe', ['query', key], {
        timeoutMs: 3000,
      });
      return true;
    } catch {
      // Continue probing registry paths.
    }
  }
  return false;
}

async function convertWithLibreOffice(
  sofficePath: string,
  inputPath: string,
  workDir: string,
  signal: AbortSignal,
): Promise<void> {
  const profileDir = join(workDir, 'profile');
  const profileUrl = pathToFileURL(profileDir).href;
  await runProcess(
    sofficePath,
    [
      '--headless',
      '--nologo',
      '--nodefault',
      '--nofirststartwizard',
      '--norestore',
      `-env:UserInstallation=${profileUrl}`,
      '--convert-to',
      'pdf',
      '--outdir',
      workDir,
      inputPath,
    ],
    {signal, timeoutMs: CONVERSION_TIMEOUT_MS},
  );
}

const POWERPOINT_EXPORT_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$had = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue).Count -gt 0',
  '$app = $null',
  '$pres = $null',
  'try {',
  '  $app = New-Object -ComObject PowerPoint.Application',
  '  $pres = $app.Presentations.Open($env:TRIVIUM_PPT_IN, -1, -1, 0)',
  '  $pres.SaveAs($env:TRIVIUM_PPT_OUT, 32)',
  '} finally {',
  '  if ($null -ne $pres) {',
  '    try { $pres.Close() } catch {}',
  '    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres)',
  '  }',
  '  if ($null -ne $app) {',
  '    if (-not $had) {',
  '      try { if ($app.Presentations.Count -eq 0) { $app.Quit() } } catch {}',
  '    }',
  '    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)',
  '  }',
  '}',
].join('\n');

async function convertWithPowerPoint(
  inputPath: string,
  outputPath: string,
  signal: AbortSignal,
): Promise<void> {
  await runProcess(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      POWERPOINT_EXPORT_SCRIPT,
    ],
    {
      signal,
      timeoutMs: CONVERSION_TIMEOUT_MS,
      env: {
        ...process.env,
        TRIVIUM_PPT_IN: inputPath,
        TRIVIUM_PPT_OUT: outputPath,
      },
    },
  );
}

interface RunOptions {
  signal?: AbortSignal;
  timeoutMs: number;
  env?: NodeJS.ProcessEnv;
}

function runProcess(
  command: string,
  args: string[],
  options: RunOptions,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new Error('Process aborted.'));
      return;
    }
    const child = spawn(command, args, {
      stdio: 'ignore',
      windowsHide: true,
      env: options.env ?? process.env,
    });
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
    };

    const fail = (error: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(error);
    };

    const killChild = () => {
      try {
        child.kill();
      } catch {
        // Already exited.
      }
    };

    const onAbort = () => {
      killChild();
      fail(new Error('Process aborted.'));
    };

    const timer = setTimeout(() => {
      killChild();
      fail(new Error(`${command} timed out.`));
    }, options.timeoutMs);

    options.signal?.addEventListener('abort', onAbort, {once: true});
    child.on('error', error => fail(error));
    child.on('exit', code => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with code ${code ?? 'unknown'}.`));
      }
    });
  });
}
