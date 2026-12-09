import { t } from "@lingui/core/macro";

export function getCommentFilesError(files: readonly { size: number }[]) {
  if (files.some((file) => file.size === 0)) {
    return t`Empty files cannot be attached.`;
  }
  return "";
}
