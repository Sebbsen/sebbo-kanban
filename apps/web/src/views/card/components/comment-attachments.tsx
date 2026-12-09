import Image from "next/image";
import { t } from "@lingui/core/macro";
import { useId, useState } from "react";
import {
  HiArrowDownTray,
  HiChevronDown,
  HiChevronUp,
  HiOutlinePaperClip,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { apiBaseUrl } from "@kan/api-client";
import { getGetCardCommentAttachmentUrl } from "@kan/api-client/hooks";
import { isCardCoverType } from "@kan/shared/utils";

import { AnimatedImage, useImageHover } from "~/components/attachment-image";
import LoadingSpinner from "~/components/LoadingSpinner";
import { usePopup } from "~/providers/popup";
import { downloadCommentAttachments } from "./comment-attachments-download";
import { CommentAudioPlayer } from "./comment-audio-player";

export interface CommentAttachment {
  publicId: string;
  filename: string;
  contentType: string;
  size: number;
}

const COLLAPSED_IMAGE_COUNT = 3;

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
  const [imagesExpanded, setImagesExpanded] = useState(false);
  const imageGridId = useId();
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
  const canExpandImages = images.length > COLLAPSED_IMAGE_COUNT;
  const visibleImages = imagesExpanded
    ? images
    : images.slice(0, COLLAPSED_IMAGE_COUNT);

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

  const renderAttachment = ({
    publicId,
    filename,
    contentType,
    isImage,
    url,
  }: (typeof assets)[number]) => (
    <li
      key={publicId}
      className="min-w-0 overflow-hidden rounded-lg border border-light-600 dark:border-dark-400"
    >
      {isImage && (
        <CommentAttachmentImage
          url={url}
          filename={filename}
          isGif={contentType === "image/gif"}
          showGrid={showGrid}
        />
      )}
      <div className="flex items-center gap-2 px-2 py-1.5">
        {contentType.startsWith("audio/") ? (
          <CommentAudioPlayer src={url} filename={filename} />
        ) : (
          <>
            {!isImage && (
              <HiOutlinePaperClip aria-hidden className="size-4 shrink-0" />
            )}
            <span className="min-w-0 flex-1 truncate text-sm" title={filename}>
              {filename}
            </span>
          </>
        )}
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
  );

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
      {images.length > 0 && (
        <ul
          id={imageGridId}
          className={twMerge(
            "grid grid-cols-1 gap-2",
            showGrid && "grid-cols-2",
          )}
        >
          {visibleImages.map(renderAttachment)}
          {canExpandImages && (
            <li
              key="image-toggle"
              className={twMerge(
                "flex min-w-0 justify-center",
                imagesExpanded && "col-span-full",
              )}
            >
              <button
                type="button"
                aria-controls={imageGridId}
                aria-expanded={imagesExpanded}
                onClick={() => setImagesExpanded((expanded) => !expanded)}
                className={twMerge(
                  "flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-light-900 hover:bg-light-300 hover:text-light-1000 focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-dark-900 dark:hover:bg-dark-400 dark:hover:text-dark-1000",
                  imagesExpanded
                    ? "px-3 py-1.5"
                    : "w-full border border-light-600 p-2 dark:border-dark-400",
                )}
              >
                {imagesExpanded ? (
                  <HiChevronUp aria-hidden className="size-4 shrink-0" />
                ) : (
                  <HiChevronDown aria-hidden className="size-4 shrink-0" />
                )}
                {imagesExpanded ? t`Show less` : t`Show all`}
              </button>
            </li>
          )}
        </ul>
      )}
      {otherFiles.length > 0 && (
        <ul className={twMerge("space-y-2", images.length > 0 && "mt-2")}>
          {otherFiles.map(renderAttachment)}
        </ul>
      )}
    </div>
  );
}
