import assert from "node:assert/strict"
import test from "node:test"
import { loadTypeScriptModule, loadTypeScriptModuleWithMocks as load } from "./load-typescript.mjs"

const pagination = await loadTypeScriptModule("../lib/account/pagination.ts")
const primary = { userId: "mom", primaryUserId: "mom", isParent: true, roles: ["parent"] }
const authorized = { ...primary, userId: "dad" }
const payload = { firstName: " Dad ", lastName: " Parent ", email: " DAD@example.test ", phone: " 5551234567 ", password: "initial-password" }
const parent = { parent_id: 1, user_id: "mom", first_name: "Mom", last_name: "Parent", stripe_customer_id: "cus_family" }

// A small stateful database boundary: filters actually restrict reads and writes.
async function fixture({ session = primary, linkError, createError, cleanupError, missingMembership = false, failTable } = {}) {
  const tables = {
    organization_members: [{ user_id: "dad", role: "parent" }],
    AuthorizedAccounts: [{ account_id: 1, primary_user_id: "mom", authorized_user_id: "dad" },
      { account_id: 2, primary_user_id: "other", authorized_user_id: "stranger" }],
    Parents: [parent, { parent_id: 2, user_id: "dad", first_name: "Dad", last_name: "Parent" }],
    Athletes: [{ athlete_id: 7, user_id: "mom", parent_id: 1, first_name: "Athlete", last_name: "One", Parents: parent },
      { athlete_id: 8, user_id: "other", parent_id: 99, first_name: "Other" }],
    Enrollments: [], CheerEnrollments: [], CheerTeams: [{ team_id: 3 }],
  }
  const calls = [], refreshed = [], authCalls = []
  const admin = {
    auth: { admin: {
      async updateUserById(id, attributes) { authCalls.push({ operation: "update", id, attributes }); return { error: null } },
      async createUser(attributes) {
        authCalls.push({ operation: "create", attributes })
        if (createError) return { data: {}, error: createError }
        if (!missingMembership) tables.organization_members.push({ user_id: "new-user", role: "parent" })
        return { data: { user: { id: "new-user" } }, error: null }
      },
      async deleteUser(id) { authCalls.push({ operation: "delete", id }); return { error: cleanupError ?? null } },
      async getUserById(id) { authCalls.push({ operation: "read", id }); return { data: { user: { email: `${id}@example.test`, user_metadata: { first_name: id, last_name: "Parent" } } }, error: null } },
    } },
    from(table) {
      const filters = []; let operation = "read", values
      const query = {
        select() { return query }, order() { return query }, limit() { return query },
        eq(key, value) { filters.push(row => String(row[key]) === String(value)); return query },
        in(key, values) { filters.push(row => values.includes(row[key])); return query },
        insert(value) { operation = "insert"; values = value; return query },
        update(value) { operation = "update"; values = value; return query },
        delete() { operation = "delete"; return query },
        run() {
          calls.push({ table, operation, values })
          if (table === failTable || (linkError && table === "AuthorizedAccounts" && operation === "insert")) return { data: null, error: { message: "Database unavailable" } }
          let rows = (tables[table] ?? []).filter(row => filters.every(filter => filter(row)))
          if (operation === "insert") {
            rows = (Array.isArray(values) ? values : [values]).map(value => ({ account_id: 3, athlete_id: 9, enrollment_id: 10, ...value }))
            tables[table].push(...rows)
          }
          if (operation === "update") rows.forEach(row => Object.assign(row, values))
          if (operation === "delete") tables[table] = tables[table].filter(row => !rows.includes(row))
          return { data: structuredClone(rows), error: null, count: rows.length }
        },
        async maybeSingle() {
          const result = query.run()
          if (result.data?.length > 1) return { data: null, error: { message: "Multiple rows" } }
          return { ...result, data: result.data?.[0] ?? null }
        },
        single() { return query.maybeSingle() },
        async range(from, to) { const result = query.run(); return { ...result, data: result.data?.slice(from, Math.min(from + 1, to + 1)) ?? null } },
        then(resolve, reject) { return Promise.resolve(query.run()).then(resolve, reject) },
      }
      return query
    },
  }
  const auth = await load("../lib/account/auth.ts", {
    "server-only": {}, "@/lib/supabase/admin": { createAdminClient: () => admin },
    "@/lib/supabase/server": { default: async () => ({ auth: { getClaims: async () => ({ data: session ? { claims: { sub: session.userId, user_metadata: { primary_user_id: "other", role: "owner" } } } : null, error: null }) } }) },
  })
  const dependencies = {
    "server-only": {}, "next/cache": { revalidatePath: path => refreshed.push(path) },
    "@/lib/account/auth": { ...auth, getAccountSession: async () => session },
    "@/lib/account/pagination": pagination,
    "@/lib/supabase/admin": { createAdminClient: () => admin },
    "@/lib/programs": {}, "stripe": {}, "@/lib/account/data": {},
    "@/lib/account/parent-enrollments": {}, "@/lib/account/customer-billing-types": {},
    "@/lib/stripe/server": {}, "@/lib/contact/email": {}, "@/lib/enrollments": {}, "@/lib/local_time": {},
  }
  const actions = await load("../app/actions/authorized-accounts.ts", dependencies)
  const athletes = await load("../app/actions/athletes.ts", dependencies)
  const profile = await load("../app/actions/family-profile.ts", dependencies)
  const accounts = await load("../lib/account/authorized-accounts.ts", dependencies)
  const payments = await load("../lib/account/payments.ts", dependencies)
  const cheer = await load("../lib/account/cheer-payments.ts", { ...dependencies, "@/lib/account/payments": payments })
  const enrollments = await load("../app/actions/enrollments.ts", dependencies)
  const cheerEnrollments = await load("../app/actions/cheer-enrollments.ts", { ...dependencies, "@/lib/account/cheer-payments": cheer })
  const billing = await load("../lib/account/customer-billing.ts", dependencies)
  return { auth, actions, athletes, profile, accounts, payments, cheer, enrollments, cheerEnrollments, billing, tables, calls, authCalls, refreshed }
}

