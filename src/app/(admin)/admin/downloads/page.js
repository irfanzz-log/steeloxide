import { redirect } from "next/navigation";

/**
 * /admin/downloads is retired. Download analytics live on the overview now, so
 * a direct hit bounces there instead of 404ing for anyone with an old bookmark.
 */
export default function DownloadsPage() {
  redirect("/admin");
}
