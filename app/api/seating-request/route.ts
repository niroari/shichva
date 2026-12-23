import { NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { requestRef } from "@/lib/seatingSurvey";
import { SeatingRequestItem } from "@/types/seating-request";

const INVALID_LINK = "הקישור אינו תקף או שהסקר סגור כרגע. נא לפנות למורה.";

// Firestore rules allow reading a request only by its exact token, and only
// while the survey is open and the student is eligible.
async function loadRequest(classId: string, token: unknown): Promise<SeatingRequestItem | null> {
  if (typeof token !== "string" || !/^[\w-]{16,64}$/.test(token)) return null;
  try {
    const snap = await getDoc(requestRef(classId, token));
    return snap.exists() ? (snap.data() as SeatingRequestItem) : null;
  } catch (err) {
    if ((err as { code?: string })?.code === "permission-denied") return null;
    throw err;
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token")?.trim();
    const classId = searchParams.get("classId")?.trim() || process.env.NEXT_PUBLIC_CLASS_ID || "kita2";

    if (!token) {
      return NextResponse.json({ error: "חסר מזהה קישור (token)" }, { status: 400 });
    }

    const studentRequest = await loadRequest(classId, token);
    if (!studentRequest) {
      return NextResponse.json({ error: INVALID_LINK }, { status: 404 });
    }

    const settingsSnap = await getDoc(doc(db, "classes", classId, "meta", "settings"));
    const settings = settingsSnap.exists() ? settingsSnap.data() : {};

    return NextResponse.json({
      studentName: studentRequest.studentName,
      choice1: studentRequest.choice1 || "",
      choice2: studentRequest.choice2 || "",
      note: studentRequest.note || "",
      submittedAt: studentRequest.submittedAt || null,
      availablePartners: studentRequest.partners,
      className: settings.className || "הכיתה שלנו",
      schoolName: settings.schoolName || "",
      theme: settings.theme || "kita2",
    });
  } catch (err: unknown) {
    console.error("Error fetching seating request:", err);
    return NextResponse.json(
      { error: (err as Error)?.message || "שגיאה בטעינת נתוני הסקר" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      token,
      classId = process.env.NEXT_PUBLIC_CLASS_ID || "kita2",
      choice1,
      choice2,
      note = "",
    } = body;

    if (!token) {
      return NextResponse.json({ error: "חסר מזהה קישור (token)" }, { status: 400 });
    }

    if (!choice1?.trim()) {
      return NextResponse.json({ error: "חובה לבחור לפחות עדיפות ראשונה" }, { status: 400 });
    }

    const currentItem = await loadRequest(classId, token);
    if (!currentItem) {
      return NextResponse.json({ error: INVALID_LINK }, { status: 404 });
    }

    // Cannot choose themselves
    if (choice1.trim() === currentItem.studentName || choice2?.trim() === currentItem.studentName) {
      return NextResponse.json({ error: "לא ניתן לבחור את עצמך" }, { status: 400 });
    }

    // Cannot choose the same student for both choices
    if (choice2?.trim() && choice1.trim() === choice2.trim()) {
      return NextResponse.json({ error: "עדיפות ראשונה ושנייה חייבות להיות תלמידים שונים" }, { status: 400 });
    }

    if ([choice1, choice2].some((c) => c?.trim() && !currentItem.partners.includes(c.trim()))) {
      return NextResponse.json({ error: "ניתן לבחור רק תלמידים מרשימת הכיתה" }, { status: 400 });
    }

    if (note.trim().length > 500) {
      return NextResponse.json({ error: "ההערה ארוכה מדי (עד 500 תווים)" }, { status: 400 });
    }

    const submittedAt = new Date().toISOString();
    await updateDoc(requestRef(classId, token), {
      choice1: choice1.trim(),
      choice2: choice2?.trim() || "",
      note: note.trim(),
      submittedAt,
    });

    return NextResponse.json({
      success: true,
      message: "הבחירות שלך נשמרו בהצלחה!",
      submittedAt,
    });
  } catch (err: unknown) {
    console.error("Error submitting seating request:", err);
    return NextResponse.json(
      { error: (err as Error)?.message || "שגיאה בשמירת הבחירות" },
      { status: 500 }
    );
  }
}
