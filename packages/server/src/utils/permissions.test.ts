import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";
import { getDefaultPermissions } from "@kan/shared";

import {
  assertCanDelete,
  filterBoardAssignable,
  getUserPermissions,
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
vi.mock("@kan/db/repository/permission.repo", () => ({
  getMemberWithRole: vi.fn(),
  getMemberPermissionOverride: vi.fn(),
  getMemberPermissionOverrides: vi.fn(),
}));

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

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it("keeps member rights except creating boards and managing lists", async () => {
    vi.mocked(permissionRepo.getMemberWithRole).mockResolvedValue({
      id: 2,
      publicId: "testmember12",
      role: "member",
      roleId: null,
    });
    vi.mocked(permissionRepo.getMemberPermissionOverrides).mockResolvedValue(
      [],
    );
    const denied = ["board:create", "list:create", "list:edit", "list:delete"];
    const defaults = getDefaultPermissions("member");
    const access = await getUserPermissions(db, userId, 1);
    expect(access?.permissions).toEqual(
      defaults.filter((p) => !denied.includes(p)),
    );
    for (const permission of defaults) {
      await expect(hasPermission(db, userId, 1, permission)).resolves.toBe(
        !denied.includes(permission),
      );
    }
    await expect(
      assertCanDelete(db, userId, 1, "list:delete", userId),
    ).rejects.toThrow("permission to delete");
  });

  it.each([
    ["card:create", "card:delete"],
    ["comment:create", "comment:delete"],
  ] as const)(
    "honours %s for a guest only in the allowed workspace and denies %s",
    async (permission, deletion) => {
      vi.mocked(permissionRepo.getMemberWithRole).mockResolvedValue({
        id: 2,
        publicId: "testmember12",
        role: "guest",
        roleId: null,
      });
      const grant = {
        id: 1,
        workspaceMemberId: 2,
        permission,
        granted: true,
        createdAt: new Date(),
        updatedAt: null,
      };
      vi.mocked(
        permissionRepo.getMemberPermissionOverride,
      ).mockResolvedValueOnce(grant);
      vi.mocked(permissionRepo.getMemberPermissionOverrides).mockResolvedValue([
        grant,
      ]);

      await expect(hasPermission(db, userId, 1, permission)).resolves.toBe(
        true,
      );
      const access = await getUserPermissions(db, userId, 1);
      expect(access?.permissions).toContain(permission);
      await expect(hasPermission(db, userId, 2, permission)).resolves.toBe(
        false,
      );
      await expect(
        assertCanDelete(db, userId, 1, deletion, userId),
      ).rejects.toThrow("permission to delete");
    },
  );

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
