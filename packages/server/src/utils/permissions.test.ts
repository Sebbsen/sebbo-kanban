import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";

import {
  filterBoardAssignable,
  hasBoardAccess,
  hasPermission,
} from "./permissions";

vi.mock("@kan/db/repository/board.repo", () => ({
  getWorkspaceAndBoardIdByBoardPublicId: vi.fn(),
}));

vi.mock("@kan/db/repository/boardMember.repo", () => ({
  getWorkspaceMemberIds: vi.fn(),
}));
vi.mock("@kan/db/repository/member.repo", () => ({}));
vi.mock("@kan/db/repository/permission.repo", () => ({}));

const db = {} as never;
const admin = { id: 1, role: "admin" };
const onBoard = { id: 2, role: "member" };
const offBoard = { id: 3, role: "member" };

describe("board-only permissions", () => {
  const userId = "3834bc5d-dbc0-4b13-9420-ef18205deba1";

  beforeEach(() => {
    vi.stubEnv("KAN_BOARD_ONLY_ACCOUNT", `${userId}:testboard123`);
    vi.mocked(
      boardRepo.getWorkspaceAndBoardIdByBoardPublicId,
    ).mockResolvedValue({ id: 9, workspaceId: 1, deletedAt: null } as never);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("denies other boards and templates for the configured account", async () => {
    await expect(
      hasBoardAccess(db, userId, { id: 10, workspaceId: 1, type: "regular" }),
    ).resolves.toBe(false);
    await expect(
      hasBoardAccess(db, userId, { id: 11, workspaceId: 1, type: "template" }),
    ).resolves.toBe(false);
    await expect(
      hasBoardAccess(db, "another-user", {
        id: 11,
        workspaceId: 1,
        type: "template",
      }),
    ).resolves.toBe(true);
  });

  it("denies creating boards and editing in other workspaces", async () => {
    await expect(hasPermission(db, userId, 1, "board:create")).resolves.toBe(
      false,
    );
    await expect(hasPermission(db, userId, 2, "card:edit")).resolves.toBe(
      false,
    );
  });
});

describe("filterBoardAssignable", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps workspace admins and board members on regular boards", async () => {
    vi.mocked(boardMemberRepo.getWorkspaceMemberIds).mockResolvedValueOnce([2]);

    await expect(
      filterBoardAssignable(db, { id: 9, type: "regular" }, [
        admin,
        onBoard,
        offBoard,
      ]),
    ).resolves.toEqual([admin, onBoard]);
  });

  it("leaves template boards open to the whole workspace", async () => {
    await expect(
      filterBoardAssignable(db, { id: 9, type: "template" }, [offBoard]),
    ).resolves.toEqual([offBoard]);
    expect(boardMemberRepo.getWorkspaceMemberIds).not.toHaveBeenCalled();
  });
});
