"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { cn } from "@/lib/cn";
import { toast } from "@/components/ui/toast";
import { CSRF_HEADER_NAME, readCsrfToken } from "@/lib/csrf-client";
import { useLang } from "./lang-provider";

export function FavoriteButton({ assetId, initial = false, compact = false }) {
  const { t } = useLang();
  const [saved, setSaved] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [popping, setPopping] = useState(false);
  const router = useRouter();

  async function toggle(event) {
    event.preventDefault();
    event.stopPropagation();

    const next = !saved;
    setSaved(next); // optimistic
    setPopping(true);
    window.setTimeout(() => setPopping(false), 300);
    try {
      const res = await fetch("/api/favorites", {
        method: next ? "POST" : "DELETE",
        headers: {
          "content-type": "application/json",
          [CSRF_HEADER_NAME]: readCsrfToken(),
        },
        body: JSON.stringify({ assetId }),
      });
      if (res.status === 401) {
        setSaved(!next);
        toast.error(t("product.loginToSave"));
        router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
        return;
      }
      if (!res.ok) throw new Error("failed");
      startTransition(() => router.refresh());
    } catch {
      setSaved(!next);
      toast.error(t("product.favError"));
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={saved}
      aria-label={saved ? t("product.removeFav") : t("product.addToFav")}
      className={cn(
        "focus-ring grid place-items-center rounded transition-all duration-200 active:scale-90",
        compact ? "size-7" : "size-9",
        saved
          ? "border-error/50 bg-error/15 text-error"
          : "border-line-strong bg-background/70 text-secondary backdrop-blur-sm hover:border-error/30 hover:text-primary",
      )}
    >
      <Heart
        className={cn(
          compact ? "size-3.5" : "size-4",
          "transition-transform duration-200",
          saved && "fill-error text-error",
          popping && "scale-125",
        )}
      />
    </button>
  );
}