const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright-core",
);
const fs = require("fs");
const path = require("path");
let browser;
(async () => {
  const base = process.env.QA_WEB_URL || "http://localhost:8080";
  const recipientBase = process.env.QA_RECIPIENT_URL || base;
  const out = path.join(__dirname, "..", "artifacts", "conversation-ui");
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
    window.__qaDropNext = false;
    const Native = window.WebSocket;
    window.WebSocket = new Proxy(Native, {
      construct(Target, args) {
        const socket = new Target(...args),
          send = socket.send.bind(socket);
        socket.send = function (data) {
          send(data);
          if (window.__qaDropNext && JSON.parse(data).type === "message") {
            window.__qaDropNext = false;
            setTimeout(() => socket.close(), 1);
          }
        };
        return socket;
      },
    });
  });
  const page = await sender.newPage(),
    mobile = await recipient.newPage();
  const errors = [],
    sockets = [];
  let gets = 0,
    analyses = 0;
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
      if (/\/sessions\/[^/]+\/analyze$/.test(name)) analyses++;
    });
  }
  const log = (p) => p.getByRole("log", { name: "Cuộc trò chuyện" });
  const input = (p) =>
    p.getByRole("textbox", { name: "Tin nhắn", exact: true });
  async function send(p, text) {
    await input(p).fill(text);
    await p.getByRole("button", { name: "Gửi", exact: true }).click();
  }
  async function screenshot(p, name) {
    await p.screenshot({ path: path.join(out, name + ".png"), fullPage: true });
  }
  async function ready(p) {
    await p.locator('[data-room-ui="conversation"]').waitFor();
    await input(p).waitFor();
    await p.waitForFunction(
      () => !document.getElementById("room-message")?.disabled,
    );
  }
  async function fit(p) {
    await p.waitForFunction(
      () => {
        const room = document.querySelector('[data-room-ui="conversation"]');
        return (
          room &&
          room.getBoundingClientRect().height <=
            (window.visualViewport?.height || innerHeight) + 1
        );
      },
      null,
      { timeout: 5000 },
    );
    const metrics = await p.evaluate(() => ({
      w: innerWidth,
      h: innerHeight,
      sw: document.documentElement.scrollWidth,
      sh: document.documentElement.scrollHeight,
    }));
    if (metrics.sw > metrics.w + 1 || metrics.sh > metrics.h + 1)
      throw Error("room does not fit viewport: " + JSON.stringify(metrics));
    const box = await input(p).boundingBox();
    if (!box || box.y + box.height > metrics.h + 1)
      throw Error("composer outside viewport");
    if ((await p.getByRole("textbox").count()) !== 1)
      throw Error("more than one composer");
    if (
      (await p.getByRole("tab").count()) ||
      (await p.getByRole("navigation").count())
    )
      throw Error("unnecessary tabs/navigation in room");
  }
  const email = "qa-chat-" + Date.now() + "@example.com",
    password = "Example#2026";
  const registration = await page.request.post(base + "/api/v1/auth/register", {
    data: { email, password, display_name: "QA demo" },
  });
  if (registration.status() !== 201)
    throw Error("QA account failed: " + (await registration.text()));
  await page.goto(base + "/login");
  await page.locator("input").nth(0).fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/history");
  const question = "Mẹ cần đóng viện phí ở bệnh viện nào?";
  async function create(name, second = false) {
    await page.goto(base + "/verification/new");
    await page.getByLabel("Tên người nhận", { exact: true }).fill(name);
    await page.getByLabel("Số tiền (VND)", { exact: true }).fill("1000000");
    await page
      .getByLabel("Mục đích", { exact: true })
      .fill("Chữa bệnh — dữ liệu demo");
    await page
      .getByLabel("Câu hỏi cho người nhận", { exact: true })
      .fill(question);
    if (second) {
      await page.getByText("Thời hạn & tùy chọn", { exact: true }).click();
      await page
        .getByRole("button", { name: "Thêm câu hỏi", exact: true })
        .click();
      await page
        .getByLabel("Câu hỏi thêm 1", { exact: true })
        .fill("Mẹ có thể nhận cuộc gọi của con lúc nào?");
    }
    await page.getByRole("button", { name: "Tạo phiên", exact: true }).click();
    await page.waitForURL(/\/verification\/[0-9a-f-]+$/);
    await ready(page);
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
      .getByRole("button", { name: "Vào trò chuyện", exact: true })
      .click();
    await mobile.waitForURL(/\/verification\/[0-9a-f-]+$/);
    await ready(mobile);
  }
  async function choose(choice, fromMenu = false) {
    if (fromMenu) {
      await page
        .getByRole("button", { name: "Tùy chọn phiên", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: choice ? "Chọn chuyển khoản" : "Không chuyển khoản",
          exact: true,
        })
        .click();
    } else
      await page
        .getByRole("button", {
          name: choice ? "Chuyển khoản" : "Không chuyển",
          exact: true,
        })
        .click();
    const dialog = page.getByRole("dialog", {
      name: choice ? "Tiếp tục chuyển khoản?" : "Không chuyển khoản?",
      exact: true,
    });
    await dialog.waitFor();
    return dialog;
  }
  async function confirm(dialog, yes) {
    await dialog.getByRole("button", { name: "Xác nhận", exact: true }).click();
    await page
      .getByRole("heading", {
        name: yes
          ? "Người gửi đã chọn chuyển khoản"
          : "Người gửi đã chọn không chuyển khoản",
        exact: true,
      })
      .waitFor();
  }
  const sid = await create("Mẹ Minh");
  await fit(page);
  await screenshot(page, "01-invitation");
  await invite();
  await log(mobile).getByText(question, { exact: true }).waitFor();
  await fit(mobile);
  await screenshot(mobile, "02-mobile-question");
  const answer = "Mẹ ở Bệnh viện A, đóng tạm ứng viện phí chiều nay.";
  await input(mobile).fill(answer);
  // Opening secondary information must preserve an unsent reply.
  await mobile
    .getByRole("button", { name: "Thông tin khoản tiền", exact: true })
    .click();
  await mobile
    .getByRole("button", { name: "Đóng tùy chọn", exact: true })
    .click();
  if ((await input(mobile).inputValue()) !== answer)
    throw Error("draft lost in menu");
  await mobile.getByRole("button", { name: "Gửi", exact: true }).click();
  await log(page).getByText(answer, { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Chuyển khoản", exact: true })
    .waitFor();
  if (
    await mobile
      .getByRole("button", { name: "Chuyển khoản", exact: true })
      .count()
  )
    throw Error("recipient can choose");
  await screenshot(page, "03-sender-reply");
  await screenshot(mobile, "04-mobile-reply");
  await mobile.setViewportSize({ width: 390, height: 530 });
  await fit(mobile);
  await mobile.setViewportSize({ width: 390, height: 844 });
  await send(page, "Con gọi lại số quen thuộc của mẹ nhé.");
  await log(mobile)
    .getByText("Con gọi lại số quen thuộc của mẹ nhé.", { exact: true })
    .waitFor();
  await mobile.evaluate(() => (window.__qaDropNext = true));
  const reconnectText = "Ừ, mẹ chờ con gọi lại.";
  await send(mobile, reconnectText);
  await log(page).getByText(reconnectText, { exact: true }).waitFor();
  await mobile.reload();
  await ready(mobile);
  await log(mobile).getByText(reconnectText, { exact: true }).waitFor();
  if (
    (await log(mobile).getByText(reconnectText, { exact: true }).count()) !== 1
  )
    throw Error("duplicated retry");
  let dialog = await choose(true);
  await screenshot(page, "05-sender-decision");
  await log(mobile)
    .getByRole("button", { name: "Trả lời", exact: true })
    .click();
  const updated = "Mẹ ở Bệnh viện A, phòng 102, đóng tạm ứng chiều nay.";
  await send(mobile, updated);
  await dialog
    .getByText("Có phản hồi mới. Quay lại đọc rồi chọn tiếp.", { exact: true })
    .waitFor();
  if (
    !(await dialog
      .getByRole("button", { name: "Xác nhận", exact: true })
      .isDisabled())
  )
    throw Error("stale decision allowed");
  await dialog.getByRole("button", { name: "Quay lại", exact: true }).click();
  await log(page).getByText(updated, { exact: true }).waitFor();
  dialog = await choose(true);
  await confirm(dialog, true);
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn chuyển khoản",
      exact: true,
    })
    .waitFor();
  await screenshot(page, "06-decision-recorded");
  if (await input(mobile).count()) throw Error("closed room still writable");
  await mobile.reload();
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn chuyển khoản",
      exact: true,
    })
    .waitFor();
  await log(mobile).getByText(updated, { exact: true }).waitFor();
  // Multiple opening questions still use the exact same single composer.
  await create("Demo hai câu hỏi", true);
  await invite();
  await send(mobile, "Mẹ ở Bệnh viện A.");
  await log(page).getByText("Mẹ ở Bệnh viện A.", { exact: true }).waitFor();
  await send(mobile, "Con gọi lại số quen thuộc bây giờ nhé.");
  await log(page)
    .getByText("Con gọi lại số quen thuộc bây giờ nhé.", { exact: true })
    .waitFor();
  dialog = await choose(false);
  await confirm(dialog, false);
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn không chuyển khoản",
      exact: true,
    })
    .waitFor();
  // Sender remains free to stop or choose without the recipient's approval.
  await create("Demo người gửi tự quyết");
  dialog = await choose(false, true);
  await confirm(dialog, false);
  const outsider = await browser.newContext({ ignoreHTTPSErrors: true });
  const other = await outsider.newPage();
  await other.goto(base + "/verification/" + sid);
  await other
    .getByText("Cần đăng nhập hoặc quyền tham gia phòng.", { exact: true })
    .waitFor();
  if (errors.length) throw Error(JSON.stringify(errors));
  if (gets || analyses) throw Error("polling or AI unexpectedly required");
  if (!sockets.length || sockets.some((u) => new URL(u).search))
    throw Error("invalid WebSocket auth URL");
  const transports = [...new Set(sockets.map((u) => new URL(u).protocol))];
  if (recipientBase.startsWith("https:") && !transports.includes("wss:"))
    throw Error("WSS not exercised");
  const report = {
    passed: true,
    sender_url: base,
    recipient_url: recipientBase,
    transports,
    websocket_connections: sockets.length,
    room_rest_gets: gets,
    ai_calls: analyses,
    page_errors: errors,
    viewport: "390x844 and 390x530",
    checks: [
      "one compact creation form",
      "one screen chat without global navigation or tabs",
      "one composer for question replies and chat",
      "invitation and details outside conversation",
      "draft preserved when opening details",
      "live reply shows sender choices",
      "recipient cannot choose",
      "two-way chat",
      "reconnect without duplicate",
      "new reply invalidates open decision",
      "sender chooses transfer without AI",
      "read-only final state survives reload",
      "multiple questions use same composer",
      "sender chooses not to transfer",
      "sender can stop before reply",
      "outsider denied",
      "no horizontal or outer vertical scroll",
      "composer visible in shortened viewport",
    ],
  };
  fs.writeFileSync(
    path.join(out, "browser-qa.json"),
    JSON.stringify(report, null, 2),
  );
  console.log("Conversation UI QA passed: " + transports.join(", "));
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  if (browser) await browser.close();
  process.exitCode = 1;
});
