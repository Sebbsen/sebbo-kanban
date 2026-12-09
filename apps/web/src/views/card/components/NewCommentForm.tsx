import { t } from "@lingui/core/macro";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { HiOutlineArrowUp, HiOutlinePaperClip, HiXMark } from "react-icons/hi2";

import {
  useAddCardComment,
  useAddCardCommentWithAttachments,
} from "@kan/api-client/hooks";
import { normalizeDescription } from "@kan/shared/utils";

import type { WorkspaceMember } from "~/components/Editor";
import Editor from "~/components/Editor";
import LoadingSpinner from "~/components/LoadingSpinner";
import { Tooltip } from "~/components/Tooltip";
import { usePermissions } from "~/hooks/usePermissions";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { getCommentFilesError } from "./comment-file-validation";

interface FormValues {
  comment: string;
}

const NewCommentForm = ({
  cardPublicId,
  workspaceMembers,
  onCommentCreated,
}: {
  cardPublicId: string;
  workspaceMembers: WorkspaceMember[];
  onCommentCreated?: (commentPublicId: string) => void;
}) => {
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const { canCreateComment } = usePermissions();
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState("");
  const {
    handleSubmit,
    setValue,
    control,
    reset,
    formState: { isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      comment: "",
    },
  });
  const comment = useWatch({ control, name: "comment" });

  const addComment = useAddCardComment();
  const addCommentWithAttachments = useAddCardCommentWithAttachments();

  const selectFiles = (selectedFiles: FileList | null) => {
    const next = [...files, ...Array.from(selectedFiles ?? [])];
    const error = getCommentFilesError(next);
    setFileError(error);
    if (!error) setFiles(next);
  };

  const onSubmit = async ({ comment }: FormValues) => {
    const text = normalizeDescription(comment) ?? "";
    if (submitting.current || (!text && !files.length)) return;
    submitting.current = true;

    try {
      const result = files.length
        ? await addCommentWithAttachments.mutateAsync({
            cardPublicId,
            data: { comment: text, files },
          })
        : await addComment.mutateAsync({
            cardPublicId,
            data: { comment: text },
          });
      reset();
      setFiles([]);
      setFileError("");
      onCommentCreated?.(result.data.publicId);
    } catch {
      showPopup({
        header: t`Unable to add comment`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
      return;
    } finally {
      submitting.current = false;
    }
    await invalidateCard(cardCache, cardPublicId);
  };

  const submitComment = (event?: React.FormEvent<HTMLFormElement>) => {
    void handleSubmit(onSubmit)(event);
  };

  const isMac =
    typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");

  const submitTooltip = (
    <div className="flex flex-row items-center gap-2 text-[11px]">
      {t`Submit`}
      <span className="inline-flex items-center justify-center rounded-sm border border-light-400 bg-light-200 px-1.5 py-0.5 font-mono text-[8px] font-semibold text-neutral-900 dark:border-dark-400 dark:bg-dark-200 dark:text-dark-950">
        {isMac ? "⌘" : "Ctrl"}
      </span>
      <span className="inline-flex items-center justify-center rounded-sm border border-light-400 bg-light-200 px-1.5 py-0.5 font-mono text-[8px] font-semibold text-neutral-900 dark:border-dark-400 dark:bg-dark-200 dark:text-dark-950">
        Enter
      </span>
    </div>
  );

  if (!canCreateComment) {
    return null;
  }

  return (
    <form
      onSubmit={submitComment}
      className="flex w-full max-w-[800px] flex-col rounded-xl border border-light-600 bg-light-100 p-4 text-light-900 focus-visible:outline-hidden sm:text-sm sm:leading-6 dark:border-dark-400 dark:bg-dark-100 dark:text-dark-1000"
    >
      <Editor
        content={comment}
        onChange={(value) => setValue("comment", value)}
        onSubmit={submitComment}
        workspaceMembers={workspaceMembers}
        enableYouTubeEmbed={false}
        placeholder={t`Add comment...`}
        disableHeadings={true}
        readOnly={isSubmitting}
      />
      {files.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex min-w-0 items-center gap-1.5 rounded-md border border-light-600 px-2 py-1 text-xs dark:border-dark-400"
            >
              <HiOutlinePaperClip className="size-3 shrink-0" aria-hidden />
              <span className="max-w-48 truncate">{file.name}</span>
              <button
                type="button"
                aria-label={t`Remove file`}
                disabled={isSubmitting}
                onClick={() => {
                  setFiles((current) =>
                    current.filter((_, position) => position !== index),
                  );
                  setFileError("");
                }}
                className="rounded-sm p-0.5 hover:bg-light-300 dark:hover:bg-dark-400"
              >
                <HiXMark className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {fileError && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {fileError}
        </p>
      )}
      <div className="mt-2 flex items-center justify-between">
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            selectFiles(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
        />
        <Tooltip content={t`Attach files`} placement="top">
          <button
            type="button"
            aria-label={t`Attach files`}
            disabled={isSubmitting}
            onClick={() => fileInput.current?.click()}
            className="flex size-8 items-center justify-center rounded-full hover:bg-light-300 disabled:opacity-50 dark:hover:bg-dark-400"
          >
            <HiOutlinePaperClip className="size-4" aria-hidden />
          </button>
        </Tooltip>
        <Tooltip content={submitTooltip} placement="top">
          <button
            type="submit"
            aria-label={t`Submit comment`}
            disabled={
              isSubmitting || (!files.length && !normalizeDescription(comment))
            }
            className="flex h-8 w-8 items-center justify-center rounded-full border border-light-600 bg-light-300 hover:bg-light-400 disabled:opacity-50 dark:border-dark-400 dark:bg-dark-200 dark:hover:bg-dark-400"
          >
            {isSubmitting ? <LoadingSpinner size="sm" /> : <HiOutlineArrowUp />}
          </button>
        </Tooltip>
      </div>
    </form>
  );
};

export default NewCommentForm;
