import { t } from "@lingui/core/macro";

import {
  useSetCardCommentPin,
  useSetCardPinLatest,
} from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

function useCommentPinOptions(cardPublicId: string) {
  const { showPopup } = usePopup();
  const cardCache = useCardCache();

  return {
    mutation: {
      scope: { id: `comment-pin:${cardPublicId}` },
      onSuccess: () => invalidateCard(cardCache, cardPublicId),
      onError: () =>
        showPopup({
          header: t`Unable to update comment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        }),
    },
  };
}

export function useCommentPin(cardPublicId: string) {
  return useSetCardCommentPin(useCommentPinOptions(cardPublicId));
}

export function useLatestCommentPin(cardPublicId: string) {
  return useSetCardPinLatest(useCommentPinOptions(cardPublicId));
}
