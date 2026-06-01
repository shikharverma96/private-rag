import { test, expect } from "@playwright/test";
import path from "node:path";

// E2E: signup → upload PDF → wait for processing → ask question → see cited answer.
//
// Requires a Supabase project + Groq key in .env.local before running.
// CI runs this against a deployed preview URL (E2E_BASE_URL).
//
// To run locally:  pnpm test:e2e

const TEST_EMAIL = process.env.E2E_TEST_EMAIL ?? "";
const TEST_PASSWORD = process.env.E2E_TEST_PASSWORD ?? "";

test.skip(!TEST_EMAIL || !TEST_PASSWORD, "Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD to run");

test("full flow: upload PDF, ask question, see cited answer", async ({ page }) => {
  // 1. Login. Use magic-link bypass via admin-created session if available;
  // otherwise the test relies on a pre-seeded session cookie.
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByRole("button", { name: /send magic link/i }).click();
  await expect(page.getByText(/magic link sent/i)).toBeVisible();

  // 2. Inject session cookie set externally for this test user, then go to /documents.
  // (In real CI, use Supabase admin API to create a session and seed the cookie.)
  await page.goto("/documents");

  // 3. Upload a fixture PDF.
  const fixture = path.resolve(__dirname, "fixtures/sample.pdf");
  const [fileChooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.locator("text=Drag-drop or click to upload").click(),
  ]);
  await fileChooser.setFiles(fixture);

  // 4. Wait for processing to flip to Ready (Realtime).
  await expect(page.getByText(/Ready/i)).toBeVisible({ timeout: 60_000 });

  // 5. Ask a question.
  await page.goto("/chat");
  await page.getByPlaceholder(/ask anything/i).fill("Summarize the document in one sentence.");
  await page.getByRole("button", { name: /send/i }).click();

  // 6. Assistant message appears with at least one citation pill.
  const assistantBubble = page.locator(".bg-card").last();
  await expect(assistantBubble).toBeVisible();
  await expect(page.locator('button:has-text("#1")').first()).toBeVisible({ timeout: 30_000 });

  // 7. Clicking a citation opens the panel.
  await page.locator('button:has-text("#1")').first().click();
  await expect(page.getByText(/similarity/i)).toBeVisible();
});
