export interface DialogueOption { key: string; label: string; disabled?: boolean; danger?: boolean }
export interface DialogueData {
  title: string;
  body: string;
  options: DialogueOption[];
  onSelect: (index: number) => void;
}

/** Seconds the player must hold a dangerous (illegal) dialogue option. */
const DANGER_HOLD_SECONDS = 0.85;

export class DialogueSystem {
  private readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly optionsEl: HTMLElement;
  private readonly onOpen?: () => void;
  private readonly onClose?: () => void;
  private data: DialogueData | null = null;
  private isActive = false;
  private hold: { index: number; elapsed: number; fill: HTMLElement | null; button: HTMLElement | null } | null = null;

  onSelectSound?: () => void;
  onHoverSound?: () => void;

  get active(): boolean {
    return this.isActive;
  }

  constructor(onOpen?: () => void, onClose?: () => void) {
    this.onOpen = onOpen;
    this.onClose = onClose;

    let root = document.getElementById('dialogue');
    if (!root) {
      root = document.createElement('div');
      root.id = 'dialogue';
      document.body.appendChild(root);
    }
    this.root = root;
    this.root.classList.add('hidden');

    let panel = this.root.querySelector<HTMLElement>('.panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'panel';
      this.root.appendChild(panel);
    }
    panel.classList.add('dlg-panel');

    this.titleEl = this.ensureChild(panel, 'div', 'dlg-title');
    this.bodyEl = this.ensureChild(panel, 'div', 'dlg-body');
    this.optionsEl = this.ensureChild(panel, 'div', 'dlg-options');
    window.addEventListener('pointerup', () => this.cancelHold());
    this.optionsEl.addEventListener('pointerleave', () => this.cancelHold());
  }

  private ensureChild(parent: HTMLElement, tag: string, className: string): HTMLElement {
    let el = parent.querySelector<HTMLElement>(`.${className}`);
    if (!el) {
      el = document.createElement(tag);
      el.className = className;
      parent.appendChild(el);
    }
    return el;
  }

  open(data: DialogueData): void {
    this.cancelHold();
    this.data = data;
    this.isActive = true;
    this.titleEl.textContent = data.title;
    this.bodyEl.textContent = data.body;
    this.optionsEl.replaceChildren();

    data.options.forEach((opt, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = opt.danger ? 'dlg-option danger' : 'dlg-option';
      btn.disabled = !!opt.disabled;
      btn.textContent = opt.danger ? `[SEGURE ${index + 1}] ${opt.label}` : `[${index + 1}] ${opt.label}`;
      btn.dataset.dlgIndex = String(index);
      btn.dataset.dlgKey = opt.key;
      if (opt.danger) {
        const fill = document.createElement('span');
        fill.className = 'dlg-hold-fill';
        btn.appendChild(fill);
      }
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || btn.disabled) return;
        e.preventDefault();
        e.stopPropagation();
        if (opt.danger) this.beginHold(index, btn);
        else {
          this.onSelectSound?.();
          this.select(index);
        }
      });
      btn.addEventListener('mouseenter', () => {
        if (!btn.disabled) this.onHoverSound?.();
      });
      this.optionsEl.appendChild(btn);
    });

    this.onOpen?.();
    this.root.classList.remove('hidden');
  }

  close(): void {
    this.cancelHold();
    this.isActive = false;
    this.data = null;
    this.root.classList.add('hidden');
    this.optionsEl.replaceChildren();
    this.onClose?.();
  }

  /** Update the dialogue description without closing or rebuilding the options. */
  setBody(body: string): void {
    if (!this.data) return;
    this.data.body = body;
    this.bodyEl.textContent = body;
  }

  /** Advance the hold timer for dangerous options; called once per frame. */
  update(dt: number): void {
    const h = this.hold;
    if (!this.data || !this.isActive || !h) return;
    const opt = this.data.options[h.index];
    if (!opt || opt.disabled || opt.danger !== true) {
      this.cancelHold();
      return;
    }
    h.elapsed += dt;
    const ratio = Math.min(1, h.elapsed / DANGER_HOLD_SECONDS);
    if (h.fill) h.fill.style.width = `${Math.round(ratio * 100)}%`;
    if (ratio >= 1) {
      const index = h.index;
      this.cancelHold();
      this.onSelectSound?.();
      this.select(index);
    }
  }

  handleKey(code: string): boolean {
    if (!this.isActive || !this.data) return false;

    if (code === 'Escape') {
      this.close();
      return true;
    }

    const match = /^(?:Digit|Numpad)([1-4])$/.exec(code);
    if (!match) return false;

    const index = Number(match[1]) - 1;
    const opt = this.data.options[index];
    if (!opt || opt.disabled) return false;

    if (opt.danger) {
      this.beginHold(index, this.optionsEl.querySelector<HTMLElement>(`[data-dlg-index="${index}"]`));
      return true;
    }
    this.onSelectSound?.();
    this.select(index);
    return true;
  }

  handleKeyUp(code: string): boolean {
    const match = /^(?:Digit|Numpad)([1-4])$/.exec(code);
    if (!match || !this.hold) return false;
    const index = Number(match[1]) - 1;
    if (this.hold.index !== index) return false;
    this.cancelHold();
    return true;
  }

  private beginHold(index: number, button: HTMLElement | null): void {
    if (this.hold?.index === index || !this.data?.options[index]?.danger) return;
    this.cancelHold();
    button?.classList.add('holding');
    this.hold = {
      index,
      elapsed: 0,
      fill: button?.querySelector<HTMLElement>('.dlg-hold-fill') ?? null,
      button,
    };
  }

  private cancelHold(): void {
    if (!this.hold) return;
    this.hold.button?.classList.remove('holding');
    if (this.hold.fill) this.hold.fill.style.width = '0%';
    this.hold = null;
  }

  private select(index: number): void {
    if (!this.isActive || !this.data) return;
    const opt = this.data.options[index];
    if (!opt || opt.disabled) return;
    this.data.onSelect(index);
  }
}
