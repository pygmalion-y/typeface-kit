/**
 * OpenType panel controller for one specimen block.
 */
import { fontFeatureSettingsCssFromTags } from '../../lib/opentype-feature-settings';
import {
  clearAllOpenTypeFeatures,
  cloneOpenTypeState,
  openTypeStatesEqual,
  previewOpenTypeFeature,
  summarizeOpenTypeState,
  toggleOpenTypeFeature,
  type OpenTypeFeatureState,
} from '../../lib/specimen-editor';
import { bindOpenTypePanelKeys, Menu, positionFloatingPanel, resetFloatingPanelPosition } from './menus';

export interface OpenTypeControllerOptions {
  readonly root: HTMLElement | null;
  readonly trigger: HTMLElement | null;
  readonly panel: HTMLElement | null;
  readonly template: HTMLTemplateElement | null;
  readonly editor: HTMLElement;
  readonly signal: AbortSignal;
  readonly initialFeatures: OpenTypeFeatureState;
  readonly authoredEnabledFeatures: ReadonlySet<string>;
  readonly initialFontFeatureSettings: string;
  readonly availableFeatureTags: ReadonlySet<string>;
  readonly initialLang: string;
  readonly getLetterSpacing: () => number;
  readonly onFeaturesChange: (features: OpenTypeFeatureState) => void;
  readonly onLangChange: (lang: string) => void;
}

export class OpenTypeController {
  private readonly menu: Menu | null;
  private readonly featureButtons = new Map<string, HTMLElement>();
  private readonly langButtons = new Map<string, HTMLElement>();
  private resetBtn: HTMLButtonElement | null = null;
  private clearBtn: HTMLButtonElement | null = null;
  private hydrated = false;
  private previewTag: string | null = null;
  private positionAc: AbortController | null = null;
  private repositionRaf = 0;
  private currentFeatures: OpenTypeFeatureState;
  private currentLang: string;

  constructor(private readonly opts: OpenTypeControllerOptions) {
    this.currentFeatures = cloneOpenTypeState(opts.initialFeatures);
    this.currentLang = opts.initialLang;
    this.menu =
      opts.root && opts.trigger
        ? new Menu({
            root: opts.root,
            trigger: opts.trigger,
            panel: opts.panel ?? undefined,
            prepare: () => this.hydrate(),
            onOpen: () => this.onOpen(),
            onClose: () => this.onClose(),
          })
        : null;
    this.bind();
  }

  private bind(): void {
    const { trigger, panel, signal } = this.opts;
    if (trigger) {
      trigger.addEventListener('click', () => this.menu?.toggle(), { signal });
    }
    if (this.menu && panel) {
      bindOpenTypePanelKeys(this.menu, panel, signal);
    }
    if (!panel) return;

    panel.addEventListener(
      'click',
      (event) => {
        const target = event.target as Element | null;
        const langBtn = target?.closest<HTMLElement>('[data-ot-lang]');
        if (langBtn) {
          const nextLang = langBtn.dataset.otLang ?? '';
          this.currentLang = nextLang;
          this.syncLangButtons();
          this.opts.onLangChange(nextLang);
          return;
        }
        const actionBtn = target?.closest<HTMLElement>('[data-ot-action]');
        if (actionBtn) {
          const action = actionBtn.dataset.otAction;
          if (action === 'reset') this.commitFeatures(cloneOpenTypeState(this.opts.initialFeatures));
          else if (action === 'clear') this.commitFeatures(clearAllOpenTypeFeatures(this.opts.availableFeatureTags));
          return;
        }
        const button = target?.closest<HTMLElement>('[data-feature]');
        const tag = button?.dataset.feature?.trim().toLowerCase();
        if (tag) this.commitFeatures(toggleOpenTypeFeature(this.currentFeatures, tag));
      },
      { signal },
    );
    panel.addEventListener(
      'pointerover',
      (event) => {
        if (event.pointerType !== 'mouse') return;
        const button = (event.target as Element | null)?.closest<HTMLElement>('[data-feature]');
        this.setPreview(button?.dataset.feature?.trim().toLowerCase() ?? null);
      },
      { signal },
    );
    panel.addEventListener('pointerleave', () => this.setPreview(null), { signal });
    panel.addEventListener(
      'focusin',
      (event) => {
        const el = event.target instanceof Element ? event.target : null;
        if (el?.matches('[data-feature]:focus-visible')) {
          this.setPreview(el.getAttribute('data-feature')?.trim().toLowerCase() ?? null);
        } else {
          this.setPreview(null);
        }
      },
      { signal },
    );
    panel.addEventListener(
      'focusout',
      (event) => {
        const next = event.relatedTarget;
        if (!panel.contains(next instanceof Node ? next : null)) this.setPreview(null);
      },
      { signal },
    );
  }

