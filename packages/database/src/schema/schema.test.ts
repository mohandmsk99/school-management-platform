import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { schema } from "./index.js";

describe("database schema baseline", () => {
  it("maps only reviewed existing identity tables", () => {
    expect(
      Object.values(schema)
        .map((table) => getTableName(table))
        .sort(),
    ).toEqual([
      "school_member_roles",
      "school_members",
      "schools",
      "telegram_accounts",
      "users",
    ]);
  });

  it("keeps tenant membership and role tables distinct", () => {
    expect(getTableName(schema.schoolMembers)).toBe("school_members");
    expect(getTableName(schema.schoolMemberRoles)).toBe("school_member_roles");
  });
});
