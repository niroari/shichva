export const FILE_COOKIE = "announcement_file_token";
export const FILE_PATH = "/api/announcement-file";

/** Files in Storage have their own address; embedded ones are served by our route. */
export function announcementPdfHref(classId: string, id: string, url: string) {
  return url.startsWith("data:") ? `${FILE_PATH}/${id}?classId=${encodeURIComponent(classId)}` : url;
}