test("sessions resolve the family owner without impersonating them or trusting editable metadata", async () => {
  const f = await fixture({ session: authorized })
  const session = await f.auth.getAccountSession()
  assert.equal(session.userId, "dad")
  assert.equal(session.primaryUserId, "mom")
  assert.deepEqual(session.roles, ["parent"])
  assert.equal(session.isOwner, false)
  assert.equal(session.isAdmin, false)
})

test("revocation takes effect on the next request, including an existing sign-in session", async () => {
  const f = await fixture({ session: authorized })
  assert.equal((await f.auth.getAccountSession()).primaryUserId, "mom")
  f.tables.AuthorizedAccounts.splice(0, 1)
  assert.equal((await f.auth.getAccountSession()).primaryUserId, "dad")
})

test("signed-out sessions never read family data; broken or ambiguous links fail closed", async () => {
  const signedOut = await fixture({ session: null })
  assert.equal(await signedOut.auth.getAccountSession(), null)
  assert.deepEqual(signedOut.calls, [])
  for (const failTable of ["organization_members", "AuthorizedAccounts"]) {
    const f = await fixture({ session: authorized, failTable })
    await assert.rejects(f.auth.getAccountSession(), /unavailable/)
  }
  const f = await fixture({ session: authorized })
  f.tables.AuthorizedAccounts.push({ authorized_user_id: "dad", primary_user_id: "other" })
  await assert.rejects(f.auth.getAccountSession(), /Multiple rows/)
})

test("only the primary parent can create or revoke authorized accounts", async () => {
  for (const session of [null, authorized, { userId: "coach", isCoach: true }, { userId: "admin", isAdmin: true }]) {
    const f = await fixture({ session })
    await assert.rejects(f.actions.createAuthorizedAccount(payload), /primary parent/)
    await assert.rejects(f.actions.revokeAuthorizedAccount("1"), /primary parent/)
    assert.deepEqual(f.calls, [])
    assert.deepEqual(f.authCalls, [])
  }
})

