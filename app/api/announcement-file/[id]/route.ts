import type { NextRequest } from "next/server";
import { FILE_COOKIE } from "@/lib/announcementFile";

const PDF_PREFIX = "data:application/pdf;base64,";

function errorPage(status: number, message: string) {
  return new Response(
    `<!DOCTYPE html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>פתיחת קובץ</title><body style="font-family:sans-serif;text-align:center;padding:3rem 1rem"><p>${message}</p><p><a href="/">חזרה לאתר הכיתה</a></p></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
}

/**
 * Serves a PDF embedded in an announcement from a regular address, because phones
 * do not open blob: and data: addresses. The announcement is read as the visitor
 * (their sign-in token is in the cookie), so the Firestore rules decide access.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const classId =
    request.nextUrl.searchParams.get("classId") || process.env.NEXT_PUBLIC_CLASS_ID || "kita2";
  if (!/^[\w-]+$/.test(id) || !/^[\w-]+$/.test(classId)) return errorPage(404, "הקובץ לא נמצא.");

  const token = request.cookies.get(FILE_COOKIE)?.value;
  if (!token) return errorPage(401, "כדי לפתוח את הקובץ צריך להתחבר לאתר הכיתה ולנסות שוב.");

  const res = await fetch(
    `https://firestore.googleapis.com/v1/projects/${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}/databases/(default)/documents/classes/${classId}/announcements/${id}?mask.fieldPaths=imageUrl&mask.fieldPaths=fileUrl&mask.fieldPaths=fileName`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  );
  if (res.status === 401 || res.status === 403) {
    return errorPage(res.status, "אין גישה לקובץ. יש לרענן את אתר הכיתה, לוודא שהתחברת ולנסות שוב.");
  }
  if (res.status === 404) return errorPage(404, "הקובץ לא נמצא.");
  if (!res.ok) return errorPage(502, "לא ניתן לפתוח את הקובץ כרגע. נסו שוב בעוד רגע.");

  const { fields = {} } = await res.json();
  const url: string = fields.imageUrl?.stringValue || fields.fileUrl?.stringValue || "";
  if (!url.startsWith(PDF_PREFIX)) return errorPage(404, "הקובץ לא נמצא.");

  const name = encodeURIComponent(fields.fileName?.stringValue || "document.pdf").replace(/['()*]/g, "_");
  return new Response(Buffer.from(url.slice(PDF_PREFIX.length), "base64"), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="document.pdf"; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
