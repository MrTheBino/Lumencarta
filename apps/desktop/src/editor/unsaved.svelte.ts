/**
 * The question before unsaved work is left (UI-29): a new map, opening another, quitting, and the
 * same for packs. One place for all of them, drawn by the app (`UnsavedDialog.svelte`).
 */
export type UnsavedAnswer = 'save' | 'discard' | 'cancel';

/** Something the user works on and can save. */
export interface Work {
  readonly what: 'map' | 'pack';
  readonly name: string;
  /** Whether it has changes that are not saved; asked again after saving. */
  dirty(): boolean;
  /** Saves it; may ask for a file, and may fail or be cancelled (then it stays dirty). */
  save(): Promise<unknown>;
}

export class UnsavedGuard {
  /** The question shown now, or null. */
  question = $state.raw<{ readonly what: Work['what']; readonly name: string } | null>(null);
  #answer: ((answer: UnsavedAnswer) => void) | null = null;

  /**
   * Whether the work may be left: at once when nothing is unsaved, else as the user decides. After
   * "Save" only when it really is saved: a cancelled file dialog or an error keeps the work.
   */
  async mayLeave(work: Work): Promise<boolean> {
    if (!work.dirty()) return true;
    // Asked again while the question is open (e.g. the window's close button twice): no.
    if (this.question) return false;
    const answer = await new Promise<UnsavedAnswer>((resolve) => {
      this.#answer = resolve;
      this.question = { what: work.what, name: work.name };
    });
    if (answer === 'cancel') return false;
    if (answer === 'discard') return true;
    await work.save();
    return !work.dirty();
  }

  /** The user's answer (the dialog). */
  answer(answer: UnsavedAnswer): void {
    const resolve = this.#answer;
    this.#answer = null;
    this.question = null;
    resolve?.(answer);
  }
}

/** The app has one dialog, so one guard. */
export const unsaved = new UnsavedGuard();
