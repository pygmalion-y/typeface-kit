/**
 * rAF-batched auto-scale fitter for word-mode `<type-specimen>` blocks.
 */
import {
  DEFAULT_FIT_MAX_ITERATIONS,
  DEFAULT_FIT_TOLERANCE,
  fitStateFromScale,
  stepFit,
  type FitParams,
  type FitState,
} from '../../lib/specimen-fit';

export const FIT_SCALE_VAR = '--tf-editor-fit-scale';
const FIT_SLACK_PX = 0.25;

export interface FitRequest {
  minPx: number;
  maxPx: number;
  yamlScale: number;
}

export interface FitHost {
  readonly editor: HTMLElement;
  wantsFontSizeReadout(): boolean;
  beginFit(): FitRequest | null;
  endFit(computedFontSizePx: number): void;
}

interface Job {
  editor: HTMLElement;
  range: Range;
  params: FitParams;
  state: FitState;
  written: number;
}

const queue = new Set<FitHost>();
let frame = 0;

export function scheduleFit(host: FitHost): void {
  queue.add(host);
  if (!frame) frame = requestAnimationFrame(flush);
}

export function scheduleFitAll(hosts: Iterable<FitHost>): void {
  for (const host of hosts) queue.add(host);
  if (queue.size > 0 && !frame) frame = requestAnimationFrame(flush);
}

export function cancelFit(host: FitHost): void {
  queue.delete(host);
  if (queue.size === 0 && frame) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
    frame = 0;
  }
}

function flush(): void {
  frame = 0;
  const hosts = [...queue];
  queue.clear();
  try {
    runFitBatch(hosts);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[type-specimen] fit failed', error);
  }
}

function startJob(editor: HTMLElement, request: FitRequest): Job | null {
  const cs = getComputedStyle(editor);
  const current = parseFloat(editor.style.getPropertyValue(FIT_SCALE_VAR)) || 1;
  const fluidPx = parseFloat(cs.fontSize) / current;
  const innerWidth = editor.clientWidth || editor.getBoundingClientRect().width;
  const padding = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  if (!(fluidPx > 0) || !innerWidth) return null;

  const range = document.createRange();
  range.selectNodeContents(editor);
  const minScale = request.minPx / fluidPx;
  const params: FitParams = {
    target: Math.max(0, innerWidth - padding - FIT_SLACK_PX) * Math.min(request.yamlScale, 1),
    minScale,
    maxScale: Math.max(minScale, request.maxPx / fluidPx),
    tolerance: DEFAULT_FIT_TOLERANCE,
    maxIterations: DEFAULT_FIT_MAX_ITERATIONS,
  };
  return { editor, range, params, state: fitStateFromScale(current, params), written: current };
}

function writeScale(job: Job): void {
  if (job.state.scale === job.written) return;
  job.written = job.state.scale;
  job.editor.style.setProperty(FIT_SCALE_VAR, String(job.state.scale));
}

export function runFitBatch(hosts: readonly FitHost[]): void {
  const live = hosts.filter((host) => host.editor.isConnected);

  const requests: Array<[FitHost, FitRequest]> = [];
  for (const host of live) {
    const request = host.beginFit();
    if (request) requests.push([host, request]);
  }

  let jobs: Job[] = [];
  for (const [host, request] of requests) {
    const job = startJob(host.editor, request);
    if (job) jobs.push(job);
  }

  for (const job of jobs) writeScale(job);
  while (jobs.length > 0) {
    const widths = jobs.map((job) => job.range.getBoundingClientRect().width);
    const pending: Job[] = [];
    jobs.forEach((job, i) => {
      const step = stepFit(job.state, widths[i]!, job.params);
      job.state = step.state;
      if (!step.done) pending.push(job);
    });
    for (const job of jobs) writeScale(job);
    jobs = pending;
  }

  const readoutHosts: FitHost[] = [];
  const fontSizes: number[] = [];
  for (const host of live) {
    if (!host.wantsFontSizeReadout()) continue;
    readoutHosts.push(host);
    fontSizes.push(parseFloat(getComputedStyle(host.editor).fontSize));
  }
  for (let i = 0; i < readoutHosts.length; i += 1) {
    readoutHosts[i]!.endFit(fontSizes[i]!);
  }
}
