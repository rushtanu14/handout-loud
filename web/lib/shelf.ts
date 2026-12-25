import type { Work } from "./desk.ts";

/** Whether this page has ever got at the database. If not, nothing of this page can be in it. */
export let opened = false;

/**
 * Opens the database of this browser. What was done to a worksheet and its Word file are apart, so a list of twenty never reads
 * twenty files.
 */
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("handout-loud", 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      const works = request.result.createObjectStore("works", { keyPath: "id" });
      const files = request.result.createObjectStore("files");
      if (!oldVersion) return;
      // Version 1 kept one worksheet, in two parts. The time it was opened is in its id.
      const desk = request.transaction!.objectStore("desk");
      const [file, work] = [desk.get("file"), desk.get("steps")];
      work.onsuccess = () => {
        if (file.result) {
          const { id = `${Date.now()} 0`, lines = "", steps = [] } = work.result ?? {};
          works.put({ id, name: file.result.name, at: parseInt(id), lines, steps, drafts: new Map() } satisfies Work);
          files.put(file.result.bytes, id);
        }
        request.result.deleteObjectStore("desk");
      };
    };
    request.onsuccess = () => {
      opened = true;
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * Runs `use` in one transaction, so another tab never sees or leaves half of it. What `use` gives back is asked for its answer at
 * the end.
 */
export async function shelf<T>(
  mode: IDBTransactionMode,
  use: (works: IDBObjectStore, files: IDBObjectStore) => () => T,
): Promise<T> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const work = db.transaction(["works", "files"], mode);
      const answer = use(work.objectStore("works"), work.objectStore("files"));
      work.oncomplete = () => resolve(answer());
      work.onabort = () => reject(work.error); // the reason is only known now, not yet when a request fails
    });
  } finally {
    db.close();
  }
}
