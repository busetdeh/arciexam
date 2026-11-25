import { expect, test } from "@playwright/test";

test.describe("ARCI EXAM — E2E Smoke, Auth Guard & API Security", () => {
  test("landing portal renders and links to login pages", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/ARCI EXAM/i);
    await expect(page.locator("header")).toBeVisible();
  });

  test("student login page renders login & signup tabs", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /Masuk Peserta/i })).toBeVisible();
    await page.getByRole("button", { name: "Daftar Akun" }).click();
    await expect(page.getByRole("button", { name: "Daftar Akun Peserta" })).toBeVisible();
  });

  test("staff login page renders role tabs", async ({ page }) => {
    await page.goto("/staff/login");
    await expect(page.getByRole("button", { name: /Guru \/ Dosen/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Pengawas/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Admin Institusi/i }).first()).toBeVisible();
  });

  test("protected routes redirect unauthenticated users", async ({ page }) => {
    await page.goto("/student");
    await expect(page).toHaveURL(/\/login\?next=%2Fstudent/);

    await page.goto("/instructor");
    await expect(page).toHaveURL(/\/staff\/login\?next=%2Finstructor/);

    await page.goto("/proctor");
    await expect(page).toHaveURL(/\/staff\/login\?next=%2Fproctor/);

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/staff\/login\?next=%2Fadmin/);
  });

  test("protected APIs reject unauthenticated requests with 401", async ({ request }) => {
    const submitRes = await request.post("/api/submit", {
      data: { examId: "ex-301", answers: { "Q-1": "B" } },
    });
    expect(submitRes.status()).toBe(401);

    const draftRes = await request.post("/api/draft", {
      data: { attemptId: "a1", examId: "ex-301", answers: {} },
    });
    expect(draftRes.status()).toBe(401);

    const adminRes = await request.post("/api/admin/users", {
      data: { name: "X", email: "x@y.id", password: "Password123!" },
    });
    expect(adminRes.status()).toBe(401);

    const studentMgmtRes = await request.post("/api/instructor/students", {
      data: { name: "S", email: "s@y.id", password: "Password123!" },
    });
    expect(studentMgmtRes.status()).toBe(401);
  });

  test("/api/health reports environment configuration status", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      supabaseUrlConfigured: boolean;
      anonKeyConfigured: boolean;
      serviceRoleConfigured: boolean;
    };
    expect(json.supabaseUrlConfigured).toBe(true);
    expect(json.anonKeyConfigured).toBe(true);
    expect(typeof json.serviceRoleConfigured).toBe("boolean");
  });
});
