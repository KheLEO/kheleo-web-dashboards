import { expect, test } from "@playwright/test";

for (const width of [360, 1280]) {
  test(`public demo works without authenticated APIs at ${width}px`, async ({ page }) => {
    const apiRequests: string[] = [];
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/**", async (route) => {
      apiRequests.push(route.request().url());
      await route.abort();
    });
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Explore KheLEO", exact: true })).toBeVisible();
    await expect(page.getByText("Public demo · read-only · no account required")).toBeVisible();
    await expect(
      page.getByText(/All people, scores and scenarios below are fictional/),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "athlete", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "organizer", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Pause the match. Check the athlete." }),
    ).toBeVisible();
    await expect(page.getByText(/Read-only example · no sensor is connected/)).toBeVisible();
    await page.getByRole("button", { name: "scout", exact: true }).click();
    await page.getByLabel("Search sample prospects").fill("badminton");
    await expect(page.getByText("Meera · Sample athlete", { exact: true })).toBeVisible();
    await expect(page.getByText("Aarav · Sample athlete", { exact: true })).toHaveCount(0);
    await page.getByLabel("Search sample prospects").fill("no matching sample");
    await expect(page.getByRole("status")).toHaveText("No sample prospects match your search.");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    expect(apiRequests).toEqual([]);
  });
}

test("landing and signup offer public demo access and mobile starts with the form", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Explore demo · no account needed", exact: true }).click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/signup");
  const form = page.getByRole("heading", { name: "Create your account", exact: true });
  const introduction = page.getByRole("heading", {
    name: "Built for the athlete. Backed by identity.",
  });
  const formBox = await form.boundingBox();
  const introductionBox = await introduction.boundingBox();
  expect(formBox).not.toBeNull();
  expect(introductionBox).not.toBeNull();
  expect(formBox!.y).toBeLessThan(introductionBox!.y);
  await expect(page.getByRole("link", { name: /Explore the read-only demo/ })).toHaveAttribute(
    "href",
    "/demo",
  );
});