  private hydrate(): void {
    const { panel, template } = this.opts;
    if (this.hydrated || !panel || !template) return;
    this.hydrated = true;
    panel.replaceChildren(template.content.cloneNode(true));
    this.resetBtn = panel.querySelector<HTMLButtonElement>('[data-ot-action="reset"]');
    this.clearBtn = panel.querySelector<HTMLButtonElement>('[data-ot-action="clear"]');
    for (const button of panel.querySelectorAll<HTMLElement>('[data-feature]')) {
      const tag = button.dataset.feature?.trim().toLowerCase();
      if (tag) this.featureButtons.set(tag, button);
    }
    for (const button of panel.querySelectorAll<HTMLElement>('[data-ot-lang]')) {
      this.langButtons.set(button.dataset.otLang ?? '', button);
    }
    this.syncControls();
    this.syncLangButtons();
  }

  private commitFeatures(next: OpenTypeFeatureState): void {
    this.previewTag = null;
    this.currentFeatures = next;
    this.applyEditorFeatures();
    this.syncControls();
    this.opts.onFeaturesChange(cloneOpenTypeState(next));
  }

  private setPreview(tag: string | null): void {
    if (this.previewTag === tag) return;
    this.previewTag = tag;
    this.applyEditorFeatures();
  }

  private applyEditorFeatures(): void {
    const previewState = this.previewTag ? previewOpenTypeFeature(this.currentFeatures, this.previewTag) : null;
    const css =
      previewState === null && openTypeStatesEqual(this.currentFeatures, this.opts.initialFeatures)
        ? this.opts.initialFontFeatureSettings
        : fontFeatureSettingsCssFromTags(
            (previewState ?? this.currentFeatures).enabled,
            (previewState ?? this.currentFeatures).disabled,
          );
    this.opts.editor.style.setProperty('--tf-editor-font-feature-settings', css);
  }

  private syncControls(): void {
    const { hasCustomFeatures } = summarizeOpenTypeState(this.currentFeatures, {
      authoredEnabled: this.opts.authoredEnabledFeatures,
      letterSpacingEm: this.opts.getLetterSpacing(),
    });
    this.opts.trigger?.classList.toggle('tf-opentype-trigger--features-on', hasCustomFeatures);
    this.opts.trigger?.classList.toggle('opentype-trigger--features-on', hasCustomFeatures);
    if (this.resetBtn) {
      this.resetBtn.disabled = openTypeStatesEqual(this.currentFeatures, this.opts.initialFeatures);
    }
    if (this.clearBtn) {
      this.clearBtn.disabled = this.currentFeatures.enabled.size === 0;
    }
    for (const [tag, button] of this.featureButtons) {
      button.setAttribute('aria-pressed', String(this.currentFeatures.enabled.has(tag)));
    }
  }

  private syncLangButtons(): void {
    for (const [lang, button] of this.langButtons) {
      button.setAttribute('aria-pressed', String(lang === this.currentLang));
    }
  }

  private onOpen(): void {
    const { trigger, panel } = this.opts;
    if (!trigger || !panel) return;
    positionFloatingPanel(trigger, panel);
    this.positionAc?.abort();
    const ac = new AbortController();
    const scheduleReposition = () => {
      if (this.repositionRaf) return;
      this.repositionRaf = requestAnimationFrame(() => {
        this.repositionRaf = 0;
        if (this.menu?.isOpen) positionFloatingPanel(trigger, panel);
      });
    };
    window.addEventListener('resize', scheduleReposition, { passive: true, signal: ac.signal });
    window.addEventListener('scroll', scheduleReposition, { passive: true, signal: ac.signal });
    this.positionAc = ac;
  }

  private onClose(): void {
    this.setPreview(null);
    if (this.repositionRaf) {
      cancelAnimationFrame(this.repositionRaf);
      this.repositionRaf = 0;
    }
    this.positionAc?.abort();
    this.positionAc = null;
    if (this.opts.panel) resetFloatingPanelPosition(this.opts.panel);
  }

  syncState(features: OpenTypeFeatureState, lang: string): void {
    this.previewTag = null;
    this.currentFeatures = cloneOpenTypeState(features);
    this.currentLang = lang;
    this.applyEditorFeatures();
    this.syncControls();
    this.syncLangButtons();
  }

  dispose(): void {
    this.onClose();
    this.menu?.close();
  }
}
