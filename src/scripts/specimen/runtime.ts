/**
 * Reference-counted runtime for `<type-specimen>` blocks, including shared interaction,
 * resize observation, font-load refitting, and cross-block `sync-group` state propagation.
 */
import type { SpecimenSyncField } from '../../lib/specimen-schema';
import type { SpecimenStateSnapshot } from '../../types/events';
import { scheduleFitAll, type FitHost } from './fit';

export interface SpecimenRuntimeHost extends FitHost {
  setActive(active: boolean): void;
  handleResize(inlineSize: number): void;
  getSyncGroup(): string | null;
  isSyncEnabled(): boolean;
  applySyncedState(snapshot: SpecimenStateSnapshot, fields: ReadonlySet<SpecimenSyncField>): void;
}

const blocks = new Set<SpecimenRuntimeHost>();
const blockByHost = new WeakMap<Element, SpecimenRuntimeHost>();
const blockByEditor = new WeakMap<Element, SpecimenRuntimeHost>();
let activeBlock: SpecimenRuntimeHost | null = null;
let sharedResizeObserver: ResizeObserver | null = null;
let runtimeGeneration = 0;
let stopRuntime: (() => void) | null = null;
let syncingDepth = 0;

function onInteract(event: Event): void {
  const target = event.target;
  if (!(target instanceof Node)) return;
  const targetEl = target instanceof Element ? target : target.parentElement;
  const host = targetEl?.closest('type-specimen');
  const hit = host ? (blockByHost.get(host) ?? null) : null;
  if (activeBlock && activeBlock !== hit) {
    activeBlock.setActive(false);
    activeBlock = null;
  }
  if (hit && hit.editor.contains(target)) {
    hit.setActive(true);
    activeBlock = hit;
  }
}

function acquireRuntime(): void {
  if (stopRuntime) return;
  const gen = ++runtimeGeneration;
  const ac = new AbortController();
  const { signal } = ac;
  const options = { capture: true, signal } as const;
  document.addEventListener('pointerdown', onInteract, options);
  document.addEventListener('focusin', onInteract, options);
  document.fonts?.addEventListener(
    'loadingdone',
    () => {
      if (gen === runtimeGeneration && blocks.size > 0) scheduleFitAll(blocks);
    },
    { signal },
  );
  void document.fonts?.ready.then(() => {
    if (gen === runtimeGeneration && blocks.size > 0) scheduleFitAll(blocks);
  });
  const resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const block = blockByEditor.get(entry.target);
      if (!block) continue;
      const inline = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      block.handleResize(inline);
    }
  });
  sharedResizeObserver = resizeObserver;
  stopRuntime = () => {
    runtimeGeneration += 1;
    ac.abort();
    resizeObserver.disconnect();
    if (sharedResizeObserver === resizeObserver) sharedResizeObserver = null;
    activeBlock = null;
  };
}

function releaseRuntime(): void {
  if (blocks.size > 0 || !stopRuntime) return;
  stopRuntime();
  stopRuntime = null;
}

export function registerSpecimenBlock(host: Element, block: SpecimenRuntimeHost): void {
  blocks.add(block);
  blockByHost.set(host, block);
  blockByEditor.set(block.editor, block);
  acquireRuntime();
  sharedResizeObserver?.observe(block.editor);
}

export function unregisterSpecimenBlock(host: Element, block: SpecimenRuntimeHost): void {
  sharedResizeObserver?.unobserve(block.editor);
  blockByHost.delete(host);
  blockByEditor.delete(block.editor);
  if (activeBlock === block) activeBlock = null;
  blocks.delete(block);
  releaseRuntime();
}

export function markSpecimenStackEdited(host: Element): void {
  const stack = host.closest('.tf-specimen-stack');
  if (stack && stack.getAttribute('data-specimen-edited') !== 'true') {
    stack.setAttribute('data-specimen-edited', 'true');
  }
}

/**
 * Broadcasts state changes from `sender` to all other registered blocks in the same `syncGroup`
 * whose sync toggle is enabled. Protected against re-entrant broadcast loops.
 */
export function broadcastSpecimenSync(
  sender: SpecimenRuntimeHost,
  group: string,
  snapshot: SpecimenStateSnapshot,
  fields: ReadonlySet<SpecimenSyncField>,
): void {
  if (syncingDepth > 0 || !group || fields.size === 0) return;
  syncingDepth += 1;
  try {
    for (const peer of blocks) {
      if (peer === sender) continue;
      if (peer.getSyncGroup() !== group || !peer.isSyncEnabled()) continue;
      peer.applySyncedState(snapshot, fields);
    }
  } finally {
    syncingDepth -= 1;
  }
}
