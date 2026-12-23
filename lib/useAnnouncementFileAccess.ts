"use client";

import { useEffect } from "react";
import { onIdTokenChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { FILE_COOKIE, FILE_PATH } from "@/lib/announcementFile";

function setCookie(token: string) {
  const maxAge = token ? 3600 : 0; // Firebase tokens last an hour
  document.cookie = `${FILE_COOKIE}=${token}; path=${FILE_PATH}; max-age=${maxAge}; secure; samesite=strict`;
}

/**
 * Lets plain links to announcement PDFs work for the signed-in visitor, by keeping
 * their current sign-in token in a cookie that is sent only to the file route.
 */
export function useAnnouncementFileAccess() {
  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      setCookie(user ? await user.getIdToken() : "");
    });
    // A phone returning to the page after a while may hold an expired token
    const refresh = async () => {
      if (document.visibilityState !== "visible" || !auth.currentUser) return;
      try {
        setCookie(await auth.currentUser.getIdToken());
      } catch (err) {
        console.warn("Could not refresh file access:", err);
      }
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
}
