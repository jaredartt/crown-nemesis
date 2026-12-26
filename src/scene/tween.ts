/** A very small tween system driven by the render loop. Everything eases out by default. */
export type Ease = (t: number) => number;

export const easeOut: Ease = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutSoft: Ease = (t) => 1 - Math.pow(1 - t, 5);
export const easeInOut: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeIn: Ease = (t) => t * t * t;
export const easeBack: Ease = (t) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
export const linear: Ease = (t) => t;

interface Tween {
  time: number;
  duration: number;
  ease: Ease;
  update: (k: number, t: number) => void;
  done: () => void;
}

export class Tweens {
  private list: Tween[] = [];
  speed = 1;

  run(duration: number, update: (k: number, t: number) => void, ease: Ease = easeOut): Promise<void> {
    return new Promise((done) => {
      this.list.push({ time: 0, duration: Math.max(duration, 0.001), ease, update, done });
    });
  }

  wait(duration: number) {
    return this.run(duration, () => {});
  }

  step(dt: number) {
    const list = this.list;
    this.list = [];
    for (const tween of list) {
      tween.time += dt * this.speed;
      const t = Math.min(1, tween.time / tween.duration);
      tween.update(tween.ease(t), t);
      if (t < 1) this.list.push(tween);
      else tween.done();
    }
  }
}
