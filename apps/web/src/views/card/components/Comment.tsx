import { t } from "@lingui/core/macro";
import { formatDistanceToNow } from "date-fns";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  HiEllipsisHorizontal,
  HiOutlinePaperClip,
  HiPencil,
  HiTrash,
} from "react-icons/hi2";
import { PiPushPin, PiPushPinSlash } from "react-icons/pi";

import {
  useAddCardCommentAttachments,
  useGetCard,
  useUpdateCardComment,
} from "@kan/api-client/hooks";

import type { CommentAttachment } from "./comment-attachments";
import Avatar from "~/components/Avatar";
import Button from "~/components/Button";
import Dropdown from "~/components/Dropdown";
import Editor from "~/components/Editor";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { getAvatarUrl } from "~/utils/helpers";
import { useCommentPin } from "../hooks/use-comment-pin";
import { CommentAttachments } from "./comment-attachments";
import { getCommentFilesError } from "./comment-file-validation";
import {
  getMentionableMembers,
  useBoardAssignableMembers,
} from "./memberOptions";

interface FormValues {
  comment: string;
}

const Comment = ({
  publicId,
  cardPublicId,
  userId,
  name,
  email,
  image,
  isLoading,
  createdAt,
  comment,
  attachments = [],
  isAuthor,
  canPin = false,
  isEdited = false,
  isViewOnly = false,
}: {
  publicId: string | undefined;
  cardPublicId: string;
  userId: string | null;
  name: string;
  email: string;
  image: string | null;
  isLoading: boolean;
  createdAt: string;
  comment: string | undefined;
  attachments?: CommentAttachment[];
  isAuthor: boolean;
  canPin?: boolean;
  isEdited: boolean;
  isViewOnly: boolean;
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const { openModal } = useModal();
  const { canEditComment, canDeleteComment } = usePermissions();
  const commentPin = useCommentPin(cardPublicId);
  const { handleSubmit, setValue, control } = useForm<FormValues>({
    defaultValues: {
      comment: comment ?? "",
    },
  });
  const draft = useWatch({ control, name: "comment" });

  const { data: cardData } = useGetCard(cardPublicId, {
    query: {
      enabled: !!cardPublicId && cardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  const members = useBoardAssignableMembers(cardData?.list.board) ?? [];

  const isPaused = members.some(
    (member) =>
      member.status === "paused" &&
      (userId ? member.user?.id === userId : member.email === email),
  );

  const workspaceMembers = getMentionableMembers(members);

  const updateCommentMutation = useUpdateCardComment({
    mutation: {
      onSuccess: async () => {
        await invalidateCard(cardCache, cardPublicId);
        setIsEditing(false);
      },
      onError: () => {
        showPopup({
          header: t`Unable to update comment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
    },
  });

  const addCommentAttachments = useAddCardCommentAttachments({
    mutation: {
      onSuccess: () => invalidateCard(cardCache, cardPublicId),
      onError: () =>
        showPopup({
          header: t`Upload failed`,
          message: t`Failed to upload attachment. Please try again.`,
          icon: "error",
        }),
    },
  });

  if (!publicId) return null;

  const isManuallyPinned =
    !cardData?.pinLatest && cardData?.pinnedComment?.publicId === publicId;
  const canEditOwnComment = isAuthor && canEditComment;
  const canRemoveComment = isAuthor || canDeleteComment;
  const canAttachFiles = canEditOwnComment && !isViewOnly;
  const showMenu =
    !isViewOnly && (canPin || canEditOwnComment || canRemoveComment);

  const appendFiles = (selectedFiles: FileList | null) => {
    const files = Array.from(selectedFiles ?? []);
    if (!files.length) return;
    const error = getCommentFilesError(files);
    if (error) {
      showPopup({ header: t`Upload failed`, message: error, icon: "error" });
      return;
    }
    addCommentAttachments.mutate({
      cardPublicId,
      commentPublicId: publicId,
      data: { files },
    });
  };

  const onSubmit = (data: FormValues) => {
    updateCommentMutation.mutate({
      cardPublicId,
      commentPublicId: publicId,
      data: { comment: data.comment },
    });
  };

  const dropdownItems = [
    ...(canPin
      ? [
          {
            label: isManuallyPinned ? t`Unpin comment` : t`Pin comment`,
            action: () =>
              commentPin.mutate({
                cardPublicId,
                commentPublicId: publicId,
                data: { pinned: !isManuallyPinned },
              }),
            disabled: commentPin.isPending,
            icon: isManuallyPinned ? (
              <PiPushPinSlash className="size-4 text-dark-900" />
            ) : (
              <PiPushPin className="size-4 text-dark-900" />
            ),
          },
        ]
      : []),
    ...(canEditOwnComment
      ? [
          {
            label: t`Edit comment`,
            action: () => setIsEditing(true),
            icon: <HiPencil className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(canAttachFiles
      ? [
          {
            label: t`Attach files`,
            action: () => fileInput.current?.click(),
            disabled: addCommentAttachments.isPending,
            icon: <HiOutlinePaperClip className="size-4 text-dark-900" />,
          },
        ]
      : []),
    ...(canRemoveComment
      ? [
          {
            label: t`Delete comment`,
            action: () => openModal("DELETE_COMMENT", publicId),
            icon: <HiTrash className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
  ];

  return (
    <div
      key={publicId}
      className="group relative flex w-full flex-col rounded-xl border border-light-600 bg-light-200 p-4 text-light-900 focus-visible:outline-hidden sm:text-sm sm:leading-6 dark:border-dark-400 dark:bg-dark-100 dark:text-dark-1000"
    >
      <div className="flex justify-between">
        <div className="flex items-center space-x-2">
          <Avatar
            size="sm"
            name={name}
            email={email}
            imageUrl={getAvatarUrl(image) || undefined}
            isLoading={isLoading}
            paused={isPaused}
          />

          <p className="text-sm">
            <span className="font-medium dark:text-dark-1000">{`${name} `}</span>
            {isPaused && (
              <span className="text-light-800 dark:text-dark-800">
                ({t`Paused`})
              </span>
            )}
            <span className="mx-1 text-light-900 dark:text-dark-800">·</span>
            <span className="space-x-1 text-light-900 dark:text-dark-800">
              {formatDistanceToNow(new Date(createdAt), {
                addSuffix: true,
              })}
            </span>
            {isEdited && (
              <span className="text-light-900 dark:text-dark-800">
                {t` (edited)`}
              </span>
            )}
          </p>
        </div>

        {showMenu && (
          <div className="absolute top-4 right-4">
            <Dropdown items={dropdownItems} ariaLabel={t`Comment options`}>
              <HiEllipsisHorizontal className="h-5 w-5 text-light-900 dark:text-dark-800" />
            </Dropdown>
          </div>
        )}
      </div>
      {canAttachFiles && (
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            appendFiles(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
        />
      )}
      {!isEditing ? (
        comment && (
          <div className="mt-2">
            <Editor
              content={comment}
              readOnly={true}
              workspaceMembers={workspaceMembers}
              enableYouTubeEmbed={false}
              disableHeadings={true}
            />
          </div>
        )
      ) : (
        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="mt-2">
            <Editor
              content={draft}
              onChange={(value) => setValue("comment", value)}
              workspaceMembers={workspaceMembers}
              enableYouTubeEmbed={false}
              placeholder={t`Add comment...`}
              disableHeadings={true}
            />
          </div>
          <div className="mt-2 flex justify-end space-x-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setIsEditing(false)}
            >
              {t`Cancel`}
            </Button>
            <Button
              isLoading={updateCommentMutation.isPending}
              type="submit"
              size="sm"
            >
              {t`Save`}
            </Button>
          </div>
        </form>
      )}
      <CommentAttachments
        cardPublicId={cardPublicId}
        commentPublicId={publicId}
        attachments={attachments}
      />
      {addCommentAttachments.isPending && (
        <p
          role="status"
          className="mt-2 text-xs text-light-800 dark:text-dark-800"
        >{t`Uploading...`}</p>
      )}
    </div>
  );
};

export default Comment;
