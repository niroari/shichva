import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import type { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";

const NO_STORE = { "Cache-Control": "no-store" };

function isValidKey(key: string | null) {
  const expected = process.env.EVENTS_FEED_KEY;
  if (!expected || !key) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(key), hash(expected));
}

const israelDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jerusalem",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar day in Israel, as YYYY-MM-DD */
function toDay(date: Date) {
  const parts = Object.fromEntries(israelDay.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Read-only list of the class events, for an automatic comparison with the grade calendar.
 * Returns only title, dates and category. An event that already started but has not ended is included.
 */
export async function GET(request: NextRequest) {
  if (!isValidKey(request.nextUrl.searchParams.get("key"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    const snapshot = await getAdminDb()
      .collection("classes/kita2/events")
      .select("title", "date", "endDate", "category")
      .get();

    const today = toDay(new Date());
    const events = snapshot.docs
      .flatMap((doc) => {
        const data = doc.data();
        const date = data.date as Timestamp | undefined;
        const endDate = data.endDate as Timestamp | null | undefined;
        if (!date) return [];
        return [
          {
            title: String(data.title ?? ""),
            date: toDay(date.toDate()),
            endDate: endDate ? toDay(endDate.toDate()) : null,
            category: String(data.category ?? ""),
          },
        ];
      })
      .filter((event) => (event.endDate ?? event.date) >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "he"));

    return Response.json({ events }, { headers: NO_STORE });
  } catch (error) {
    console.error("events-feed failed:", error);
    return Response.json({ error: "Failed to load events" }, { status: 500, headers: NO_STORE });
  }
}
