// Keeps the drive smooth on a weak or a hot phone. What costs a phone most is not the physics but the number of dots it has to paint, so when
// pictures come late again and again the game paints fewer of them. A slightly softer picture is hardly seen; a jerk always is.
/** Share of the full sharpness, per side. The last one paints less than a third of the dots. */
export const SHARP = [1, 0.85, 0.7, 0.55];
/** Later than this, in ms, a picture missed its turn at 60 a second. */
const LATE = 22, WINDOW = 120;

export class Pace {
  private late = 0; private seen = 0; private wait = 60; private hot = false;
  /** Of the whole drive, for the report. */
  private all = 0; private allLate = 0; private ms = 0;
  constructor(public level = 0) { if (!(SHARP[level] > 0)) this.level = 0; }
  get sharp(): number { return SHARP[Math.max(this.level, this.hot ? 2 : 0)]; }

  /** One picture came `ms` after the one before. True if the sharpness changed. */
  frame(ms: number): boolean {
    if (ms <= 0 || ms > 250) return false; // the first one after a pause
    if (this.wait > 0) { this.wait--; return false; } // the first second loads pictures and says nothing about the drive
    this.all++; this.ms += ms; this.seen++; if (ms > LATE) { this.late++; this.allLate++; } if (this.seen < WINDOW) return false;
    const slow = this.late > WINDOW * 0.15; this.seen = this.late = 0; if (!slow || this.level === SHARP.length - 1) return false;
    this.level++; this.wait = 20; return true;
  }
  /** A new drive. If the last one ran without a jerk, try one step sharper: maybe the phone was only busy or warm. */
  start(): void { if (this.level && this.all > 1200 && this.allLate < this.all * 0.01) this.level--; this.late = this.seen = this.all = this.allLate = this.ms = 0; this.wait = 60; }
  /** The phone says that it gets hot, or that it has cooled down. */
  heat(hot: boolean): void { this.hot = hot; }
  /** For a tester: how the drive ran. */
  report(): string { return this.all ? `${Math.round(1000 * this.all / this.ms)} pictures a second, ${(100 * this.allLate / this.all).toFixed(1)}% late, sharpness ${Math.round(this.sharp * 100)}%${this.hot ? ', phone hot' : ''}` : ''; }
}
