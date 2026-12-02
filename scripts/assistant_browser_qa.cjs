/* Deterministic UI checks. API routes are mocked; no user database is changed. */
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright-core",
);
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const base = process.env.QA_WEB_URL || "http://localhost:8080";
  const out = path.join(__dirname, "..", "artifacts", "ai-integration");
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const cases = [],
    errors = [],
    requests = [],
    created = [];
  const sessionId = "f1234567-1234-4567-8123-123456789abc";
  let fail = false;
  const question = "Giá và điều kiện hoàn tiền chúng ta đã thống nhất là gì?";
  async function mock(context) {
    await context.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      let status = 200,
        body = {};
      if (url.pathname.endsWith("/assistant/status"))
        body = { available: true, notice: "QA mock" };
      else if (url.pathname.endsWith("/assistant/chat")) {
        requests.push(route.request().postDataJSON());
        const shouldFail = fail;
        await new Promise((resolve) => setTimeout(resolve, 400));
        if (shouldFail) {
          status = 503;
          body = { detail: "AI phản hồi chậm. Hãy thử lại." };
        } else
          body = {
            reply: "Hãy đối chiếu thỏa thuận trước khi đặt cọc.",
            suggested_questions: [question],
            action_guidance: ["Gọi lại qua kênh liên lạc đã biết."],
            sources: [
              {
                id: "qa-source",
                title: "Hướng dẫn đối chiếu",
                url: "/academy",
                publisher: "QA fixture",
              },
            ],
          };
      } else if (url.pathname.endsWith("/sessions/questions"))
        body = {
          questions: [
            "Lần gần nhất cả nhà gặp nhau ở đâu?",
            "Bạn cần khoản tiền cho việc gì?",
          ],
          provider: "openai",
          provider_status: "ok",
          note: "AI gợi ý theo tình huống.",
        };
      else if (url.pathname.endsWith("/sessions/recipient"))
        body = { available: false };
      else if (
        url.pathname.endsWith("/sessions") &&
        route.request().method() === "POST"
      ) {
        created.push(route.request().postDataJSON());
        status = 201;
        body = { id: sessionId };
      } else if (url.pathname.endsWith("/publish"))
        body = { invitation_url: base + "/join#qa-private-invitation-token" };
      else if (url.pathname.endsWith("/history"))
        body = { items: [], has_more: false };
      else {
        status = 404;
        body = { detail: "No QA fixture for this endpoint." };
      }
      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
  }
  async function fit(page) {
    const result = await page.evaluate(() => {
      const field = document.querySelector("textarea");
      return {
        w: innerWidth,
        sw: document.documentElement.scrollWidth,
        h: innerHeight,
        bottom: field?.getBoundingClientRect().bottom,
      };
    });
    assert(result.sw <= result.w + 1, "horizontal overflow");
    assert(result.bottom <= result.h + 1, "composer below viewport");
  }
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await context.addInitScript(() => {
      localStorage.setItem("trustlens_token", "qa-only-not-a-real-token");
      localStorage.setItem(
        "trustlens_user",
        JSON.stringify({ id: "assistant-qa-user", display_name: "QA demo" }),
      );
    });
    await mock(context);
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base + "/assistant");
    const input = page.getByRole("textbox", { name: "Nội dung hỏi trợ lý" });
    await input.fill("Gợi ý câu hỏi trước khi đặt cọc mua điện thoại.");
    await page.getByRole("button", { name: "Gửi", exact: true }).click();
    await input.fill("Nháp tiếp theo tôi đang gõ khi AI trả lời.");
    await page
      .getByText("Hãy đối chiếu thỏa thuận trước khi đặt cọc.", { exact: true })
      .waitFor();
    assert.equal(requests.length, 1);
    assert.equal(
      await input.inputValue(),
      "Nháp tiếp theo tôi đang gõ khi AI trả lời.",
    );
    cases.push("New text typed while AI is responding is preserved.");
    cases.push(
      "Assistant calls chat API only after explicit send and renders structured response.",
    );
    await page.screenshot({
      path: path.join(out, "assistant-desktop.png"),
      fullPage: true,
    });
    await input.fill("Nếu người bán cứ giục tôi chuyển ngay thì sao?");
    await page.getByRole("button", { name: "Gửi", exact: true }).click();
    await page
      .getByText("An Tâm đang xem tình huống…")
      .waitFor({ state: "hidden" });
    await page
      .getByRole("button", { name: question + " Dùng câu hỏi này →" })
      .first()
      .waitFor();
    assert.equal(requests[1].messages.length, 3);
    assert.equal(requests[1].messages[1].role, "assistant");
    cases.push("Follow-up includes conversation context.");
    await page
      .getByRole("button", { name: question + " Dùng câu hỏi này →" })
      .first()
      .click();
    await page.waitForURL("**/transfer");
    await page.getByRole("button", { name: /Mẹ.*Ngân hàng A/ }).click();
    await page.getByPlaceholder("0", { exact: true }).fill("1000000");
    await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
    await page.getByRole("button", { name: "Xác minh", exact: true }).click();
    await page.getByRole("radio", { name: /Gia đình/ }).click();
    await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
    await page.getByText("AI gợi ý theo tình huống", { exact: true }).waitFor();
    assert.equal(
      await page
        .getByPlaceholder("Chọn một gợi ý, hoặc tự nhập / bấm micro để đọc")
        .inputValue(),
      question,
    );
    await page.getByLabel("Thời hạn", { exact: true }).selectOption("custom");
    await page.getByLabel("Thời hạn tùy chỉnh (phút)").fill("15");
    cases.push(
      "Suggested question transfers to verification draft; custom expiry is editable.",
    );
    await page.screenshot({
      path: path.join(out, "ai-question-transfer.png"),
      fullPage: true,
    });
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const focus = await page.evaluate(() => ({
        modal: !!document.querySelector("dialog:modal"),
        inDialog: !!document.activeElement?.closest("dialog"),
        browserChrome: document.activeElement === document.body,
        tag: document.activeElement?.tagName,
      }));
      // Chromium may move focus to its browser chrome at the tab boundary;
      // background controls in the application must remain inaccessible.
      assert(
        focus.modal && (focus.inDialog || focus.browserChrome),
        "focus escaped modal: " + JSON.stringify(focus),
      );
    }
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("dialog").count(), 0);
    cases.push(
      "Verification dialog supports native keyboard focus and Escape.",
    );
    await page.getByRole("button", { name: "Xác minh", exact: true }).click();
    await page.getByRole("radio", { name: /Gia đình/ }).click();
    await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
    await page
      .getByRole("button", { name: "Tạo link mời", exact: true })
      .click();
    await page.waitForURL("**/verification/" + sessionId);
    assert.equal(created[0].recipient_email, undefined);
    assert.equal(created[0].duration_minutes, 15);
    assert.deepEqual(created[0].questions, [question]);
    assert(
      (
        await page.evaluate(
          (id) => sessionStorage.getItem("antam_invite_" + id),
          sessionId,
        )
      ).includes("#qa-private-invitation-token"),
    );
    cases.push(
      "Unregistered demo recipient gets a private invitation; chosen question and expiry are preserved.",
    );

    await page.goto(base + "/assistant");
    fail = true;
    await input.fill("Bản nháp này phải còn nguyên nếu AI bị lỗi.");
    await page.getByRole("button", { name: "Gửi", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "AI phản hồi chậm." })
      .waitFor();
    assert.equal(
      await input.inputValue(),
      "Bản nháp này phải còn nguyên nếu AI bị lỗi.",
    );
    assert.equal(
      await page.getByRole("log").getByText("Bạn", { exact: true }).count(),
      0,
    );
    cases.push("AI error preserves draft and does not duplicate a sent turn.");
    fail = false;
    await page.getByRole("button", { name: "Gửi", exact: true }).click();
    await page
      .getByText("Hãy đối chiếu thỏa thuận trước khi đặt cọc.", { exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Chủ đề mới" }).click();
    assert.equal(
      await page
        .getByRole("log")
        .getByText("An Tâm AI", { exact: true })
        .count(),
      0,
    );
    cases.push("Retry succeeds and new-topic clears conversation.");

    await page.setViewportSize({ width: 390, height: 844 });
    await input.fill("Gợi ý câu hỏi cho tôi.");
    const before = requests.length;
    await input.press("Enter");
    assert.equal(requests.length, before);
    await fit(page);
    await page.screenshot({
      path: path.join(out, "assistant-mobile.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 530 });
    await fit(page);
    cases.push(
      "Mobile Enter does not auto-send; composer fits 390×844 and 390×530.",
    );

    const anon = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await mock(anon);
    const guest = await anon.newPage();
    await guest.goto(base + "/assistant");
    await guest
      .getByRole("button", { name: "Đăng nhập để hỏi trợ lý" })
      .waitFor();
    await guest.getByRole("button", { name: /Mẹ nhắn mượn tiền/ }).click();
    await guest
      .getByRole("button", { name: "Đăng nhập để hỏi trợ lý" })
      .click();
    await guest.waitForURL("**/login");
    assert(
      (
        await guest.evaluate(() =>
          sessionStorage.getItem("antam_assistant_draft"),
        )
      ).includes("Mẹ nhắn"),
    );
    cases.push("Anonymous user logs in with chosen starter preserved.");
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(out, "browser-qa.json"),
      JSON.stringify(
        {
          data: "API mocked; no user database modified",
          passed: cases.length,
          cases,
          errors,
        },
        null,
        2,
      ),
    );
    console.log(JSON.stringify({ passed: cases.length, cases }, null, 2));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
