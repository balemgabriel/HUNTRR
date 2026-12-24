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
  /** Mouse look multiplier, adjustable from the pause menu. */
  sensitivity = 1;
  /** Intercept Escape so the engine can prioritize dialogue / pause menu. */
  onEscape?: () => void;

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
  private reloadPressed = false;
  private ammoPressed = false;
  private slot1Pressed = false;
  private slot2Pressed = false;
  private slot3Pressed = false;
  private slot4Pressed = false;
  private slot5Pressed = false;
  private medicinePressed = false;
  private bandanaPressed = false;
  private variantPressed = false;
  private mutePressed = false;
  private inventoryPressed = false;
  private holsterPressed = false;
  private firePressed = false;
  private fireReleased = false;
  private campfirePressed = false;
  private baitPressed = false;
  private dropPressed = false;
  private cartPressed = false;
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

  consumeReloadPress(): boolean {
    const v = this.reloadPressed;
    this.reloadPressed = false;
    return v;
  }

  consumeAmmoPress(): boolean {
    const v = this.ammoPressed;
    this.ammoPressed = false;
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

  consumeSlot3Press(): boolean {
    const v = this.slot3Pressed;
    this.slot3Pressed = false;
    return v;
  }

  consumeSlot4Press(): boolean {
    const v = this.slot4Pressed;
    this.slot4Pressed = false;
    return v;
  }

  consumeSlot5Press(): boolean {
    const v = this.slot5Pressed;
    this.slot5Pressed = false;
    return v;
  }

  consumeMedicinePress(): boolean {
    const v = this.medicinePressed;
    this.medicinePressed = false;
    return v;
  }

  consumeBandanaPress(): boolean {
    const v = this.bandanaPressed;
    this.bandanaPressed = false;
    return v;
  }

  consumeVariantPress(): boolean {
    const v = this.variantPressed;
    this.variantPressed = false;
    return v;
  }

  consumeMutePress(): boolean {
    const v = this.mutePressed;
    this.mutePressed = false;
    return v;
  }

  consumeInventoryPress(): boolean {
    const v = this.inventoryPressed;
    this.inventoryPressed = false;
    return v;
  }

  consumeHolsterPress(): boolean {
    const v = this.holsterPressed;
    this.holsterPressed = false;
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

  consumeBaitPress(): boolean {
    const v = this.baitPressed;
    this.baitPressed = false;
    return v;
  }

  consumeDropPress(): boolean {
    const v = this.dropPressed;
    this.dropPressed = false;
    return v;
  }

  consumeCartPress(): boolean {
    const v = this.cartPressed;
    this.cartPressed = false;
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
    // Controls now live in the Esc menu; the HUD stays minimal.
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.isCaptured()) return;
    this.state.lookDeltaX += e.movementX * this.sensitivity;
    this.state.lookDeltaY += e.movementY * this.sensitivity;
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

  private isGameKey(code: string): boolean {
    return (
      code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' ||
      code === 'ShiftLeft' || code === 'ShiftRight' ||
      code === 'ControlLeft' || code === 'ControlRight' ||
      code === 'KeyE' || code === 'KeyR' || code === 'KeyF' || code === 'KeyV' || code === 'KeyB' || code === 'KeyG' ||
      code === 'KeyQ' || code === 'KeyC' || code === 'KeyH' || code === 'KeyT' ||
      code === 'KeyM' || code === 'KeyX' || code === 'KeyP' ||
      code === 'KeyI' || code === 'KeyV' ||
      code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4' || code === 'Digit5' ||
      code === 'Tab' || code === 'Space'
    );
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.isGameKey(e.code)) {
      // Prevent browser shortcuts (Ctrl+W/D/S/A, Ctrl+R etc.) from interfering with gameplay.
      e.preventDefault();
    }

    if (e.code === 'Tab') {
      if (!e.repeat) this.togglePointerLock();
      return;
    }

    if (e.code === 'Escape') {
      if (!e.repeat && this.onEscape) {
        e.preventDefault();
        this.onEscape();
        return;
      }
      // Fallback: explicit unlock on Escape (browser usually handles this, but be explicit)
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
    if (e.code === 'KeyR') this.reloadPressed = true;
    if (e.code === 'KeyC') this.cleanPressed = true;
    if (e.code === 'KeyQ') this.ammoPressed = true;
    if (e.code === 'Digit1') this.slot1Pressed = true;
    if (e.code === 'Digit2') this.slot2Pressed = true;
    if (e.code === 'Digit3') this.slot3Pressed = true;
    if (e.code === 'Digit4') this.slot4Pressed = true;
    if (e.code === 'Digit5') this.slot5Pressed = true;
    if (e.code === 'KeyT') this.medicinePressed = true;
    if (e.code === 'KeyM') this.bandanaPressed = true;
    if (e.code === 'KeyX') this.variantPressed = true;
    if (e.code === 'KeyP') this.mutePressed = true;
    if (e.code === 'KeyI') this.inventoryPressed = true;
    if (e.code === 'KeyV') this.holsterPressed = true;
    if (e.code === 'KeyF') this.campfirePressed = true;
    if (e.code === 'KeyB') this.baitPressed = true;
    if (e.code === 'KeyG') this.dropPressed = true;
    if (e.code === 'KeyH') this.cartPressed = true;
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
