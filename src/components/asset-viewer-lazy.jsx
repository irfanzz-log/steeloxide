"use client";

import dynamic from "next/dynamic";
import { T } from "@/components/t";

// Three.js + drei is the heaviest dependency on the storefront. Loading it with
// ssr:false keeps it out of the prerendered shell and off the initial bundle.
const AssetViewer = dynamic(() => import("@/components/asset-viewer"), {
  ssr: false,
  loading: () => (
    <div className="grid size-full place-items-center">
      <div className="flex flex-col items-center gap-2.5">
        <div className="size-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        <p className="font-mono text-[11px] uppercase tracking-wider text-muted"><T k="product.viewerLoading" /></p>
      </div>
    </div>
  ),
});

export default AssetViewer;
