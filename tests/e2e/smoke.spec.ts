import { expect, test } from '@playwright/test';

test.describe('TaskQuest E2E Smoke', () => {
  test('renders Welcome screen, navigates to Auth screen, and validates form controls', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: /simple daily tasks/i })).toBeVisible();
    await page.getByRole('link', { name: /get started/i }).click();

    await expect(page.getByRole('heading', { name: /create your account/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible();

    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.getByRole('heading', { name: /sign in to taskquest/i })).toBeVisible();
  });
});
