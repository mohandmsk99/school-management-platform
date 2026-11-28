export { users } from "./users.js";
export { schools } from "./schools.js";
export { schoolMembers } from "./school-members.js";
export { schoolMemberRoles } from "./school-member-roles.js";
export { telegramAccounts } from "./telegram-accounts.js";

import { users } from "./users.js";
import { schools } from "./schools.js";
import { schoolMembers } from "./school-members.js";
import { schoolMemberRoles } from "./school-member-roles.js";
import { telegramAccounts } from "./telegram-accounts.js";

export const schema = {
  users,
  schools,
  schoolMembers,
  schoolMemberRoles,
  telegramAccounts,
};
