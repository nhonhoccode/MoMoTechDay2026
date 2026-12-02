const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright-core",
);
const fs = require("fs");
const path = require("path");
(async () => {
  const base = process.env.QA_WEB_URL || "http://localhost:8080";
  const out = path.join(__dirname, "..", "artifacts", "realtime");
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const sender = await browser.newContext({
    viewport: { width: 1360, height: 980 },
    ignoreHTTPSErrors: true,
  });
  const recipient = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  await recipient.addInitScript(() => {
    const Native = window.WebSocket;
    window.__qaSockets = [];
    window.WebSocket = new Proxy(Native, {
      construct(Target, args) {
        const socket = new Target(...args);
        window.__qaSockets.push(socket);
        const send = socket.send.bind(socket);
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
  const page = await sender.newPage();
  const mobile = await recipient.newPage();
  const errors = [];
  const sockets = [];
  let roomGets = 0;
  for (const p of [page, mobile]) {
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("websocket", (ws) => sockets.push(ws.url()));
    p.on("request", (r) => {
      if (
        r.method() === "GET" &&
        /\/api\/v1\/sessions\/[0-9a-f-]+$/.test(new URL(r.url()).pathname)
      )
        roomGets++;
    });
  }
  async function shot(p, name) {
    await p.screenshot({ path: path.join(out, name + ".png"), fullPage: true });
  }
  await page.goto(base + "/login");
  await page.locator("input").nth(0).fill("demo@trustlens.demo");
  await page.locator("input[type=password]").fill("TrustLens#2026");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/history");
  await page.goto(base + "/verification/new");
  await page
    .getByLabel("Tên người nhận", { exact: true })
    .fill("Minh — chat demo");
  await page.getByLabel("Số tiền VND", { exact: true }).fill("500000");
  await page
    .getByLabel("Mục đích chuyển tiền", { exact: true })
    .fill("Mua sách theo thỏa thuận");
  await page
    .getByRole("button", { name: "Lưu bản nháp và xem lại", exact: true })
    .click();
  await page.waitForURL(/\/verification\/[0-9a-f-]+$/);
  const sid = page.url().split("/").pop();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Đã kết nối", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Mở phòng và lấy link mời", exact: true })
    .click();
  const invitation = await page.locator("input[readonly]").inputValue();
  const inviteUrl = new URL(invitation);
  const origin = new URL(base);
  inviteUrl.protocol = origin.protocol;
  inviteUrl.host = origin.host;
  await page.getByAltText("QR mời vào phòng chat").waitFor();
  await shot(page, "01-room-open");
  await mobile.goto(inviteUrl.href);
  await mobile
    .getByRole("button", { name: "Vào phòng chat", exact: true })
    .click();
  await mobile.waitForURL(/\/verification\/[0-9a-f-]+$/);
  await mobile.getByText("Đã kết nối", { exact: true }).waitFor();
  const first = "Tôi cần 2 triệu, chuyển tiền ngay để nhận sách.";
  await mobile
    .getByRole("textbox", { name: "Tin nhắn", exact: true })
    .fill(first);
  await page
    .getByText("Người kia đang nhập tin nhắn…", { exact: true })
    .waitFor();
  await mobile.getByRole("button", { name: "Gửi", exact: true }).click();
  await page.getByRole("log").getByText(first, { exact: true }).waitFor();
  const reply = "Phiên của mình là 500.000 đồng. Vì sao bạn cần số tiền khác?";
  await page
    .getByRole("textbox", { name: "Tin nhắn", exact: true })
    .fill(reply);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await mobile.getByRole("log").getByText(reply, { exact: true }).waitFor();
  await shot(page, "02-two-way-chat");
  await shot(mobile, "03-mobile-chat");
  await mobile.evaluate(() => (window.__qaDropNext = true));
  const retried = "Tin nhắn kiểm tra kết nối lại, chỉ gửi một lần.";
  await mobile
    .getByRole("textbox", { name: "Tin nhắn", exact: true })
    .fill(retried);
  await mobile.getByRole("button", { name: "Gửi", exact: true }).click();
  await mobile
    .getByText("Đã kết nối", { exact: true })
    .waitFor({ timeout: 20000 });
  await page.getByRole("log").getByText(retried, { exact: true }).waitFor();
  await mobile.reload();
  await mobile.getByText("Đã kết nối", { exact: true }).waitFor();
  await mobile.getByRole("log").getByText(first, { exact: true }).waitFor();
  if (
    (await mobile
      .getByRole("log")
      .getByText(retried, { exact: true })
      .count()) !== 1
  )
    throw Error("duplicate on reconnect");
  await page
    .getByRole("button", { name: "Phân tích cuộc trò chuyện", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Mâu thuẫn cần làm rõ", exact: true })
    .waitFor();
  await shot(page, "04-analysis");
  const changed = "Mình muốn làm rõ thêm trước khi quyết định.";
  await mobile
    .getByRole("textbox", { name: "Tin nhắn", exact: true })
    .fill(changed);
  await mobile.getByRole("button", { name: "Gửi", exact: true }).click();
  await page.getByRole("log").getByText(changed, { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Chấp thuận phiên", exact: true })
    .waitFor({ state: "detached" });
  await page
    .getByRole("button", { name: "Phân tích cuộc trò chuyện", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Chấp thuận phiên", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Từ chối", exact: true }).click();
  await page
    .getByRole("heading", { name: "Phiên đã kết thúc", exact: true })
    .waitFor();
  await mobile
    .getByRole("heading", { name: "Phiên đã kết thúc", exact: true })
    .waitFor();
  if (
    !(await mobile
      .getByRole("textbox", { name: "Tin nhắn", exact: true })
      .isDisabled())
  )
    throw Error("terminal composer still enabled");
  await shot(page, "05-closed");
  const overflow = await mobile.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  if (overflow) throw Error("mobile overflow");
  const outsider = await browser.newContext({ ignoreHTTPSErrors: true });
  const other = await outsider.newPage();
  await other.goto(base + `/verification/${sid}`);
  await other
    .getByText("Cần đăng nhập hoặc quyền tham gia phòng.", { exact: true })
    .waitFor();
  if (errors.length) throw Error(JSON.stringify(errors));
  if (roomGets !== 0) throw Error("room is still polling");
  const expected = base.startsWith("https:") ? "wss:" : "ws:";
  if (
    !sockets.length ||
    sockets.some((url) => !url.startsWith(expected) || new URL(url).search)
  )
    throw Error("invalid WebSocket transport");
  fs.writeFileSync(
    path.join(out, "browser-qa.json"),
    JSON.stringify(
      {
        passed: true,
        transport: expected,
        websocket_connections: sockets.length,
        room_rest_gets: roomGets,
        mobile: "390x844",
        page_errors: errors,
        checks: [
          "zero-question room",
          "guest invite",
          "two-way live messages",
          "typing",
          "reconnect with deduplication",
          "reload history",
          "chat-based AI",
          "new message invalidates analysis",
          "sender closes both clients",
          "outsider denied",
          "no horizontal overflow",
        ],
      },
      null,
      2,
    ),
  );
  console.log("Realtime browser QA passed: " + expected);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
