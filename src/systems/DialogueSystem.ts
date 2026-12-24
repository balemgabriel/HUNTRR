export interface DialogueOption { key: string; label: string; disabled?: boolean }
export interface DialogueData {
  title: string;
  body: string;
  options: DialogueOption[];
  onSelect: (index: number) => void;
}

export class DialogueSystem {
  private readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly optionsEl: HTMLElement;
  private readonly onOpen?: () => void;
  private readonly onClose?: () => void;
  private data: DialogueData | null = null;
  private isActive = false;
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
    this.data = data;
    this.isActive = true;
    this.titleEl.textContent = data.title;
    this.bodyEl.textContent = data.body;
    this.optionsEl.replaceChildren();

    data.options.forEach((opt, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dlg-option';
      btn.disabled = !!opt.disabled;
      btn.textContent = `[${index + 1}] ${opt.label}`;
      btn.dataset.dlgIndex = String(index);
      btn.dataset.dlgKey = opt.key;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onSelectSound?.();
        this.select(index);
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
    this.isActive = false;
    this.data = null;
    this.root.classList.add('hidden');
    this.optionsEl.replaceChildren();
    this.onClose?.();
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

    this.select(index);
    return true;
  }

  setBody(text: string): void {
    if (!this.isActive || !this.data) return;
    this.data.body = text;
    this.bodyEl.textContent = text;
  }

  private select(index: number): void {
    if (!this.isActive || !this.data) return;
    const opt = this.data.options[index];
    if (!opt || opt.disabled) return;
    this.data.onSelect(index);
  }
}
