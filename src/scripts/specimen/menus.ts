/**
 * Coordinated OpenType panel controller (`Menu`) and viewport-aware placement helper.
 */
import { computePanelPlacement, findAdjacentColumnIndex } from '../../lib/opentype-panel-nav';
import {
  activateMenu,
  deactivateMenu,
  scrollOptionIntoPanel,
  updatePanelScrollCues,
  type CoordinatedMenu,
} from '../ui/menu-coordinator';

export interface MenuOptions {
  root: HTMLElement;
  trigger: HTMLElement;
  panel?: HTMLElement;
  prepare?: () => void;
  onOpen?: () => void;
  onClose?: () => void;
}

export class Menu implements CoordinatedMenu {
  constructor(private readonly options: MenuOptions) {
    if (this.options.panel && !this.isOpen) {
      this.options.panel.inert = true;
    }
  }

  get isOpen(): boolean {
    return this.options.trigger.getAttribute('aria-expanded') === 'true';
  }

  get trigger(): HTMLElement {
    return this.options.trigger;
  }

  contains(node: Node): boolean {
    return this.options.root.contains(node);
  }

  focusTrigger(): void {
    this.options.trigger.focus();
  }

  getPanel(): HTMLElement | null {
    return this.options.panel ?? null;
  }

  open(): void {
    if (this.isOpen) return;
    activateMenu(this);
    this.options.prepare?.();
    if (this.options.panel) this.options.panel.inert = false;
    this.options.trigger.setAttribute('aria-expanded', 'true');
    this.options.onOpen?.();
    updatePanelScrollCues(this.options.panel);
  }

  close(): void {
    deactivateMenu(this);
    if (this.options.panel) this.options.panel.inert = true;
    if (!this.isOpen) return;
    this.options.trigger.setAttribute('aria-expanded', 'false');
    this.options.onClose?.();
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }
}

export { scrollOptionIntoPanel };

const OT_OPTION = '[data-feature]';
const OT_ACTION = '.tf-opentype-panel__action, [data-ot-lang]';

export function positionFloatingPanel(trigger: HTMLElement, panel: HTMLElement): void {
  panel.style.removeProperty('--tf-ot-panel-max-h');
  const cssMaxHeight = Number.parseFloat(getComputedStyle(panel).maxHeight);
  const maxAllowed = Number.isFinite(cssMaxHeight) && cssMaxHeight > 0 ? cssMaxHeight : 448;
  const desiredHeight = Math.min(panel.scrollHeight > 0 ? panel.scrollHeight : 380, maxAllowed);
  const rect = trigger.getBoundingClientRect();
  const { placement, maxHeightPx } = computePanelPlacement({
    triggerTop: rect.top,
    triggerBottom: rect.bottom,
    panelHeight: desiredHeight,
    viewportHeight: window.innerHeight,
  });
  panel.dataset.placement = placement;
  panel.style.setProperty('--tf-ot-panel-max-h', `${maxHeightPx}px`);
  updatePanelScrollCues(panel);
}

export function resetFloatingPanelPosition(panel: HTMLElement): void {
  delete panel.dataset.placement;
  panel.style.removeProperty('--tf-ot-panel-max-h');
}

export function bindOpenTypePanelKeys(menu: Menu, panel: HTMLElement, signal: AbortSignal): void {
  const buttons = () => [...panel.querySelectorAll<HTMLElement>(OT_OPTION)];
  const focusOption = (target: HTMLElement | undefined) => {
    if (!target) return;
    target.focus();
    scrollOptionIntoPanel(panel, target);
  };

  menu.trigger.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      if (!menu.isOpen) menu.open();
      const list = buttons();
      focusOption(event.key === 'ArrowDown' ? list[0] : list[list.length - 1]);
    },
    { signal },
  );

  panel.addEventListener(
    'keydown',
    (event) => {
      const list = buttons();
      if (list.length === 0) return;
      const rootNode = panel.getRootNode?.();
      const active =
        rootNode instanceof Document || (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot)
          ? rootNode.activeElement
          : (panel.ownerDocument?.activeElement ?? null);
      if (!(active instanceof HTMLElement)) return;

      if (active.matches(OT_ACTION) && event.key === 'ArrowDown') {
        event.preventDefault();
        focusOption(list[0]);
        return;
      }

      const index = list.indexOf(active);
      if (index < 0) return;

      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          focusOption(list[(index + 1) % list.length]);
          break;
        case 'ArrowUp':
          event.preventDefault();
          focusOption(list[(index - 1 + list.length) % list.length]);
          break;
        case 'Home':
          event.preventDefault();
          focusOption(list[0]);
          break;
        case 'End':
          event.preventDefault();
          focusOption(list[list.length - 1]);
          break;
        case 'ArrowLeft':
        case 'ArrowRight': {
          const direction = event.key === 'ArrowRight' ? 'right' : 'left';
          const next = findAdjacentColumnIndex(
            list.map((el) => el.getBoundingClientRect()),
            index,
            direction,
          );
          if (next >= 0) {
            event.preventDefault();
            focusOption(list[next]);
          }
          break;
        }
      }
    },
    { signal },
  );
}
