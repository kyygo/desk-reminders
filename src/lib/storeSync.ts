import type { StoreData } from "../types/todo";

type Edit = (data: StoreData) => StoreData;
function delta<T extends { id: string }>(before: T[], after: T[]) {
  const old = new Map(before.map(t => [t.id, t]));
  const changed = after.filter(t => {
    const original = old.get(t.id);
    old.delete(t.id);
    return original !== t;
  });
  return { changed, deleted: [...old.keys()] };
}

export function changesBetween(base: StoreData, next: StoreData) {
  const tasks = delta(base.tasks, next.tasks);
  const lists = delta(base.lists, next.lists);
  const subscriptions = delta(base.subscriptions ?? [], next.subscriptions ?? []);
  const ledger = delta(base.ledger ?? [], next.ledger ?? []);
  return {
    revision: base.revision ?? 0,
    tasks: tasks.changed, lists: lists.changed,
    subscriptions: subscriptions.changed,
    ledger: ledger.changed,
    deleteTasks: tasks.deleted, deleteLists: lists.deleted,
    deleteSubscriptions: subscriptions.deleted,
    deleteLedger: ledger.deleted,
    settings: base.settings === next.settings ? undefined : next.settings,
  };
}

type Write = (changes: ReturnType<typeof changesBetween>) => Promise<[boolean, StoreData]>;
interface Pending { edit: Edit; resolve: () => void; reject: (err: unknown) => void }

// Keep edits as pure functions so a revision conflict can replay them on top
// of the latest snapshot, including work from other windows and notifications.
export class StoreSync {
  private base: StoreData | null = null;
  private pending: Pending[] = [];
  private writing = false;
  private deferred: StoreData | null = null;
  private write: Write;
  private render: (state: StoreData) => void;
  constructor(write: Write, render: (state: StoreData) => void) {
    this.write = write;
    this.render = render;
  }

  receive(data: StoreData) {
    if (this.writing) {
      // An event for this very write can arrive before the invoke response.
      // Do not replay the edit on that event while it is still in flight.
      if (!this.deferred || (this.deferred.revision ?? 0) < (data.revision ?? 0)) this.deferred = data;
      return;
    }
    if (this.base && (data.revision ?? 0) <= (this.base.revision ?? 0)) return;
    this.base = data;
    this.render(data);
  }

  private settle(snapshot: StoreData) {
    this.base = this.deferred && (this.deferred.revision ?? 0) > (snapshot.revision ?? 0)
      ? this.deferred : snapshot;
    this.deferred = null;
  }

  private preview() {
    return this.pending.reduce((state, { edit }) => edit(state), this.base!);
  }

  submit(edit: Edit) {
    return new Promise<void>((resolve, reject) => {
      if (!this.base) return reject(new Error("数据加载中"));
      this.pending.push({ edit, resolve, reject });
      this.render(this.preview());
      void this.flush();
    });
  }

  private async flush() {
    if (this.writing || !this.base) return;
    this.writing = true;
    let retries = 0;
    while (this.pending.length) {
      const count = this.pending.length;
      try {
        const patch = changesBetween(this.base, this.preview());
        const [ok, snapshot] = await this.write(patch);
        this.settle(snapshot);
        if (!ok) {
          if (++retries <= 8) continue;
          throw new Error("其他窗口正在频繁保存，请重试");
        }
        this.pending.splice(0, count).forEach(item => item.resolve());
      } catch (error) {
        this.settle(this.base);
        // Discard dependent, unsaved edits together and restore the last known state.
        this.pending.splice(0).forEach(item => item.reject(error));
      }
      retries = 0;
      this.render(this.preview());
    }
    this.writing = false;
  }
}
