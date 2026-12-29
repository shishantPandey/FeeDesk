import { access } from "../auth/permissions.js";
import { today } from "../fees/dates.js";
import { validateForm } from "../validation/forms.js";
import { fail } from "./errors.js";

// One local process serializes calendar rollovers and writes that refer to other
// collections. Each financial change is a single, version-checked MongoDB write.
export function createProtectedRoute(app, { sessionFor }, { prepare }) {
  let queue = Promise.resolve();

  function route(method, path, handler) {
    app[method]("/api" + path, (req, res, next) => {
      const run = queue.then(async () => {
        req.auth = await sessionFor(req);
        if (!req.auth) return fail(res, 401, "Please sign in.");
        if (req.auth.isStudent) {
          return fail(res, 403, "Students cannot access staff features.");
        }
        const rule = access[method + " " + path];
        if (
          !req.auth.isAdmin &&
          rule !== true &&
          (!rule || !req.auth.can(rule))
        )
          return fail(res, 403, "Administrator permission required.");
        if (method !== "get")
          validateForm(
            method + " " + path,
            method === "delete" && req.body === undefined ? {} : req.body,
          );
        const day = today();
        await prepare(day, method !== "get");
        await handler(req, res, day);
      });
      queue = run.catch(next);
    });
  }

  return route;
}
