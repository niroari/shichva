import { collection, deleteField, doc, getDoc, getDocs, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { SeatingRequestItem, SeatingSurveyMeta } from "@/types/seating-request";

export type SeatingRequests = Record<string, SeatingRequestItem>; // keyed by studentName

export function surveyRef(classId: string) {
  return doc(db, "classes", classId, "meta", "seating_survey");
}

export function requestsCol(classId: string) {
  return collection(db, "classes", classId, "seating_requests");
}

/** The token is the document id, so only someone holding the link can read it. */
export function requestRef(classId: string, token: string) {
  return doc(db, "classes", classId, "seating_requests", token);
}

export function requestsByStudent(items: SeatingRequestItem[]): SeatingRequests {
  return Object.fromEntries(items.map((item) => [item.studentName, item]));
}

function partnersFor(studentName: string, roster: string[]) {
  return roster
    .map((s) => s.trim())
    .filter((s) => s && s !== studentName)
    .sort((a, b) => a.localeCompare(b, "he"));
}

async function sync(classId: string, roster: string[], create: boolean) {
  const [metaSnap, requestsSnap] = await Promise.all([
    getDoc(surveyRef(classId)),
    getDocs(requestsCol(classId)),
  ]);
  const now = new Date().toISOString();
  const stored = metaSnap.data() as (Partial<SeatingSurveyMeta> & { requests?: SeatingRequests }) | undefined;
  const meta: SeatingSurveyMeta = {
    isActive: stored?.isActive ?? true,
    updatedAt: stored?.updatedAt ?? now,
    ...(stored?.title ? { title: stored.title } : {}),
  };
  const requests = requestsByStudent(requestsSnap.docs.map((d) => d.data() as SeatingRequestItem));
  if (!stored && !create) return { meta, requests };

  const batch = writeBatch(db);
  let changed = false;

  // Requests used to live in a publicly readable map on the survey document.
  // Move them out with new tokens, because the old ones may have been seen.
  for (const [name, old] of Object.entries(stored?.requests ?? {})) {
    if (requests[name]) continue;
    requests[name] = { ...old, token: crypto.randomUUID(), partners: partnersFor(name, roster) };
    batch.set(requestRef(classId, requests[name].token), requests[name]);
    changed = true;
  }

  for (const name of create ? roster : []) {
    if (requests[name]) continue;
    requests[name] = {
      token: crypto.randomUUID(),
      studentName: name,
      eligible: false,
      createdAt: now,
      partners: partnersFor(name, roster),
    };
    batch.set(requestRef(classId, requests[name].token), requests[name]);
    changed = true;
  }

  for (const [name, item] of Object.entries(requests)) {
    const partners = partnersFor(name, roster);
    if (JSON.stringify(item.partners) === JSON.stringify(partners)) continue;
    requests[name] = { ...item, partners };
    batch.set(requestRef(classId, item.token), { partners }, { merge: true });
    changed = true;
  }

  if (!stored) {
    batch.set(surveyRef(classId), meta);
    changed = true;
  } else if (stored.requests) {
    batch.update(surveyRef(classId), { requests: deleteField() });
    changed = true;
  }

  if (changed) await batch.commit();
  return { meta, requests };
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Brings the survey in line with the roster and returns it. With `create`, also
 * starts the survey and adds students who have no link yet. Calls run one at a
 * time so that two of them cannot give one student two links.
 */
export function syncSurvey(classId: string, roster: string[], create: boolean) {
  const result = queue.then(() => sync(classId, roster, create));
  queue = result.catch(() => undefined);
  return result;
}