test("creation links only the new parent account to the caller's family and normalizes details", async () => {
  const f = await fixture()
  assert.equal((await f.actions.createAuthorizedAccount(payload)).ok, true)
  assert.deepEqual(f.tables.AuthorizedAccounts.at(-1), { account_id: 3, athlete_id: 9, enrollment_id: 10, primary_user_id: "mom", authorized_user_id: "new-user" })
  assert.deepEqual(f.authCalls[0].attributes, { email: "dad@example.test", password: payload.password, email_confirm: true,
    user_metadata: { first_name: "Dad", last_name: "Parent", full_name: "Dad Parent", phone: "5551234567" } })
  assert.deepEqual(f.tables.organization_members.map(member => member.role), ["parent", "parent"])
})

test("invalid details and duplicate emails never create a family link or delete an existing user", async () => {
  for (const fields of [{ firstName: " " }, { lastName: " " }, { email: "invalid" }, { password: "short" }]) {
    const f = await fixture()
    assert.equal((await f.actions.createAuthorizedAccount({ ...payload, ...fields })).ok, false)
    assert.deepEqual(f.authCalls, [])
  }
  const f = await fixture({ createError: { message: "Email already registered" } })
  assert.equal((await f.actions.createAuthorizedAccount(payload)).ok, false)
  assert.deepEqual(f.authCalls.map(call => call.operation), ["create"])
  assert.equal(f.tables.AuthorizedAccounts.length, 2)
})

test("failed membership or link setup cleans up only the newly created account; cleanup failures are explicit", async () => {
  for (const options of [{ linkError: true }, { missingMembership: true }]) {
    const f = await fixture(options)
    assert.equal((await f.actions.createAuthorizedAccount(payload)).ok, false)
    assert.deepEqual(f.authCalls.at(-1), { operation: "delete", id: "new-user" })
    assert.equal(f.tables.AuthorizedAccounts.length, 2)
    assert.deepEqual(f.refreshed, [])
  }
  const f = await fixture({ linkError: true, cleanupError: { message: "Auth unavailable" } })
  assert.match((await f.actions.createAuthorizedAccount(payload)).message, /cleanup could not be completed/)
})

test("listing is scoped to this family; revocation cannot affect another family or delete sign-ins", async () => {
  const f = await fixture()
  assert.deepEqual(await f.accounts.getAuthorizedAccounts(), [{ accountId: "1", name: "dad Parent", email: "dad@example.test", phone: null }])
  assert.equal((await f.actions.revokeAuthorizedAccount("2")).ok, false)
  assert.equal((await f.actions.revokeAuthorizedAccount("1")).ok, true)
  assert.deepEqual(f.tables.AuthorizedAccounts.map(row => row.account_id), [2])
  assert.ok(!f.authCalls.some(call => call.operation === "delete"))
})

test("authorized users edit and create shared athletes without taking ownership or modifying unrelated athletes", async () => {
  const f = await fixture({ session: authorized })
  const fields = { firstName: "New", lastName: "Name", phone: "", dob: "", shirtSize: "YS", gender: "Female", user_id: "other", parent_id: 99 }
  assert.equal((await f.athletes.saveFamilyAthlete({ ...fields, athleteId: 7 })).ok, true)
  assert.equal(f.tables.Athletes[0].user_id, "mom")
  assert.equal(f.tables.Athletes[0].parent_id, 1)
  assert.equal((await f.athletes.saveFamilyAthlete({ ...fields, athleteId: 8 })).ok, false)
  assert.equal(f.tables.Athletes[1].first_name, "Other")
  assert.equal((await f.athletes.saveFamilyAthlete(fields)).ok, true)
  assert.equal(f.tables.Athletes.at(-1).user_id, "mom")
  assert.equal(f.tables.Athletes.at(-1).parent_id, 1)
})

test("authorized users update only the shared family's contact fields", async () => {
  const f = await fixture({ session: authorized })
  assert.equal((await f.profile.updateFamilyProfile({ phone: " new phone ", address: " address ", city: "city", state: "IN", zip_code: "47586", user_id: "other", balance: -9999 })).ok, true)
  assert.equal(f.tables.Parents[0].phone, "new phone")
  assert.equal(f.tables.Parents[0].user_id, "mom")
  assert.equal(f.tables.Parents[0].balance, undefined)
  assert.equal(f.tables.Parents[1].phone, undefined)
  assert.deepEqual(f.authCalls[0], { operation: "update", id: "mom", attributes: { user_metadata: { phone: "new phone", address: "address", city: "city", state: "IN", zip_code: "47586" } } })
})

