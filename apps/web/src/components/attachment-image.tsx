import Image from "next/image";
import { useState } from "react";
import { twMerge } from "tailwind-merge";

import { apiBaseUrl } from "@kan/api-client";
import { getGetCardAttachmentImageUrl } from "@kan/api-client/hooks";

export function useImageHover() {
  const [playing, setPlaying] = useState(false);

  return {
    playing,
    hoverHandlers: {
      onPointerEnter: (event: React.PointerEvent) => {
        if (
          event.pointerType === "mouse" &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          setPlaying(true);
        }
      },
      onPointerLeave: () => setPlaying(false),
      onPointerCancel: () => setPlaying(false),
    },
  };
}

export function AnimatedImage({
  src,
  className,
}: {
  src: string;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <Image
      alt=""
      aria-hidden
      src={src}
      width={1280}
      height={720}
      unoptimized
      onLoad={() => setLoaded(true)}
      data-loaded={loaded}
      className={twMerge(
        "pointer-events-none absolute inset-0 size-full motion-reduce:hidden",
        className,
        !loaded && "invisible",
      )}
    />
  );
}

export default function AttachmentImage({
  attachment,
  cardPublicId,
  playing,
  className,
  imageClassName,
}: {
  attachment: {
    publicId: string;
    contentType: string;
    originalFilename: string | null;
  };
  cardPublicId: string;
  playing?: boolean;
  className?: string;
  imageClassName?: string;
}) {
  const hover = useImageHover();
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  const src =
    apiBaseUrl() +
    getGetCardAttachmentImageUrl(
      encodeURIComponent(cardPublicId),
      encodeURIComponent(attachment.publicId),
    );
  const isGif = attachment.contentType === "image/gif";
  return (
    <div
      className={twMerge("relative overflow-hidden", className)}
      {...(isGif && playing === undefined ? hover.hoverHandlers : {})}
    >
      <Image
        alt={attachment.originalFilename ?? ""}
        src={src}
        width={1280}
        height={720}
        unoptimized
        className={twMerge("block", imageClassName)}
        onError={() => setFailed(true)}
      />
      {isGif && (playing ?? hover.playing) && (
        <AnimatedImage
          src={`${src}?animated=true`}
          className={imageClassName}
        />
      )}
    </div>
  );
}
