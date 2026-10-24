/**
 * Codemod pass 2: await inside negated checks, async helper functions and
 * async vitest callbacks. Idempotent.
 */
const fs = require("fs");
const path = require("path");

const files = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
  }
}
walk(path.join(__dirname, "..", "src"));

const changes = [];
for (const f of files) {
  let text = fs.readFileSync(f, "utf-8");
  const orig = text;

  // if (!ApiGuard.canAccessCustomer(a, b))  ->  if (!(await ApiGuard.canAccessCustomer(a, b)))
  text = text.replace(
    /!ApiGuard\.canAccessCustomer\(([^()]*)\)/g,
    "!(await ApiGuard.canAccessCustomer($1))"
  );
  // de-dup if this pass already ran
  text = text.replace(/\(!\(await \(await ApiGuard/g, "(!(await ApiGuard");

  // Shared scoped helpers become async
  text = text.replace(
    /function findAccessibleCase\(request: NextRequest, caseId: string\) \{/g,
    "async function findAccessibleCase(request: NextRequest, caseId: string): Promise<any> {"
  );
  text = text.replace(
    /function resolveScopedCustomer\(request: NextRequest, customerId: string\) \{/g,
    "async function resolveScopedCustomer(request: NextRequest, customerId: string): Promise<any> {"
  );
  text = text.replace(
    /const scope = (findAccessibleCase|resolveScopedCustomer)\(/g,
    "const scope = await $1("
  );
  // inside the helpers themselves the awaited guard is already awaited by pass 1

  if (text !== orig) {
    fs.writeFileSync(f, text);
    changes.push(path.relative(path.join(__dirname, ".."), f));
  }
}
console.log(JSON.stringify({ changed: changes, count: changes.length }, null, 2));