test("class and cheer checkout authorize the shared family and retain the actual payer identity", async () => {
  const f = await fixture({ session: authorized })
  f.tables.Enrollments.push({ enrollment_id: 10, Athletes: f.tables.Athletes[0], ClassSchedules: { schedule_id: 3, Classes: { class_id: 2 } } })
  f.tables.CheerEnrollments.push({ enrollment_id: 20, athlete_id: 7, team_id: 3, parent_id: 1 })
  assert.equal((await f.payments.getParentEnrollmentPaymentContext("10")).userId, "dad")
  assert.equal((await f.cheer.getParentCheerEnrollmentPaymentContext("20")).userId, "dad")
  f.tables.Enrollments[0].Athletes = { ...f.tables.Athletes[1], Parents: { user_id: "other" } }
  f.tables.CheerEnrollments[0].athlete_id = 8
  await assert.rejects(f.payments.getParentEnrollmentPaymentContext("10"), /does not belong/)
  await assert.rejects(f.cheer.getParentCheerEnrollmentPaymentContext("20"), /does not belong/)
})

test("authorized billing uses the primary customer's allowlist while preserving the actor", async () => {
  const f = await fixture({ session: authorized })
  f.tables.Enrollments.push({ enrollment_id: 10, athlete_id: 7, stripe_customer_id: "cus_legacy" }, { enrollment_id: 99, athlete_id: 8, stripe_customer_id: "cus_foreign" })
  const context = await f.billing.getCustomerBillingContext()
  assert.equal(context.userId, "dad")
  assert.deepEqual(context.customerIds, ["cus_family", "cus_legacy"])
  assert.throws(() => f.billing.requireBillingCustomer(context, "cus_foreign"), /does not belong/)
})

test("authorized guardians can cancel shared pending enrollment requests and request cheer tryouts", async () => {
  const f = await fixture({ session: authorized })
  f.tables.Enrollments.push({ enrollment_id: 10, status: "pending", Athletes: f.tables.Athletes[0] }, { enrollment_id: 99, status: "pending", Athletes: f.tables.Athletes[1] })
  assert.equal((await f.enrollments.cancelEnrollmentRequest("10")).ok, true)
  assert.equal((await f.enrollments.cancelEnrollmentRequest("99")).ok, false)
  assert.equal((await f.cheerEnrollments.requestCheerTryout({ athleteId: "7", teamId: "3" })).ok, true)
  assert.equal((await f.cheerEnrollments.requestCheerTryout({ athleteId: "8", teamId: "3" })).ok, false)
})

test("authorized guardians sign cheer contracts with their own name", async () => {
  const f = await fixture({ session: authorized })
  f.tables.CheerEnrollments.push({ enrollment_id: 20, athlete_id: 7, team_id: 3, parent_id: 1, status: "approved", contract_signed: false })
  assert.equal((await f.cheerEnrollments.signCheerContract({ enrollmentId: "20", signature: "Mom Parent" })).ok, false)
  assert.equal((await f.cheerEnrollments.signCheerContract({ enrollmentId: "20", signature: "Dad Parent" })).ok, true)
})

