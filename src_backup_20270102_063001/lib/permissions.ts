
import { createAccessControl } from "better-auth/plugins/access";
import {
  defaultStatements,
  adminAc,
} from "better-auth/plugins/admin/access";

const ac = createAccessControl(defaultStatements);

const roles = {
  admin: ac.newRole({
    ...adminAc.statements,
  }),
  buyer: ac.newRole({}),
  seller: ac.newRole({}),
};

export { ac, roles };
