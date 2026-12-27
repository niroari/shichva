import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

/**
 * Server-side Firestore. It bypasses the security rules, so import it only from
 * route handlers that do their own access check, never from client components.
 */
export function getAdminDb() {
  const existing = getApps()[0];
  if (existing) return getFirestore(existing);

  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!json) throw new Error("FIREBASE_SERVICE_ACCOUNT is not set");

  let account;
  try {
    account = JSON.parse(json);
  } catch {
    // The parser's own message can quote part of the value, so it is not passed on
    throw new Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON");
  }
  return getFirestore(initializeApp({ credential: cert(account), projectId: account.project_id }));
}
