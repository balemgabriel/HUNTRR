import { bus } from './EventBus';

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  run: boolean;
  crouch: boolean;
  instinct: boolean;
  interact: boolean;
  fire: boolean;
  /** Mouse movement delta accumulated since last frame (consumed by player). */
  lookDeltaX: number;
  lookDeltaY: number;
  pointerLocked: boolean;
}

export class InputManager {
  readonly state: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    run: false,
    crouch: false,
    instinct: false,
    interact: false,
    fire: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    pointerLocked: false,
  };

  private readonly canvas: HTMLElement;
  private interactPressed = false;
  private cleanPressed = false;
  private slot1Pressed = false;
  private slot2Pressed = false;
  private firePressed = false;
  private fireReleased = false;
  private campfirePressed = false;
  private manualCapture = false;
  private captureBlocked = false;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;

    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('selectstart', this.onSelectStart);
    document.addEventListener('contextmenu', this.onContextMenu);

    // Click no canvas para capturar o mouse quando quiser jogar em 1ª pessoa
    this.canvas.addEventListener('click', () => {
      if (!this.isCaptured()) this.requestLock();
    });

    this.syncHint();
  }

  isCaptured(): boolean {
    return this.state.pointerLocked || this.manualCapture;
  }

  requestLock(): void {
    if (this.captureBlocked) return;
    this.canvas.focus();
    if (typeof this.canvas.requestPointerLock !== 'function') {
      this.enableManualCapture();
      return;
    }
    try {
      const result = (this.canvas.requestPointerLock as unknown as () => Promise<void> | void)();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {
          // Fallback only when pointer lock is explicitly rejected
          if (!this.captureBlocked) this.enableManualCapture();
        });
      }
    } catch {
      if (!this.captureBlocked) this.enableManualCapture();
    }
  }

  togglePointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
      return;
    }
    if (this.manualCapture) {
      this.disableManualCapture();
      return;
    }
    if (this.captureBlocked) return;

    // Try real pointer lock first (prevents cursor escaping the screen).
    if (typeof this.canvas.requestPointerLock !== 'function') {
      this.enableManualCapture();
      return;
    }
    this.canvas.focus();
    try {
      const result = (this.canvas.requestPointerLock as unknown as () => Promise<void> | void)();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => { if (!this.captureBlocked) this.enableManualCapture(); });
      }
    } catch {
      if (!this.captureBlocked) this.enableManualCapture();
    }
  }

  releaseCapture(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    if (this.manualCapture) {
      this.disableManualCapture();
    }
    this.state.fire = false;
  }

  setCaptureBlocked(blocked: boolean): void {
    this.captureBlocked = blocked;
    if (blocked) {
      this.releaseCapture();
    }
  }

  private enableManualCapture(): void {
    if (document.pointerLockElement === this.canvas) return;
    this.manualCapture = true;
    this.state.pointerLocked = true;
    this.canvas.style.cursor = 'none';
    this.canvas.focus();
    this.syncHint();
    bus.emit('PLAYER_LOCKED', undefined);
  }

  private disableManualCapture(): void {
    this.manualCapture = false;
    this.state.pointerLocked = document.pointerLockElement === this.canvas;
    this.canvas.style.cursor = this.state.pointerLocked ? 'none' : '';
    this.syncHint();
    bus.emit(this.state.pointerLocked ? 'PLAYER_LOCKED' : 'PLAYER_UNLOCKED', undefined);
  }

  /** Consume accumulated mouse delta (call once per frame). */
  consumeLookDelta(): { dx: number; dy: number } {
    const dx = this.state.lookDeltaX;
    const dy = this.state.lookDeltaY;
    this.state.lookDeltaX = 0;
    this.state.lookDeltaY = 0;
    return { dx, dy };
  }

  consumeInteractPress(): boolean {
    const v = this.interactPressed;
    this.interactPressed = false;
    return v;
  }

  consumeCleanPress(): boolean {
    const v = this.cleanPressed;
    this.cleanPressed = false;
    return v;
  }

  consumeSlot1Press(): boolean {
    const v = this.slot1Pressed;
    this.slot1Pressed = false;
    return v;
  }

  consumeSlot2Press(): boolean {
    const v = this.slot2Pressed;
    this.slot2Pressed = false;
    return v;
  }

  consumeFirePress(): boolean {
    const v = this.firePressed;
    this.firePressed = false;
    return v;
  }

  consumeFireRelease(): boolean {
    const v = this.fireReleased;
    this.fireReleased = false;
    return v;
  }

  consumeCampfirePress(): boolean {
    const v = this.campfirePressed;
    this.campfirePressed = false;
    return v;
  }

  private onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas;
    if (locked) {
      this.manualCapture = false;
      this.canvas.style.cursor = 'none';
    } else if (!this.manualCapture) {
      this.canvas.style.cursor = '';
    }
    this.state.pointerLocked = locked || this.manualCapture;
    if (this.state.pointerLocked) {
      this.canvas.focus();
    }
    this.syncHint();
    bus.emit(this.state.pointerLocked ? 'PLAYER_LOCKED' : 'PLAYER_UNLOCKED', undefined);
  };

  private syncHint(): void {
    const hint = document.getElementById('hint');
    if (!hint) return;
    hint.textContent = this.state.pointerLocked
      ? 'WASD mover • Shift correr • Ctrl agachar • E interagir • F fogueira • 1/2 arma • R limpar • Tab/Esc mouse'
      : 'Clique no jogo para olhar com o mouse • WASD mover • E interagir • Tab trava/libera mouse';
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.isCaptured()) return;
    this.state.lookDeltaX += e.movementX;
    this.state.lookDeltaY += e.movementY;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.isCaptured()) {
      // Allow click to capture on mousedown path too (helps some browsers)
      if (e.button === 0 && (e.target === this.canvas || this.canvas.contains(e.target as Node))) {
        this.requestLock();
      }
      return;
    }
    if (e.button === 0) {
      this.state.fire = true;
      this.firePressed = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      if (this.state.fire) this.fireReleased = true;
      this.state.fire = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) this.togglePointerLock();
      return;
    }

    // Fallback: explicit unlock on Escape (browser usually handles this, but be explicit)
    if (e.code === 'Escape') {
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
      if (this.manualCapture) {
        this.disableManualCapture();
      }
      return;
    }

    if (e.repeat) return;
    this.applyKey(e.code, true);
    if (e.code === 'KeyE') this.interactPressed = true;
    if (e.code === 'KeyR') this.cleanPressed = true;
    if (e.code === 'Digit1') this.slot1Pressed = true;
    if (e.code === 'Digit2') this.slot2Pressed = true;
    if (e.code === 'KeyF') this.campfirePressed = true;
  };

  private onWindowBlur = (): void => {
    // Reset held keys when window loses focus to avoid stuck movement
    this.state.forward = false;
    this.state.backward = false;
    this.state.left = false;
    this.state.right = false;
    this.state.run = false;
    this.state.crouch = false;
    this.state.instinct = false;
    this.state.interact = false;
    this.state.fire = false;
  };

  private onSelectStart = (e: Event): void => {
    e.preventDefault();
  };

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.applyKey(e.code, false);
  };

  private applyKey(code: string, down: boolean): void {
    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        this.state.forward = down;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.state.backward = down;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.state.left = down;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.state.right = down;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.state.run = down;
        break;
      case 'ControlLeft':
      case 'ControlRight':
        this.state.crouch = down;
        break;
      case 'KeyV':
        this.state.instinct = down;
        break;
      case 'KeyE':
        this.state.interact = down;
        break;
      default:
        break;
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
  }
}
