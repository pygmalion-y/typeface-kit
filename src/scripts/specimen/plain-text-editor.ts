/**
 * Plain-text guard for `contenteditable="true"` surfaces.
 * Intercepts formatting commands, pasted HTML, and drag-drops while preserving native undo.
 */

export interface PlainTextEditorOptions {
  readonly singleLine: boolean;
  readonly signal: AbortSignal;
}

function insertPlainText(editor: HTMLElement, raw: string | undefined): void {
  if (!raw) return;
  let inserted = false;
  try {
    if (typeof document.execCommand === 'function') {
      inserted = document.execCommand('insertText', false, raw);
    }
  } catch {
    inserted = false;
  }
  if (inserted) return;

  const sel = typeof window !== 'undefined' ? window.getSelection?.() : null;
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return;
  range.deleteContents();
  const node = document.createTextNode(raw);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

export function bindPlainTextEditor(editor: HTMLElement, options: PlainTextEditorOptions): void {
  const { singleLine, signal } = options;
  const normalize = (raw: string) => (singleLine ? raw.replace(/\s*[\r\n]+\s*/gu, ' ') : raw);

  editor.addEventListener(
    'beforeinput',
    (event) => {
      const type = event.inputType;
      if (type.startsWith('format') || (singleLine && (type === 'insertParagraph' || type === 'insertLineBreak'))) {
        event.preventDefault();
        return;
      }
      if (type === 'insertFromDrop' || type === 'insertFromPaste') {
        const dt = event.dataTransfer;
        if (!dt) return;
        event.preventDefault();
        if (type === 'insertFromDrop' && typeof event.getTargetRanges === 'function') {
          const targetRange = event.getTargetRanges()[0];
          if (
            targetRange &&
            editor.contains(targetRange.startContainer) &&
            editor.contains(targetRange.endContainer)
          ) {
            const sel = window.getSelection();
            if (sel) {
              const range = document.createRange();
              range.setStart(targetRange.startContainer, targetRange.startOffset);
              range.setEnd(targetRange.endContainer, targetRange.endOffset);
              sel.removeAllRanges();
              sel.addRange(range);
            }
          }
        }
        insertPlainText(editor, normalize(dt.getData('text/plain')));
      }
    },
    { signal },
  );

  editor.addEventListener(
    'paste',
    (event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      insertPlainText(editor, normalize(event.clipboardData?.getData('text/plain') ?? ''));
    },
    { signal },
  );
}
