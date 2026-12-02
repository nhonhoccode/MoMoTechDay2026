const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright-core",
);
const fs = require("fs");
const path = require("path");
let browser;
(async () => {
  const base = process.env.QA_WEB_URL || "http://localhost:8080";
  const recipientBase = process.env.QA_RECIPIENT_URL || base;
  const out = path.join(__dirname, "..", "artifacts", "single-exchange");
  fs.mkdirSync(out, { recursive: true });
  browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const sender = await browser.newContext({
    viewport: { width: 1360, height: 900 },
    ignoreHTTPSErrors: true,
  });
  const recipient = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  await recipient.addInitScript(() => {
    window.__qaSockets = [];
    window.__qaError = null;
    const Native = window.WebSocket;
    window.WebSocket = new Proxy(Native, {
      construct(Target, args) {
        const socket = new Target(...args);
        window.__qaSockets.push(socket);
        socket.addEventListener("message", (e) => {
          const frame = JSON.parse(e.data);
          if (frame.type === "error") window.__qaError = frame;
        });
        return socket;
      },
    });
  });
  const page = await sender.newPage(),
    mobile = await recipient.newPage();
  const errors = [],
    sockets = [];
  let gets = 0,
    analyses = 0,
    creations = 0,
    suggestions = 0,
    uiResponses = 0;
  for (const p of [page, mobile]) {
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("websocket", (ws) => {
      if (/\/sessions\/[^/]+\/ws$/.test(new URL(ws.url()).pathname))
        sockets.push(ws.url());
    });
    p.on("request", (r) => {
      const name = new URL(r.url()).pathname;
      if (
        r.method() === "GET" &&
        /^\/api\/v1\/sessions\/[0-9a-f-]+$/.test(name)
      )
        gets++;
      if (r.method() === "POST" && name === "/api/v1/sessions") creations++;
      if (name === "/api/v1/sessions/questions") suggestions++;
      if (/\/sessions\/[^/]+\/analyze$/.test(name)) analyses++;
      if (/\/sessions\/[^/]+\/responses$/.test(name)) uiResponses++;
    });
  }
  const log = (p) => p.getByRole("log", { name: "Yêu cầu và phản hồi" });
  const answer = (p) =>
    p.getByRole("textbox", { name: "Câu trả lời của bạn", exact: true });
  async function shot(p, name) {
    await p.screenshot({ path: path.join(out, name + ".png"), fullPage: true });
  }
  async function fit(p, editable) {
    await p.waitForFunction(
      () => {
        const el = document.querySelector(
          '[data-room-ui="verification-message"]',
        );
        return (
          el &&
          el.getBoundingClientRect().height <=
            (visualViewport?.height || innerHeight) + 1
        );
      },
      null,
      { timeout: 5000 },
    );
    const m = await p.evaluate(() => ({
      w: innerWidth,
      h: innerHeight,
      sw: document.documentElement.scrollWidth,
      sh: document.documentElement.scrollHeight,
    }));
    if (m.sw > m.w + 1 || m.sh > m.h + 1)
      throw Error("viewport overflow " + JSON.stringify(m));
    if ((await p.getByRole("textbox").count()) !== (editable ? 1 : 0))
      throw Error("unexpected message composer");
    if (editable) {
      const box = await answer(p).boundingBox();
      if (!box || box.y + box.height > m.h + 1)
        throw Error("answer field outside viewport");
    }
    if (
      (await p.getByRole("tab").count()) ||
      (await p.getByRole("navigation").count())
    )
      throw Error("unnecessary UI in exchange");
  }
  const email = "qa-once-" + Date.now() + "@example.com",
    password = "Example#2026";
  const reg = await page.request.post(base + "/api/v1/auth/register", {
    data: { email, password, display_name: "QA xác thực" },
  });
  if (reg.status() !== 201)
    throw Error("registration failed: " + (await reg.text()));
  await page.goto(base + "/login");
  await page.locator("input").nth(0).fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/history");
  const question = "Khoản tiền này dùng đóng viện phí ở bệnh viện nào?";
  async function create(name) {
    await page.goto(base + "/verification/new");
    await page.getByLabel("Tên người nhận", { exact: true }).fill(name);
    await page.getByLabel("Số tiền (VND)", { exact: true }).fill("1000000");
    await page
      .getByLabel("Mục đích", { exact: true })
      .fill("Tiền chữa bệnh (demo)");
    const before = creations;
    await page
      .getByRole("button", { name: "Gợi ý câu hỏi", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Chọn câu hỏi xác thực", exact: true })
      .waitFor();
    if (creations !== before || (await page.getByRole("radio").count()) < 2)
      throw Error("request sent before selecting suggested question");
    await page.getByRole("radio", { name: question, exact: true }).check();
    if (name === "Mẹ Minh") await shot(page, "01-suggested-questions");
    await page
      .getByRole("button", { name: "Gửi yêu cầu xác thực", exact: true })
      .click();
    await page.waitForURL(/\/verification\/[0-9a-f-]+$/);
    await page.locator('[data-room-ui="verification-message"]').waitFor();
    await log(page).getByText(question, { exact: true }).waitFor();
    return page.url().split("/").pop();
  }
  async function invite() {
    await page
      .getByRole("button", { name: "Gửi link mời", exact: true })
      .click();
    const url = new URL(
      await page
        .getByLabel("Link mời người nhận", { exact: true })
        .inputValue(),
    );
    await page
      .getByRole("button", { name: "Đóng tùy chọn", exact: true })
      .click();
    const origin = new URL(recipientBase);
    url.protocol = origin.protocol;
    url.host = origin.host;
    await mobile.goto(url.href);
    await mobile
      .getByRole("button", { name: "Mở yêu cầu xác thực", exact: true })
      .click();
    await mobile.waitForURL(/\/verification\/[0-9a-f-]+$/);
    await answer(mobile).waitFor();
    await mobile.waitForFunction(
      () => !document.querySelector('[id="verification-answer-0"]')?.disabled,
    );
  }
  async function choose(yes, early = false) {
    if (early) {
      await page
        .getByRole("button", { name: "Tùy chọn phiên", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: yes ? "Chọn chuyển khoản" : "Không chuyển khoản",
          exact: true,
        })
        .click();
    } else
      await page
        .getByRole("button", {
          name: yes ? "Chuyển khoản" : "Không chuyển",
          exact: true,
        })
        .click();
    const dialog = page.getByRole("dialog", {
      name: yes ? "Tiếp tục chuyển khoản?" : "Không chuyển khoản?",
      exact: true,
    });
    await dialog.waitFor();
    return dialog;
  }
  const sid = await create("Mẹ Minh");
  await fit(page, false);
  await shot(page, "02-request-sent");
  await invite();
  await fit(mobile, true);
  await shot(mobile, "03-recipient-answer");
  const text = "Mẹ ở Bệnh viện A, đóng tạm ứng viện phí chiều nay.";
  await answer(mobile).fill(text);
  await mobile
    .getByRole("button", { name: "Thông tin khoản tiền", exact: true })
    .click();
  await mobile
    .getByRole("button", { name: "Đóng tùy chọn", exact: true })
    .click();
  if ((await answer(mobile).inputValue()) !== text)
    throw Error("draft lost in details");
  await mobile.setViewportSize({ width: 390, height: 530 });
  await fit(mobile, true);
  await mobile.setViewportSize({ width: 390, height: 844 });
  let dialog = await choose(true, true);
  await mobile
    .getByRole("button", { name: "Gửi câu trả lời", exact: true })
    .click();
  await log(page).getByText(text, { exact: true }).waitFor();
  await dialog
    .getByText("Có phản hồi mới. Quay lại đọc rồi chọn tiếp.", { exact: true })
    .waitFor();
  if (
    !(await dialog
      .getByRole("button", { name: "Xác nhận", exact: true })
      .isDisabled())
  )
    throw Error("old decision version allowed");
  await dialog.getByRole("button", { name: "Quay lại", exact: true }).click();
  await mobile
    .getByText("Đã gửi một lần. Chờ người gửi quyết định.", { exact: true })
    .waitFor();
  await fit(page, false);
  await fit(mobile, false);
  await shot(page, "04-sender-response");
  await shot(mobile, "05-response-locked");
  await mobile.reload();
  await log(mobile).getByText(text, { exact: true }).waitFor();
  await fit(mobile, false);
  const guest = await mobile.evaluate(
    (sid) => sessionStorage.getItem("antam_guest_" + sid),
    sid,
  );
  const endpoint = recipientBase + "/api/v1/sessions/" + sid + "/responses";
  const replay = await mobile.request.post(endpoint, {
    headers: { "X-Session-Guest": guest },
    data: { answers: [text] },
  });
  if (replay.status() !== 200) throw Error("safe retry failed");
  const version = (await replay.json()).version;
  const changed = await mobile.request.post(endpoint, {
    headers: { "X-Session-Guest": guest },
    data: { answers: ["Sửa câu trả lời"] },
  });
  if (changed.status() !== 409) throw Error("second response allowed");
  const again = await mobile.request.post(endpoint, {
    headers: { "X-Session-Guest": guest },
    data: { answers: [text] },
  });
  if ((await again.json()).version !== version)
    throw Error("retry created another write");
  await mobile.evaluate(() =>
    window.__qaSockets[window.__qaSockets.length - 1].send(
      JSON.stringify({
        type: "message",
        client_message_id: crypto.randomUUID(),
        content: "Chat không được phép",
      }),
    ),
  );
  await mobile.waitForFunction(() => window.__qaError?.code === 409);
  if (
    await log(page).getByText("Chat không được phép", { exact: true }).count()
  )
    throw Error("free chat leaked into exchange");
  dialog = await choose(true);
  await shot(page, "06-sender-decision");
  await dialog.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await page
    .getByRole("heading", {
      name: "Người gửi đã chọn chuyển khoản",
      exact: true,
    })
    .waitFor();
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn chuyển khoản",
      exact: true,
    })
    .waitFor();
  await shot(page, "07-decision-recorded");
  await create("Demo không chuyển");
  await invite();
  await answer(mobile).fill("Tôi chưa có thỏa thuận về khoản tiền này.");
  await mobile
    .getByRole("button", { name: "Gửi câu trả lời", exact: true })
    .click();
  await log(page)
    .getByText("Tôi chưa có thỏa thuận về khoản tiền này.", { exact: true })
    .waitFor();
  dialog = await choose(false);
  await dialog.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn không chuyển khoản",
      exact: true,
    })
    .waitFor();
  const outsider = await browser.newContext();
  const other = await outsider.newPage();
  await other.goto(base + "/verification/" + sid);
  await other
    .getByText("Cần đăng nhập hoặc quyền tham gia phòng.", { exact: true })
    .waitFor();
  if (errors.length || gets || analyses)
    throw Error(JSON.stringify({ errors, gets, analyses }));
  const transports = [...new Set(sockets.map((u) => new URL(u).protocol))];
  if (
    sockets.some((u) => new URL(u).search) ||
    (recipientBase.startsWith("https:") && !transports.includes("wss:"))
  )
    throw Error("invalid transport");
  const report = {
    passed: true,
    transports,
    sender_url: base,
    recipient_url: recipientBase,
    room_rest_gets: gets,
    ai_calls: analyses,
    suggestions,
    ui_response_submissions: uiResponses,
    page_errors: errors,
    checks: [
      "suggestions appear before sending request",
      "one selected initial question",
      "sender has no composer after sending",
      "recipient answers once",
      "draft survives details",
      "live WSS response",
      "new response invalidates old decision",
      "answer fields disappear after submission",
      "reload cannot enable another reply",
      "identical retries do not create another write",
      "edited second response blocked by server",
      "free WebSocket messages rejected",
      "sender alone chooses without AI",
      "both transfer choices work",
      "outsider denied",
      "mobile fits 390x844 and 390x530",
    ],
  };
  fs.writeFileSync(
    path.join(out, "browser-qa.json"),
    JSON.stringify(report, null, 2),
  );
  console.log("Single exchange QA passed: " + transports.join(", "));
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  if (browser) await browser.close();
  process.exitCode = 1;
});
