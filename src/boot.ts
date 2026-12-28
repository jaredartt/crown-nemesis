/** The loading screen lives in index.html, so that it can show before any of this has arrived. */
interface Boot {
  progress(p: number): void;
  done(): Promise<void>;
  update(): void;
  fail(message: string): void;
}

export const boot = (window as unknown as { __boot: Boot }).__boot;
