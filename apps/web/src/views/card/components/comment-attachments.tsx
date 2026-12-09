import Image from "next/image";
import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiArrowDownTray, HiOutlinePaperClip } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { apiBaseUrl } from "@kan/api-client";
import { getGetCardCommentAttachmentUrl } from "@kan/api-client/hooks";
import { isCardCoverType } from "@kan/shared/utils";

import { AnimatedImage, useImageHover } from "~/components/attachment-image";
import LoadingSpinner from "~/components/LoadingSpinner";
import { usePopup } from "~/providers/popup";
import { downloadCommentAttachments } from "./comment-attachments-download";

export interface CommentAttachment {
  publicId: string;
  filename: string;
  contentType: string;
  size: number;
}

function CommentAttachmentImage({
  filename,
  url,
  isGif,
  showGrid,
}: {
  filename: string;
  url: string;
  isGif: boolean;
  showGrid: boolean;
}) {
  const { playing, hoverHandlers } = useImageHover();
  const poster = (
    <Image
      src={isGif ? `${url}?preview=1` : url}
      alt={filename}
      width={640}
      height={400}
      unoptimized
      className={twMerge(
        showGrid
          ? "block aspect-[4/3] h-auto w-full bg-light-50 object-contain dark:bg-dark-200"
          : "block h-auto max-h-80 w-auto max-w-full object-contain",
        isGif && "motion-safe:peer-data-[loaded=true]/gif:opacity-0",
      )}
    />
  );
  if (!isGif) return poster;

  return (
    <div
      className={twMerge(
        "relative max-w-full overflow-hidden",
        showGrid ? "bg-light-50 dark:bg-dark-200" : "w-fit",
      )}
      {...hoverHandlers}
    >
      {playing && (
        <AnimatedImage src={url} className="peer/gif z-10 object-contain" />
      )}
      {poster}
    </div>
  );
}

export function CommentAttachments({
  cardPublicId,
  commentPublicId,
  attachments,
}: {
  cardPublicId: string;
  commentPublicId: string;
  attachments: CommentAttachment[];
}) {
  const [downloading, setDownloading] = useState(false);
  const { showPopup } = usePopup();
  if (!attachments.length) return null;

  const assets = attachments.map((attachment) => ({
    ...attachment,
    isImage: isCardCoverType(attachment.contentType),
    url:
      apiBaseUrl() +
      getGetCardCommentAttachmentUrl(
        cardPublicId,
        commentPublicId,
        attachment.publicId,
      ),
  }));
  const images = assets.filter(({ isImage }) => isImage);
  const otherFiles = assets.filter(({ isImage }) => !isImage);
  const showGrid = images.length > 1;

  const downloadAll = async () => {
    setDownloading(true);
    try {
      await downloadCommentAttachments(
        assets.map(({ filename, url }) => ({
          filename,
          url: `${url}?download=1`,
        })),
      );
    } catch {
      showPopup({
        header: t`Download failed`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mt-3">
      {assets.length > 1 && (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            disabled={downloading}
            onClick={() => void downloadAll()}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium hover:bg-light-300 disabled:opacity-50 dark:hover:bg-dark-400"
          >
            {downloading ? (
              <LoadingSpinner size="sm" />
            ) : (
              <HiArrowDownTray aria-hidden className="size-4" />
            )}
            {t`Download all`}
          </button>
        </div>
      )}
      <ul
        className={twMerge("grid grid-cols-1 gap-2", showGrid && "grid-cols-2")}
      >
        {[...images, ...otherFiles].map(
          ({ publicId, filename, contentType, isImage, url }) => (
            <li
              key={publicId}
              className={twMerge(
                "min-w-0 overflow-hidden rounded-lg border border-light-600 dark:border-dark-400",
                !isImage && "col-span-full",
              )}
            >
              {isImage && (
                <CommentAttachmentImage
                  url={url}
                  filename={filename}
                  isGif={contentType === "image/gif"}
                  showGrid={showGrid}
                />
              )}
              {contentType.startsWith("audio/") && (
                <div className="px-2 pt-2">
                  <audio
                    src={url}
                    controls
                    preload="metadata"
                    aria-label={filename}
                    className="block w-full max-w-md"
                  />
                </div>
              )}
              <div className="flex items-center gap-2 px-2 py-1.5">
                {!isImage && (
                  <HiOutlinePaperClip aria-hidden className="size-4 shrink-0" />
                )}
                <span
                  className="min-w-0 flex-1 truncate text-sm"
                  title={filename}
                >
                  {filename}
                </span>
                <a
                  href={`${url}?download=1`}
                  download={filename}
                  aria-label={t`Download ${filename}`}
                  title={t`Download ${filename}`}
                  className="flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-light-300 dark:hover:bg-dark-400"
                >
                  <HiArrowDownTray aria-hidden className="size-4" />
                </a>
              </div>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
