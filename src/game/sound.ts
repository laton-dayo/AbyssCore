class SoundSystem {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  public mineHit(hardness: number) {
    const base = 130 + hardness * 45 + Math.random() * 25;
    this.playTone(base, base * 0.6, 0.08, 'triangle', 0.14);
  }

  public mineBreak() {
    this.playTone(190, 65, 0.14, 'square', 0.12);
    this.playTone(320, 140, 0.1, 'triangle', 0.1, 0.03);
  }

  public cantMine() {
    this.playTone(110, 95, 0.09, 'sawtooth', 0.08);
  }

  public swing() {
    this.playTone(420, 160, 0.1, 'triangle', 0.1);
  }

  public shootBow() {
    this.playTone(540, 220, 0.12, 'sine', 0.12);
  }

  public hitEnemy() {
    this.playTone(220, 90, 0.11, 'square', 0.14);
  }

  public playerHurt() {
    this.playTone(160, 55, 0.2, 'sawtooth', 0.18);
  }

  public pickup() {
    this.playTone(587, 880, 0.09, 'sine', 0.1);
  }

  public craft() {
    this.playTone(330, 440, 0.08, 'triangle', 0.12);
    this.playTone(554, 660, 0.12, 'triangle', 0.12, 0.07);
  }

  public place() {
    this.playTone(240, 170, 0.07, 'sine', 0.12);
  }

  public eat() {
    this.playTone(360, 520, 0.1, 'sine', 0.11);
    this.playTone(520, 680, 0.1, 'sine', 0.11, 0.08);
  }

  public levelUp() {
    this.playTone(440, 440, 0.12, 'triangle', 0.14, 0);
    this.playTone(554, 554, 0.12, 'triangle', 0.14, 0.1);
    this.playTone(659, 659, 0.12, 'triangle', 0.14, 0.2);
    this.playTone(880, 880, 0.26, 'triangle', 0.16, 0.3);
  }

  public bossRoar() {
    this.playTone(120, 45, 0.45, 'sawtooth', 0.18);
    this.playTone(90, 40, 0.5, 'square', 0.12, 0.08);
  }
}

export const sound = new SoundSystem();
