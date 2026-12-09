import { t } from "@lingui/core/macro";
import { useRef, useState } from "react";
import {
  HiOutlineArrowUpTray,
  HiOutlinePhoto,
  HiOutlineTrash,
} from "react-icons/hi2";
import { z } from "zod";

import { useSetCardCover } from "@kan/api-client/hooks";
import { CARD_COVER_TYPES, isCardCoverType } from "@kan/shared/utils";

import type { CardDetail } from "~/utils/cardCache";
import Dropdown from "~/components/Dropdown";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { uploadFile } from "~/utils/uploadFile";

const uploadedAttachmentSchema = z.object({ publicId: z.string().length(12) });

export default function CardCoverPicker({ card }: { card: CardDetail }) {
  const cardCache = useCardCache();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const cardPublicId = card.publicId;

  const setCover = useSetCardCover({
    mutation: {
      onMutate: async ({ data }) => {
        await cardCache.byId.cancel({ cardPublicId });
        const previousCover = cardCache.byId.getData({ cardPublicId })?.cover;
        const attachment = card.attachments.find(
          ({ publicId }) => publicId === data.attachmentPublicId,
        );
        if (attachment || data.attachmentPublicId === null) {
          cardCache.byId.setData(
            { cardPublicId },
            (current) =>
              current && {
                ...current,
                cover: attachment
                  ? {
                      ...attachment,
                      originalFilename: attachment.originalFilename ?? t`Image`,
                    }
                  : null,
              },
          );
        }
        return { previousCover };
      },
      onError: (_error, _variables, context) => {
        cardCache.byId.setData(
          { cardPublicId },
          (current) => current && { ...current, cover: context?.previousCover },
        );
        showPopup({
          header: t`Unable to update cover`,
          message: t`Please try again.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await Promise.all([
          invalidateCard(cardCache, cardPublicId),
          boardCache.invalidate(card.list.board.publicId),
        ]);
      },
    },
  });

  const changeCover = (attachmentPublicId: string | null) =>
    setCover.mutate({ cardPublicId, data: { attachmentPublicId } });

  const uploadCover = async (file: File) => {
    setUploading(true);
    try {
      const response = await uploadFile(
        `/cards/${encodeURIComponent(cardPublicId)}/attachments`,
        file,
        file.name,
      );
      if (!response.ok) throw new Error("Upload failed");
      const attachment = uploadedAttachmentSchema.parse(await response.json());
      changeCover(attachment.publicId);
    } catch {
      showPopup({
        header: t`Upload failed`,
        message: t`Failed to upload attachment. Please try again.`,
        icon: "error",
      });
    } finally {
      setUploading(false);
    }
  };

  const images = card.attachments.filter(({ contentType }) =>
    isCardCoverType(contentType),
  );

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={CARD_COVER_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void uploadCover(file);
        }}
      />
      <Dropdown
        ariaLabel={t`Cover`}
        buttonClassName="w-auto gap-1.5 px-2 text-xs font-medium text-light-900 dark:text-dark-950"
        disabled={uploading || setCover.isPending}
        items={[
          {
            label: t`Upload cover`,
            icon: <HiOutlineArrowUpTray />,
            action: () => inputRef.current?.click(),
          },
          ...images.map((image) => ({
            id: image.publicId,
            label: image.originalFilename ?? t`Image`,
            icon: <HiOutlinePhoto />,
            action: () => changeCover(image.publicId),
            disabled: image.publicId === card.cover?.publicId,
          })),
          ...(card.cover
            ? [
                {
                  label: t`Remove cover`,
                  icon: <HiOutlineTrash />,
                  action: () => changeCover(null),
                },
              ]
            : []),
        ]}
      >
        <HiOutlinePhoto className="size-4" />
        {t`Cover`}
      </Dropdown>
    </>
  );
}
