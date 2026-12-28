import { expect, test } from "@playwright/test";

test("dashboard stays focused on study and settings retain opt-out (mock API)", async ({ page }) => {
  const api = process.env.PLAYWRIGHT_API_BASE_URL ?? "http://127.0.0.1:8001/api/v1";
  const origin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3001").origin;
  let enabled = true;
  let preferences = { explanation_language: "English", target_language: "French", current_level: "a1", target_level: null, daily_study_minutes: 15, learning_focus: "balanced", theme: "light", audio_playback_speed: 1, motivation_enabled: true };
  let xp = 0;
  await page.route(`${api}/**`, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-allow-headers": "content-type,x-csrf-token" };
    if (request.method() === "OPTIONS") { await route.fulfill({ status: 200, headers }); return; }
    let body: unknown = {};
    if (path.endsWith("/auth/me")) body = { user: { id: "learner", email: "reward@example.test", role: "learner", email_verified: true,
      display_name: "Learner", native_language: "English", onboarding_completed: true,
      preferences: { current_level: "a1", daily_study_minutes: 15, theme: "light", motivation_enabled: enabled } } };
    else if (path.endsWith("/learning/dashboard")) body = { active_sessions: [], lessons_started: 0, lessons_completed: 0,
      lessons_in_progress: 0, total_answered_exercises: 0, average_completed_session_score: 0, recent_activity: [], learning_path: [] };
    else if (path.endsWith("/auth/sessions")) body = { sessions: [] };
    else if (path.endsWith("/courses")) body = { items: [], total: 0 };
    else if (path.endsWith("/study/today")) body = null;
    else if (path.endsWith("/users/me/preferences")) { if (request.method() === "PATCH") { preferences = request.postDataJSON(); enabled = preferences.motivation_enabled; } body = preferences; }
    else if (path.endsWith("/motivation/history")) body = { items: xp ? [{ id: "reward", kind: "lesson", xp: 20, study_date: "2026-11-15" }] : [], next_offset: null };
    else if (path.includes("/study/motivation")) {
      if (path.endsWith("/sync")) xp = 20;
      body = { enabled, timezone: "Europe/Paris", total_xp: xp, today_activities: xp ? 1 : 0, current_streak: xp ? 1 : 0,
        best_streak: xp ? 1 : 0, xp_policy: { lesson: 20 }, notice: "XP records activities, not proficiency.",
        achievements: xp ? [{ key: "first_lesson", title: "First lesson completed", earned_at: "2026-11-15T12:00:00Z" }] : [] };
    }
    await route.fulfill({ json: body, headers });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await expect(page.getByRole("navigation", { name: "French levels" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Learning motivation" })).toHaveCount(0);
  await page.goto("/settings");
  const choice = page.getByRole("checkbox", { name: "Show XP, streaks and achievements" });
  await expect(choice).toBeChecked();
  await choice.focus();
  await choice.press("Space");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();
  await page.reload();
  await expect(choice).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
