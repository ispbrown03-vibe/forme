"use client";

import React, { useState } from "react";
import { toProxyImageUrl } from "@/lib/fixtures";
import {
  isImageDisplayable,
  type ImagePermission,
} from "@/lib/products/image-permission";

type ProductImageProps = {
  imageUrl: string | null | undefined;
  imagePermission: ImagePermission | null | undefined;
  brand: string;
  name: string;
  className?: string;
  compact?: boolean;
  draggable?: boolean;
};

export function ProductImage({
  imageUrl,
  imagePermission,
  brand,
  name,
  className,
  compact = false,
  draggable = false,
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !isImageDisplayable(imagePermission, imageUrl)) {
    return (
      <div
        className={className}
        role="img"
        aria-label={`${brand} ${name}`}
        style={{
          display: "grid",
          placeItems: "center",
          background: "#f1f1ef",
          color: "#6b6b66",
          textAlign: "center",
          padding: compact ? 8 : 20,
          boxSizing: "border-box",
          width: compact ? undefined : "100%",
          height: compact ? undefined : "100%",
        }}
      >
        <div style={{ maxWidth: "100%", overflow: "hidden" }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: compact ? 10 : 14,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#1c1c1a",
            }}
          >
            {brand}
          </div>
          {!compact && (
            <div
              style={{
                fontSize: 13,
                opacity: 0.85,
                marginTop: 6,
                lineHeight: 1.35,
              }}
            >
              {name}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <img
      src={toProxyImageUrl(imageUrl!)}
      alt={`${brand} ${name}`}
      className={className}
      loading="lazy"
      decoding="async"
      draggable={draggable}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