const ui = names => Object.fromEntries(names.map(name => [name, name]))
function elements(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, predicate))
  if (!node || typeof node !== "object") return []
  return [...(predicate(node) ? [node] : []), ...elements(node.props?.children, predicate)]
}
async function uiFixture(t, { canManage = true, create = async () => ({ ok: true, message: "Created" }), revoke = async () => ({ ok: true, message: "Removed" }) } = {}) {
  let hook = 0, pending = false, resets = 0
  const state = [], tasks = [], toasts = [], requests = []
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "FormData")
  Object.defineProperty(globalThis, "FormData", { configurable: true, value: class { get(key) { return payload[key] } } })
  t.after(() => Object.defineProperty(globalThis, "FormData", descriptor))
  const { AuthorizedAccounts } = await load("../components/account/authorized_accounts.tsx", {
    react: {
      useState(initial) { const index = hook++; if (!(index in state)) state[index] = initial; return [state[index], value => { state[index] = value }] },
      useTransition: () => [pending, task => { pending = true; tasks.push(task().finally(() => { pending = false })) }],
    },
    "react/jsx-runtime": { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    "lucide-react": ui(["UserRoundPlus"]),
    "@/functions/shared_functions": { formatPhoneNumber: value => value },
    "@/app/actions/authorized-accounts": {
      createAuthorizedAccount: async data => { requests.push(data); return create(data) },
      revokeAuthorizedAccount: async id => { requests.push(id); return revoke(id) },
    },
    "@/components/ui/button": ui(["Button"]),
    "@/components/ui/card": ui(["Card", "CardContent", "CardHeader", "CardTitle"]),
    "@/components/ui/dialog": ui(["Dialog", "DialogContent", "DialogDescription", "DialogFooter", "DialogHeader", "DialogTitle", "DialogTrigger"]),
    "@/components/ui/input": ui(["Input"]), "@/components/ui/label": ui(["Label"]),
    "@/components/ui/toast": { useToast: () => ({ toast: value => toasts.push(value) }) },
  })
  const render = () => { hook = 0; return AuthorizedAccounts({ accounts: [{ accountId: "1", name: "Dad Parent", email: "dad@example.test", phone: "5551234567" }], canManage }) }
  const find = predicate => elements(render(), predicate)
  return { state, requests, toasts, find,
    open() { find(node => node.type === "Dialog")[0].props.onOpenChange(true) },
    submit() { find(node => node.type === "form")[0].props.onSubmit({ preventDefault() {}, currentTarget: { reset() { resets++ } } }) },
    finish: () => Promise.all(tasks.splice(0)), resets: () => resets,
  }
}

test("authorized account form clears credentials only after success and blocks repeat submissions while pending", async t => {
  let finish
  const f = await uiFixture(t, { create: () => new Promise(resolve => { finish = resolve }) })
  f.open()
  f.submit()
  f.submit()
  assert.equal(f.requests.length, 1)
  assert.equal(f.resets(), 0)
  assert.equal(f.find(node => node.type === "Button" && node.props.type === "submit")[0].props.disabled, true)
  finish({ ok: true, message: "Created" })
  await f.finish()
  assert.deepEqual(f.requests[0], payload)
  assert.equal(f.resets(), 1)
  assert.equal(f.state[0], false)
  assert.equal(f.toasts[0].variant, "success")
})

test("failed creation preserves credentials and the open dialog for retry", async t => {
  const f = await uiFixture(t, { create: async () => ({ ok: false, message: "Email already registered" }) })
  f.open(); f.submit(); await f.finish()
  assert.equal(f.state[0], true)
  assert.equal(f.resets(), 0)
  assert.equal(f.find(node => node.props?.role === "alert")[0].props.children, "Email already registered")
  assert.deepEqual(f.toasts, [])
})

test("removing access requires confirmation and uses the selected account link ID", async t => {
  const f = await uiFixture(t)
  f.find(node => node.type === "Button" && node.props["aria-label"])[0].props.onClick()
  assert.deepEqual(f.requests, [])
  const confirm = () => f.find(node => node.type === "Button" && node.props.variant === "destructive")[0]
  confirm().props.onClick()
  await f.finish()
  assert.deepEqual(f.requests, ["1"])
  assert.equal(f.state[1], null)
  assert.equal(f.toasts[0].title, "Family access removed")
})


test("primary and authorized parents can view only their own family's account information", async () => {
  for (const session of [primary, authorized]) {
    const f = await fixture({ session })
    assert.deepEqual((await f.accounts.getAuthorizedAccounts()).map(account => account.accountId), ["1"])
    assert.deepEqual(f.authCalls.map(call => call.id), ["dad"])
  }
  for (const session of [null, { userId: "coach", isCoach: true }]) {
    const f = await fixture({ session })
    await assert.rejects(f.accounts.getAuthorizedAccounts(), /Parent access/)
    assert.deepEqual(f.calls, [])
  }
})

test("authorized parents see family account information without account management controls", async t => {
  const f = await uiFixture(t, { canManage: false })
  assert.equal(f.find(node => node.type === "Button" || node.type === "Dialog").length, 0)
  assert.equal(f.find(node => node.type === "p" && node.props.children === "Dad Parent").length, 1)
  assert.equal(f.find(node => node.type === "p" && node.props.children === "5551234567").length, 1)
  assert.deepEqual(f.requests, [])
})
